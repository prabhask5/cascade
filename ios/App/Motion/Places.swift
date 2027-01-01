import Core
import SwiftUI
import UIKit

/// Where a card lies on the screen, for what grows or folds out of it. It is asked when it is needed: nothing runs
/// while one scrolls.
@Observable final class Spot {
  @ObservationIgnored fileprivate weak var view: UIView?
  @ObservationIgnored var look = Place.Look.plain
  /// What belongs here is in the air, or its page is open: the room is kept, and nothing is seen in it.
  fileprivate(set) var isOut: Bool?
  /// It comes here from somewhere.
  fileprivate(set) var enters: Entrance?

  /// Nothing when it is not on the screen.
  var frame: CGRect {
    guard let view, view.window != nil else { return .zero }
    return view.convert(view.bounds, to: nil)
  }
}

extension View {
  func spot(_ spot: Spot) -> some View {
    background { Probe(spot: spot).allowsHitTesting(false).accessibilityHidden(true) }
  }
}
private struct Probe: UIViewRepresentable {
  let spot: Spot
  func makeUIView(context: Context) -> UIView {
    let view = UIView()
    view.isUserInteractionEnabled = false
    spot.view = view
    return view
  }
  func updateUIView(_ view: UIView, context: Context) { spot.view = view }
}

/// What a page grows out of and shrinks into.
nonisolated struct Place: Equatable, Sendable {
  enum Look: Equatable, Sendable {
    /// A card of the table, and how high its picture is.
    case card(picture: CGFloat)
    /// One of Carry on.
    case strip
    /// Something else: a row, or nothing that is seen.
    case plain
    /// The key of a tab: the page is gone when it gets there.
    case key
  }
  var box: CGRect
  var look = Look.plain
  var radius: CGFloat {
    switch look {
    case .card, .plain: 20
    case .strip: 22
    case .key: 28
    }
  }
}

/// How something comes to its place.
nonisolated struct Entrance: Equatable, Sendable {
  var from: CGSize
  /// Degrees in the page, and about the axis that lies across it.
  var turn: Double
  var tip = 0.0
  var delay = 0.0
  var length = 640.0
  /// Under the water of the opening it waits for its moment.
  var waits = false
  var sounds = false

  /// Thrown on the table, one after another.
  static func dealt(_ at: Int, from y: CGFloat, waits: Bool = false) -> Entrance {
    let left = at % 2 == 1
    return Entrance(
      from: CGSize(width: left ? -70 : 70, height: y), turn: left ? -16 : 14, tip: 40,
      delay: Double(at) * 55, waits: waits, sounds: true)
  }
  /// From the side to which it was pushed.
  static func side(_ way: CGFloat) -> Entrance {
    Entrance(from: CGSize(width: way * 430, height: 0), turn: way * 14, length: 500)
  }
}

/// Every card that is on a page now, by its story.
final class Places {
  private struct Held { weak var spot: Spot? }
  private var spots: [String: [Held]] = [:]
  private var out: Set<String> = []
  private var coming: [String: Entrance] = [:]
  /// What lies under a page steps back. `inner` is measured on it and `outer` around it, and so is where a card will
  /// be when it has come forward again.
  let inner = Spot()
  let outer = Spot()

  func add(_ spot: Spot, _ id: String) {
    spots[id, default: []].removeAll { $0.spot == nil || $0.spot === spot }
    spots[id, default: []].append(Held(spot: spot))
    let isOut = out.contains(id)
    if let was = spot.isOut, was != isOut { spot.isOut = isOut }
    if spot.enters != coming[id] { spot.enters = coming[id] }
  }
  func drop(_ spot: Spot, _ id: String) {
    spots[id]?.removeAll { $0.spot == nil || $0.spot === spot }
    if spots[id]?.isEmpty == true { spots[id] = nil }
  }

  func isOut(_ spot: Spot, _ id: String) -> Bool { spot.isOut ?? out.contains(id) }
  func set(_ id: String, isOut: Bool) {
    if isOut { out.insert(id) } else { out.remove(id) }
    for held in spots[id] ?? [] where held.spot?.isOut != isOut { held.spot?.isOut = isOut }
  }
  func entrance(_ spot: Spot, _ id: String) -> Entrance? { spot.enters ?? coming[id] }
  func set(_ id: String, enters: Entrance?) {
    coming[id] = enters
    for held in spots[id] ?? [] where held.spot?.enters != enters { held.spot?.enters = enters }
  }

  /// Where the card of a story is now. Nil: nobody would see it there.
  func find(_ id: String, on screen: CGSize) -> Place? {
    let seen = CGRect(x: 0, y: 50, width: screen.width, height: screen.height - 90)
    let (under, around) = (inner.frame, outer.frame)
    return (spots[id] ?? []).compactMap { held -> Place? in
      guard let spot = held.spot, !spot.frame.isEmpty else { return nil }
      let box = Self.forward(spot.frame, inner: under, outer: around)
      let part = box.intersection(seen)
      guard !part.isNull, part.width >= 40, part.height >= 40 else { return nil }
      return Place(box: box, look: spot.look)
    }
    .max { Self.area($0.box, seen) < Self.area($1.box, seen) }
  }
  private static func area(_ box: CGRect, _ seen: CGRect) -> CGFloat {
    let part = box.intersection(seen)
    return part.isNull ? 0 : part.width * part.height
  }
  nonisolated static func forward(_ box: CGRect, inner: CGRect, outer: CGRect) -> CGRect {
    guard inner.width > 1, outer.width > 1 else { return box }
    let scale = inner.width / outer.width
    return CGRect(
      x: outer.minX + (box.minX - inner.minX) / scale,
      y: outer.minY + (box.minY - inner.minY) / scale, width: box.width / scale,
      height: box.height / scale)
  }
}

/// Everything that turns a sheet of paper in space, in one step for the system.
nonisolated struct InTheAir: GeometryEffect {
  var x = 0.0
  var y = 0.0
  var scale = 1.0
  /// Degrees: in the page, about the upright axis, about the one across.
  var turn = 0.0
  var lean = 0.0
  var tip = 0.0

  typealias Two = AnimatablePair<Double, Double>
  var animatableData: AnimatablePair<Two, AnimatablePair<Two, Two>> {
    get { .init(.init(x, y), .init(.init(scale, turn), .init(lean, tip))) }
    set {
      (x, y) = (newValue.first.first, newValue.first.second)
      (scale, turn) = (newValue.second.first.first, newValue.second.first.second)
      (lean, tip) = (newValue.second.second.first, newValue.second.second.second)
    }
  }
  func effectValue(size: CGSize) -> ProjectionTransform {
    if turn == 0, lean == 0, tip == 0 {
      // (most of the time: no space at all)
      let (w, h) = (size.width / 2, size.height / 2)
      return ProjectionTransform(
        CGAffineTransform(
          a: scale, b: 0, c: 0, d: scale, tx: x + w * (1 - scale), ty: y + h * (1 - scale)))
    }
    var eye = CATransform3DIdentity
    eye.m34 = -1 / 700
    var all = CATransform3DMakeTranslation(-size.width / 2, -size.height / 2, 0)
    all = CATransform3DConcat(all, CATransform3DMakeScale(scale, scale, 1))
    all = CATransform3DConcat(all, CATransform3DMakeRotation(tip * .pi / 180, 1, 0, 0))
    all = CATransform3DConcat(all, CATransform3DMakeRotation(lean * .pi / 180, 0, 1, 0))
    all = CATransform3DConcat(all, CATransform3DMakeRotation(turn * .pi / 180, 0, 0, 1))
    all = CATransform3DConcat(all, eye)
    all = CATransform3DConcat(
      all, CATransform3DMakeTranslation(size.width / 2 + x, size.height / 2 + y, 0))
    return ProjectionTransform(all)
  }
}

/// A card that is known by its place: it comes in when it is dealt or brought back, and is not seen while it is away.
struct Lies: ViewModifier {
  let spot: Spot
  let id: String
  let desk: Desk
  @State private var q = 1.0
  @State private var seen = true
  @State private var now: Entrance?

  func body(content: Content) -> some View {
    let next = desk.places.entrance(spot, id)
    let waits = next != nil && now == nil
    let from = now ?? next
    let left = waits ? 1 : 1 - q
    content
      .modifier(
        InTheAir(
          x: (from?.from.width ?? 0) * left, y: (from?.from.height ?? 0) * left,
          turn: (from?.turn ?? 0) * left, tip: (from?.tip ?? 0) * left)
      )
      .opacity(waits || !seen || desk.places.isOut(spot, id) ? 0 : 1)
      .onAppear {
        desk.places.add(spot, id)
        begin()
      }
      .onDisappear {
        desk.places.drop(spot, id)
        if now != nil { desk.places.set(id, enters: nil) }
      }
      .onChange(of: next) { begin() }
      .onChange(of: next?.waits == true && desk.curtain == .down) { begin() }
  }
  private func begin() {
    guard let next = desk.places.entrance(spot, id), now == nil,
      !(next.waits && desk.curtain == .down)
    else { return }
    guard !Motion.isStill, !Move.isLess else { return desk.places.set(id, enters: nil) }
    (now, q, seen) = (next, 0, false)
    Task {
      // (once it was there at its beginning)
      withAnimation(.linear(duration: next.length / 4000).delay(next.delay / 1000)) { seen = true }
      withAnimation(.house(next.length).delay(next.delay / 1000)) {
        q = 1
      } completion: {
        desk.places.set(id, enters: nil)
        now = nil
      }
      guard next.sounds else { return }
      try? await Task.sleep(for: .milliseconds(next.delay + 120))
      Haptics.shared.play(.tick)
      Sounds.shared.play(.paper)
    }
  }
}
