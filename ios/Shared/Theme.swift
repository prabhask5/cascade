import CoreText
import SwiftUI
import UIKit

/// The colours of the paper, by day and by night, as in `packages/ui-tokens/tokens.json`.
nonisolated enum Tone {
  static let ground = pair(0xF3F4F8, 0x17172A)
  static let sheet = pair(0xFBFBFD, 0x26263F)
  static let ink = pair(0x25243F, 0xECEBF6)
  static let soft = pair(0x504F6E, 0xC8C6DD)
  static let line = pair(0xDADCE6, 0x35355A)
  static let peri = pair(0xB9C8F1, 0x36436F)
  static let rose = pair(0xF1C4CC, 0x663E50)
  static let lil = pair(0xD3C4EC, 0x4B3F70)
  static let apr = pair(0xF7D1B0, 0x6B4838)
  static let pis = pair(0xC8E1BF, 0x3A5744)
  static let but = pair(0xF5E8B2, 0x5E5232)
  static let aqua = pair(0xB2DFDE, 0x2B5458)
  static let deep = pair(0x3D3A72, 0xC9C3F2)
  static let onDeep = pair(0xFBFBFD, 0x1B1A33)
  static let wrong = pair(0xA81F3A, 0xFFA3AE)
  static let red = Color(hex: 0xD9566B)
  static let fine = Color(hex: 0x4FAE7D)
  static let warn = Color(hex: 0xE0A040)
  static let sea = pair(0x5E79C4, 0x35477D)
  static let switchOn = Color(hex: 0x7E9AE2)
  static let dimmer = Color(hex: 0x0A0A1C)
  static let shade = Color(
    uiColor: UIColor { look in
      look.userInterfaceStyle == .dark
        ? UIColor(white: 0, alpha: 0.4)
        : UIColor(red: 0.145, green: 0.141, blue: 0.247, alpha: 0.14)
    })

  /// The colours of the parts of an episode on its river, brighter by night than the sheets.
  static let parts = [
    pair(0xF1C4CC, 0x8E5569), pair(0xF5E8B2, 0x867645), pair(0xB2DFDE, 0x3D777C),
    pair(0xD3C4EC, 0x6B5A9E), pair(0xB9C8F1, 0x53649F), pair(0xF7D1B0, 0x93634C),
    pair(0xC8E1BF, 0x507A5E),
  ]

  static func pair(_ day: UInt32, _ night: UInt32) -> Color {
    Color(
      uiColor: UIColor { look in UIColor(hex: look.userInterfaceStyle == .dark ? night : day) })
  }
}

extension UIColor {
  nonisolated convenience init(hex: UInt32) {
    self.init(
      red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
      blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
  }
}

extension Color {
  nonisolated init(hex: UInt32) { self.init(uiColor: UIColor(hex: hex)) }
}

/// Three hands: names are set in Caprasimo, what is read in Newsreader, and what is pressed in the system's own. All
/// of them grow with the size of text the owner chose for the phone.
nonisolated enum Face {
  static func name(_ size: CGFloat, _ like: Font.TextStyle = .title3) -> Font {
    .custom("Caprasimo-Regular", size: size, relativeTo: like)
  }
  static func read(_ size: CGFloat, strong: Bool = false, _ like: Font.TextStyle = .body) -> Font {
    .custom(strong ? "CascadeRead-SemiBold" : "CascadeRead-Regular", size: size, relativeTo: like)
  }

  /// The files in the bundle, told to iOS. Once, before the first letter, in the app and in each of its parts.
  static let ready: Void = {
    for name in ["Caprasimo", "Newsreader-Regular", "Newsreader-SemiBold"] {
      guard let file = Bundle.main.url(forResource: name, withExtension: "ttf") else { continue }
      CTFontManagerRegisterFontsForURL(file as CFURL, .process, nil)
    }
  }()
}

extension View {
  /// The system's own letters at a size of the board's, growing with the size of text of the phone.
  func ui(
    _ size: CGFloat, _ weight: Font.Weight = .semibold, like: Font.TextStyle = .body
  ) -> some View { modifier(Grows(size: size, weight: weight, like: like)) }
}
private struct Grows: ViewModifier {
  @ScaledMetric private var size: CGFloat
  let weight: Font.Weight
  init(size: CGFloat, weight: Font.Weight, like: Font.TextStyle) {
    _size = ScaledMetric(wrappedValue: size, relativeTo: like)
    self.weight = weight
  }
  func body(content: Content) -> some View { content.font(.system(size: size, weight: weight)) }
}

/// Places that come back on every page, in points.
nonisolated enum Measure {
  static let margin: CGFloat = 16
  /// From the side to the bar, the small player and the foot of a story.
  static let glass: CGFloat = 21
  static let text: CGFloat = 24
  /// From the top of the screen to the round keys.
  static let keys: CGFloat = 60
  /// What a page leaves free above its foot.
  static let foot: CGFloat = 150
}

/// The springs of the app. Everything that moves takes one of these three.
nonisolated extension Animation {
  /// A thing that is pressed, chosen or laid down.
  static let lay = Animation.spring(response: 0.42, dampingFraction: 0.78)
  /// A page or a sheet.
  static let slide = Animation.spring(response: 0.46, dampingFraction: 0.9)
  /// Every movement of the board's that lasts so many milliseconds: it goes a little too far once.
  static func house(_ ms: Double) -> Animation {
    .spring(response: 0.000865 * ms, dampingFraction: 0.73)
  }
  /// Where nothing may move.
  static let plain = Animation.easeInOut(duration: 0.2)
}

/// The cut edge of a sheet: it lies over whatever comes before it.
nonisolated struct CutEdge: Shape {
  var turn: CGFloat = 0
  func path(in box: CGRect) -> Path {
    var path = Path()
    let wide = box.width
    let high = box.height
    path.move(to: CGPoint(x: 0, y: high))
    path.addLine(to: CGPoint(x: 0, y: high * 0.56))
    // (both halves lean the same way where they meet, so there is no kink)
    let lean = (turn == 0 ? 1 : -1) * high * 0.42
    let middle = CGPoint(x: wide * 0.5, y: high * 0.33)
    path.addCurve(
      to: middle, control1: CGPoint(x: wide * 0.18, y: high * 0.56 + lean),
      control2: CGPoint(x: wide * 0.3, y: middle.y - lean * 0.5))
    path.addCurve(
      to: CGPoint(x: wide, y: high * 0.39),
      control1: CGPoint(x: wide * 0.7, y: middle.y + lean * 0.5),
      control2: CGPoint(x: wide * 0.8, y: high * 0.39 + lean * 0.6))
    path.addLine(to: CGPoint(x: wide, y: high))
    path.closeSubpath()
    return path
  }
}

/// The paper boat, for where it is small: the island, a widget, a mark in a line.
struct SmallBoat: View {
  var size: CGFloat = 22
  var body: some View {
    Canvas { @Sendable pen, room in
      let scale = room.width / 64
      func sheet(_ points: [(CGFloat, CGFloat)], _ colour: UInt32) {
        var path = Path()
        path.addLines(points.map { CGPoint(x: $0.0 * scale, y: $0.1 * scale) })
        path.closeSubpath()
        pen.fill(path, with: .color(Color(hex: colour)))
      }
      sheet([(32, 3), (46, 27), (18, 27)], 0xFBFBFD)
      sheet([(32, 3), (46, 27), (32, 27)], 0xD3C4EC)
      sheet([(3, 24), (32, 28), (61, 24), (49, 43), (15, 43)], 0xF1B4C0)
      sheet([(32, 28), (61, 24), (49, 43), (32, 43)], 0xD98496)
    }
    .frame(width: size, height: size * 0.72)
    .accessibilityHidden(true)
  }
}
