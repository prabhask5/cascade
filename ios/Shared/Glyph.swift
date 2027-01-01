import SwiftUI

/// The signs of the board, on a grid of 24 by 24.
nonisolated enum Sign: String, CaseIterable, Sendable {
  case gear, check, back, down, bookmark, search, ear, download, moon, plus, minus, cards, cross
  case undo, list, next, copy, pin, face, bin, dots, share, play, pause

  private var lines: String {
    switch self {
    case .gear:
      "M4 7h9M17 7h3M4 17h3M11 17h9M13 7A2 2 0 1 1 17 7A2 2 0 1 1 13 7ZM7 17A2 2 0 "
        + "1 1 11 17A2 2 0 1 1 7 17Z"
    case .check:
      "M5 12.5l4.5 4.5L19 7.5"
    case .back:
      "M15 5l-7 7 7 7"
    case .down:
      "M5 9l7 7 7-7"
    case .bookmark:
      "M7 4h10v16l-5-4-5 4z"
    case .search:
      "M4.5 11A6.5 6.5 0 1 1 17.5 11A6.5 6.5 0 1 1 4.5 11ZM16 16l4.5 4.5"
    case .ear:
      "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1"
        + "-1z"
    case .download:
      "M12 4v11M7 11l5 5 5-5M5 20h14"
    case .moon:
      "M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.500z"
    case .plus:
      "M12 5v14M5 12h14"
    case .minus:
      "M5 12h14"
    case .cards:
      "M6 4H9A2 2 0 0 1 11 6V11A2 2 0 0 1 9 13H6A2 2 0 0 1 4 11V6A2 2 0 0 1 6 4ZM15"
        + " 4H18A2 2 0 0 1 20 6V8A2 2 0 0 1 18 10H15A2 2 0 0 1 13 8V6A2 2 0 0 1 15 4ZM6"
        + " 15H9A2 2 0 0 1 11 17V18A2 2 0 0 1 9 20H6A2 2 0 0 1 4 18V17A2 2 0 0 1 6 15ZM"
        + "15 12H18A2 2 0 0 1 20 14V18A2 2 0 0 1 18 20H15A2 2 0 0 1 13 18V14A2 2 0 0 1 "
        + "15 12Z"
    case .cross:
      "M6 6l12 12M18 6L6 18"
    case .undo:
      "M8 5L4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11H9"
    case .list:
      "M4 6h16M4 12h16M4 18h10"
    case .next:
      "M9 5l7 7-7 7"
    case .copy:
      "M10.5 8H17.5A2.5 2.5 0 0 1 20 10.5V17.5A2.5 2.5 0 0 1 17.5 20H10.5A2.5 2.5 0"
        + " 0 1 8 17.5V10.5A2.5 2.5 0 0 1 10.5 8ZM16 5.500A2 2 0 0 0 14 4H6a2 2 0 0 0-2"
        + " 2v8a2 2 0 0 0 1.500 2"
    case .pin:
      "M9 4h6l-1 6 3 3H7l3-3zM12 13v7"
    case .face:
      "M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H"
        + "6a2 2 0 0 1-2-2v-2M9 9.500v1M15 9.500v1M12 9.500v3.500h-1M9 15.500c1.800 1.4"
        + "00 4.200 1.400 6 0"
    case .bin:
      "M5 7h14M10 7V4.500h4V7M7 7l1 12.500h8L17 7M10.500 10.500V16M13.500 10.500V16"
    case .dots:
      "M5.500 12h.01M12 12h.01M18.500 12h.01"
    case .share:
      "M12 15V4M8 7.500L12 4l4 3.500M7 11H6v9h12v-9h-1"
    case .play:
      "M8 5.6c0-1 1-1.6 1.9-1.1l10 6.3c.8.5.8 1.7 0 2.2l-10 6.4C9 19.9 8 19.3 8 18."
        + "3z"
    case .pause:
      "M7.6 4.5H8.6A1.6 1.6 0 0 1 10.2 6.1V17.9A1.6 1.6 0 0 1 8.6 19.5H7.6A1.6 1.6 "
        + "0 0 1 6 17.9V6.1A1.6 1.6 0 0 1 7.6 4.5ZM15.4 4.5H16.4A1.6 1.6 0 0 1 18 6.1V1"
        + "7.9A1.6 1.6 0 0 1 16.4 19.5H15.4A1.6 1.6 0 0 1 13.8 17.9V6.1A1.6 1.6 0 0 1 1"
        + "5.4 4.5Z"
    }
  }
  static let paths: [Sign: Path] = Dictionary(
    uniqueKeysWithValues: allCases.map { ($0, Path(svg: $0.lines)) })
  fileprivate var isSolid: Bool { self == .play || self == .pause }
}

/// A sign in a line of its own words: round ends, 1.8 wide. It grows with the text, to 44 at most.
struct Glyph: View {
  let sign: Sign
  let weight: CGFloat
  let filled: Bool
  @ScaledMetric(relativeTo: .body) private var side: CGFloat

  init(_ sign: Sign, _ size: CGFloat = 22, weight: CGFloat = 1.8, filled: Bool = false) {
    self.sign = sign
    self.weight = weight
    self.filled = filled
    _side = ScaledMetric(wrappedValue: size, relativeTo: .body)
  }
  var body: some View {
    ZStack {
      if filled { GlyphShape(sign: sign, weight: weight, filled: true) }
      if !sign.isSolid { GlyphShape(sign: sign, weight: weight) }
      if sign.isSolid, !filled { GlyphShape(sign: sign, weight: weight, filled: true) }
    }
    .frame(width: min(side, 44), height: min(side, 44))
    .accessibilityHidden(true)
  }
}

nonisolated struct GlyphShape: Shape {
  let sign: Sign
  var weight: CGFloat = 1.8
  var filled = false
  func path(in rect: CGRect) -> Path {
    let scale = min(rect.width, rect.height) / 24
    let path = (Sign.paths[sign] ?? Path()).applying(
      CGAffineTransform(translationX: rect.minX, y: rect.minY).scaledBy(x: scale, y: scale))
    if filled { return path }
    return path.strokedPath(
      StrokeStyle(
        lineWidth: (sign == .dots ? 3.2 : weight) * scale, lineCap: .round, lineJoin: .round))
  }
}

nonisolated extension Path {
  /// The lines of an SVG path: what the signs use of it (M L H V C S Q A Z, both cases).
  init(svg text: String) {
    self.init()
    var read = PathWords(text)
    var at = CGPoint.zero
    var start = CGPoint.zero
    var bend: CGPoint?
    var word: Character = "M"
    while let next = read.word(after: word) {
      word = next
      let own = word.isLowercase
      let from = own ? at : .zero
      func point() -> CGPoint {
        let x = read.number()
        return CGPoint(x: from.x + x, y: from.y + read.number())
      }
      var nextBend: CGPoint?
      switch word.lowercased() {
      case "m":
        at = point()
        start = at
        move(to: at)
        word = own ? "l" : "L"
      case "l":
        at = point()
        addLine(to: at)
      case "h":
        at.x = from.x + read.number()
        addLine(to: at)
      case "v":
        at.y = from.y + read.number()
        addLine(to: at)
      case "c", "s":
        let first =
          word.lowercased() == "c"
          ? point() : CGPoint(x: 2 * at.x - (bend ?? at).x, y: 2 * at.y - (bend ?? at).y)
        let second = point()
        at = point()
        addCurve(to: at, control1: first, control2: second)
        nextBend = second
      case "q":
        let first = point()
        at = point()
        addQuadCurve(to: at, control: first)
      case "a":
        let radii = CGSize(width: read.number(), height: read.number())
        let turn = read.number()
        let large = read.flag()
        let sweep = read.flag()
        let to = point()
        arc(from: at, to: to, radii: radii, turn: turn * .pi / 180, large: large, sweep: sweep)
        at = to
      default:
        closeSubpath()
        at = start
      }
      bend = nextBend
    }
  }

  private mutating func arc(
    from: CGPoint, to: CGPoint, radii: CGSize, turn: CGFloat, large: Bool, sweep: Bool
  ) {
    guard from != to, radii.width > 0, radii.height > 0 else { return addLine(to: to) }
    let (c, s) = (cos(turn), sin(turn))
    let half = CGPoint(x: (from.x - to.x) / 2, y: (from.y - to.y) / 2)
    let p = CGPoint(x: c * half.x + s * half.y, y: -s * half.x + c * half.y)
    let grow = max(
      1,
      (p.x * p.x / (radii.width * radii.width) + p.y * p.y / (radii.height * radii.height))
        .squareRoot())
    let (rx, ry) = (radii.width * grow, radii.height * grow)
    let under = rx * rx * p.y * p.y + ry * ry * p.x * p.x
    let root = max(0, (rx * rx * ry * ry - under) / under).squareRoot() * (large == sweep ? -1 : 1)
    let m = CGPoint(x: root * rx * p.y / ry, y: -root * ry * p.x / rx)
    let middle = CGPoint(
      x: c * m.x - s * m.y + (from.x + to.x) / 2, y: s * m.x + c * m.y + (from.y + to.y) / 2)
    let begin = atan2((p.y - m.y) / ry, (p.x - m.x) / rx)
    var span = atan2((-p.y - m.y) / ry, (-p.x - m.x) / rx) - begin
    if sweep, span <= 0 { span += 2 * .pi }
    if !sweep, span >= 0 { span -= 2 * .pi }
    let parts = max(1, Int((abs(span) / (.pi / 2)).rounded(.up)))
    let step = span / CGFloat(parts)
    let pull = 4 / 3 * tan(step / 4)
    func on(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
      CGPoint(x: middle.x + c * rx * x - s * ry * y, y: middle.y + s * rx * x + c * ry * y)
    }
    for part in 0..<parts {
      let a = begin + step * CGFloat(part)
      let b = a + step
      addCurve(
        to: on(cos(b), sin(b)),
        control1: on(cos(a) - pull * sin(a), sin(a) + pull * cos(a)),
        control2: on(cos(b) + pull * sin(b), sin(b) - pull * cos(b)))
    }
  }
}

nonisolated private struct PathWords {
  private let all: [UInt8]
  private var at = 0

  init(_ text: String) { all = Array(text.utf8) }

  private mutating func skip() {
    while at < all.count, all[at] == 0x20 || all[at] == 0x2C || all[at] == 0x0A { at += 1 }
  }

  /// The next command, or the same once more when numbers follow it.
  mutating func word(after last: Character) -> Character? {
    skip()
    guard at < all.count else { return nil }
    let sign = Character(UnicodeScalar(all[at]))
    guard sign.isLetter else { return last.lowercased() == "z" ? nil : last }
    at += 1
    return sign
  }

  mutating func flag() -> Bool {
    skip()
    guard at < all.count else { return false }
    at += 1
    return all[at - 1] == 0x31
  }

  mutating func number() -> CGFloat {
    skip()
    let from = at
    var dot = false
    while at < all.count {
      let sign = all[at]
      if sign == 0x2D, at > from { break }
      if sign == 0x2E {
        if dot { break }
        dot = true
      } else if sign != 0x2D, !(0x30...0x39).contains(sign) {
        break
      }
      at += 1
    }
    guard at > from else {
      at += 1
      return 0
    }
    return CGFloat(Double(String(decoding: all[from..<at], as: UTF8.self)) ?? 0)
  }
}
