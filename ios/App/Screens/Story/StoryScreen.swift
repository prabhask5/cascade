import Core
import SwiftUI
import UIKit

/// A story: its picture, over which the page with its name and its text slides, and a foot that says how far it is.
struct StoryScreen: View {
  let desk: Desk
  let page: StoryPage
  let id: String
  private var layer: Layer { page.layer }
  @State private var text: Written?
  @State private var why: Store.NoText?
  @State private var series: Series?
  @State private var reading: Reading?
  @State private var place = 0.0
  @State private var at = ScrollPosition()
  @State private var isScrolled = false
  @State private var waits = false
  @State private var isAtPlace = false
  @State private var footnote: Written.Footnote?
  @State private var away: AwayLink?
  @State private var ribbon: RibbonState?
  @State private var turn = 0
  @State private var writes = false
  @State private var measured = Measured()
  @Environment(\.dynamicTypeSize) private var type
  @Environment(\.scenePhase) private var phase
  @Environment(\.accessibilityReduceMotion) private var still

  /// What the last scroll said, read when it is needed and never watched.
  @MainActor private final class Measured {
    var content = 0.0
    var screen = 0.0
  }
  struct AwayLink: Identifiable {
    let url: URL
    var id: String { url.absoluteString }
  }
  private enum RibbonState { case hangs, falls, leaves }

  var body: some View {
    if let story = desk.library.stories[id] {
      whole(story)
    } else {
      EmptyPage(.nothing, "It is not here any more", "It was taken away on another device.", "Back")
      {
        desk.closeStory()
      }
      .padding(Measure.margin).frame(maxHeight: .infinity).background(Tone.ground)
    }
  }

  private func ground(_ story: Story) -> Color {
    Tone.ground.mix(with: story.kind.colour, by: story.kind.tint, in: .perceptual)
  }
  private func high(_ story: Story) -> CGFloat {
    switch story.kind {
    case .scp: 290
    case .tale, .group: 360
    case .wiki, .feed: 300
    }
  }

  private func whole(_ story: Story) -> some View {
    let ground = ground(story)
    let high = high(story)
    return ZStack(alignment: .top) {
      ground
      ArtView(
        picture: .wide(story.art), colour: story.kind.colour,
        position: ArtView.position(story.art), side: 430
      )
      .frame(height: high + 28).padding(.horizontal, -14).offset(y: -14)
      .overlay(alignment: .top) { CardPicture(story: story, page: page, wide: desk.size.width) }
      .overlay(alignment: .topTrailing) { hanging(story) }
      ScrollViewReader { to in
        ScrollView {
          VStack(spacing: 0) {
            Color.clear.frame(height: high - 54).accessibilityHidden(true)
            CutEdge().fill(ground).frame(height: 35).padding(.bottom, -1)
              .shadow(color: Tone.shade, radius: 5, y: -5)
            words(story, ground, to)
              .padding(.horizontal, Measure.text).padding(.bottom, 160)
              .frame(maxWidth: .infinity, minHeight: 640, alignment: .topLeading)
              .background(ground)
              .modifier(Comes(layer: layer, from: 0.22, to: 0.55))
          }
        }
        // (its cut edge begins where the picture of the card ends, and stays there)
        .modifier(Comes(layer: layer, from: 0, to: 0.12, up: lower(high)))
        .scrollPosition($at)
        .scrollIndicators(.hidden)
        .onScrollGeometryChange(for: Scrolled.self) {
          Scrolled(
            y: ($0.contentOffset.y + $0.contentInsets.top).rounded(),
            content: $0.contentSize.height + $0.contentInsets.bottom,
            screen: $0.containerSize.height)
        } action: { _, now in
          scrolled(now, story)
        }
      }
      LinearGradient(
        colors: [ground, ground.opacity(0)], startPoint: .init(x: 0.5, y: 0.35), endPoint: .bottom
      )
      .frame(height: 118).opacity(isScrolled ? 1 : 0)
      .animation(.easeOut(duration: 0.25), value: isScrolled).allowsHitTesting(false)
      FootWaves(
        colours: [story.kind.colour, story.kind.colour, story.kind.colour], height: 92,
        ground: ground,
        rests: !layer.isOpen
      )
      .modifier(Comes(layer: layer, from: 0.35, to: 0.8))
      keys(story).modifier(Comes(layer: layer, from: 0.45, to: 0.9, scale: 0.8))
      foot(story).modifier(Comes(layer: layer, from: 0.45, to: 0.9, scale: 0.8))
      CardGhost(story: story, page: page, wide: desk.size.width)
    }
    .ignoresSafeArea()
    .gesture(EdgeBack(layer: layer))
    // (by the edge of the screen, too: what was read is told before the page looks for its place)
    .onChange(of: layer.isOpen) { _, isOpen in if !isOpen { tell(isLeaving: true) } }
    .task(id: turn) { await fetch(story) }
    .task { series = story.kind == .tale ? try? await desk.store.server?.series(of: id) : nil }
    .onAppear {
      if reading == nil { reading = Reading(story) }
      place = story.isFinished ? 1 : story.place
      if story.isSaved { ribbon = .hangs }
    }
    .onDisappear { tell(isLeaving: true) }
    .onChange(of: phase) { if phase != .active { tell(isLeaving: true) } }
    .onChange(of: story.isSaved) { _, saved in hang(saved) }
    .onChange(of: desk.store.hasSignal) { _, has in if has, text == nil { turn += 1 } }
    .task {
      // (read for 25 seconds it is begun, scrolled or not)
      try? await Task.sleep(for: .seconds(25.5))
      if !Task.isCancelled { tell() }
    }
    .environment(\.openURL, OpenURLAction { open($0) })
    .sheet(item: $footnote) { FootnoteSheet(note: $0, letters: letters, colour: story.kind.colour) }
    .sheet(item: $away) { SafariSheet(url: $0.url).ignoresSafeArea() }
  }
  private struct Scrolled: Equatable { let y, content, screen: CGFloat }
  private var lineHeight: CGFloat { CGFloat(desk.library.settings.textSize) * 1.55 }
  private func lower(_ high: CGFloat) -> CGFloat {
    guard case .card(let picture) = page.place.look, page.place.box.width > 1 else { return 60 }
    return picture * desk.size.width / page.place.box.width - (high - 54) - 22
  }
  private var letters: Letters { Letters(size: desk.library.settings.textSize, type: type) }

  // MARK: The page

  @ViewBuilder private func words(_ story: Story, _ ground: Color, _ to: ScrollViewProxy)
    -> some View
  {
    VStack(alignment: .leading, spacing: 0) {
      Text("\(from(story)), \(story.minutes) min").ui(14, .semibold, like: .footnote)
        .foregroundStyle(Tone.soft)
      let long = story.title.count
      Text(story.title)
        .font(Face.name(long > 46 ? 30 : long > 24 ? 38 : 44, .largeTitle))
        .foregroundStyle(Tone.ink).lineSpacing(-2)
        .multilineTextAlignment(story.title.isRightToLeft ? .trailing : .leading)
        .frame(maxWidth: .infinity, alignment: story.title.isRightToLeft ? .trailing : .leading)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityAddTraits(.isHeader)
        .padding(.top, 4).padding(.bottom, 12)
        .accessibilityIdentifier("story-title")
      tags(story)
      if let text {
        if text.blocks.count < 140 {
          InnerBlocks(blocks: text.blocks, letters: letters, colour: story.kind.colour)
            .overlay(alignment: .top) { if writes { Writes(ground: ground, line: lineHeight) } }
        } else {
          ProseView(blocks: text.blocks, letters: letters, colour: story.kind.colour)
            .overlay(alignment: .top) { if writes { Writes(ground: ground, line: lineHeight) } }
        }
        end(story, ground)
      } else if let why {
        missing(story, why)
      } else {
        Bones(colour: story.kind.colour)
      }
    }
    .onChange(of: text == nil) { goThere(to) }
  }
  private func from(_ story: Story) -> String {
    switch story.kind {
    case .scp: "SCP"
    case .tale: "SCP tale"
    case .group: "SCP group piece"
    case .wiki, .feed: story.label
    }
  }
  @ViewBuilder private func tags(_ story: Story) -> some View {
    let all: [(String, Color)] = [
      story.grade.map { ($0, Self.colour(ofGrade: $0)) },
      story.kind == .scp ? ("SCP page", Tone.sheet) : nil,
      series?.series.map { ($0, Tone.sheet) },
      story.kind != .wiki && story.kind != .feed
        ? story.author.map { ("by \($0)", Tone.sheet) } : nil,
    ].compactMap(\.self)
    if !all.isEmpty {
      Flow(spacing: 8) {
        ForEach(all, id: \.0) { name, colour in
          Text(name).ui(14, .semibold, like: .footnote).foregroundStyle(Tone.ink)
            .padding(.horizontal, 12).padding(.vertical, 7)
            .background(colour, in: .rect(cornerRadius: 12))
        }
      }
      .padding(.bottom, 16)
    }
  }
  static func colour(ofGrade grade: String) -> Color {
    switch grade {
    case "Safe": Tone.pis
    case "Euclid": Tone.but
    case "Keter": Tone.apr
    case "Thaumiel": Tone.aqua
    case "Explained": Tone.peri
    case "Neutralized": Tone.sheet
    default: Tone.lil
    }
  }

  @ViewBuilder private func end(_ story: Story, _ ground: Color) -> some View {
    VStack(alignment: .leading, spacing: 12) {
      if let next = series?.next {
        Button {
          desk.goOn(to: next)
        } label: {
          HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
              Text("Next in this series").ui(13, .semibold, like: .footnote).foregroundStyle(
                Tone.soft)
              Text(next.title).font(Face.name(19)).foregroundStyle(Tone.ink)
                .multilineTextAlignment(.leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Glyph(.next, 22, weight: 2.2).foregroundStyle(Tone.ink)
          }
          .padding(16)
          .waits(desk.presses.shows("entry-\(next.key)"), in: .rect(cornerRadius: 20))
          .background(Tone.sheet, in: .rect(cornerRadius: 20))
        }
        .buttonStyle(Gives(to: 0.97))
        .accessibilityIdentifier("next-in-series")
      }
      VStack(alignment: .leading, spacing: 8) {
        let by = story.author.map { "By \($0). " } ?? ""
        Text(by + story.credit).ui(14, .regular).foregroundStyle(Tone.soft)
        if let url = URL(string: story.url) {
          Button("Open the original") { away = AwayLink(url: url) }
            .ui(15, .bold).foregroundStyle(Tone.deep).underline().frame(minHeight: 44)
        }
      }
    }
    .padding(.top, 20)
  }
  @ViewBuilder private func missing(_ story: Story, _ why: Store.NoText) -> some View {
    switch why {
    case .notHere:
      EmptyPage(
        .nothing, "Not on this phone yet",
        "It was picked on another device. It opens when there is signal.",
        story.isSaved ? nil : "Save it"
      ) { desk.keep(story, true) }
    case .notCome(let text):
      EmptyPage(.nothing, "Its text did not come", text, "Try again", waits: waits) {
        guard !waits else { return }
        waits = true
        turn += 1
      }
    }
  }

  // MARK: Over the page

  private func keys(_ story: Story) -> some View {
    GlassEffectContainer(spacing: 8) {
      HStack(spacing: 8) {
        RoundKey(.back, "Back") { back() }.accessibilityIdentifier("back")
        Spacer()
        Button {
          Haptics.shared.play(.tap)
          Sounds.shared.play(.paper)
          desk.sheet = .textSize
        } label: {
          Text("Aa").font(.system(size: 17, weight: .bold)).foregroundStyle(Tone.ink)
            .frame(width: 44, height: 44).glassy(Tone.glass, in: .circle)
        }
        .buttonStyle(Gives()).accessibilityLabel("Text size")
        RoundKey(
          .bookmark, story.isSaved ? "Take it out of Saved" : "Save it", filled: story.isSaved
        ) {
          desk.keep(story, !story.isSaved)
        }
        .accessibilityIdentifier("bookmark")
      }
    }
    .padding(.horizontal, Measure.margin).padding(.top, Measure.keys)
  }
  private func foot(_ story: Story) -> some View {
    HStack(spacing: 10) {
      StillRiver(
        place: text == nil ? story.place : place, boat: 12, line: 8, colour: Tone.ink.opacity(0.22)
      )
      .frame(width: 96, height: 40)
      let left = story.minutesLeft(at: story.isFinished ? 0 : place)
      Text(place > 0.03 && !story.isFinished ? "\(left) min left" : "\(story.minutes) min")
        .ui(14, .semibold, like: .footnote).monospacedDigit().lineLimit(1).fixedSize()
        .contentTransition(.numericText())
      Spacer(minLength: 0)
      Button {
        if story.isFinished { desk.putBack(story) } else { finish(story) }
      } label: {
        Text(story.isFinished ? "Put it back" : "Done with it").font(Face.name(18)).lineLimit(1)
          .minimumScaleFactor(0.8)
          .padding(.horizontal, 20).frame(height: 54)
          .background(story.kind.colour, in: .capsule)
      }
      .buttonStyle(Gives())
      .accessibilityIdentifier("finish")
    }
    .foregroundStyle(Tone.ink)
    .padding(.leading, 14).padding(.trailing, 7)
    .frame(height: 68)
    .wordGlass(in: .capsule)
    .dynamicTypeSize(...DynamicTypeSize.xLarge)
    .padding(.horizontal, Measure.glass).padding(.bottom, Measure.glass)
    .frame(maxHeight: .infinity, alignment: .bottom)
  }
  @ViewBuilder private func hanging(_ story: Story) -> some View {
    if let ribbon {
      Ribbon().frame(width: 26, height: 100)
        .modifier(Falls(falls: ribbon == .falls, leaves: ribbon == .leaves, still: still))
        .padding(.trailing, 50).padding(.top, 124)
    }
  }
  private func hang(_ saved: Bool) {
    guard !still, !Motion.isStill else {
      ribbon = saved ? .hangs : nil
      return
    }
    ribbon = saved ? .falls : .leaves
    guard !saved else { return }
    Task {
      try? await Task.sleep(for: .milliseconds(400))
      if ribbon == .leaves { ribbon = nil }
    }
  }

  // MARK: What happens

  private func fetch(_ story: Story) async {
    do throws(Store.NoText) {
      let got = try await desk.store.text(of: id)
      waits = false
      why = nil
      // (from its beginning it is written line by line; further down it is there)
      writes = text == nil && !still && !Motion.isStill && (reading?.start ?? 0) <= 0
      text = got
      if writes {
        Task {
          try? await Task.sleep(for: .seconds(Writes.length))
          writes = false
        }
      }
    } catch {
      let no = error
      waits = false
      if Task.isCancelled { return }
      if why != nil { Haptics.shared.play(.error) }
      withAnimation(Move.or(.easeOut(duration: 0.25))) { why = no }
    }
  }
  /// Opens where one was.
  private func goThere(_ to: ScrollViewProxy) {
    guard let text, let start = reading?.start, start > 0, !isAtPlace else {
      isAtPlace = true
      return
    }
    Task {
      // (once the text is laid out, and not the bars that stood in its place)
      let before = measured.content
      for _ in 0..<20 where measured.content == before {
        try? await Task.sleep(for: .milliseconds(25))
      }
      try? await Task.sleep(for: .milliseconds(50))
      if text.blocks.count < 140 {
        at.scrollTo(y: start * max(0, measured.content - measured.screen))
      } else {
        let all = text.blocks.reduce(0) { $0 + $1.text.count + 40 }
        var sum = 0
        for block in text.blocks {
          sum += block.text.count + 40
          if Double(sum) >= start * Double(all) {
            to.scrollTo(block.id, anchor: .top)
            break
          }
        }
      }
      try? await Task.sleep(for: .milliseconds(120))
      isAtPlace = true
    }
  }
  private func scrolled(_ now: Scrolled, _ story: Story) {
    measured.content = now.content
    measured.screen = now.screen
    if (now.y > 8) != isScrolled { isScrolled = now.y > 8 }
    guard isAtPlace, text != nil, !story.isFinished else { return }
    let new = Reading.place(offset: now.y, content: now.content, screen: now.screen)
    // (to the hundredth: the foot need not be drawn more often)
    if abs(new - place) >= 0.01 || new == 1 && place != 1 { place = new }
    tell()
  }
  private func tell(isLeaving: Bool = false) {
    guard var now = reading else { return }
    let step = now.at(isAtPlace ? place : now.start, isLeaving: isLeaving)
    reading = now
    if !step.isNothing { desk.store.read(id, step) }
  }
  private func back() {
    tell(isLeaving: true)
    desk.closeStory()
  }
  /// The page folds up into its card, which folds into a boat.
  private func finish(_ story: Story) {
    // (it is done with: how far it was read is not told any more)
    reading = nil
    desk.finishOpen(story)
  }
  private func open(_ url: URL) -> OpenURLAction.Result {
    switch url.scheme {
    case "cascade-note":
      footnote = text?.footnotes.first {
        "\($0.id)" == url.absoluteString.dropFirst("cascade-note:".count)
      }
    case "cascade-place":
      let name =
        String(url.absoluteString.dropFirst("cascade-place:".count)).removingPercentEncoding ?? ""
      if let block = text?.places[name], let all = text {
        // (to the part of the text where it is)
        let before = all.blocks.prefix { $0.id < block }.reduce(0) { $0 + $1.text.count + 40 }
        let whole = max(1, all.blocks.reduce(0) { $0 + $1.text.count + 40 })
        withAnimation(Move.page) {
          at.scrollTo(
            y: Double(before) / Double(whole) * max(0, measured.content - measured.screen))
        }
      }
    case "http", "https": away = AwayLink(url: url)
    default: return .systemAction
    }
    return .handled
  }
}

/// The picture of the card over the page's own, which is cut otherwise: one goes as the other comes.
private struct CardPicture: View {
  let story: Story
  let page: StoryPage
  let wide: CGFloat
  var body: some View {
    if case .card(let high) = page.place.look, page.place.box.width > 1 {
      ArtView(
        picture: .card(story.art), colour: story.kind.colour,
        position: ArtView.position(story.art)
      )
      .frame(width: wide, height: high * wide / page.place.box.width)
      .modifier(Comes(layer: page.layer, from: 0.06, to: 0.4, goes: true))
    }
  }
}
/// The words of the card, which are gone before the page's own come.
private struct CardGhost: View {
  let story: Story
  let page: StoryPage
  let wide: CGFloat
  var body: some View {
    let box = page.place.box
    if box.width > 1 {
      Group {
        switch page.place.look {
        case .card(let high):
          CardWords(story: story).frame(maxHeight: .infinity, alignment: .top)
            .background(Tone.sheet).padding(.top, high)
        case .strip: CarryFace(story: story).background(story.kind.colour)
        case .plain, .key: EmptyView()
        }
      }
      .frame(width: box.width, height: box.height, alignment: .top)
      .scaleEffect(wide / box.width, anchor: .topLeading)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .modifier(Comes(layer: page.layer, from: 0, to: 0.24, goes: true))
      .allowsHitTesting(false).accessibilityHidden(true)
    }
  }
}

/// Strips of the page's own paper lie over the first lines and are drawn away to the right, one after another. Only
/// what one sees at first: the text under them is whole, and nothing of it is masked.
private struct Writes: View {
  static let lines = 20
  static let length = Double(lines) * 0.07 + 0.62
  let ground: Color
  let line: CGFloat
  @State private var time = 0.0
  var body: some View {
    Strips(time: time, line: line).fill(ground)
      .frame(height: CGFloat(Self.lines) * line).padding(.horizontal, -4)
      .allowsHitTesting(false).accessibilityHidden(true)
      .onAppear { withAnimation(.linear(duration: Self.length)) { time = Self.length } }
  }
  private nonisolated struct Strips: Shape {
    var time: Double
    let line: CGFloat
    var animatableData: Double {
      get { time }
      set { time = newValue }
    }
    func path(in box: CGRect) -> Path {
      var path = Path()
      for at in 0..<Int((box.height / line).rounded()) {
        let t = eo((time - Double(at) * 0.07) / 0.62)
        guard t < 1 else { continue }
        path.addRect(
          CGRect(
            x: box.minX + box.width * t, y: box.minY + CGFloat(at) * line,
            width: box.width * (1 - t), height: line + 0.5))
      }
      return path
    }
  }
}

/// It falls from above, swings, and hangs.
private struct Falls: ViewModifier {
  let falls: Bool
  let leaves: Bool
  let still: Bool
  func body(content: Content) -> some View {
    content
      .keyframeAnimator(initialValue: (y: CGFloat(0), turn: 0.0), trigger: falls) { view, at in
        view.rotationEffect(.degrees(at.turn), anchor: .top).offset(y: at.y)
      } keyframes: { _ in
        KeyframeTrack(\.y) {
          MoveKeyframe(falls ? -220 : 0)
          CubicKeyframe(14, duration: 0.357)
          SpringKeyframe(0, duration: 0.69, spring: .bouncy)
        }
        KeyframeTrack(\.turn) {
          MoveKeyframe(falls ? -4 : 0)
          CubicKeyframe(-4, duration: 0.357)
          CubicKeyframe(7, duration: 0.168)
          CubicKeyframe(-5, duration: 0.168)
          CubicKeyframe(2.5, duration: 0.168)
          CubicKeyframe(0, duration: 0.189)
        }
      }
      .offset(y: leaves ? -240 : 0)
      .animation(.timingCurve(0.5, -0.1, 0.8, 0.4, duration: 0.38), value: leaves)
  }
}

/// Bars of paper in the place of lines, and a light over them all.
private struct Bones: View {
  let colour: Color
  @State private var shows = false
  var body: some View {
    VStack(alignment: .leading, spacing: 15) {
      ForEach(0..<9, id: \.self) { at in
        Blank(height: 13, colour: colour.opacity(0.8))
          .padding(.trailing, [0, 24, 8, 150, 0, 40, 12, 60, 200][at])
      }
    }
    .padding(.top, 6)
    .opacity(shows || Motion.isStill ? 1 : 0)
    .task {
      try? await Task.sleep(for: .milliseconds(120))
      withAnimation(.easeOut(duration: 0.2)) { shows = true }
    }
    .accessibilityElement().accessibilityLabel("Its text is on its way")
  }
}

/// Things in a row, and in the next row where they do not fit.
struct Flow: SwiftUI.Layout {
  var spacing: CGFloat = 8
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Void) -> CGSize {
    place(in: proposal.width ?? .infinity, subviews).1
  }
  func placeSubviews(
    in box: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Void
  ) {
    for (view, at) in zip(subviews, place(in: box.width, subviews).0) {
      view.place(
        at: CGPoint(x: box.minX + at.x, y: box.minY + at.y),
        proposal: .init(width: box.width, height: nil))
    }
  }
  private func place(in width: CGFloat, _ views: Subviews) -> ([CGPoint], CGSize) {
    var (x, y, row, wide): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
    var all: [CGPoint] = []
    for view in views {
      let size = view.sizeThatFits(.init(width: width.isFinite ? width : nil, height: nil))
      if x > 0, x + size.width > width {
        x = 0
        y += row + spacing
        row = 0
      }
      all.append(CGPoint(x: x, y: y))
      x += size.width + spacing
      row = max(row, size.height)
      wide = max(wide, x - spacing)
    }
    return (all, CGSize(width: wide, height: y + row))
  }
}

private struct FootnoteSheet: View {
  let note: Written.Footnote
  let letters: Letters
  let colour: Color
  var body: some View {
    ScrollView {
      InnerBlocks(blocks: note.blocks, letters: letters, colour: colour).padding(24)
    }
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.visible)
  }
}
