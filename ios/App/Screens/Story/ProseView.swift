import Core
import SwiftUI
import UIKit

/// The letters of a story at the size the owner chose, times the phone's own.
struct Letters: Equatable {
  let size: CGFloat
  let isNight: Bool

  /// 15 to 27 of the story, by what the phone's size of text makes of it.
  init(size: Int, type: DynamicTypeSize, isNight: Bool) {
    let traits = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(type))
    self.size = UIFontMetrics(forTextStyle: .body).scaledValue(
      for: CGFloat(size), compatibleWith: traits)
    self.isNight = isNight
  }

  func font(_ look: Run.Look, _ base: Base) -> Font {
    var side = size
    switch base {
    case .text: break
    case .lead: side *= 1.14
    case .name: side *= 1.26
    case .small: side *= 0.79
    }
    if look.contains(.small) { side *= 0.85 }
    if look.contains(.high) || look.contains(.low) { side *= 0.7 }
    if look.contains(.code) {
      return .system(size: side * 0.84, weight: look.contains(.strong) ? .bold : .regular, design: .monospaced)
    }
    let name: String
    switch base {
    case .name: name = "Caprasimo-Regular"
    case .small:
      let font = Font.system(size: side, weight: look.contains(.strong) ? .bold : .medium)
      return look.contains(.italic) ? font.italic() : font
    case .text, .lead:
      name = look.contains(.strong) ? "CascadeRead-SemiBold" : "CascadeRead-Regular"
    }
    guard look.contains(.italic) else { return .custom(name, fixedSize: side) }
    // (the face has no slanted letters of its own: they lean by 12 degrees)
    let lean = CGAffineTransform(a: 1, b: 0, c: 0.21, d: 1, tx: 0, ty: 0)
    return Font(UIFont(descriptor: UIFontDescriptor(name: name, matrix: lean), size: side))
  }
  enum Base { case text, lead, name, small }

  @MainActor func words(_ runs: [Run], _ base: Base = .text, formulas: [String: UIImage] = [:]) -> Text {
    var out = Text(verbatim: "")
    var plain = AttributedString()
    for run in runs {
      if let shot = run.formula {
        out = out + Text(plain)
        plain = AttributedString()
        if let image = formulas[shot.hash] {
          // (a formula stands on the line of its letters)
          let drop = -max(0, (image.size.height - size * 0.75) / 2)
          out =
            out
            + Text(Image(uiImage: image).renderingMode(.template)).baselineOffset(drop)
        } else {
          plain += AttributedString(shot.words)
        }
        continue
      }
      var piece = AttributedString(run.text)
      piece.font = font(run.look, base)
      if run.look.contains(.struck) { piece.strikethroughStyle = .single }
      if run.look.contains(.under) { piece.underlineStyle = .single }
      if run.look.contains(.high) { piece.baselineOffset = size * 0.34 }
      if run.look.contains(.low) { piece.baselineOffset = -size * 0.14 }
      if run.look.contains(.marked) { piece.backgroundColor = Tone.but }
      if run.look.contains(.redacted) {
        piece.backgroundColor = Tone.ink
        piece.foregroundColor = Tone.ink
      }
      if let link = run.link, ["http", "https", "mailto"].contains(link.scheme ?? "") {
        piece.link = link
        piece.underlineStyle = .single
        piece.foregroundColor = Tone.deep
      }
      plain += piece
    }
    return out + Text(plain)
  }
}

/// A story's text, block under block. Long ones are laid out as they come into sight.
struct ProseView: View {
  let blocks: [Block]
  let setting: Letters
  let colour: Color

  var body: some View {
    LazyVStack(alignment: .leading, spacing: 0) {
      ForEach(Array(blocks.enumerated()), id: \.offset) { index, block in
        BlockView(block: block, setting: setting, colour: colour, isFirst: index == 0)
      }
    }
  }
}

private struct BlockView: View {
  let block: Block
  let setting: Letters
  let colour: Color
  var isFirst = false
  @Environment(\.pictures) private var pictures
  @State private var formulas: [String: UIImage] = [:]

  private var line: CGFloat { setting.size * 0.26 }

  var body: some View {
    switch block {
    case .heading(let level, let runs):
      words(runs, level <= 2 ? .name : .small)
        .ui(level <= 2 ? 24 : 18, .bold)
        .accessibilityAddTraits(.isHeader)
        .padding(.top, isFirst ? 0 : level <= 2 ? 22 : 20).padding(.bottom, level <= 2 ? 8 : 6)
    case .paragraph(let runs, let align):
      words(runs)
        .multilineTextAlignment(align == .centre ? .center : align == .trailing ? .trailing : .leading)
        .frame(
          maxWidth: .infinity,
          alignment: align == .centre ? .center : align == .trailing ? .trailing : .leading
        )
        .padding(.bottom, 16)
    case .lead(let runs): words(runs, .lead).padding(.bottom, 18)
    case .quote(let inner): plate(inner, Tone.sheet.opacity(0.6), 18)
    case .box(let inner): plate(inner, Tone.sheet, 20)
    case .list(let items, let from):
      VStack(alignment: .leading, spacing: 0) {
        ForEach(Array(items.enumerated()), id: \.offset) { index, item in
          HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(from.map { "\($0 + index)." } ?? "•")
              .font(setting.font([], .text)).monospacedDigit()
              .frame(minWidth: setting.size * 0.9, alignment: .trailing)
            VStack(alignment: .leading, spacing: 0) {
              ForEach(Array(item.enumerated()), id: \.offset) { at, block in
                BlockView(block: block, setting: setting, colour: colour, isFirst: at == 0)
              }
            }
            .padding(.bottom, -8)
          }
        }
      }
      .padding(.bottom, 8)
    case .code(let text):
      ScrollView(.horizontal) {
        Text(text).font(setting.font(.code, .text)).textSelection(.enabled).fixedSize()
          .padding(16)
      }
      .scrollIndicators(.hidden)
      .background(Tone.sheet, in: .rect(cornerRadius: 16))
      .padding(.bottom, 16)
    case .rule:
      WaveShape(length: 34, height: 6).stroke(Tone.ink.opacity(0.35), lineWidth: 1.6)
        .frame(width: 102, height: 8).clipped()
        .frame(maxWidth: .infinity).padding(.vertical, 14)
        .accessibilityHidden(true)
    case .picture(let shot, let caption):
      VStack(alignment: .leading, spacing: 8) {
        ShotView(shot: shot, colour: colour)
        if !caption.isEmpty {
          words(caption, .small).foregroundStyle(Tone.soft)
        }
      }
      .padding(.bottom, 16)
    case .table(let rows, let caption):
      VStack(alignment: .leading, spacing: 8) {
        TableView(rows: rows, setting: setting)
        if !caption.isEmpty { words(caption, .small).foregroundStyle(Tone.soft) }
      }
      .padding(.bottom, 16)
    case .fold(let name, let open, let inner):
      FoldedView(name: name, isOpen: open, inner: inner, setting: setting, colour: colour)
    }
  }

  private func words(_ runs: [Run], _ base: Letters.Base = .text) -> some View {
    setting.words(runs, base, formulas: formulas)
      .lineSpacing(line)
      .foregroundStyle(Tone.ink)
      .textSelection(.enabled)
      .fixedSize(horizontal: false, vertical: true)
      .task(id: runs.first?.text) {
        for shot in runs.compactMap(\.formula) where formulas[shot.hash] == nil {
          formulas[shot.hash] = await pictures?.image(
            .inText(shot.hash), side: max(shot.width ?? 200, shot.height ?? 40))
        }
      }
  }
  private func plate(_ inner: [Block], _ ground: Color, _ radius: CGFloat) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      ForEach(Array(inner.enumerated()), id: \.offset) { at, block in
        BlockView(block: block, setting: setting, colour: colour, isFirst: at == 0)
      }
    }
    .padding(.bottom, -16)
    .padding(.horizontal, 18).padding(.vertical, 13)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(ground, in: .rect(cornerRadius: radius))
    .padding(.bottom, 16)
  }
}

/// A picture in a text. Its room is kept until it comes, and with no signal its words stand in it.
private struct ShotView: View {
  let shot: Block.Shot
  let colour: Color
  @Environment(\.pictures) private var pictures
  @Environment(\.colorScheme) private var scheme
  @State private var image: UIImage?
  @State private var failed = false

  private var shape: CGFloat {
    if let image { return image.size.width / max(1, image.size.height) }
    if let wide = shot.width, let high = shot.height, wide > 0, high > 0 { return wide / high }
    return 1.5
  }
  var body: some View {
    let image = image ?? pictures?.now(.inText(shot.hash), side: 360)
    ZStack {
      if let image {
        Image(uiImage: image).renderingMode(shot.isFormula ? .template : .original).resizable()
          .foregroundStyle(Tone.ink)
          .transition(.opacity)
      } else {
        Blank(height: nil, colour: colour.opacity(0.6), radius: 16)
        if failed {
          Text(shot.words.isEmpty ? "This picture is not here. It comes when there is signal." : shot.words)
            .ui(14, .medium).foregroundStyle(Tone.soft).padding(16).multilineTextAlignment(.center)
        }
      }
    }
    .aspectRatio(max(0.4, min(4, shape)), contentMode: .fit)
    .frame(maxWidth: shot.width.map { max(120, CGFloat($0)) } ?? .infinity, maxHeight: 620)
    .clipShape(.rect(cornerRadius: shot.isFormula ? 0 : 16))
    .frame(maxWidth: .infinity)
    .accessibilityElement().accessibilityLabel(shot.words.isEmpty ? "Picture" : shot.words)
    .accessibilityAddTraits(.isImage)
    .task(id: shot.hash) {
      for turn in 0..<7 {
        if let got = await pictures?.image(.inText(shot.hash), side: 360) {
          return withAnimation(Motion.isStill ? nil : .easeOut(duration: 0.3)) { self.image = got }
        }
        failed = true
        try? await Task.sleep(for: .seconds(2 << turn))
        if Task.isCancelled { return }
      }
    }
  }
}

/// A table scrolls inside its own sheet, never the page.
private struct TableView: View {
  let rows: [[Block.Cell]]
  let setting: Letters
  var body: some View {
    ScrollView(.horizontal) {
      Grid(alignment: .topLeading, horizontalSpacing: 0, verticalSpacing: 0) {
        ForEach(Array(rows.enumerated()), id: \.offset) { at, row in
          if at > 0 { Tone.line.frame(height: 1).gridCellUnsizedAxes(.horizontal) }
          GridRow {
            ForEach(Array(row.enumerated()), id: \.offset) { _, cell in
              setting.words(
                cell.isHead ? cell.runs.map { var r = $0; r.look.insert(.strong); return r } : cell.runs,
                .small
              )
              .foregroundStyle(Tone.ink)
              .frame(maxWidth: 240, alignment: .leading)
              .fixedSize(horizontal: false, vertical: true)
              .padding(.horizontal, 14).padding(.vertical, 8)
              .gridCellColumns(cell.across)
            }
          }
        }
      }
      .frame(minWidth: 354, alignment: .leading)
    }
    .scrollIndicators(.hidden)
    .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
    .background(Tone.sheet, in: .rect(cornerRadius: 16))
    .clipShape(.rect(cornerRadius: 16))
  }
}

/// A fold in a text: it opens in its place.
private struct FoldedView: View {
  let name: [Run]
  @State var isOpen: Bool
  let inner: [Block]
  let setting: Letters
  let colour: Color
  init(name: [Run], isOpen: Bool, inner: [Block], setting: Letters, colour: Color) {
    self.name = name
    _isOpen = State(initialValue: isOpen)
    self.inner = inner
    self.setting = setting
    self.colour = colour
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Button {
        Haptics.shared.play(.tick)
        Sounds.shared.play(.paper)
        withAnimation(Move.house(450)) { isOpen.toggle() }
      } label: {
        HStack(alignment: .top, spacing: 10) {
          setting.words(name, .small).fontWeight(.bold)
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
          Glyph(.down, 18, weight: 2.2).foregroundStyle(Tone.soft)
            .rotationEffect(.degrees(isOpen ? 180 : 0))
        }
        .padding(.horizontal, 18).padding(.vertical, 13).frame(minHeight: 48)
        .contentShape(.rect)
      }
      .buttonStyle(.plain)
      .accessibilityValue(isOpen ? "Open" : "Folded")
      if isOpen {
        VStack(alignment: .leading, spacing: 0) {
          ForEach(Array(inner.enumerated()), id: \.offset) { at, block in
            BlockView(block: block, setting: setting, colour: colour, isFirst: at == 0)
          }
        }
        .padding(.horizontal, 18)
        .transition(.opacity)
      }
    }
    .foregroundStyle(Tone.ink)
    .background(Tone.sheet, in: .rect(cornerRadius: 20))
    .clipShape(.rect(cornerRadius: 20))
    .padding(.bottom, 12)
  }
}
