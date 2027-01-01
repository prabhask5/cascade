import Core
import SwiftUI
import UIKit

/// The letters of a story at the size the owner chose, times the phone's own.
struct Letters: Equatable {
  let size: CGFloat
  enum Base { case text, lead, name, small }

  /// 15 to 27 of the story, by what the phone's size of text makes of it.
  init(size: Int, type: DynamicTypeSize) {
    let traits = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(type))
    self.size = UIFontMetrics(forTextStyle: .body).scaledValue(
      for: CGFloat(size), compatibleWith: traits)
  }

  private func font(_ style: Run.Style, _ base: Base) -> Font {
    var side = size
    switch base {
    case .text: break
    case .lead: side *= 1.14
    case .name: side *= 1.26
    case .small: side *= 0.79
    }
    if style.contains(.small) { side *= 0.85 }
    if style.contains(.high) || style.contains(.low) { side *= 0.7 }
    let bold = style.contains(.bold)
    if style.contains(.code) {
      return .system(size: side * 0.84, weight: bold ? .bold : .regular, design: .monospaced)
    }
    let name: String
    switch base {
    case .name: name = "Caprasimo-Regular"
    case .small:
      let font = Font.system(size: side, weight: bold ? .bold : .medium)
      return style.contains(.italic) ? font.italic() : font
    case .text, .lead: name = bold ? "CascadeRead-SemiBold" : "CascadeRead-Regular"
    }
    guard style.contains(.italic) else { return .custom(name, fixedSize: side) }
    // (the face has no slanted letters of its own: they lean by 12 degrees)
    let lean = CGAffineTransform(a: 1, b: 0, c: 0.21, d: 1, tx: 0, ty: 0)
    return Font(UIFont(descriptor: UIFontDescriptor(name: name, matrix: lean), size: side))
  }

  func words(
    _ line: Line, _ base: Base = .text, bold: Bool = false, formulas: [String: UIImage] = [:]
  )
    -> Text
  {
    var out = Text(verbatim: "")
    var plain = AttributedString()
    for run in line.runs {
      if let shot = run.image {
        out = Text("\(out)\(Text(plain))")
        plain = AttributedString()
        if let image = formulas[shot.source] {
          // (a formula stands on the line of its letters)
          let drop = -max(0, (image.size.height - size * 0.75) / 2)
          let formula = Text(Image(uiImage: image).renderingMode(.template)).baselineOffset(drop)
          out = Text("\(out)\(formula)")
        } else {
          plain += AttributedString(shot.says)
        }
        continue
      }
      var style = run.style
      if bold { style.insert(.bold) }
      var piece = AttributedString(run.text)
      piece.font = font(style, base)
      if let language = run.language { piece.languageIdentifier = language }
      if style.contains(.struck) { piece.strikethroughStyle = .single }
      if style.contains(.underlined) { piece.underlineStyle = .single }
      if style.contains(.high) { piece.baselineOffset = size * 0.34 }
      if style.contains(.low) { piece.baselineOffset = -size * 0.14 }
      if style.contains(.marked) { piece.backgroundColor = Tone.but }
      if style.contains(.blackened) {
        piece.backgroundColor = Tone.ink
        piece.foregroundColor = Tone.ink
      }
      if let link = run.link, let url = link.url {
        piece.link = url
        piece.underlineStyle = .single
        piece.foregroundColor = Tone.deep
      }
      plain += piece
    }
    return Text("\(out)\(Text(plain))")
  }
}

extension Run.Link {
  /// A link within the text has an address of its own, which only the story's page understands.
  var url: URL? {
    switch self {
    case .away(let url): url
    case .within(let name):
      URL(
        string: "cascade-place:"
          + (name.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""))
    case .footnote(let number): URL(string: "cascade-note:\(number)")
    }
  }
}

/// A story's text, block under block, laid out as it comes into sight.
struct ProseView: View {
  let blocks: [Block]
  let letters: Letters
  let colour: Color
  var body: some View {
    LazyVStack(alignment: .leading, spacing: 0) {
      ForEach(blocks) { block in
        BlockView(
          block: block, letters: letters, colour: colour, isFirst: block.id == blocks.first?.id
        )
        .id(block.id)
      }
    }
  }
}

/// Blocks inside something: a quote, a box, a cell.
struct InnerBlocks: View {
  let blocks: [Block]
  let letters: Letters
  let colour: Color
  var small = false
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      ForEach(blocks) { block in
        BlockView(
          block: block, letters: letters, colour: colour, isFirst: block.id == blocks.first?.id,
          isLast: block.id == blocks.last?.id, small: small)
      }
    }
  }
}

private struct BlockView: View {
  let block: Block
  let letters: Letters
  let colour: Color
  var isFirst = false
  var isLast = false
  var small = false
  private func under(_ space: CGFloat) -> CGFloat { isLast ? 0 : space }

  var body: some View {
    switch block.what {
    case .heading(let level, let line):
      LineView(
        line: line, letters: letters, base: level <= 2 && !small ? .name : .small, bold: level > 2
      )
      .accessibilityAddTraits(.isHeader)
      .padding(.top, isFirst ? 0 : 22).padding(.bottom, under(8))
    case .paragraph(let line, let manner):
      LineView(
        line: line, letters: letters,
        base: small || manner == .caption ? .small : manner == .lead ? .lead : .text
      )
      .padding(.bottom, under(small ? 6 : 16))
    case .quote(let inner): plate(inner, Tone.sheet.opacity(0.6), 18)
    case .box(_, let inner): plate(inner, Tone.sheet, 20)
    case .list(let list):
      VStack(alignment: .leading, spacing: small ? 2 : 6) {
        ForEach(list.items) { item in
          HStack(alignment: .firstTextBaseline, spacing: 8) {
            Group {
              if let done = item.isDone {
                Glyph(.check, 16, weight: 2.4).opacity(done ? 1 : 0.25)
                  .accessibilityLabel(done ? "Done" : "Not done")
              } else {
                Text(list.start.map { "\($0 + (item.id - (list.items.first?.id ?? 0)))." } ?? "•")
                  .font(.custom("CascadeRead-Regular", fixedSize: letters.size * (small ? 0.8 : 1)))
                  .monospacedDigit()
              }
            }
            .frame(minWidth: letters.size * 0.9, alignment: .trailing)
            InnerBlocks(blocks: item.blocks, letters: letters, colour: colour, small: small)
          }
        }
      }
      .foregroundStyle(Tone.ink)
      .padding(.bottom, under(16))
    case .terms(let terms):
      VStack(alignment: .leading, spacing: 10) {
        ForEach(terms) { term in
          VStack(alignment: .leading, spacing: 2) {
            ForEach(Array(term.names.enumerated()), id: \.offset) {
              LineView(line: $1, letters: letters, base: small ? .small : .text, bold: true)
            }
            InnerBlocks(blocks: term.blocks, letters: letters, colour: colour, small: small)
              .padding(.leading, 18)
          }
        }
      }
      .padding(.bottom, under(16))
    case .code(let text):
      ScrollView(.horizontal) {
        Text(text).font(.system(size: letters.size * 0.8, design: .monospaced))
          .foregroundStyle(Tone.ink).textSelection(.enabled).fixedSize().padding(16)
      }
      .scrollIndicators(.hidden)
      .background(Tone.sheet, in: .rect(cornerRadius: 16))
      .padding(.bottom, under(16))
    case .rule:
      WaveShape(length: 34, height: 6).stroke(Tone.ink.opacity(0.35), lineWidth: 1.6)
        .frame(width: 102, height: 6).clipped()
        .frame(maxWidth: .infinity).padding(.vertical, 14)
        .accessibilityHidden(true)
    case .picture(let shot):
      VStack(alignment: .leading, spacing: 8) {
        ShotView(shot: shot, colour: colour)
        if let caption = shot.caption, !caption.isEmpty {
          LineView(line: caption, letters: letters, base: .small, colour: Tone.soft)
        }
      }
      .padding(.bottom, under(16))
    case .table(let table):
      VStack(alignment: .leading, spacing: 8) {
        TableView(table: table, letters: letters, colour: colour)
        if let caption = table.caption, !caption.isEmpty {
          LineView(line: caption, letters: letters, base: .small, colour: Tone.soft)
        }
      }
      .padding(.bottom, under(16))
    case .fold(let title, let inner, let open):
      FoldedView(title: title, isOpen: open, inner: inner, letters: letters, colour: colour)
        .padding(.bottom, under(12))
    }
  }
  private func plate(_ inner: [Block], _ ground: Color, _ radius: CGFloat) -> some View {
    InnerBlocks(blocks: inner, letters: letters, colour: colour, small: small)
      .padding(.horizontal, 18).padding(.vertical, 14)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(ground, in: .rect(cornerRadius: radius))
      .padding(.bottom, under(16))
  }
}

/// Words in a row. They go from right to left where they are written so.
struct LineView: View {
  let line: Line
  let letters: Letters
  var base = Letters.Base.text
  var bold = false
  var colour = Tone.ink
  @Environment(\.pictures) private var pictures
  @State private var formulas: [String: UIImage] = [:]

  private var edge: Alignment {
    switch line.side {
    case .centre: .center
    case .far: line.isRightToLeft ? .leading : .trailing
    case .natural: line.isRightToLeft ? .trailing : .leading
    }
  }
  var body: some View {
    letters.words(line, base, bold: bold, formulas: formulas)
      .lineSpacing(letters.size * (base == .small ? 0.16 : base == .name ? 0.02 : 0.26))
      .foregroundStyle(colour)
      .multilineTextAlignment(edge == .center ? .center : edge == .trailing ? .trailing : .leading)
      .textSelection(.enabled)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: edge)
      .task(id: line) {
        for shot in line.runs.compactMap(\.image) where formulas[shot.source] == nil {
          guard let picture = Picture(source: shot.source) else { continue }
          formulas[shot.source] = await pictures?.image(
            picture, side: max(shot.width ?? 200, shot.height ?? 40))
        }
      }
  }
}

/// A picture in a text. Its room is kept until it comes, and with no signal its words stand in it.
struct ShotView: View {
  let shot: Block.Image
  let colour: Color
  @Environment(\.pictures) private var pictures
  @Environment(\.openURL) private var open
  @State private var image: UIImage?
  @State private var failed = false

  private var picture: Picture { Picture(source: shot.source) ?? .inText(shot.source) }
  private var shape: CGFloat {
    if let wide = shot.width, let high = shot.height, wide > 0, high > 0 { return wide / high }
    if let image { return image.size.width / max(1, image.size.height) }
    return 1.5
  }
  var body: some View {
    let image = image ?? pictures?.now(picture, side: 360)
    ZStack {
      if let image {
        Image(uiImage: image).renderingMode(shot.isFormula ? .template : .original).resizable()
          .foregroundStyle(Tone.ink).transition(.opacity)
      } else {
        Blank(height: nil, colour: colour.opacity(0.6), radius: 16)
        if failed {
          Text(shot.says.isEmpty ? "This picture comes when there is signal." : shot.says)
            .ui(14, .medium).foregroundStyle(Tone.soft).padding(16).multilineTextAlignment(.center)
        }
      }
    }
    .aspectRatio(max(0.4, min(4, shape)), contentMode: .fit)
    .frame(maxWidth: shot.width.map { max(120, CGFloat($0)) } ?? .infinity, maxHeight: 620)
    .clipShape(.rect(cornerRadius: shot.isFormula ? 0 : 16))
    .frame(maxWidth: .infinity)
    .contentShape(.rect)
    .onTapGesture { if let url = shot.link?.url { open(url) } }
    .accessibilityElement().accessibilityLabel(shot.says.isEmpty ? "Picture" : shot.says)
    .accessibilityAddTraits(.isImage)
    .task(id: shot.source) {
      let sign = Task {
        try? await Task.sleep(for: .seconds(3))
        if !Task.isCancelled { failed = true }
      }
      defer { sign.cancel() }
      guard let got = await pictures?.image(picture, side: 360) else {
        failed = true
        return
      }
      withAnimation(Motion.isStill ? nil : .easeOut(duration: 0.3)) { self.image = got }
    }
  }
}

/// A table scrolls inside its own sheet, never the page.
private struct TableView: View {
  let table: Block.Table
  let letters: Letters
  let colour: Color
  @State private var wide: CGFloat = 340
  var body: some View {
    ScrollView(.horizontal) {
      Grid(alignment: .topLeading, horizontalSpacing: 0, verticalSpacing: 0) {
        ForEach(table.rows) { row in
          if row.id != table.rows.first?.id {
            Tone.line.frame(height: 1).gridCellUnsizedAxes(.horizontal)
          }
          GridRow {
            ForEach(row.cells) { cell in
              InnerBlocks(blocks: cell.blocks, letters: letters, colour: colour, small: true)
                .fontWeight(cell.isHead ? .bold : nil)
                .frame(minWidth: 60, maxWidth: table.columns > 2 ? 200 : 260, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 14).padding(.vertical, 8)
                .gridCellColumns(max(1, cell.columns))
            }
          }
        }
      }
      .frame(minWidth: wide, alignment: .leading)
    }
    .onGeometryChange(for: CGFloat.self) {
      $0.size.width
    } action: {
      wide = $0
    }
    .scrollIndicators(.hidden)
    .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
    .background(Tone.sheet, in: .rect(cornerRadius: 16))
    .clipShape(.rect(cornerRadius: 16))
  }
}

/// A fold in a text: it opens in its place.
private struct FoldedView: View {
  let title: Line
  @State private var isOpen: Bool
  let inner: [Block]
  let letters: Letters
  let colour: Color
  init(title: Line, isOpen: Bool, inner: [Block], letters: Letters, colour: Color) {
    self.title = title
    _isOpen = State(initialValue: isOpen)
    self.inner = inner
    self.letters = letters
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
          letters.words(title.isEmpty ? Line([Run("More")]) : title, .small, bold: true)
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
        InnerBlocks(blocks: inner, letters: letters, colour: colour)
          .padding(.horizontal, 18).padding(.bottom, 14)
          .transition(.opacity)
      }
    }
    .foregroundStyle(Tone.ink)
    .background(Tone.sheet, in: .rect(cornerRadius: 20))
    .clipShape(.rect(cornerRadius: 20))
  }
}
