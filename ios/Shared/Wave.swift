import SwiftUI

/// A band of water whose upper edge is a wave.
nonisolated struct WaveShape: Shape {
  var length: CGFloat
  var height: CGFloat
  var moved: CGFloat = 0
  func path(in box: CGRect) -> Path {
    var path = Path()
    path.move(to: CGPoint(x: box.minX, y: box.maxY))
    for x in stride(from: box.minX, through: box.maxX + 3, by: 3) {
      let y = box.minY + height / 2 + sin((x + moved) / length * 2 * .pi) * height / 2
      path.addLine(to: CGPoint(x: min(x, box.maxX), y: y))
    }
    path.addLine(to: CGPoint(x: box.maxX, y: box.maxY))
    path.closeSubpath()
    return path
  }
}
