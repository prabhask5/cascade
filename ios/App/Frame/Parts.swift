import SwiftUI

// What pages are made of. The colours are Tone's, the sizes the board's.

// MARK: Pressed

/// What is pressed gives way to 93 hundredths.
struct Gives: ButtonStyle {
  var to: CGFloat = 0.93
  @Environment(\.accessibilityReduceMotion) private var still
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .contentShape(.rect)
      .scaleEffect(configuration.isPressed && !still ? to : 1)
      .animation(
        configuration.isPressed ? .easeOut(duration: 0.08) : .house(350),
        value: configuration.isPressed)
  }
}

extension View {
  /// A request runs for what was pressed: a wave along its foot, in the colour of its words. It keeps its size.
  func waits(_ on: Bool, in shape: some Shape = .capsule, blocks: Bool = true) -> some View {
    overlay { if on { WaitWave().clipShape(shape).transition(.opacity) } }
      .animation(.easeOut(duration: 0.2), value: on)
      .allowsHitTesting(!on || !blocks)
      .accessibilityValue(on ? "Waits" : "")
  }
}

private struct WaitWave: View {
  @State private var began = Date()
  @Environment(\.accessibilityReduceMotion) private var still
  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 60, paused: still || Motion.isStill)) { clock in
      let time = still || Motion.isStill ? 1 : clock.date.timeIntervalSince(began)
      GeometryReader { room in
        WaveShape(length: 28, height: 4, moved: time / 0.9 * 28)
          .fill(.foreground.opacity(0.22))
          .frame(height: room.size.height * 0.42 * min(1, time / 0.4))
          .frame(maxHeight: .infinity, alignment: .bottom)
      }
    }
    .allowsHitTesting(false)
  }
}

/// Whether anything may move at all: pictures of a step stand still.
enum Motion {
  static let isStill = ProcessInfo.processInfo.arguments.contains("-still")
}

// MARK: Glass

extension View {
  /// Liquid Glass that is only light on its rim. With Reduce Transparency it is paper with a line around it.
  func glassy(_ tint: Color? = nil, in shape: some Shape = .capsule) -> some View {
    modifier(Glassy(glass: .clear, tint: tint, shape: AnyShape(shape), gives: true))
  }
  /// Glass with words on it: the letters behind it cannot be read.
  func wordGlass(in shape: some Shape) -> some View {
    modifier(Glassy(glass: .regular, tint: Tone.wordGlass, shape: AnyShape(shape), gives: false))
  }
}
private struct Glassy: ViewModifier {
  let glass: Glass
  let tint: Color?
  let shape: AnyShape
  let gives: Bool
  @Environment(\.accessibilityReduceTransparency) private var solid
  @Environment(\.colorSchemeContrast) private var contrast
  func body(content: Content) -> some View {
    if solid || contrast == .increased {
      content.background(tint ?? Tone.sheet, in: shape)
        .overlay(shape.stroke(Tone.ink.opacity(0.6), lineWidth: 1))
        .contentShape(shape)
    } else {
      // (clear glass takes the colour of a dark picture, and the sign on it is then not seen)
      content.background(gives ? tint ?? .clear : .clear, in: shape)
        .glassEffect(glass.tint(tint).interactive(gives), in: shape).contentShape(shape)
    }
  }
}
nonisolated extension Tone {
  /// Behind every sea that fills the screen.
  static let sky = pair(0xE4EAFB, 0x202140)
  /// The sign of the page one is at: by night the lilac of the drop under it would swallow it.
  static let here = pair(0x3B3670, 0xFFFFFF)
  /// Thick enough that no letter is read through it.
  static let wordGlass = Color(
    uiColor: UIColor { look in
      look.userInterfaceStyle == .dark
        ? UIColor(hex: 0x1E1D3C).withAlphaComponent(0.72)
        : UIColor(hex: 0xFAFAFF).withAlphaComponent(0.74)
    })
  static let glass = Color(
    uiColor: UIColor { look in
      look.userInterfaceStyle == .dark
        ? UIColor(hex: 0x1E1D3C).withAlphaComponent(0.40)
        : UIColor(hex: 0xFAFAFF).withAlphaComponent(0.46)
    })
}

// MARK: Keys

/// A key in words, 54 high. Waiting, it keeps its size and takes no second press.
struct Key: View {
  enum Kind {
    /// The one that is meant to be pressed.
    case main
    case plain
    /// Clear glass.
    case glass
    /// Cannot be undone.
    case red
  }
  let title: String
  let kind: Kind
  let sign: Sign?
  let waits: Bool
  let height: CGFloat
  let wide: Bool
  let action: @MainActor () -> Void
  @Environment(\.isEnabled) private var enabled

  init(
    _ title: String, _ kind: Kind = .plain, sign: Sign? = nil, waits: Bool = false,
    height: CGFloat = 54, wide: Bool = true, action: @escaping @MainActor () -> Void
  ) {
    self.title = title
    self.kind = kind
    self.sign = sign
    self.waits = waits
    self.height = height
    self.wide = wide
    self.action = action
  }
  var body: some View {
    Button {
      if !waits { action() }
    } label: {
      HStack(spacing: 9) {
        if let sign { Glyph(sign, 20, weight: 2.2) }
        Text(title).ui(16, .bold).multilineTextAlignment(.center)
      }
      .foregroundStyle(ink)
      .padding(.horizontal, wide ? 16 : 26).padding(.vertical, 8)
      .frame(maxWidth: wide ? .infinity : nil, minHeight: height)
      .waits(waits)
      // (one that cannot be pressed yet can be read all the same)
      .modifier(Ground(kind: enabled ? kind : .plain))
    }
    .buttonStyle(Gives())
  }
  private var ink: Color {
    guard enabled else { return Tone.soft }
    return switch kind {
    case .main: Tone.onDeep
    case .red: .white
    case .plain, .glass: Tone.ink
    }
  }
  private struct Ground: ViewModifier {
    let kind: Kind
    func body(content: Content) -> some View {
      switch kind {
      case .glass: content.glassy(in: .capsule)
      case .main, .red, .plain:
        content.background {
          let colour =
            kind == .main ? Tone.deep : kind == .red ? Tone.red : Tone.ink.opacity(0.10)
          Capsule().fill(colour)
            .overlay {
              Capsule().fill(
                LinearGradient(
                  colors: [.white.opacity(kind == .plain ? 0.10 : 0.26), .clear], startPoint: .top,
                  endPoint: .init(x: 0.5, y: 0.55)))
            }
            .overlay {
              Capsule().strokeBorder(
                LinearGradient(
                  colors: [.white.opacity(0.55), .white.opacity(0.04)], startPoint: .top,
                  endPoint: .bottom), lineWidth: 1)
            }
            .shadow(color: Tone.shade, radius: 5, y: 3)
        }
      }
    }
  }
}

/// A round key of glass with a sign, 44 wide.
struct RoundKey: View {
  let sign: Sign
  let name: String
  let size: CGFloat
  let filled: Bool
  let waits: Bool
  let action: @MainActor () -> Void
  @Environment(\.isSpokenOver) private var isSpokenOver

  init(
    _ sign: Sign, _ name: String, size: CGFloat = 44, filled: Bool = false, waits: Bool = false,
    action: @escaping @MainActor () -> Void
  ) {
    self.sign = sign
    self.name = name
    self.size = size
    self.filled = filled
    self.waits = waits
    self.action = action
  }
  var body: some View {
    Button(action: action) {
      Glyph(sign, size > 50 ? 25 : 22, weight: size > 50 ? 2 : 1.8, filled: filled)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .foregroundStyle(Tone.ink)
        .frame(width: size, height: size)
        .waits(waits, in: .circle)
        .glassy(Tone.glass, in: .circle)
    }
    .buttonStyle(Gives())
    .opacity(isSpokenOver && sign == .gear ? 0 : 1)
    .accessibilityLabel(name)
  }
}

/// A sign on paper that is pressed, with no ground of its own: in a strip.
struct SignKey: View {
  let sign: Sign
  let name: String
  let action: @MainActor () -> Void
  init(_ sign: Sign, _ name: String, action: @escaping @MainActor () -> Void) {
    self.sign = sign
    self.name = name
    self.action = action
  }
  var body: some View {
    Button(action: action) {
      Glyph(sign).foregroundStyle(Tone.ink).frame(width: 44, height: 44)
    }
    .buttonStyle(Gives())
    .accessibilityLabel(name)
  }
}

/// A small key at the end of a row, 40 high.
struct SmallKey: View {
  let title: String
  let waits: Bool
  let action: @MainActor () -> Void
  init(_ title: String, waits: Bool = false, action: @escaping @MainActor () -> Void) {
    self.title = title
    self.waits = waits
    self.action = action
  }
  var body: some View {
    Button {
      if !waits { action() }
    } label: {
      Text(title).ui(14, .bold).foregroundStyle(Tone.ink).lineLimit(1).fixedSize()
        .padding(.horizontal, 14).frame(minHeight: 40)
        .waits(waits)
        .background(Tone.ink.opacity(0.10), in: .capsule)
        .frame(minHeight: 44)
    }
    .buttonStyle(Gives())
  }
}

/// The switch of paper. It turns at the press; while it is asked for it has a wave in it.
struct PaperSwitch: View {
  let isOn: Bool
  var waits = false
  var colour = Tone.switchOn
  var body: some View {
    Capsule().fill(isOn ? colour : Tone.ink.opacity(0.18))
      .frame(width: 58, height: 32)
      .waits(waits)
      .overlay(alignment: isOn ? .trailing : .leading) {
        Capsule().fill(.white).frame(width: 32, height: 26)
          .shadow(color: .black.opacity(0.2), radius: 3, y: 2).padding(3)
      }
      .animation(Motion.isStill ? nil : .house(400), value: isOn)
      .accessibilityHidden(true)
  }
}

// MARK: Words

/// The title of a page, 40, from 66 below the top of the screen.
struct PageTitle: View {
  let text: String
  @Environment(\.isSpokenOver) private var isSpokenOver
  init(_ text: String) { self.text = text }
  var body: some View {
    Text(text).font(Face.name(40, .largeTitle)).foregroundStyle(Tone.ink)
      .accessibilityAddTraits(.isHeader)
      .fixedSize(horizontal: false, vertical: true)
      .padding(.horizontal, 4).padding(.bottom, 12)
      .frame(maxWidth: .infinity, alignment: .leading)
      // (as large as the longest of them fits without a word being broken)
      .dynamicTypeSize(...DynamicTypeSize.accessibility2)
      // (a message would cut through its letters)
      .opacity(isSpokenOver ? 0 : 1).animation(Move.house(300), value: isSpokenOver)
  }
}
struct Heading: View {
  let text: String
  init(_ text: String) { self.text = text }
  var body: some View {
    Text(text).font(Face.name(22, .title2)).foregroundStyle(Tone.ink)
      .accessibilityAddTraits(.isHeader)
      .padding(.horizontal, 4).padding(.top, 22).padding(.bottom, 8)
      .frame(maxWidth: .infinity, alignment: .leading)
  }
}
/// A sentence under a title.
struct Says: View {
  let text: String
  init(_ text: String) { self.text = text }
  var body: some View {
    Text(text).ui(15, .regular).foregroundStyle(Tone.soft)
      .fixedSize(horizontal: false, vertical: true)
      .padding(.horizontal, 4).padding(.bottom, 14)
      .frame(maxWidth: .infinity, alignment: .leading)
  }
}
/// Small print.
struct SmallPrint: View {
  let text: String
  init(_ text: String) { self.text = text }
  var body: some View {
    Text(text).ui(14, .regular).foregroundStyle(Tone.soft)
      .fixedSize(horizontal: false, vertical: true)
      .padding(.horizontal, 6).padding(.vertical, 8)
      .frame(maxWidth: .infinity, alignment: .leading)
  }
}
/// What is wrong with a field, under it. It keeps its room.
struct Wrong: View {
  let text: String?
  init(_ text: String?) { self.text = text }
  var body: some View {
    Text(text ?? " ").ui(13.5, .medium).foregroundStyle(Tone.wrong)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, minHeight: 24, alignment: .leading)
      .padding(.leading, 20)
      .accessibilityHidden(text == nil)
  }
}

// MARK: Rows

/// Rows that belong together, on one sheet.
struct RowGroup<Rows: View>: View {
  @ViewBuilder let rows: () -> Rows
  init(@ViewBuilder rows: @escaping () -> Rows) { self.rows = rows }
  var body: some View {
    VStack(spacing: 0) {
      Group(subviews: rows()) { all in
        ForEach(all) { row in
          if row.id != all.first?.id {
            Tone.line.frame(height: 0.7).padding(.leading, 16).accessibilityHidden(true)
          }
          row
        }
      }
    }
    .background(Tone.sheet, in: .rect(cornerRadius: 26))
    .clipShape(.rect(cornerRadius: 26))
    .shadow(color: Tone.shade.opacity(0.5), radius: 2, y: 1)
    .padding(.bottom, 14)
  }
}

/// A name, a line under it, and what stands at its right. At the largest text that goes under the words.
struct SheetRow<End: View>: View {
  let name: String
  let about: String?
  var struck: Bool
  @ViewBuilder let end: () -> End
  @Environment(\.dynamicTypeSize) private var size
  init(
    _ name: String, _ about: String? = nil, struck: Bool = false,
    @ViewBuilder end: @escaping () -> End
  ) {
    self.name = name
    self.about = about
    self.struck = struck
    self.end = end
  }
  var body: some View {
    let layout =
      size.isAccessibilitySize
      ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
      : AnyLayout(HStackLayout(spacing: 12))
    layout {
      VStack(alignment: .leading, spacing: 1) {
        Text(name).strikethrough(struck).ui(16.5, .semibold).foregroundStyle(Tone.ink)
        if let about, !about.isEmpty {
          Text(about).ui(14, .regular).foregroundStyle(Tone.soft)
        }
      }
      .multilineTextAlignment(.leading)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
      end()
    }
    .padding(.horizontal, 16).padding(.vertical, 9)
    .frame(minHeight: 64)
    .contentShape(.rect)
  }
}
extension SheetRow where End == EmptyView {
  init(_ name: String, _ about: String? = nil) { self.init(name, about) { EmptyView() } }
}

/// A row that leads on.
struct RowKey: View {
  let name: String
  let about: String?
  let action: @MainActor () -> Void
  init(_ name: String, _ about: String? = nil, action: @escaping @MainActor () -> Void) {
    self.name = name
    self.about = about
    self.action = action
  }
  var body: some View {
    Button(action: action) {
      SheetRow(name, about) { Glyph(.next, 20, weight: 2).foregroundStyle(Tone.soft) }
    }
    .buttonStyle(Darkens())
    .accessibilityIdentifier("row-\(name)")
  }
}
struct Darkens: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.background(Tone.ink.opacity(configuration.isPressed ? 0.08 : 0))
  }
}

/// A row with a switch.
struct RowSwitch: View {
  let name: String
  let about: String?
  let isOn: Bool
  let waits: Bool
  let colour: Color
  let action: @MainActor () -> Void
  init(
    _ name: String, _ about: String? = nil, isOn: Bool, waits: Bool = false,
    colour: Color = Tone.switchOn, action: @escaping @MainActor () -> Void
  ) {
    self.name = name
    self.about = about
    self.isOn = isOn
    self.waits = waits
    self.colour = colour
    self.action = action
  }
  var body: some View {
    Button {
      if !waits { action() }
    } label: {
      SheetRow(name, about) { PaperSwitch(isOn: isOn, waits: waits, colour: colour) }
    }
    .buttonStyle(Darkens())
    .accessibilityAddTraits(.isToggle)
    .accessibilityValue(waits ? "Waits" : isOn ? "On" : "Off")
  }
}

/// What something is, and how it is. `value` nil: it is not known yet, and its line stays blank.
struct Fact: View {
  let name: String
  let value: String?
  init(_ name: String, _ value: String?) {
    self.name = name
    self.value = value
  }
  var body: some View {
    ViewThatFits(in: .horizontal) {
      HStack(spacing: 14) {
        what.lineLimit(1)
        Spacer(minLength: 0)
        how.lineLimit(1)
      }
      VStack(alignment: .leading, spacing: 2) {
        what
        how
      }.frame(maxWidth: .infinity, alignment: .leading)
    }
    .padding(.horizontal, 16).padding(.vertical, 9)
    .accessibilityElement(children: .combine)
  }
  private var what: some View { Text(name).ui(14.5, .regular).foregroundStyle(Tone.soft) }
  @ViewBuilder private var how: some View {
    if let value {
      Text(value).ui(14.5, .semibold).foregroundStyle(Tone.ink).monospacedDigit()
    } else {
      Blank(width: 74, height: 14)
    }
  }
}

/// Paper that is not written on yet, with a light that goes over it.
struct Blank: View {
  var width: CGFloat?
  var height: CGFloat? = 13
  var colour = Tone.line
  var radius: CGFloat?
  @Environment(\.accessibilityReduceMotion) private var still
  var body: some View {
    RoundedRectangle(cornerRadius: radius ?? (height ?? 32) / 2).fill(colour)
      .overlay {
        TimelineView(.animation(minimumInterval: 1 / 30, paused: still || Motion.isStill)) {
          clock in
          let time = clock.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.9)
          GeometryReader { room in
            LinearGradient(
              colors: [.clear, Tone.sheet.opacity(0.7), .clear], startPoint: .leading,
              endPoint: .trailing
            )
            .frame(width: room.size.width * 0.8)
            .offset(x: room.size.width * (still || Motion.isStill ? 0.1 : time / 1.9 * 2.4 - 1))
          }
        }
      }
      .clipShape(.rect(cornerRadius: radius ?? (height ?? 32) / 2))
      .frame(width: width, height: height)
      .accessibilityHidden(true)
  }
}

/// A field in its own room, 56 high.
struct PaperField<Before: View, After: View>: View {
  let hint: String
  @Binding var text: String
  @ViewBuilder let before: () -> Before
  @ViewBuilder let after: () -> After
  init(
    _ hint: String, text: Binding<String>,
    @ViewBuilder before: @escaping () -> Before = { EmptyView() },
    @ViewBuilder after: @escaping () -> After = { EmptyView() }
  ) {
    self.hint = hint
    _text = text
    self.before = before
    self.after = after
  }
  var body: some View {
    HStack(spacing: 10) {
      before()
      TextField(hint, text: $text, prompt: Text(hint).foregroundStyle(Tone.soft))
        .ui(16.5, .medium).foregroundStyle(Tone.ink).tint(Tone.deep)
      // (the field keeps room for what is typed)
      after().dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
    .padding(.leading, 20).padding(.trailing, 7)
    .frame(minHeight: 56)
    .background(Tone.sheet.opacity(0.7), in: .rect(cornerRadius: 28))
    .overlay { RoundedRectangle(cornerRadius: 28).strokeBorder(Tone.shade, lineWidth: 1) }
  }
}

/// Chips in one piece of glass: one of them is chosen. Pushed sideways where they do not fit.
struct Chips<Value: Hashable>: View {
  let all: [(Value, String)]
  let chosen: Value
  let small: Bool
  let choose: @MainActor (Value) -> Void
  @Namespace private var room
  init(
    _ all: [(Value, String)], chosen: Value, small: Bool = false,
    choose: @escaping @MainActor (Value) -> Void
  ) {
    self.all = all
    self.chosen = chosen
    self.small = small
    self.choose = choose
  }
  var body: some View {
    ViewThatFits(in: .horizontal) {
      row
      ScrollViewReader { to in
        ScrollView(.horizontal) { row }
          .scrollIndicators(.hidden)
          .onChange(of: chosen) {
            withAnimation(.house(350)) { to.scrollTo(chosen, anchor: .center) }
          }
      }
    }
    .clipShape(.capsule)
    .glassy(in: .capsule)
    .animation(Motion.isStill ? nil : .house(350), value: chosen)
  }

  private var row: some View {
    HStack(spacing: 4) {
      ForEach(all, id: \.0) { value, name in
        let on = value == chosen
        Button {
          if !on { choose(value) }
        } label: {
          Text(name).ui(small ? 14 : 15, .semibold).lineLimit(1).fixedSize()
            .foregroundStyle(on ? Tone.onDeep : Tone.soft)
            .padding(.horizontal, small ? 11 : 13)
            .frame(maxWidth: .infinity, minHeight: small ? 36 : 40)
            .background {
              if on {
                Capsule().fill(Tone.deep).shadow(color: Tone.shade, radius: 4, y: 3)
                  .matchedGeometryEffect(id: "chosen", in: room)
              }
            }
            .contentShape(.capsule)
        }
        .buttonStyle(Gives(to: 0.96))
        .id(value)
        .accessibilityAddTraits(on ? .isSelected : [])
      }
    }
    .padding(4)
  }
}
