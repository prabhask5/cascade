// The sea of Cascade without its drawing: water, boat, fold and opening as functions of time, in the board's numbers.
import Foundation

nonisolated func clamp(_ x: Double, _ a: Double = 0, _ b: Double = 1) -> Double {
  min(b, max(a, x))
}
nonisolated func mix(_ a: Double, _ b: Double, _ t: Double) -> Double { a + (b - a) * t }
nonisolated func seg(_ t: Double, _ a: Double, _ b: Double) -> Double { clamp((t - a) / (b - a)) }
/// Cubic in and out.
nonisolated func eio(_ x: Double) -> Double {
  let t = clamp(x)
  return t < 0.5 ? 4 * t * t * t : 1 - pow(2 - 2 * t, 3) / 2
}
/// Cubic out.
nonisolated func eo(_ t: Double) -> Double { 1 - pow(1 - clamp(t), 3) }
nonisolated func ei(_ t: Double) -> Double { pow(clamp(t), 2.2) }
/// Out, and too far by `s`.
nonisolated func back(_ x: Double, _ s: Double = 1.7) -> Double {
  let t = clamp(x) - 1
  return 1 + (s + 1) * t * t * t + s * t * t
}

nonisolated struct V3: Sendable, Equatable {
  var x, y, z: Double
  init(_ x: Double, _ y: Double, _ z: Double) {
    self.x = x
    self.y = y
    self.z = z
  }
}

/// One sheet of water. Heights are in points from the bottom.
nonisolated struct Water: Sendable {
  /// A fall: at `at` the water goes `down` so many points, within 20.
  struct Step: Sendable { var at, down: Double }
  var steps: [Step] = []
  var y: Double, a: Double, p: Double, s: Double, glass: Bool
  init(y: Double, a: Double = 8, p: Double = 150, s: Double = 0.8, glass: Bool = false) {
    self.y = y
    self.a = a
    self.p = p
    self.s = s
    self.glass = glass
  }
}
nonisolated struct Boat: Sendable {
  var x = 0.0, y = Double.nan, size = 34.0, on = 1
  var vy = 0.0, angle = 0.0, va = 0.0, xv = 0.0, goal: Double?, held = false, stiff = 92.0,
    drag = 9.5
  var fold = 1.0, width = 0.0, height = 0.0, yaw = -0.25, flat = false, bare = false, hidden = false
  /// How near it is to the eye. Nil: on its sheet.
  var near: Double?
  init(x: Double, size: Double, on: Int = 1, goal: Double? = nil) {
    self.x = x
    self.size = size
    self.on = on
    self.goal = goal
  }
}

nonisolated struct Sea: Sendable {
  static let n = 72
  let w: Double, h: Double
  var waters: [Water], boats: [Boat], t = 3.1, tilt = (0.0, 0.0), lean = (0.0, 0.0)
  /// The great wave of the opening: where its crest is, how wide and how high.
  var swell = (at: 0.0, wide: 1.0, high: 0.0)
  /// What splashes add, row after row, 72 for each sheet.
  private var heights: [Double], speeds: [Double]

  init(w: Double, h: Double, waters: [Water], boats: [Boat] = []) {
    self.w = w
    self.h = h
    self.waters = waters
    self.boats = boats
    heights = [Double](repeating: 0, count: Self.n * waters.count)
    speeds = heights
  }
  func x(of j: Int) -> Double { -w * 0.35 + Double(j) / Double(Self.n - 1) * w * 1.7 }
  /// What the falls take off a sheet's height.
  func fallen(_ i: Int, _ x: Double) -> Double {
    var out = 0.0
    for step in waters[i].steps {
      let t = clamp((x - step.at) / 20 + 0.5)
      out -= step.down * t * t * (3 - 2 * t)
    }
    return out
  }
  private func swollen(_ x: Double) -> Double {
    guard swell.high != 0 else { return 0 }
    let d = (x - swell.at) / swell.wide
    return exp(-d * d) * swell.high
  }
  func ambient(_ i: Int, _ x: Double) -> Double {
    let q = waters[i]
    let k = x / q.p * 2 * .pi
    let side = i % 2 == 1 ? -1.0 : 1.0
    return sin(k + t * q.s * side + Double(i) * 1.7) * q.a + sin(
      k * 1.93 - t * 1.3 * q.s + Double(i)) * q.a * 0.28
  }
  func level(_ i: Int, _ x: Double) -> Double {
    let u = clamp((x + w * 0.35) / (w * 1.7)) * Double(Self.n - 1)
    let j = min(Self.n - 2, Int(u))
    return waters[i].y + ambient(i, x) + swollen(x) + fallen(i, x)
      + mix(heights[i * Self.n + j], heights[i * Self.n + j + 1], u - Double(j))
  }
  /// The height of a sheet at one of its 72 points.
  func height(_ i: Int, _ j: Int) -> Double {
    let x = x(of: j)
    return waters[i].y + ambient(i, x) + swollen(x) + fallen(i, x) + heights[i * Self.n + j]
  }
  mutating func splash(_ x: Double, _ p: Double = 9, sheet: Int? = nil, wide r: Double = 2.4) {
    let c = (x + w * 0.35) / (w * 1.7) * Double(Self.n - 1)
    for k in waters.indices where sheet == nil || sheet == k {
      for j in 0..<Self.n {
        let d = (Double(j) - c) / r
        speeds[k * Self.n + j] -= p * 18 * exp(-d * d)
      }
    }
  }
  mutating func step(_ seconds: Double) {
    let dt = min(seconds, 0.05)
    t += dt
    tilt.0 += (lean.0 - tilt.0) * min(1, dt * 7)
    tilt.1 += (lean.1 - tilt.1) * min(1, dt * 7)
    let n = max(1, Int((dt / 0.009).rounded(.up)))
    let h = dt / Double(n)
    let last = Self.n - 1
    let (sheets, lean) = (waters.count, tilt.0)
    heights.withUnsafeMutableBufferPointer { heights in
      speeds.withUnsafeMutableBufferPointer { speeds in
        for _ in 0..<n {
          for i in 0..<sheets {
            let row = i * Self.n
            for j in 0...last {
              let l = heights[row + max(0, j - 1)]
              let r = heights[row + min(last, j + 1)]
              let now = heights[row + j]
              let goal = lean * (Double(j) / Double(last) - 0.5) * -46 * (0.5 + Double(i) * 0.18)
              speeds[row + j] +=
                ((l + r - 2 * now) * 620 - (now - goal) * 26 - speeds[row + j] * 2.1) * h
            }
            for j in 0...last { heights[row + j] += speeds[row + j] * h }
          }
        }
      }
    }
    for q in boats.indices where !boats[q].held {
      var b = boats[q]
      let m = dt / 2
      for _ in 0..<2 {
        if let goal = b.goal {
          b.xv += ((goal - b.x) * 9 - b.xv * 5.2) * m
          b.x += b.xv * m
        }
        let reach = b.size * 0.6
        let yl = level(b.on, b.x - reach)
        let yr = level(b.on, b.x + reach)
        let yt = (yl + yr + level(b.on, b.x)) / 3 + b.size * 0.24
        let at = atan2(yr - yl, 2 * reach) * 0.95 + clamp(b.xv * 0.0012, -0.18, 0.18)
        if b.y.isNaN {
          b.y = yt
          b.angle = at
          b.vy = 0
          b.va = 0
        }
        b.vy += ((yt - b.y) * b.stiff - b.vy * b.drag) * m
        b.y += b.vy * m
        b.va += ((at - b.angle) * 64 - b.va * 6.4) * m
        b.angle += b.va * m
      }
      boats[q] = b
    }
  }
}

// MARK: One sheet of paper: fold 0 is a flat card, 1 a boat
nonisolated enum PaperFold {
  struct Corner: Sendable { var at: V3, across: Double, along: Double, printed: Bool, sail: Bool }
  private typealias K = (String, Double, Double)
  private static let half: [[K]] = [
    [("T", 0, 0), ("TL", -1, 0), ("M", 0, 0.9)], [("T", 0, 0), ("M", 0, 0.9), ("TR", 1, 0)],
    [("A", -1, 0), ("K1", -1, 1), ("F", 0, 0.9)], [("K1", -1, 1), ("K2", 1, 1), ("F", 0, 0.9)],
    [("K2", 1, 1), ("B", 1, 0), ("F", 0, 0.9)],
  ]
  private static let hat: [String: (Double, Double)] = [
    "T": (0, 0.66), "TL": (-0.44, 0.1), "TR": (0.44, 0.1), "M": (0, -0.06), "A": (-0.92, 0.02),
    "B": (0.92, 0.02), "K1": (-0.7, -0.44), "K2": (0.7, -0.44), "F": (0, -0.06),
  ]
  private static let ship: [String: V3] = [
    "T": V3(0, 0.86, 0), "TL": V3(-0.5, 0.02, 0.02), "TR": V3(0.5, 0.02, 0.02),
    "M": V3(0, -0.03, 0.2), "A": V3(-1, 0.14, 0), "B": V3(1, 0.14, 0), "K1": V3(-0.58, -0.5, 0.05),
    "K2": V3(0.58, -0.5, 0.05), "F": V3(0, -0.03, 0.3),
  ]

  /// One corner of one half: across and from the fold on the card, then in the hat and in the boat.
  private struct Point: Sendable {
    let across, along: Double, hat: (Double, Double), ship: V3, isTop, isSail: Bool
  }
  private static let points: [Point] = half.enumerated().flatMap { i, triangle in
    triangle.compactMap { k, across, along in
      guard let q = hat[k], let b = ship[k] else { return nil }
      return Point(
        across: across, along: along, hat: q, ship: b, isTop: k.hasPrefix("T"), isSail: i < 2)
    }
  }

  /// 30 corners, ten triangles. `s` is half the boat's length; `w`, `h` the card's size.
  static func corners(
    fold f: Double, s: Double, w: Double, h: Double, turn: Double, pitch: Double, yaw: Double
  ) -> [Corner] {
    var out: [Corner] = []
    out.reserveCapacity(30)
    corners(into: &out, fold: f, s: s, w: w, h: h, turn: turn, pitch: pitch, yaw: yaw)
    return out
  }
  /// The same into a room that is there already: nothing is allocated.
  static func corners(
    into out: inout [Corner], fold f: Double, s: Double, w: Double, h: Double, turn: Double,
    pitch: Double, yaw: Double
  ) {
    let down = eio(seg(f, 0, 0.34))
    let crease = eio(seg(f, 0.28, 0.58))
    let open = back(seg(f, 0.55, 1), 1.1)
    let (ct, st, cp, sp) = (cos(turn), sin(turn), cos(pitch), sin(pitch))
    let (cy, sy) = (cos(yaw), sin(yaw))
    func to(_ v: Double, _ q: Double, _ g: Double) -> Double { mix(mix(v, q, crease), g, open) }
    out.removeAll(keepingCapacity: true)
    for front in 0..<2 {
      let side = front == 0 ? -1.0 : 1.0
      let a = front == 1 ? Double.pi * down : 0
      let (ca, sa) = (cos(a), sin(a))
      for point in points {
        let y0 = point.along * h / 2
        let flat =
          front == 1
          ? V3(point.across * w / 2, y0 * ca, y0 * sa + down * 1.2)
          : V3(point.across * w / 2, -y0, -0.6)
        var x = to(flat.x, point.hat.0 * s, point.ship.x * s)
        var y = to(flat.y, point.hat.1 * s, point.ship.y * s)
        var z = to(flat.z, side * (point.isTop ? 1.4 : 2.4), point.ship.z * side * s)
        (x, z) = (x * cy + z * sy, -x * sy + z * cy)
        (y, z) = (y * cp - z * sp, y * sp + z * cp)
        out.append(
          Corner(
            at: V3(x * ct - y * st, x * st + y * ct, z), across: (point.across + 1) / 2,
            along: front == 1 ? 0.5 - point.along * 0.5 : 0.5 + point.along * 0.5,
            printed: front == 0 || down < 0.5, sail: point.isSail))
      }
    }
  }
  /// How far the card's colour has become the boat's.
  static func colour(_ f: Double) -> Double { eio(seg(f, 0.5, 0.92)) }
}

// MARK: Done with it: 1.5 s, `t` from 0 to 1, forwards or backwards
nonisolated enum FoldAway {
  static let length = 1.5
  struct Card: Sendable {
    var x, y, w, h: Double
    init(x: Double, y: Double, w: Double, h: Double) {
      self.x = x
      self.y = y
      self.w = w
      self.h = h
    }
  }
  /// Places the boat. Answers the seconds since it landed, or nil.
  static func place(
    _ b: inout Boat, at t: Double, card o: Card, screen: (w: Double, h: Double), waterTop: Double
  ) -> Double? {
    b.fold = seg(t, 0.05, 0.46)
    b.width = o.w
    b.height = o.h
    b.size = mix(o.w * 0.30, 40, eio(seg(t, 0.2, 0.5)))
    let lift = sin(.pi * seg(t, 0, 0.3)) * 10
    let cx = o.x + o.w / 2
    let cy = screen.h - (o.y + o.h / 2)
    let drop = seg(t, 0.44, 0.62)
    let wl = screen.h - waterTop + 9
    let hop = cx + sin(drop * 1.57) * 14
    var y = mix(cy + lift, cy + 34, eo(seg(t, 0.3, 0.44)))
    if drop > 0 { y = mix(cy + 34, wl, drop * drop) }
    let sail = ei(seg(t, 0.64, 1))
    let since = seg(t, 0.62, 1) * length * 0.38
    let landed = t > 0.62
    b.x = (drop > 0 ? hop : cx) + sail * (screen.w + 90 - hop)
    b.y = y + (landed ? -11 * exp(-since * 7) * cos(since * 19) + sin(since * 7) * 1.6 : 0)
    b.held = true
    b.flat = t < 0.42
    b.bare = t > 0.6
    b.yaw = mix(0, -0.3, seg(t, 0.3, 0.5))
    b.on = 0
    b.angle =
      sin(seg(t, 0.3, 0.62) * .pi) * -0.16
      + (landed ? 0.12 * exp(-since * 5) * sin(since * 16) - 0.09 * min(1, sail * 3) : 0)
    return landed ? since : nil
  }
}

// MARK: The opening: 2.6 s
nonisolated struct OpeningFilm: Sendable {
  static let length = 2600.0
  /// Where the boat comes down: x, y from the bottom, half its length.
  var land: V3
  init(land: V3) { self.land = land }
  /// How near the boat is on the third of the five sheets.
  private static let place = -29.0
  /// From here on the page is seen behind the water.
  static let over = 1405.0
  /// The boat leaves the water.
  static let leaps = 1990.0
  private var from: (V3, Double)?
  /// How fast it fell with the water when it leapt, in pt a millisecond.
  private var fell = 0.0
  private var was: (y: Double, ms: Double)?
  /// Sets everything that follows from the time. Afterwards `sea.step`, then draw. Answers sun height and zoom.
  mutating func set(_ sea: inout Sea, at ms: Double) -> (sun: Double?, zoom: Double) {
    let w = sea.w
    let h = sea.h
    let hole = ms >= Self.over
    let base = [0.56, 0.475, 0.385, 0.27, 0.13]
    let swell = sin(.pi * seg(ms, 880, 1900))
    for i in sea.waters.indices {
      let k = Double(4 - i)
      let d = Double(i)
      let rise = back(seg(ms, 60 + d * 75, 620 + d * 75), 1.2)
      let up = ei(seg(ms, 880 + k * 24, 1400 - d * 4))
      let drain = eio(seg(ms, 1405 + k * 62, 2200 + k * 40))
      // (the far ones stand lower, or they would look over the foot of the screen)
      let under = -70 - max(0, 2 - d) * 36
      sea.waters[i].y = mix(
        mix(mix(under + 10, h * base[i], rise), h * (1.12 - d * 0.01), up), under,
        hole ? drain : 0)
      sea.waters[i].a = (12 - d * 0.6) * (1 + 1.2 * swell)
    }
    let c = mix(-0.5, 1.3, seg(ms, 760, 1400)) * w
    sea.swell = (c, w * 0.38, hole ? 0 : h * 0.12 * swell)
    let x = mix(-120, w * 0.44, eo(seg(ms, 260, 1080))) + eio(seg(ms, 1200, 1900)) * w * 0.1
    let lp = seg(ms, Self.leaps, 2440)
    var b = sea.boats[0]
    if lp <= 0 {
      from = nil
      b.held = false
      b.bare = false
      b.near = nil
      b.on = 2
      b.xv = (x - b.x) * 22
      b.x = x
      b.size = mix(62, 72, eio(seg(ms, 900, 1400)))
      if let was, ms > was.ms { fell = (b.y - was.y) / (ms - was.ms) }
      was = b.y.isNaN ? nil : (b.y, ms)
    } else {
      b.held = true
      b.bare = true
      b.on = 4
      let s = from ?? (V3(b.x, b.y, b.size), b.angle)
      from = s
      let e = eio(lp)
      // (from its sheet out to the glass of the screen: there a point is a point)
      b.near = mix(Self.place, 0, e)
      b.x = mix(s.0.x, land.x, e)
      // (it falls with the water until then: that is caught within 80 ms, and not from one frame to the next)
      let caught = fell * 32 * (1 - exp(-(ms - (was?.ms ?? 1990)) / 32)) * (1 - e)
      b.y = mix(s.0.y, land.y, e) + sin(.pi * lp) * h * 0.16 + caught
      b.size = mix(s.0.z, land.z, e)
      b.angle = mix(s.1, 0, e) + sin(lp * .pi * 2) * 0.5
    }
    b.hidden = ms >= 2470
    sea.boats[0] = b
    return (
      hole ? nil : mix(h * 0.2, h * 0.65, back(seg(ms, 30, 760), 1.2)),
      // (it runs out while the water does: cut off, the bubbles jumped)
      1 + 0.14 * eio(seg(ms, 800, 1400)) * (1 - eio(seg(ms, Self.over, Self.leaps)))
    )
  }
}
