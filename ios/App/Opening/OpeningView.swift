import SwiftUI

/// The opening: the sun rises, four sheets of water come and the boat with them, the water goes over the page, runs
/// down off it, and the boat leaps into what was begun. Every cold start, 2.6 seconds; a tap skips it. The app loads
/// behind it, and a slow start stays on the last sea.
struct OpeningView: View {
  /// Where the boat comes down, on the screen. Nil: in the middle of the bar.
  let land: CGPoint?
  /// The page is not there yet.
  let waits: Bool
  let done: @MainActor () -> Void
  @State private var film = Film()
  @State private var skipped = false
  @Environment(\.colorScheme) private var scheme
  @Environment(\.accessibilityReduceMotion) private var still

  var body: some View {
    TimelineView(.animation) { clock in
      Canvas { pen, size in
        film.step(to: clock.date, size, land, waits: waits)
        film.draw(pen, size, night: scheme == .dark)
      }
      .onChange(of: film.time(clock.date) >= OpeningFilm.length) { _, over in if over { end() } }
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
      for (ms, feel, sound) in [
        (700, Haptics.Feel.tick, Sound.drop), (1050, .rise, .wave), (2440, .thud, .plop),
      ] {
        try? await Task.sleep(until: film.began + .milliseconds(ms), clock: .continuous)
        if Task.isCancelled || skipped { return }
        if ms == 2440, waits { return }
        Haptics.shared.play(feel)
        Sounds.shared.play(sound)
      }
    }
  }
  private func skip() {
    guard !skipped else { return }
    withAnimation(.easeOut(duration: 0.2)) {
      skipped = true
    } completion: {
      done()
    }
  }
  private func end() { if !skipped { done() } }
}

/// One picture of it for each moment. A test draws them all.
@MainActor final class Film {
  let began = ContinuousClock.now
  private let start = Date()
  private var lag = 0.0
  private var sea: Sea?
  private var story = OpeningFilm(land: V3(0, 0, 13))
  private var at = 0.0
  private var sun: Double?
  private var zoom = 1.0

  /// Where the boat is, from the top of the screen. Nil once it has landed.
  var boat: CGPoint? {
    guard let sea, let boat = sea.boats.first, !boat.hidden, !boat.y.isNaN else { return nil }
    return CGPoint(x: boat.x, y: sea.h - boat.y)
  }

  /// While the page is not ready the film stands at the sea that covers it.
  func time(_ now: Date) -> Double { now.timeIntervalSince(start) * 1000 - lag }

  func step(to now: Date, _ size: CGSize, _ land: CGPoint?, waits: Bool) {
    var ms = time(now)
    if waits, ms > 1380 {
      lag += ms - 1380
      ms = 1380
    }
    step(ms: ms, size, land)
  }
  func step(ms: Double, _ size: CGSize, _ land: CGPoint?) {
    guard size.width > 1 else { return }
    if sea == nil {
      let (a, p, s) = (
        [12.0, 12, 12, 11, 10], [260.0, 220, 190, 170, 160], [1.3, 1.6, 2, 2.4, 2.6]
      )
      var boat = Boat(x: -110, size: 62, on: 2)
      boat.stiff = 700
      sea = Sea(
        w: size.width, h: size.height,
        waters: (0..<5).map { Water(y: -60, a: a[$0], p: p[$0], s: s[$0], glass: $0 == 4) },
        boats: [boat])
    }
    guard var now = sea else { return }
    let aim = land ?? CGPoint(x: size.width / 2, y: size.height - 53)
    story.land = V3(aim.x, size.height - aim.y, 13)
    (sun, zoom) = story.set(&now, at: ms)
    now.step(max(0, min(0.05, (ms - at) / 1000)))
    at = ms
    sea = now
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
      if i == 4 { bubbles(pen, size, sea) }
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
  private func bubbles(_ pen: GraphicsContext, _ size: CGSize, _ sea: Sea) {
    let on = seg(at, 1150, 1400) * (1 - seg(at, 1700, 2100))
    guard on > 0 else { return }
    for k in 0..<34 {
      let r = 2 + Double((k * 7) % 9) * 1.1
      let p = (sea.t * (0.55 + Double(k % 5) * 0.12) + Double(k) * 0.137).truncatingRemainder(
        dividingBy: 1)
      let y = p * (sea.waters[4].y + 20) - 10
      let x =
        (Double(k) * 83.7).truncatingRemainder(dividingBy: size.width) + sin(sea.t * 3 + Double(k))
        * 7
      guard y < sea.level(4, x) - 8 else { continue }
      pen.stroke(
        Path(ellipseIn: CGRect(x: x - r, y: size.height - y - r, width: 2 * r, height: 2 * r)),
        with: .color(Color(red: 0.75, green: 0.82, blue: 1).opacity(0.5 * on)), lineWidth: 1.6)
    }
  }
}
