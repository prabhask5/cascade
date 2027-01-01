import Core
import SwiftUI
import UIKit

/// What is in the air over the pages: a card that folds into a boat or comes back as one, one that was pushed off the
/// table, one on its way to Saved. Several at once, each by its own time.
@Observable final class Flights {
  private(set) var all: [Flight] = []
  /// The one that went last, for its Undo.
  @ObservationIgnored private var last: Flight?

  func add(_ flight: Flight) {
    all.removeAll { $0.story.id == flight.story.id }
    all.append(flight)
    last = flight
  }
  /// The boat turns round where it is, or comes back from where it sailed to. Nil: there was none.
  func back(_ id: String) -> Flight? {
    guard let last, last.story.id == id, case .fold = last.kind else { return nil }
    last.turnBack()
    if !all.contains(where: { $0 === last }) { all.append(last) }
    return last
  }
  /// To which side it was pushed. It is not in the air any more.
  func side(_ id: String) -> CGFloat? {
    guard let last, last.story.id == id, case .off(let push) = last.kind else { return nil }
    end(last)
    return push.speed < 0 ? -1 : 1
  }
  func end(_ flight: Flight) { all.removeAll { $0 === flight } }
}

/// The time of a fold, 0 to 1. It runs either way, backwards faster, and turns round wherever it is.
nonisolated struct Turning: Equatable {
  private(set) var start = 0.0
  private(set) var isBack = false
  private(set) var began: Date
  init(at now: Date) { began = now }

  func at(_ now: Date) -> Double {
    let gone = now.timeIntervalSince(began) / FoldAway.length
    return clamp(isBack ? start - gone * 1.75 : start + gone)
  }
  func isOver(_ now: Date) -> Bool { isBack ? at(now) <= 0 : at(now) >= 1 }
  mutating func turnBack(at now: Date) {
    guard !isBack else { return }
    // (one that has sailed off is just out of sight)
    (start, isBack, began) = (min(0.98, at(now)), true, now)
  }
}

/// A card that was let go at the side: it keeps the speed of the hand, slows in the air, falls and spins.
nonisolated struct Push: Equatable, Sendable {
  /// How far the finger had it, and how fast, in pt a second.
  let x: Double
  let speed: Double
  /// How it was turned then, in degrees.
  let turn: Double
  init(x: Double, speed: Double, turn: Double) {
    self.x = x
    self.speed = (speed == 0 ? (x < 0 ? -1 : 1) : speed < 0 ? -1 : 1) * max(620, abs(speed))
    self.turn = turn
  }
  func at(_ s: Double) -> (x: Double, y: Double, turn: Double, lean: Double, tip: Double) {
    (
      x + speed / 1.4 * (1 - exp(-1.4 * s)), -abs(x) * 0.05 - 60 * s + 490 * s * s,
      turn + (turn * speed < 0 ? -1 : 1) * speed * 0.09 * s, x / 9 * exp(-6 * s) + sin(s * 7) * 22,
      s * 34
    )
  }
  func isOver(_ s: Double) -> Bool { s >= 1.2 || abs(at(s).x) > 520 || at(s).y > 900 }
}

/// A card on its way to the key of Saved: up in an arc, and small.
nonisolated enum ToSaved {
  static let length = 0.62
  private static let curve = UnitCurve.bezier(
    startControlPoint: .init(x: 0.5, y: 0), endControlPoint: .init(x: 0.7, y: 0.4))
  /// `way`: from its middle to the key's.
  static func at(_ t: Double, way: CGSize) -> (x: Double, y: Double, scale: Double, turn: Double) {
    let p = curve.value(at: clamp(t))
    let (x, y) = (way.width * 0.5, way.height * 0.4 - 90)
    if p < 0.55 {
      let u = p / 0.55
      return (x * u, y * u, mix(1, 0.5, u), 8 * u)
    }
    let u = (p - 0.55) / 0.45
    return (mix(x, way.width, u), mix(y, way.height, u), mix(0.5, 0.05, u), mix(8, 20, u))
  }
}

final class Flight: Identifiable {
  enum Kind {
    case fold
    case off(Push)
    case saved(CGPoint)
  }
  let id = UUID()
  let story: Story
  let look: Place.Look
  let kind: Kind
  /// The card as it lay there, for the sheet that is folded.
  let picture: UIImage?
  private(set) var time: Turning
  private var from: CGRect
  private var was: (box: CGRect, at: Date)?
  var hasLanded = false
  /// What a frame needs, made once.
  var room: [PaperFold.Corner] = []

  init(_ story: Story, _ place: Place, _ kind: Kind, picture: UIImage? = nil) {
    self.story = story
    self.look = place.look
    self.kind = kind
    self.picture = picture
    from = place.box
    time = Turning(at: Date())
    room.reserveCapacity(30)
  }
  var box: CGRect { from }
  /// Where the card was. Its place may have moved meanwhile: that is made up for in a quarter of a second.
  func box(_ now: Date) -> CGRect {
    guard let was else { return from }
    let t = eo(now.timeIntervalSince(was.at) / 0.25)
    return CGRect(
      x: mix(was.box.minX, from.minX, t), y: mix(was.box.minY, from.minY, t),
      width: mix(was.box.width, from.width, t), height: mix(was.box.height, from.height, t))
  }
  func aim(_ box: CGRect) {
    guard box != from else { return }
    let now = Date()
    was = (self.box(now), now)
    from = box
  }
  func turnBack() { time.turnBack(at: Date()) }
}

/// Draws one of them over the whole screen.
struct FlightView: View {
  let flight: Flight
  let desk: Desk
  let waterTop: CGFloat
  let done: @MainActor () -> Void
  var body: some View {
    switch flight.kind {
    case .fold:
      FoldView(flight: flight, waterTop: waterTop) {
        desk.bar.gives(.boat)
      } done: {
        done()
      }
    case .off(let push):
      Thrown(flight: flight, length: 1.2, isOver: push.isOver, done: done) { s in
        let now = push.at(s)
        return InTheAir(
          x: now.x, y: now.y, turn: now.turn, lean: now.lean, tip: now.tip)
      }
    case .saved(let key):
      let way = CGSize(
        width: key.x - flight.box.midX, height: key.y - flight.box.midY)
      let isThere = { (gone: Double) in gone >= ToSaved.length }
      Thrown(flight: flight, length: ToSaved.length, isOver: isThere, done: done) {
        let now = ToSaved.at($0 / ToSaved.length, way: way)
        return InTheAir(x: now.x, y: now.y, scale: now.scale, turn: now.turn)
      }
    }
  }
}
/// The card itself, moved by its time alone.
private struct Thrown: View {
  let flight: Flight
  let length: Double
  let isOver: (Double) -> Bool
  let done: @MainActor () -> Void
  let at: (Double) -> InTheAir
  @State private var began: Date?
  var body: some View {
    let face = StoryFace(story: flight.story, look: flight.look)
      .frame(width: flight.box.width, height: flight.box.height, alignment: .top)
      .shadow(color: .black.opacity(0.22), radius: 12, y: 9)
    TimelineView(.animation) { clock in
      let gone = began.map { max(0, clock.date.timeIntervalSince($0)) } ?? 0
      face.modifier(at(gone))
        .onChange(of: isOver(gone), initial: true) { _, over in if over { done() } }
    }
    .offset(x: flight.box.minX, y: flight.box.minY)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .ignoresSafeArea()
    .allowsHitTesting(false).accessibilityHidden(true)
    .onAppear { began = Date() }
  }
}

/// A story as it lies there, without anything to press: for its ghost, and for what flies.
struct StoryFace: View {
  let story: Story
  let look: Place.Look
  var body: some View {
    if look == .strip { CarryFace(story: story) } else { CardFace(story: story) }
  }
  /// The same as a picture.
  static func picture(_ story: Story, _ place: Place, _ album: Album?, _ scheme: ColorScheme)
    -> UIImage?
  {
    let maker = ImageRenderer(
      content: StoryFace(story: story, look: place.look)
        .frame(width: place.box.width, height: place.box.height, alignment: .top)
        .environment(\.pictures, album).environment(\.colorScheme, scheme)
        .dynamicTypeSize(
          DynamicTypeSize(UIApplication.shared.preferredContentSizeCategory) ?? .large))
    maker.scale = 2
    maker.isOpaque = false
    return maker.uiImage
  }
}
