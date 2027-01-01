import MetalKit
import SwiftUI

/// The opening: the sun rises, four sheets of water come and the boat with them, the water goes over the page, runs
/// down off it, and the boat leaps into what was begun. Every cold start, 2.6 seconds; a tap skips it. The app loads
/// behind it, and a slow start stays on the last sea.
struct OpeningView: View {
  /// Where the boat comes down, on the screen. Nil: in the middle of the bar.
  let land: @MainActor () -> CGPoint?
  /// The page is not there yet.
  let waits: Bool
  /// The lock lies under it: then the film ends under water, and the lock's own sea is there.
  let isLocked: @MainActor () -> Bool
  /// What has to happen on the page under it.
  let tells: @MainActor (Film.Cue) -> Void
  let done: @MainActor () -> Void
  @State private var film = Film()
  @State private var drawnBy = Hand.nobody
  @State private var skipped = false
  @Environment(\.colorScheme) private var scheme
  @Environment(\.accessibilityReduceMotion) private var still
  private enum Hand { case nobody, chip, pen }

  var body: some View {
    ZStack {
      switch drawnBy {
      // (the sky it begins with)
      case .nobody: Color(hex: SeaParts().look(scheme == .dark).sky)
      case .chip:
        FilmLayer(
          film: film, land: land, waits: waits, isNight: scheme == .dark, over: end)
      case .pen:
        TimelineView(.animation) { clock in
          Canvas { pen, size in
            film.step(to: clock.date, size, land: land, waits: waits)
            film.draw(pen, size, night: scheme == .dark)
          }
          .onChange(of: film.time(clock.date) >= OpeningFilm.length) { _, over in if over { end() }
          }
        }
      }
    }
    .opacity(skipped ? 0 : 1)
    .contentShape(.rect)
    .onTapGesture { if !waits { skip() } }
    .accessibilityElement()
    .accessibilityLabel(waits ? "On the way" : "Cascade opens")
    .accessibilityAction { skip() }
    .ignoresSafeArea()
    .task {
      if still { return skip() }
      // (what draws it is made beside the main thread; where that takes long, or cannot be, it is drawn flat)
      if SeaPress.canDraw {
        SeaPress.make {}
        for _ in 0..<50 where SeaPress.shared == nil {
          try? await Task.sleep(for: .milliseconds(10))
        }
      }
      film.tells = { cue in
        if cue != .covered { return tells(cue) }
        // (everything is under water: what comes up is the lock)
        if isLocked() { skip(0.36) }
      }
      film.begin()
      drawnBy = SeaPress.shared == nil ? .pen : .chip
    }
  }
  private func skip(_ seconds: Double = 0.2) {
    guard !skipped else { return }
    film.isLeft = true
    tells(.bar)
    tells(.landed)
    withAnimation(.easeOut(duration: seconds)) {
      skipped = true
    } completion: {
      done()
    }
  }
  private func end() {
    guard !skipped else { return }
    tells(.bar)
    tells(.landed)
    done()
  }
}

/// The film on the graphics chip, over the page that is there already.
private struct FilmLayer: UIViewRepresentable {
  let film: Film
  let land: @MainActor () -> CGPoint?
  let waits: Bool
  let isNight: Bool
  let over: @MainActor () -> Void

  func makeCoordinator() -> Hand { Hand(film) }
  func makeUIView(context: Context) -> MTKView {
    let view = MTKView(frame: .zero, device: SeaPress.device)
    view.colorPixelFormat = .bgra8Unorm
    view.isOpaque = false
    // (until the first picture is there; `Hand` takes it away under the water)
    view.backgroundColor = UIColor(hex: SeaParts().look(isNight).sky)
    view.framebufferOnly = true
    view.isUserInteractionEnabled = false
    view.preferredFramesPerSecond = 120
    view.delegate = context.coordinator
    return view
  }
  func updateUIView(_ view: MTKView, context: Context) {
    let hand = context.coordinator
    (hand.land, hand.waits, hand.isNight, hand.over) = (land, waits, isNight, over)
  }

  @MainActor final class Hand: NSObject, MTKViewDelegate {
    let film: Film
    var land: @MainActor () -> CGPoint? = { nil }
    var waits = false
    var isNight = false
    var over: (@MainActor () -> Void)?
    private let room = SeaPress.Room()
    private var isBare = false
    init(_ film: Film) { self.film = film }
    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}
    func draw(in view: MTKView) {
      guard view.window != nil, view.bounds.width > 1, let press = SeaPress.shared else { return }
      let now = Date()
      film.step(to: now, view.bounds.size, land: land, waits: waits)
      if film.at > 700, !isBare {
        isBare = true
        view.backgroundColor = .clear
      }
      guard let sea = film.sea else { return }
      press.draw(sea, film.parts, in: view, room, night: isNight, lamp: 0, film: film)
      if film.at >= OpeningFilm.length {
        view.isPaused = true
        over?()
        over = nil
      }
    }
  }
}

/// One picture of it for each moment. A test draws them all.
@MainActor final class Film {
  private var start = Date()
  private var lag = 0.0
  private(set) var sea: Sea?
  private(set) var parts = SeaParts()
  private var story = OpeningFilm(land: V3(0, 0, 13))
  private(set) var at = 0.0
  private var sun: Double?
  private(set) var zoom = 1.0
  private var felt = 0
  enum Cue { case covered, bar, landed }
  private static let cues: [(ms: Double, cue: Cue)] = [
    (1400, .covered), (2100, .bar), (2440, .landed),
  ]
  private var told = 0
  var tells: (@MainActor (Cue) -> Void)?
  /// Where the boat comes down. Once it leaps it keeps to that.
  private var aim: CGPoint?
  /// Somebody touched it: it says nothing any more.
  var isLeft = false
  private static let senses: [(ms: Double, feel: Haptics.Feel, sound: Sound)] = [
    (700, .tick, .drop), (1050, .rise, .wave), (2440, .thud, .plop),
  ]

  /// Where the boat is, from the top of the screen. Nil once it has landed.
  var boat: CGPoint? {
    guard let sea, let boat = sea.boats.first, !boat.hidden, !boat.y.isNaN else { return nil }
    return CGPoint(x: boat.x, y: sea.h - boat.y)
  }
  /// The sky is gone, and the page is seen between the water and the edge of the screen.
  var isOverPage: Bool { at >= OpeningFilm.over }

  func begin() { start = Date() }
  /// While the page is not ready the film stands at the sea that covers it.
  func time(_ now: Date) -> Double { now.timeIntervalSince(start) * 1000 - lag }

  func step(
    to now: Date, _ size: CGSize, land: @MainActor () -> CGPoint?, waits: Bool
  ) {
    var ms = time(now)
    if waits, ms > 1380 {
      lag += ms - 1380
      ms = 1380
      // (the water goes on)
      sea?.step(max(0, min(0.05, now.timeIntervalSince(seen))))
    }
    seen = now
    if at < OpeningFilm.leaps, ms > 1700 { aim = land() }
    step(ms: ms, size, aim)
    while told < Self.cues.count, at >= Self.cues[told].ms {
      let cue = Self.cues[told].cue
      told += 1
      guard !isLeft, let tells else { continue }
      // (not while the page is being drawn)
      Task { tells(cue) }
    }
    while felt < Self.senses.count, at >= Self.senses[felt].ms {
      let one = Self.senses[felt]
      felt += 1
      guard !isLeft else { continue }
      Haptics.shared.play(one.feel)
      Sounds.shared.play(one.sound)
    }
  }
  private var seen = Date()
  func step(ms: Double, _ size: CGSize, _ land: CGPoint?) {
    guard size.width > 1 else { return }
    if sea == nil {
      parts = SeaParts.make(.film, size.width, size.height)
      sea = Sea(w: size.width, h: size.height, waters: parts.waters, boats: parts.boats)
    }
    guard var now = sea else { return }
    sea = nil
    let aim = land ?? CGPoint(x: size.width / 2, y: size.height - 53)
    story.land = V3(aim.x, size.height - aim.y, 13)
    (sun, zoom) = story.set(&now, at: ms)
    now.step(max(0, min(0.05, (ms - at) / 1000)))
    at = ms
    sea = now
    parts.sun = sun.map { V3(size.width * 0.71, $0, 46) }
    parts.isClear = isOverPage
    if isOverPage { parts.clouds = [] }
  }
  /// What rises in the nearest water while it stands over the page.
  func bubbles(_ lay: (_ x: Double, _ y: Double, _ r: Double, _ on: Double) -> Void) {
    let on = seg(at, 1150, 1400) * (1 - seg(at, 1700, 2100))
    guard on > 0, let sea else { return }
    for k in 0..<34 {
      let r = 2 + Double((k * 7) % 9) * 1.1
      let p = (sea.t * (0.55 + Double(k % 5) * 0.12) + Double(k) * 0.137).truncatingRemainder(
        dividingBy: 1)
      let y = p * (sea.waters[4].y + 20) - 10
      let x =
        (Double(k) * 83.7).truncatingRemainder(dividingBy: sea.w) + sin(sea.t * 3 + Double(k)) * 7
      if y < sea.level(4, x) - 8 { lay(x, y, r, on) }
    }
  }

  func draw(_ pen: GraphicsContext, _ size: CGSize, night: Bool) {
    guard let sea else { return }
    let look = SeaParts().look(night)
    let high = size.height
    var pen = pen
    pen.translateBy(x: size.width / 2, y: high / 2)
    pen.scaleBy(x: zoom, y: zoom)
    pen.translateBy(x: -size.width / 2, y: -high / 2)
    if let sun {
      pen.fill(
        Path(CGRect(x: -80, y: -120, width: size.width + 160, height: high + 240)),
        with: .color(Color(hex: look.sky)))
      pen.fill(
        Path(
          ellipseIn: CGRect(x: size.width * 0.71 - 46, y: high - sun - 46, width: 92, height: 92)),
        with: .color(Color(hex: look.sun)))
    }
    for i in sea.waters.indices where sea.waters[i].y > -60 {
      var water = Path()
      water.move(to: CGPoint(x: -60, y: high + 90))
      for x in stride(from: -60.0, through: size.width + 66, by: 6) {
        water.addLine(to: CGPoint(x: x, y: high - sea.level(i, x)))
      }
      water.addLine(to: CGPoint(x: size.width + 66, y: high + 90))
      water.closeSubpath()
      for (up, dark) in [(8.0, 0.05), (4.0, 0.08), (1.4, 0.10)] {
        var shade = pen
        shade.translateBy(x: 0, y: -up)
        shade.fill(water, with: .color(Color(hex: 0x14132C).opacity(dark)))
      }
      pen.fill(water, with: .color(Color(hex: look.waters[i])))
      pen.stroke(
        water, with: .color(.white.opacity(i == 4 ? 0.6 : 0.35)), lineWidth: i == 4 ? 1.6 : 1)
      if i == 4 { bubbles(pen, size) }
      for boat in sea.boats where boat.on == i && !boat.hidden {
        River.boat(
          in: pen, at: CGPoint(x: boat.x, y: high - boat.y), half: boat.size, lean: -boat.angle)
      }
    }
    // (the boat in the air, when its sheet has run off already)
    for boat in sea.boats where !boat.hidden && sea.waters[boat.on].y <= -60 {
      River.boat(
        in: pen, at: CGPoint(x: boat.x, y: high - boat.y), half: boat.size, lean: -boat.angle)
    }
  }
  private func bubbles(_ pen: GraphicsContext, _ size: CGSize) {
    bubbles { x, y, r, on in
      pen.stroke(
        Path(ellipseIn: CGRect(x: x - r, y: size.height - y - r, width: 2 * r, height: 2 * r)),
        with: .color(Color(red: 0.75, green: 0.82, blue: 1).opacity(0.5 * on)), lineWidth: 1.6)
    }
  }
}
