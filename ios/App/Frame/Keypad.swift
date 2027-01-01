import SwiftUI

/// The dots of a passcode. They shake when it was not that one, and bob one after another while it is looked at.
struct Dots: View {
  let filled: Int
  let of: Int
  var shaken = 0
  var checks = false
  @State private var began: Date?
  @Environment(\.accessibilityReduceMotion) private var still

  /// Six up and down again in 0.9 s, each a little after the one before it.
  nonisolated static func bob(_ time: Double, _ at: Int) -> Double {
    let t = time - Double(at) * 0.06
    return t <= 0 ? 0 : -3 * (1 - cos(t / 0.9 * 2 * .pi))
  }
  var body: some View {
    // (as long as somebody looks at it: from the time alone, and still otherwise)
    TimelineView(.animation(paused: !checks || still || Motion.isStill)) { clock in
      let time = began.map { clock.date.timeIntervalSince($0) } ?? 0
      HStack(spacing: of > 8 ? 9 : 17) {
        ForEach(0..<max(of, filled), id: \.self) { at in
          Circle().strokeBorder(.white.opacity(0.7), lineWidth: 2)
            .background { Circle().fill(.white).scaleEffect(at < filled ? 1 : 0.01) }
            .frame(width: 14, height: 14)
            .scaleEffect(at < filled ? 1.18 : 1)
            .animation(Move.house(350), value: filled)
            .offset(y: checks && !still ? Self.bob(time, at) : 0)
        }
      }
    }
    .animation(Move.or(.easeOut(duration: 0.2)), value: checks)
    .onChange(of: checks, initial: true) { _, on in began = on ? Date() : nil }
    .shakes(shaken)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("Passcode").accessibilityValue("\(filled) of \(of)")
  }
}

/// Ten keys of glass and two beside the 0, over water.
struct Keypad: View {
  enum Special: Equatable {
    case none
    case word(String)
    case face
  }
  var special = Special.none
  /// On the sheet they are lower.
  var low = false
  var rests = false
  let digit: @MainActor (Int) -> Void
  let other: @MainActor () -> Void
  let delete: @MainActor () -> Void

  var body: some View {
    GlassEffectContainer(spacing: 4) {
      Grid(horizontalSpacing: 11, verticalSpacing: low ? 9 : 11) {
        ForEach(0..<3) { row in GridRow { ForEach(1..<4) { number(row * 3 + $0) } } }
        GridRow {
          switch special {
          case .none: Color.clear.frame(width: 92, height: 1)
          case .word(let word): say(word) { other() }
          case .face:
            button {
              Glyph(.face, 30)
            } action: {
              other()
            }.accessibilityLabel("Face ID")
          }
          number(0)
          say("Delete") { delete() }
        }
      }
    }
    .foregroundStyle(.white)
    .dynamicTypeSize(...DynamicTypeSize.xxLarge)
  }
  private func number(_ digit: Int) -> some View {
    button {
      Text(String(digit)).font(.system(size: low ? 27 : 30))
    } action: {
      self.digit(digit)
    }
    .disabled(rests).opacity(rests ? 0.4 : 1)
    .accessibilityIdentifier("digit-\(digit)")
  }
  private func say(_ word: String, action: @escaping @MainActor () -> Void) -> some View {
    button {
      Text(word).font(.system(size: 16, weight: .semibold)).lineLimit(1)
    } action: {
      action()
    }
  }
  private func button(@ViewBuilder label: () -> some View, action: @escaping @MainActor () -> Void)
    -> some View
  {
    Button {
      Haptics.shared.play(.tap)
      Sounds.shared.play(.drop)
      action()
    } label: {
      label().frame(width: 92, height: low ? 58 : 72).glassy(in: .capsule)
    }
    .buttonStyle(Gives())
  }
}

/// A keyboard types digits, too.
extension View {
  func typesDigits(
    _ digit: @escaping @MainActor (Int) -> Void, delete: @escaping @MainActor () -> Void
  )
    -> some View
  { modifier(TypesDigits(digit: digit, delete: delete)) }
}
private struct TypesDigits: ViewModifier {
  let digit: @MainActor (Int) -> Void
  let delete: @MainActor () -> Void
  @FocusState private var has: Bool
  func body(content: Content) -> some View {
    content.focusable().focusEffectDisabled().focused($has)
      .onAppear { has = true }
      .onKeyPress(characters: .decimalDigits) { press in
        guard let number = Int(press.characters) else { return .ignored }
        digit(number)
        return .handled
      }
      .onKeyPress(.delete) {
        delete()
        return .handled
      }
  }
}
