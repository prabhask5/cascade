import SwiftUI

/// The river: its parts in their colours, a line of what was heard or read, and the boat where one is.
nonisolated struct River {
  /// Minutes of each part. One for something that has none.
  var parts: [Double] = [1]
  /// 0 to 1.
  var place = 0.0
  /// Radians: the river runs by it.
  var phase = 0.0
  var swing: CGFloat = 8
  var line: CGFloat = 11
  var heard: CGFloat = 3.5
  var boat: CGFloat = 13
  var inset: CGFloat = 12
  var colours = Tone.parts
  var ink = Tone.ink
  /// The boat of the opening has not come down on it yet.
  var isBare = false

  /// Where a place on the river is, in a room of this size.
  func point(_ at: Double, in size: CGSize) -> CGPoint {
    let wave = sin(at * .pi * 4.3 + 0.4 + phase) * Double(swing) * (1 - 0.2 * at)
    let small = sin(at * .pi * 9.1 - phase * 1.7) * Double(swing) * 0.12
    return CGPoint(
      x: inset + at * (size.width - 2 * inset), y: size.height / 2 + CGFloat(wave + small))
  }
  /// The place under a finger.
  func place(under x: CGFloat, in size: CGSize) -> Double {
    Double(min(1, max(0, (x - inset) / max(1, size.width - 2 * inset))))
  }

  private func run(_ from: Double, _ to: Double, in size: CGSize) -> Path {
    var path = Path()
    let steps = max(4, Int(((to - from) * 90).rounded(.up)))
    for step in 0...steps {
      let at = point(from + (to - from) * Double(step) / Double(steps), in: size)
      if step == 0 { path.move(to: at) } else { path.addLine(to: at) }
    }
    return path
  }

  func draw(in pen: GraphicsContext, _ size: CGSize) {
    let round = StrokeStyle(lineWidth: line, lineCap: .round, lineJoin: .round)
    let all = max(0.001, parts.reduce(0, +))
    let gap = parts.count > 1 ? 0.31 * Double(line / size.width) : 0
    var at = 0.0
    for (index, part) in parts.enumerated() {
      let from = at / all + gap
      at += part
      let bed = run(from, max(from + 0.001, at / all - gap), in: size)
      var under = pen
      under.translateBy(x: 0, y: 1.6)
      under.stroke(bed, with: .color(.black.opacity(0.14)), style: round)
      pen.stroke(bed, with: .color(colours[index % colours.count]), style: round)
      var light = pen
      light.translateBy(x: 0, y: -line * 0.36)
      light.stroke(bed, with: .color(.white.opacity(0.35)), lineWidth: 1)
    }
    if place > 0.003 {
      pen.stroke(
        run(0.004, max(0.005, place), in: size), with: .color(ink),
        style: .init(lineWidth: heard, lineCap: .round, lineJoin: .round))
    }
    guard !isBare else { return }
    let (before, after) = (point(place - 0.012, in: size), point(place + 0.012, in: size))
    let lean = atan2(after.y - before.y, after.x - before.x) * 0.8
    Self.boat(
      in: pen, at: mark(in: size), half: boat, lean: Double(lean))
  }
  /// The middle of the boat.
  func mark(in size: CGSize) -> CGPoint {
    let here = point(place, in: size)
    return CGPoint(x: here.x, y: here.y - boat * 0.36 - heard * 0.3)
  }

  /// The paper boat, flat: sail of two sheets, hull of two.
  static func boat(in pen: GraphicsContext, at: CGPoint, half: CGFloat, lean: Double) {
    var pen = pen
    pen.translateBy(x: at.x, y: at.y)
    pen.rotate(by: .radians(lean))
    func sheet(_ points: [(CGFloat, CGFloat)], _ colour: Color) {
      var path = Path()
      path.addLines(points.map { CGPoint(x: $0.0 * half, y: -$0.1 * half) })
      path.closeSubpath()
      pen.fill(path, with: .color(colour))
    }
    sheet([(0, 0.86), (0.5, 0.02), (-0.5, 0.02)], Tone.sailShade)
    sheet([(0, 0.86), (0, 0.02), (-0.5, 0.02)], Tone.sail)
    sheet([(-1, 0.14), (0, -0.02), (0, -0.5), (-0.52, -0.5)], Color(hex: 0xF1B4C0))
    sheet([(1, 0.14), (0, -0.02), (0, -0.5), (0.52, -0.5)], Color(hex: 0xD98496))
  }
}

nonisolated extension Tone {
  static let sail = pair(0xD3C4EC, 0xFBFBFD)
  static let sailShade = pair(0xA78FD6, 0xD3C4EC)
}

/// A river that stands still: on a card, in the foot of a story, in a widget.
struct StillRiver: View {
  let river: River
  init(_ river: River) { self.river = river }
  /// A small one of one thing, as on Carry on.
  init(
    place: Double, boat: CGFloat = 13, line: CGFloat = 8, colour: Color = Tone.sea.opacity(0.55),
    isBare: Bool = false
  ) {
    river = River(
      place: place, swing: line * 0.9, line: line, heard: line * 0.34, boat: boat,
      inset: boat + 1, colours: [colour], isBare: isBare)
  }
  var body: some View {
    // (a widget may be drawn beside the main thread)
    let river = self.river
    Canvas { @Sendable pen, size in river.draw(in: pen, size) }.accessibilityHidden(true)
  }
}
