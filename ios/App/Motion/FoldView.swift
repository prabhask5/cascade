import SwiftUI

/// A card that is done with: it folds in half, becomes a boat and sails off, in 1.5 seconds. Backwards it is Undo,
/// which takes the card up where it is, also half way. Its sheet is the card itself, with its words.
/// It lies over the whole screen and is taken away when it has ended.
struct FoldView: View {
  let flight: Flight
  /// From the top of the screen to the water it lands on.
  let waterTop: CGFloat
  let landed: @MainActor () -> Void
  let done: @MainActor () -> Void
  @Environment(\.colorScheme) private var scheme

  var body: some View {
    TimelineView(.animation) { clock in
      let now = clock.date
      let time = flight.time.at(now)
      Canvas { pen, size in draw(pen, size, at: time, flight.box(now)) }
        .onChange(of: time >= 0.62) { _, there in
          guard there, !flight.time.isBack, !flight.hasLanded else { return }
          flight.hasLanded = true
          Haptics.shared.play(.thud)
          Sounds.shared.play(.plop)
          landed()
        }
        .onChange(of: flight.time.isOver(now), initial: true) { _, over in if over { done() } }
    }
    .allowsHitTesting(false)
    .accessibilityHidden(true)
    .ignoresSafeArea()
  }

  func draw(_ pen: GraphicsContext, _ size: CGSize, at t: Double, _ from: CGRect) {
    var boat = Boat(x: 0, size: 40)
    let landed = FoldAway.place(
      &boat, at: t, card: .init(x: from.minX, y: from.minY, w: from.width, h: from.height),
      screen: (size.width, size.height), waterTop: waterTop)
    PaperFold.corners(
      into: &flight.room, fold: boat.fold, s: boat.size, w: boat.width, h: boat.height,
      turn: boat.angle, pitch: boat.flat ? 0 : 0.16 * seg(t, 0.3, 0.5), yaw: boat.yaw)
    let toBoat = PaperFold.colour(boat.fold)
    var shade = pen
    shade.addFilter(
      .shadow(color: .black.opacity(mix(0.14, 0.22, seg(t, 0, 0.1))), radius: 7, y: 6))
    shade.drawLayer { layer in
      // (the farthest first: ten of them, found without a list)
      var drawn = 0
      for _ in 0..<flight.room.count / 3 {
        var (least, next) = (Double.infinity, 0)
        for k in 0..<flight.room.count / 3 where drawn & (1 << k) == 0 {
          let deep =
            flight.room[3 * k].at.z + flight.room[3 * k + 1].at.z + flight.room[3 * k + 2].at.z
          if deep < least { (least, next) = (deep, k) }
        }
        drawn |= 1 << next
        triangle(layer, next, boat, size.height, t, toBoat)
      }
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
  private func triangle(
    _ pen: GraphicsContext, _ k: Int, _ boat: Boat, _ high: Double, _ t: Double, _ toBoat: Double
  ) {
    let (c, d, e) = (flight.room[3 * k], flight.room[3 * k + 1], flight.room[3 * k + 2])
    func at(_ corner: PaperFold.Corner) -> CGPoint {
      CGPoint(x: boat.x + corner.at.x, y: high - boat.y - corner.at.y)
    }
    let (p, q, r) = (at(c), at(d), at(e))
    let night = scheme == .dark
    let light = normal(-0.55, 0.62, 0.75)
    let n = normal(
      (d.at.y - c.at.y) * (e.at.z - c.at.z) - (d.at.z - c.at.z) * (e.at.y - c.at.y),
      (d.at.z - c.at.z) * (e.at.x - c.at.x) - (d.at.x - c.at.x) * (e.at.z - c.at.z),
      (d.at.x - c.at.x) * (e.at.y - c.at.y) - (d.at.y - c.at.y) * (e.at.x - c.at.x))
    let shine = abs(n.x * light.x + n.y * light.y + n.z * light.z)
    // (flat on the table it has the light of the others there)
    let bright = mix(
      1, mix(night ? 0.74 : 0.78, 1.03, seg(shine, 0.42, 0.97)), seg(t, 0, 0.12))
    var path = Path()
    path.move(to: p)
    path.addLine(to: q)
    path.addLine(to: r)
    path.closeSubpath()
    // (one side is the card, the other has the colour of its kind)
    pen.fill(path, with: .color(c.printed ? Tone.sheet : flight.story.kind.colour))
    if c.printed, let picture = flight.picture {
      var inside = pen
      inside.clip(to: path)
      // (it is turned with the sheet: three corners say how)
      inside.concatenate(Self.place(c, d, e, p, q, r))
      inside.opacity = c.sail ? 1 : 1 - toBoat
      inside.draw(
        Image(uiImage: picture).resizable(), in: CGRect(x: 0, y: 0, width: 1, height: 1))
    }
    let sail = Color(hex: night ? 0xFBFBFD : 0xD3C4EC)
    let hull = Color(hex: 0xF1B4C0)
    if toBoat > 0 {
      pen.fill(
        path,
        with: .color((c.sail ? sail : hull).opacity(toBoat * (c.sail && c.printed ? 0.45 : 1))))
    }
    if bright != 1 {
      pen.fill(
        path,
        with: .color(
          bright < 1 ? .black.opacity((1 - bright) * 0.9) : .white.opacity((bright - 1) * 2)))
    }
    if t > 0.02 { pen.stroke(path, with: .color(.white.opacity(0.18)), lineWidth: 0.6) }
  }
  private func normal(_ x: Double, _ y: Double, _ z: Double) -> V3 {
    let long = max(0.0001, (x * x + y * y + z * z).squareRoot())
    return V3(x / long, y / long, z / long)
  }
  /// From the sheet (0 to 1 across and along) to where three of its corners are.
  private static func place(
    _ c: PaperFold.Corner, _ d: PaperFold.Corner, _ e: PaperFold.Corner, _ p: CGPoint,
    _ q: CGPoint, _ r: CGPoint
  ) -> CGAffineTransform {
    let (u1, v1) = (d.across - c.across, d.along - c.along)
    let (u2, v2) = (e.across - c.across, e.along - c.along)
    let det = u1 * v2 - u2 * v1
    guard abs(det) > 0.0001 else { return .identity }
    let (x1, y1, x2, y2) = (q.x - p.x, q.y - p.y, r.x - p.x, r.y - p.y)
    let a = (x1 * v2 - x2 * v1) / det
    let b = (y1 * v2 - y2 * v1) / det
    let cc = (x2 * u1 - x1 * u2) / det
    let dd = (y2 * u1 - y1 * u2) / det
    return CGAffineTransform(
      a: a, b: b, c: cc, d: dd, tx: p.x - a * c.across - cc * c.along,
      ty: p.y - b * c.across - dd * c.along)
  }
}
