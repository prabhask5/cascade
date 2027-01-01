import SwiftUI

/// A card that is done with: it folds in half, becomes a boat and sails off, in 1.5 seconds. Backwards it is Undo,
/// which takes the card up where it is, also half way.
/// It lies over the whole screen and is taken away when it has ended.
struct FoldView: View {
  let picture: UIImage?
  let colour: Color
  let from: CGRect
  let backwards: Bool
  /// From the top of the screen to the water it lands on.
  let waterTop: CGFloat
  let done: @MainActor () -> Void
  @State private var began = Date()
  @State private var start = FoldView.air ?? 1
  @State private var hasLanded = false
  /// How far the card that is in the air has come. Nil: none is.
  private static var air: Double?
  @Environment(\.colorScheme) private var scheme

  private var length: Double { backwards ? FoldAway.length / 1.75 : FoldAway.length }

  var body: some View {
    TimelineView(.animation) { clock in
      let gone = clock.date.timeIntervalSince(began) / length
      // (1 when it has ended, whichever way it goes)
      let time = backwards ? gone + 1 - start : gone
      Canvas { pen, size in
        let at = min(1, max(0, time))
        Self.air = at < 1 ? (backwards ? 1 - at : at) : nil
        draw(pen, size, at: backwards ? 1 - at : at)
      }
      .onChange(of: time >= 0.62) { _, landed in
        guard landed, !backwards, !hasLanded else { return }
        hasLanded = true
        Haptics.shared.play(.thud)
        Sounds.shared.play(.plop)
      }
      .onChange(of: time >= 1) { _, over in if over { done() } }
    }
    .onDisappear { if began.timeIntervalSinceNow < -length { Self.air = nil } }
    .allowsHitTesting(false)
    .accessibilityHidden(true)
    .ignoresSafeArea()
  }

  func draw(_ pen: GraphicsContext, _ size: CGSize, at t: Double) {
    var boat = Boat(x: 0, size: 40)
    let landed = FoldAway.place(
      &boat, at: t, card: .init(x: from.minX, y: from.minY, w: from.width, h: from.height),
      screen: (size.width, size.height), waterTop: size.height - waterTop)
    let corners = PaperFold.corners(
      fold: boat.fold, s: boat.size, w: boat.width, h: boat.height, turn: boat.angle,
      pitch: boat.flat ? 0 : 0.16 * seg(t, 0.3, 0.5), yaw: boat.yaw)
    let night = scheme == .dark
    let toBoat = PaperFold.colour(boat.fold)
    let sail = Color(hex: night ? 0xFBFBFD : 0xD3C4EC)
    let hull = Color(hex: 0xF1B4C0)
    let light = normal(-0.55, 0.62, 0.75)
    var triangles: [(z: Double, draw: (GraphicsContext) -> Void)] = []
    for first in stride(from: 0, to: corners.count, by: 3) {
      let all = Array(corners[first..<first + 3])
      let at = all.map { CGPoint(x: boat.x + $0.at.x, y: size.height - boat.y - $0.at.y) }
      let (a, b, c) = (all[0].at, all[1].at, all[2].at)
      let n = normal(
        (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y),
        (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z),
        (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
      let shine = abs(n.x * light.x + n.y * light.y + n.z * light.z)
      let bright = mix(night ? 0.74 : 0.78, 1.03, pow(seg(shine, 0.42, 0.97), 1))
      var path = Path()
      path.addLines(at)
      path.closeSubpath()
      let printed = all[0].printed
      let isSail = all[0].sail
      triangles.append(
        (
          (a.z + b.z + c.z) / 3,
          { pen in
            pen.fill(path, with: .color(colour))
            if printed, let picture {
              var inside = pen
              inside.clip(to: path)
              // (the picture is turned with the sheet: three corners say how)
              inside.concatenate(Self.place(all, at))
              inside.opacity = isSail ? 1 : 1 - toBoat
              let high = min(
                1,
                picture.size.height / max(1, picture.size.width) * boat.width / max(1, boat.height))
              inside.draw(
                Image(uiImage: picture).resizable(), in: CGRect(x: 0, y: 0, width: 1, height: high))
            }
            pen.fill(
              path,
              with: .color((isSail ? sail : hull).opacity(toBoat * (isSail && printed ? 0.45 : 1))))
            pen.fill(
              path,
              with: .color(
                bright < 1 ? .black.opacity((1 - bright) * 0.9) : .white.opacity((bright - 1) * 2)))
            pen.stroke(path, with: .color(.white.opacity(0.18)), lineWidth: 0.6)
          }
        ))
    }
    var shade = pen
    shade.addFilter(.shadow(color: .black.opacity(0.22), radius: 7, y: 6))
    shade.drawLayer { layer in
      for triangle in triangles.sorted(by: { $0.z < $1.z }) { triangle.draw(layer) }
    }
    if let landed {
      for k in 0..<9 {
        let x = boat.x + (Double(k) - 4) / 4 * 100 * landed
        let y = (150 + 46 * Double(k % 3)) * landed - 620 * landed * landed
        guard y > -4, landed < 0.9 else { continue }
        pen.fill(
          Path(ellipseIn: CGRect(x: x - 2.5, y: waterTop - 9 - y, width: 5, height: 5)),
          with: .color(Tone.peri))
      }
    }
  }
  private func normal(_ x: Double, _ y: Double, _ z: Double) -> V3 {
    let long = max(0.0001, (x * x + y * y + z * z).squareRoot())
    return V3(x / long, y / long, z / long)
  }
  /// From the sheet (0 to 1 across and along) to where three of its corners are.
  private static func place(_ c: [PaperFold.Corner], _ p: [CGPoint]) -> CGAffineTransform {
    let (u1, v1) = (c[1].across - c[0].across, c[1].along - c[0].along)
    let (u2, v2) = (c[2].across - c[0].across, c[2].along - c[0].along)
    let det = u1 * v2 - u2 * v1
    guard abs(det) > 0.0001 else { return .identity }
    let (x1, y1) = (p[1].x - p[0].x, p[1].y - p[0].y)
    let (x2, y2) = (p[2].x - p[0].x, p[2].y - p[0].y)
    let a = (x1 * v2 - x2 * v1) / det
    let b = (y1 * v2 - y2 * v1) / det
    let cc = (x2 * u1 - x1 * u2) / det
    let d = (y2 * u1 - y1 * u2) / det
    return CGAffineTransform(
      a: a, b: b, c: cc, d: d, tx: p[0].x - a * c[0].across - cc * c[0].along,
      ty: p[0].y - b * c[0].across - d * c[0].along)
  }
}
