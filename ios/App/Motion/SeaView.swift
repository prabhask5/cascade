import SwiftUI

/// Every sea of the app. What each is made of is in `SeaScene.make`, in the board's numbers.
nonisolated enum SeaScene: Hashable, Sendable {
  case lock, connect, ask, falls, player, pull, storm, calm
  /// The empty pages.
  case saved, finished, seen, list, here, sources, archive, nothing
  /// A boat that goes by in a strip of water.
  case passing
}

/// What a page tells its sea.
@MainActor @Observable final class SeaModel {
  /// How far the boat has to go, 0 to 1 of the width. Nil: it drifts.
  @ObservationIgnored fileprivate(set) var goal: Double?
  /// A lamp that is lit when the address is right.
  @ObservationIgnored fileprivate(set) var lamp = 0.0
  @ObservationIgnored fileprivate var lampGoal = 0.0
  /// Face ID looks: a light goes along the water.
  @ObservationIgnored fileprivate var looks = false
  @ObservationIgnored fileprivate(set) var step = 0
  @ObservationIgnored fileprivate var splashes: [(at: Double, strength: Double)] = []
  @ObservationIgnored fileprivate var thrown = false
  /// 0 to 1, of the sound that plays.
  @ObservationIgnored var loudness = 0.0
  @ObservationIgnored var tilt = CGSize.zero

  /// The boat goes further with each digit.
  func digits(_ count: Int) {
    goal = count == 0 ? 0.16 : 0.16 + 0.10 * Double(count)
    if count > 0 { splashes.append((goal ?? 0.16, 0.5 + 0.12 * Double(count))) }
  }
  func wrong() {
    goal = 0.16
    thrown = true
  }
  /// It sails off.
  func right() {
    goal = 1.6
    splashes.append((0.6, 2.4))
  }
  func looking(_ on: Bool) {
    looks = on
    goal = on ? 0.46 : 0.16
  }
  func lamp(_ on: Bool) {
    lampGoal = on ? 1 : 0
    if on { splashes.append((0.2, 1)) }
  }
  /// The three falls of the first copy.
  func step(_ step: Int) { self.step = min(2, max(0, step)) }
  /// The boat of a pull leaves, and comes back.
  func leaves() { goal = 1.4 }
  func returns() {
    comesIn = true
    goal = 0.5
  }
  @ObservationIgnored fileprivate var comesIn = false
}

/// A sea of paper. It stands still with Reduce Motion, and rests when nobody sees it.
struct SeaView: View {
  let scene: SeaScene
  let model: SeaModel?
  @State private var drawn = Drawn()
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.colorScheme) private var scheme
  @Environment(\.scenePhase) private var phase
  init(_ scene: SeaScene, model: SeaModel? = nil) {
    self.scene = scene
    self.model = model
  }
  var body: some View {
    TimelineView(.animation(paused: still || Motion.isStill || phase == .background)) { clock in
      Canvas { pen, size in
        drawn.step(scene, size, clock.date, model, moves: !still && !Motion.isStill)
        drawn.draw(pen, size, night: scheme == .dark, model)
      }
    }
    .accessibilityHidden(true)
  }

  @MainActor private final class Drawn {
    private var sea: Sea?
    private var made: (SeaScene, CGSize)?
    private var last: Date?
    private var parts = SeaParts()
    private var fell = 0
    private var flash = 0.0

    func step(_ scene: SeaScene, _ size: CGSize, _ now: Date, _ model: SeaModel?, moves: Bool) {
      guard size.width > 1, size.height > 1 else { return }
      if made?.0 != scene || made?.1 != size {
        parts = SeaParts.make(scene, size.width, size.height)
        sea = Sea(w: size.width, h: size.height, waters: parts.waters, boats: parts.boats)
        made = (scene, size)
        last = nil
        sea?.step(0.016)
      }
      guard var now0 = sea else { return }
      let dt = moves ? min(0.05, max(0, last.map { now.timeIntervalSince($0) } ?? 0)) : 0
      last = now
      if let model, let lead = now0.boats.indices.last {
        if scene == .falls {
          fall(&now0, lead, model, dt)
        } else if let goal = model.goal {
          now0.boats[lead].goal = goal * size.width
          if model.comesIn {
            now0.boats[lead].x = -90
            model.comesIn = false
          }
          if model.thrown {
            now0.boats[lead].xv = -420
            now0.splash(size.width * 0.96, 26 / 4)
            model.thrown = false
          }
          if !moves { now0.boats[lead].x = min(goal, 1.2) * size.width }
        }
        for splash in model.splashes { now0.splash(splash.at * size.width, 3 * splash.strength + 3) }
        model.splashes = []
        model.lamp += (model.lampGoal - model.lamp) * min(1, dt * 5)
        if !moves { model.lamp = model.lampGoal }
        now0.lean = (Double(model.tilt.width), Double(model.tilt.height))
        for i in now0.waters.indices where scene == .player {
          now0.waters[i].a = parts.waters[i].a * (0.42 + 0.9 * model.loudness)
        }
      }
      for i in now0.boats.indices where i < parts.drift.count && parts.drift[i] != 0 {
        now0.boats[i].x += parts.drift[i] * dt
        if now0.boats[i].x > size.width + 60 { now0.boats[i].x = -60 }
      }
      if moves { now0.step(dt) } else { for _ in 0..<(dt == 0 && now0.t < 3.3 ? 40 : 0) { now0.step(0.03) } }
      sea = now0
    }
    /// The boat goes down one fall for each step of the work.
    private func fall(_ sea: inout Sea, _ lead: Int, _ model: SeaModel, _ dt: Double) {
      let goal = [0.14, 0.52, 0.85][model.step] * sea.w
      if dt == 0 { sea.boats[lead].x = goal; return }
      let edges = [0.36 * sea.w, 0.68 * sea.w]
      let near = edges.contains { abs(sea.boats[lead].x - $0) < 30 }
      let want = min(near && goal - sea.boats[lead].x > 20 ? 150 : 85, max(-60, (goal - sea.boats[lead].x) * 1.6))
      sea.boats[lead].goal = nil
      sea.boats[lead].xv += (want - sea.boats[lead].xv) * min(1, dt * 4)
      sea.boats[lead].x += sea.boats[lead].xv * dt
      if let edge = edges.firstIndex(where: { sea.boats[lead].x > $0 - 4 && sea.boats[lead].x < $0 + 26 }) {
        fell = edge + 1
      } else if fell > 0 {
        sea.splash(sea.boats[lead].x, 13, sheet: 2, wide: 2)
        sea.splash(sea.boats[lead].x, 6, sheet: 3, wide: 3)
        fell = 0
        Haptics.shared.play(.thud)
        Sounds.shared.play(.plop)
      }
    }

    func draw(_ pen: GraphicsContext, _ size: CGSize, night: Bool, _ model: SeaModel?) {
      guard let sea else { return }
      let look = parts.look(night)
      let high = size.height
      if !parts.isClear {
        pen.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Color(hex: look.sky)))
      }
      if let sun = parts.sun {
        pen.fill(
          Path(ellipseIn: CGRect(x: sun.x - sun.z, y: high - sun.y - sun.z, width: sun.z * 2, height: sun.z * 2)),
          with: .color(Color(hex: look.sun)))
      }
      for cloud in parts.clouds { self.cloud(pen, cloud, high, sea, night) }
      parts.behind(pen, size, sea.t, night, model?.lamp ?? 0)
      for i in sea.waters.indices {
        var water = Path()
        water.move(to: CGPoint(x: -4, y: high + 4))
        for x in stride(from: -4.0, through: size.width + 6, by: 6) {
          water.addLine(to: CGPoint(x: x, y: high - sea.level(i, x)))
        }
        water.addLine(to: CGPoint(x: size.width + 6, y: high + 4))
        water.closeSubpath()
        var shade = pen
        for (up, dark) in [(7.0, 0.05), (3.5, 0.08), (1.2, 0.10)] {
          shade.translateBy(x: 0, y: -up)
          shade.fill(water, with: .color(Color(hex: 0x14132C).opacity(dark)))
          shade.translateBy(x: 0, y: up)
        }
        let colour = Color(hex: look.waters[min(parts.colours[i], look.waters.count - 1)])
        if sea.waters[i].glass {
          pen.fill(water, with: .color(Color(hex: look.waters.last ?? 0).opacity(0.86)))
          pen.stroke(water, with: .color(.white.opacity(0.6)), lineWidth: 1.6)
        } else {
          pen.fill(water, with: .color(colour))
          pen.stroke(water, with: .color(.white.opacity(0.35)), lineWidth: 1)
        }
        for boat in sea.boats where boat.on == i && !boat.hidden {
          River.boat(in: pen, at: CGPoint(x: boat.x, y: high - boat.y), half: boat.size, lean: -boat.angle)
        }
      }
    }
    private func cloud(
      _ pen: GraphicsContext, _ cloud: SeaParts.Cloud, _ high: Double, _ sea: Sea, _ night: Bool
    ) {
      let x = (cloud.x + sea.t * cloud.speed + 80).truncatingRemainder(dividingBy: sea.w + 160) - 80
      let (y, r) = (high - cloud.y, cloud.r)
      var path = Path()
      for (dx, dy, k) in [(-0.9, 0.1, 0.55), (-0.1, -0.22, 0.8), (0.85, 0, 0.62)] {
        path.addEllipse(
          in: CGRect(x: x + dx * r - k * r, y: y + dy * r - k * r, width: 2 * k * r, height: 2 * k * r))
      }
      path.addRoundedRect(
        in: CGRect(x: x - 1.2 * r, y: y + 0.05 * r, width: 2.4 * r, height: 0.62 * r),
        cornerSize: CGSize(width: 0.3 * r, height: 0.3 * r))
      pen.fill(path, with: .color(Color(hex: night ? 0x3A3A5C : 0xFBFBFD)))
    }
  }
}

/// What one sea is made of.
nonisolated struct SeaParts {
  struct Cloud { var x, y, r, speed: Double }
  struct Look { var sky, sun: UInt32, waters: [UInt32] }
  enum Weather { case lilac, dawn, storm }
  var waters: [Water] = []
  /// Which colour of the weather each sheet has.
  var colours: [Int] = []
  var boats: [Boat] = []
  /// Points a second, for a boat that only goes by.
  var drift: [Double] = []
  var sun: V3?
  var clouds: [Cloud] = []
  var weather = Weather.lilac
  var isClear = false
  var behind: (GraphicsContext, CGSize, Double, Bool, Double) -> Void = { _, _, _, _, _ in }

  func look(_ night: Bool) -> Look {
    switch weather {
    case .lilac:
      night
        ? Look(sky: 0x202140, sun: 0xD8CC9A, waters: [0x746883, 0x626C88, 0x495A83, 0x3C4E7E, 0x35477D])
        : Look(sky: 0xE4EAFB, sun: 0xF5E8B2, waters: [0xD3C4EC, 0xB9C8F1, 0x8FA8E6, 0x7E9AE2, 0x5E79C4])
    case .dawn:
      night
        ? Look(sky: 0x37335A, sun: 0xD8CC9A, waters: [0x8B7447, 0x87604A, 0x7E4A4E, 0x3F6F73, 0x2F5B62])
        : Look(sky: 0xFBF0C6, sun: 0xF6D98B, waters: [0xF6D98B, 0xF3B68C, 0xE58C86, 0xA9DBDA, 0x7FC4C6])
    case .storm:
      night
        ? Look(sky: 0x191A33, sun: 0x3A3A5C, waters: [0x4A4569, 0x414B77, 0x344672, 0x2A3B66, 0x213058])
        : Look(sky: 0xC9CDEA, sun: 0xB8BCDD, waters: [0xA79FCB, 0x8F92C6, 0x7480B8, 0x5C6AA6, 0x48548F])
    }
  }

  static func make(_ scene: SeaScene, _ w: Double, _ h: Double) -> SeaParts {
    var it = SeaParts()
    func seas(_ all: [(Double, Double, Double, Double, Int)]) {
      it.waters = all.enumerated().map { i, q in
        Water(y: h * q.0, a: q.1, p: q.2, s: q.3, glass: i == all.count - 1)
      }
      it.colours = all.map(\.4)
    }
    func three(_ low: Double = 0.42) {
      seas([
        (low, 4, 210, 0.5, 1), (low - 0.12, 4, 170, 0.7, 2), (low - 0.28, 4, 150, 0.9, 4),
      ])
    }
    switch scene {
    case .lock:
      let small = h < 500
      let heights = small ? [0.60, 0.50, 0.39, 0.27, 0.13] : [0.80, 0.745, 0.685, 0.60, 0.46, 0.30, 0.13]
      let amounts = [6.0, 7, 8, 8, 8, 8, 7]
      seas(heights.enumerated().map { i, y in
        (y, amounts[i], 300 - Double(i) * 22, 0.35 + Double(i) * 0.12, min(i, 4))
      })
      it.sun = V3(w * 0.76, h - (small ? h * 0.26 : 112), small ? 42 : 38)
      it.clouds = [
        Cloud(x: 60, y: h - (small ? h * 0.14 : 84), r: 20, speed: 4),
        Cloud(x: 300, y: h - (small ? h * 0.07 : 64), r: 14, speed: 3),
      ]
      it.boats = [Boat(x: 80, size: 17, on: 0), Boat(x: w * 0.16, size: 44, on: 2, goal: w * 0.16)]
      it.drift = [8, 0]
    case .connect:
      seas(
        [(0.735, 6), (0.675, 7), (0.605, 8), (0.50, 8), (0.36, 8), (0.21, 8), (0.09, 7)].enumerated()
          .map { i, q in (q.0, q.1, 300 - Double(i) * 20, 0.35 + Double(i) * 0.1, min(i, 4)) })
      it.sun = V3(w * 0.40, h * 0.775, 34)
      it.clouds = [Cloud(x: 330, y: h * 0.94, r: 20, speed: 0.8)]
      it.boats = [Boat(x: 70, size: 34, on: 2, goal: 70)]
      it.behind = { pen, size, t, night, lamp in
        lighthouse(pen, CGPoint(x: w * 0.76, y: size.height - h * 0.745), 1.25, t, night, lamp)
      }
    case .ask:
      seas(
        [(0.86, 3), (0.81, 4), (0.75, 5), (0.60, 5), (0.42, 5), (0.22, 5)].enumerated()
          .map { i, q in (q.0, q.1, 240 - Double(i) * 14, 0.6 + Double(i) * 0.1, min(i, 4)) })
      it.sun = V3(w * 0.76, h - 58, 20)
      it.boats = [Boat(x: w * 0.16, size: 26, on: 1, goal: w * 0.16)]
    case .falls:
      let levels = [h * 0.52, h * 0.385, h * 0.25]
      let edges = [w * 0.36, w * 0.68]
      seas([(0.60, 7, 300, 0.4, 0), (0, 4, 220, 0.6, 1), (0, 4, 180, 0.9, 2), (0.11, 6, 170, 0.9, 4)])
      it.waters[1].y = levels[0] + 26
      it.waters[2].y = levels[0]
      for (sheet, off) in [(1, 26.0), (2, 0.0)] {
        it.waters[sheet].steps = [
          (edges[0] + off, levels[0] - levels[1]), (edges[1] + off, levels[1] - levels[2]),
        ].map { Water.Step(at: $0.0, down: $0.1) }
      }
      it.sun = V3(w * 0.72, h * 0.66, 44)
      it.clouds = [Cloud(x: 260, y: h * 0.76, r: 22, speed: 4)]
      it.boats = [Boat(x: w * 0.12, size: 30, on: 2)]
    case .player:
      it.weather = .dawn
      seas([(0.62, 9, 330, 0.5, 0), (0.46, 10, 230, 0.7, 1), (0.31, 10, 260, 0.9, 2), (0.16, 9, 190, 1.1, 4)])
      it.sun = V3(w * 0.36, h * 0.6, 34)
    case .storm:
      it.weather = .storm
      seas([(0.46, 11, 190, 1.8, 0), (0.36, 15, 170, 2.3, 1), (0.24, 14, 150, 2.7, 2), (0.10, 12, 140, 3, 4)])
      it.clouds = [Cloud(x: 20, y: h * 0.86, r: 40, speed: 16), Cloud(x: 240, y: h * 0.9, r: 46, speed: 12)]
      it.boats = [Boat(x: w * 0.5, size: min(36, h * 0.2), on: 1)]
    case .pull:
      seas([(0.50, 6, 260, 0.6, 1), (0.34, 7, 200, 0.8, 2), (0.15, 6, 170, 1, 4)])
      it.sun = V3(w * 0.76, h * 0.7, 20)
      it.boats = [Boat(x: w * 0.5, size: 30, on: 1, goal: w * 0.5)]
    case .passing:
      it.isClear = true
      seas([(0.34, 2.4, 90, 1.6, 1), (0.2, 2.4, 70, 1.9, 4)])
      it.boats = [Boat(x: -30, size: 15, on: 0)]
      it.drift = [115]
    case .archive:
      seas([(0.46, 3, 210, 0.5, 0), (0.34, 4, 180, 0.6, 1), (0.23, 4, 160, 0.8, 2), (0.11, 4, 150, 0.9, 4)])
      it.sun = V3(w * 0.8, h * 0.72, 20)
      it.boats = [
        Boat(x: w * 0.05, size: 10, on: 0), Boat(x: w * 0.45, size: 13, on: 0),
        Boat(x: w * 0.2, size: 17, on: 1), Boat(x: w * 0.72, size: 22, on: 2),
      ]
      it.drift = [6, 6, 9, 12]
    case .saved:
      three()
      it.sun = V3(w * 0.2, h * 0.74, 20)
      it.boats = [Boat(x: w * 0.68, size: 25, on: 0)]
    case .finished:
      three()
      it.sun = V3(w * 0.3, h * 0.7, 20)
      it.boats = [Boat(x: w * 0.26, size: 14, on: 0)]
      it.drift = [3]
      it.behind = { pen, size, t, night, _ in
        lighthouse(
          pen, CGPoint(x: w * 0.8, y: size.height - h * 0.44), 0.85, t, night, 0.6 + 0.4 * sin(t * 1.4))
      }
    case .seen, .calm:
      three(0.40)
      it.sun = V3(w * 0.72, h * 0.5, 30)
      it.boats = [Boat(x: w * 0.5, size: 22, on: 0)]
    case .list:
      three()
      it.sun = V3(w * 0.18, h * 0.74, 20)
      it.boats = [Boat(x: w * 0.52, size: 24, on: 0)]
    case .here:
      three(0.40)
      it.sun = V3(w * 0.2, h * 0.74, 20)
      it.boats = [Boat(x: w * 0.46, size: 20, on: 1)]
      it.behind = { pen, size, _, night, _ in island(pen, CGPoint(x: w * 0.76, y: size.height - h * 0.42), 0.85, night, 0xF5E8B2, 0x5E5232) }
    case .sources:
      three(0.40)
      it.sun = V3(w * 0.5, h * 0.8, 18)
      it.boats = [Boat(x: w * 0.2, size: 20, on: 1)]
      it.behind = { pen, size, _, night, _ in
        for (day, dark, x) in [(0xF1C4CC, 0x663E50, 0.45), (0xD3C4EC, 0x4B3F70, 0.68), (0xC8E1BF, 0x3A5744, 0.9)] as [(UInt32, UInt32, Double)] {
          island(pen, CGPoint(x: w * x, y: size.height - h * 0.41), 0.45, night, day, dark)
        }
      }
    case .nothing:
      three(0.40)
      it.clouds = [
        Cloud(x: 20, y: h * 0.62, r: 30, speed: 7), Cloud(x: 190, y: h * 0.7, r: 36, speed: 5),
        Cloud(x: 330, y: h * 0.58, r: 26, speed: 8),
      ]
      it.boats = [Boat(x: w * 0.6, size: 22, on: 0)]
    }
    return it
  }

  static func island(
    _ pen: GraphicsContext, _ at: CGPoint, _ s: Double, _ night: Bool, _ day: UInt32, _ dark: UInt32
  ) {
    var path = Path()
    path.move(to: CGPoint(x: at.x - 66 * s, y: at.y + 16 * s))
    path.addQuadCurve(
      to: CGPoint(x: at.x + 66 * s, y: at.y + 16 * s), control: CGPoint(x: at.x, y: at.y - 44 * s))
    path.closeSubpath()
    pen.fill(path, with: .color(Color(hex: night ? dark : day)))
  }
  static func lighthouse(
    _ pen: GraphicsContext, _ at: CGPoint, _ s: Double, _ t: Double, _ night: Bool, _ lamp: Double
  ) {
    island(pen, at, s, night, 0xF5E8B2, 0x5E5232)
    func part(_ low: Double, _ high: Double, _ wide: Double, _ narrow: Double, _ colour: UInt32) {
      var path = Path()
      path.addLines([
        CGPoint(x: at.x - wide * s, y: at.y - low * s), CGPoint(x: at.x + wide * s, y: at.y - low * s),
        CGPoint(x: at.x + narrow * s, y: at.y - high * s),
        CGPoint(x: at.x - narrow * s, y: at.y - high * s),
      ])
      path.closeSubpath()
      pen.fill(path, with: .color(Color(hex: colour)))
    }
    part(-4, 20, 11, 10, 0xFBFBFD)
    part(20, 32, 10, 9.2, 0xE58C86)
    part(32, 46, 9.2, 8, 0xFBFBFD)
    part(46, 58, 6.5, 6.5, night ? 0x25243F : 0x504F6E)
    part(58, 68, 9, 1, 0xE58C86)
    guard lamp > 0.01 else { return }
    let light = CGPoint(x: at.x, y: at.y - 52 * s)
    for k in 0..<3 {
      let r = 14 + Double(k) * 16 + sin(t * 3) * 1.5
      pen.fill(
        Path(ellipseIn: CGRect(x: light.x - r, y: light.y - r, width: 2 * r, height: 2 * r)),
        with: .radialGradient(
          Gradient(colors: [Color(hex: 0xF5E8B2).opacity(0.5 * lamp), .clear]), center: light,
          startRadius: 0, endRadius: r))
    }
  }
}
