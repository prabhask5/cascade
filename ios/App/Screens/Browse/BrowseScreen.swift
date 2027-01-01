import Core
import SwiftUI
import Wire

/// What Browse shows, kept while the app lives.
@MainActor @Observable final class BrowseModel {
  var filter = Library.Filter.all { didSet { if filter != oldValue { library = nil } } }
  /// Under SCP: its pages, tales and groups, of the whole library.
  var library: Kind? { didSet { if library != oldValue { begin() } } }
  var grade: String? { didSet { if grade != oldValue { begin() } } }
  private(set) var entries: [Entry] = []
  private(set) var counts: Counts?
  private(set) var isLooking = false
  private(set) var hasMore = false
  private(set) var failed = false
  private var turn = 0
  /// While new ones are fetched only these lie on the table: the others come with the boat.
  private(set) var table: Set<String>?
  func holds(_ library: Library) { table = Set(library.browse(.all).map(\.id)) }
  /// The new ones, the topmost first.
  func letsGo(_ library: Library) -> [String] {
    guard let table else { return [] }
    self.table = nil
    return library.browse(filter).map(\.id).filter { !table.contains($0) }
  }

  static let grades = [
    "Safe", "Euclid", "Keter", "Thaumiel", "Neutralized", "Explained", "Esoteric", "Pending",
  ]

  private func begin() {
    turn += 1
    hasMore = library != nil
    isLooking = false
    failed = false
    if library == nil { entries = [] }
  }
  func count(_ store: Store) async {
    counts = store.counts ?? counts
    await store.lookAtCounts()
    counts = store.counts ?? counts
  }
  /// The first fifty, and the next ones near the end.
  func more(_ store: Store, first: Bool = false) async {
    guard let library, !isLooking, first || hasMore else { return }
    let mine = turn
    isLooking = true
    let got = try? await store.server?.catalogue(
      kind: library, grade: library == .scp ? grade : nil, after: first ? nil : entries.last)
    guard mine == turn else { return }
    isLooking = false
    guard let got else {
      failed = true
      if first { entries = [] }
      hasMore = false
      return
    }
    failed = false
    if first { entries = got } else { entries += got }
    hasMore = got.count >= 50
  }
  #if STEPS
    func pretend(_ kind: Kind, _ entries: [Entry], _ counts: Counts) {
      filter = .scp
      library = kind
      self.entries = entries
      self.counts = counts
      hasMore = false
    }
  #endif
}

struct BrowseScreen: View {
  let desk: Desk
  let model: BrowseModel
  @State private var pull = Pull()
  @State private var endAsked = false
  /// What a finger does at the top of the page, and the trip that follows.
  @MainActor @Observable final class Pull {
    /// How far the page has gone down by itself.
    var held: CGFloat = 0
    var over: CGFloat = 0
    /// From letting go until the page is closed again.
    var isAway = false
    @ObservationIgnored var far = false
    @ObservationIgnored let sea = SeaModel()
  }

  private var library: Library { desk.library }
  /// A feed whose site does not answer, where its stories are looked at.
  private var quiet: Source? {
    model.filter == .feed ? library.activeSources.first { $0.isOn && $0.trouble != nil } : nil
  }
  private var stories: [Story] {
    let all = library.browse(model.filter)
    guard let table = model.table else { return all }
    return all.filter { table.contains($0.id) }
  }

  var body: some View {
    ZStack(alignment: .top) {
      PullSea(pull: pull)
      page
        .background { PullGround(pull: pull) }
        .modifier(PullHeld(pull: pull))
      FootWaves()
    }
    .background(Tone.ground.ignoresSafeArea())
  }

  private var page: some View {
    ScrollViewReader { to in
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          HStack(alignment: .top) {
            PageTitle("Browse").id("top")
            RoundKey(.gear, "Settings") { desk.show(.list) }
              .accessibilityIdentifier("settings").offset(y: -6)
          }
          .padding(.top, 4)
          LazyVStack(alignment: .leading, spacing: 0, pinnedViews: .sectionHeaders) {
            Section {
              content
            } header: {
              Chips(
                [
                  (.all, "All"), (.wiki, "Wikipedia"), (.scp, "SCP"), (.tale, "Tales"),
                  (.feed, "Feeds"),
                ],
                chosen: model.filter
              ) { new in
                Haptics.shared.play(.tick)
                Sounds.shared.play(.drop)
                withAnimation(Move.house(450)) { model.filter = new }
              }
              .padding(.bottom, 14)
            }
          }
        }
        .padding(.horizontal, Measure.margin)
        .padding(.bottom, Measure.foot)
      }
      .scrollIndicators(.hidden)
      .onScrollGeometryChange(for: CGFloat.self) {
        $0.contentOffset.y + $0.contentInsets.top
      } action: {
        _, y in
        scrolled(y)
      }
      .onScrollPhaseChange { was, now in
        if was == .interacting, now != .interacting {
          let go = pull.over > 104
          if go { fetch() }
        }
      }
      .onChange(of: desk.bar.tops) {
        if desk.tab == .browse { withAnimation(Move.page) { to.scrollTo("top", anchor: .top) } }
      }
      .onScrollGeometryChange(for: Bool.self) {
        $0.contentSize.height - $0.visibleRect.maxY < $0.containerSize.height * 1.5
      } action: { _, near in
        if near { nearTheEnd() }
      }
    }
  }

  @ViewBuilder private var content: some View {
    if let quiet { quietNote(quiet) }
    if model.filter == .scp { libraryChips }
    if model.library == nil {
      let carry = library.carryOn
      if model.filter == .all, !carry.isEmpty {
        CarryOnRow(desk: desk, carry: carry).grey(!desk.store.hasSignal)
      }
      table
    } else {
      LibraryList(desk: desk, model: model)
    }
  }

  @ViewBuilder private var table: some View {
    let stories = stories
    if desk.store.stage == .opening {
      BlankTable()
    } else if !library.hasSource {
      EmptyPage(
        .sources, "What do you like?",
        "Nothing is switched on yet, so there is nothing to put on the table.",
        "Choose"
      ) { desk.show(.sources) }
    } else if stories.isEmpty {
      let here = desk.store.hasSignal
      EmptyPage(
        .seen, "You have seen it all",
        here
          ? "New things are cut every hour."
          : model.filter == .all
            ? "Nothing is left on this phone. More comes when there is signal."
            : "Nothing of this kind is left on this phone. More comes when there is signal.",
        here ? "Fetch more now" : nil, waits: desk.presses.shows("more")
      ) { more() }
    } else {
      Table(items: stories, height: \.guessedHeight) { story in
        Card(story: story, desk: desk)
          // (what goes by a hand is in the air by then: nothing of it stays behind)
          .transition(
            .asymmetric(insertion: .scale(scale: 0.9).combined(with: .opacity), removal: .opacity))
      }
      .grey(!desk.store.hasSignal)
      Key("Fetch more now", .glass, waits: desk.presses.shows("more"), wide: false) { more() }
        .frame(maxWidth: .infinity).padding(.top, 24)
        .accessibilityIdentifier("more")
    }
  }

  @ViewBuilder private var libraryChips: some View {
    VStack(spacing: 8) {
      let count = { (kind: Kind) in
        model.counts?.of(kind).map { " " + Words.number($0) } ?? ""
      }
      Chips(
        [
          (Kind.scp, "Pages" + count(.scp)), (.tale, "Tales" + count(.tale)),
          (.group, "Groups" + count(.group)),
        ]
        .map { (Optional($0.0), $0.1) },
        chosen: model.library, small: true
      ) { new in
        Haptics.shared.play(.tick)
        withAnimation(Move.house(450)) { model.library = new }
      }
      if model.library == .scp {
        Chips(
          [(nil, "Any class")] + BrowseModel.grades.map { (Optional($0), $0) }, chosen: model.grade,
          small: true
        ) { model.grade = $0 }
      }
      if model.library != nil {
        Button("Back to what is on the table") {
          withAnimation(Move.house(450)) { model.library = nil }
        }
        .ui(14, .semibold).foregroundStyle(Tone.deep).frame(minHeight: 44)
      }
    }
    .padding(.bottom, 14)
    .task { await model.count(desk.store) }
  }

  private func quietNote(_ source: Source) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Text("\(source.title) is quiet").font(Face.name(19))
      Text("Its site is not answering. Its last posts are still here. It is tried again by itself.")
        .ui(14, .regular).foregroundStyle(Tone.soft)
      SmallKey("Try now", waits: desk.presses.shows("check-\(source.id)")) {
        desk.ask("check-\(source.id)") { _ = try await desk.store.check(source: source.id) }
      }
      .padding(.top, 6)
    }
    .foregroundStyle(Tone.ink)
    .padding(16).frame(maxWidth: .infinity, alignment: .leading)
    .background(Tone.pis, in: .rect(cornerRadius: 20))
    .padding(.bottom, 14)
  }

  // MARK: Pulled

  private func scrolled(_ y: CGFloat) {
    desk.bar.scrolled(to: y)
    desk.isDown = y > 60
    let over = max(0, -y)
    guard over != pull.over else { return }
    pull.over = over
    guard !pull.isAway else { return }
    let far = over > 104
    if far != pull.far {
      pull.far = far
      if far {
        Haptics.shared.play(.thud)
        Sounds.shared.play(.plop)
        pull.sea.touched()
      }
    }
  }
  private func fetch() {
    guard !pull.isAway else { return }
    guard desk.store.hasSignal else { return desk.sayNoSignal() }
    desk.presses.press("pull") {
      Haptics.shared.play(.rise)
      Sounds.shared.play(.wave)
      pull.isAway = true
      pull.far = false
      model.holds(library)
      withAnimation(Move.house(500)) { pull.held = 136 }
      pull.sea.leaves()
      let began = ContinuousClock.now
      let dealt = await desk.deal(below: false, kind: model.filter)
      try? await Task.sleep(until: began + .milliseconds(900), clock: .continuous)
      pull.sea.returns()
      try? await Task.sleep(for: .milliseconds(Move.isLess ? 100 : 950))
      // (the boat is there: the page closes, and what it brought is thrown from it)
      withAnimation(Move.house(500)) {
        pull.held = 0
      } completion: {
        pull.isAway = false
      }
      comes(from: -260)
      if dealt > 0 {
        Haptics.shared.play(.success)
        Sounds.shared.play(.twoBars)
      }
    }
  }
  private func comes(from y: CGFloat) {
    withAnimation(Move.house(500)) { desk.deals(model.letsGo(library), from: y) }
  }
  private func more() {
    desk.presses.press("more") {
      model.holds(library)
      _ = await desk.deal(below: true, kind: model.filter)
      comes(from: 320)
    }
  }
  private func nearTheEnd() {
    if model.library != nil {
      Task { await model.more(desk.store) }
    } else if stories.count > 0 {
      guard !desk.store.isDealing, desk.store.hasSignal, !endAsked else { return }
      // (by itself, and silent: once for as many stories as there are)
      endAsked = true
      Task {
        await desk.store.deal(below: true, kind: model.filter.kind, isQuiet: true)
        try? await Task.sleep(for: .seconds(4))
        endAsked = false
      }
    }
  }
}

// What a pull moves is drawn by itself: the table is not made anew for each point of it.

/// The sea that is uncovered over the page.
private struct PullSea: View {
  let pull: BrowseScreen.Pull
  var body: some View {
    if pull.over > 1 || pull.isAway {
      SeaView(.pull, model: pull.sea).frame(height: 210).ignoresSafeArea()
    }
  }
}
/// The sheet the page lies on goes down with what is on it.
private struct PullGround: View {
  let pull: BrowseScreen.Pull
  var body: some View {
    Tone.ground.clipShape(.rect(cornerRadius: min(36, (pull.over + pull.held) / 3)))
      .offset(y: pull.over)
      .ignoresSafeArea()
  }
}
private struct PullHeld: ViewModifier {
  let pull: BrowseScreen.Pull
  func body(content: Content) -> some View { content.offset(y: pull.held) }
}

/// The whole library of SCP, 50 at a time.
private struct LibraryList: View {
  let desk: Desk
  let model: BrowseModel
  var body: some View {
    Group {
      if model.entries.isEmpty {
        if model.failed {
          EmptyPage(
            .nothing, "The list did not come",
            desk.store.hasSignal
              ? "Your server can’t be reached."
              : "There is no signal. Search finds every name of it.", "Try again",
            waits: model.isLooking
          ) { Task { await model.more(desk.store, first: true) } }
        } else {
          BlankTable()
        }
      } else {
        Table(items: model.entries, height: \.guessedHeight) { entry in
          if let id = entry.storyID, let story = desk.library.stories[id] {
            Card(story: story, desk: desk, read: story.isFinished)
          } else {
            EntryCard(entry: entry, desk: desk)
          }
        }
        .opacity(model.isLooking && !model.hasMore ? 0.5 : 1)
        if model.hasMore { Passing().padding(.top, 20) }
      }
    }
    .task(id: [model.library?.rawValue, model.grade]) { await model.more(desk.store, first: true) }
  }
}

/// Something of the library that was not fetched yet: no picture, and its name larger.
struct EntryCard: View {
  let entry: Entry
  let desk: Desk
  @State private var spot = Spot()
  var body: some View {
    Button {
      desk.openEntry(entry, from: spot.frame)
    } label: {
      VStack(alignment: .leading, spacing: 0) {
        Text(entry.says).ui(13, .semibold, like: .footnote).opacity(0.8)
        Text(entry.title).font(Face.name(24, .title2)).padding(.top, 2)
        if let blurb = entry.blurb, !blurb.isEmpty {
          Text(blurb).font(Face.read(16)).padding(.top, 5)
        }
        Text(entry.minutes.map { "\($0) min" } ?? "Fetched when you open it")
          .ui(13, .medium, like: .footnote).foregroundStyle(Tone.soft).padding(.top, 5)
      }
      .foregroundStyle(Tone.ink).multilineTextAlignment(.leading)
      .fixedSize(horizontal: false, vertical: true)
      .padding(EdgeInsets(top: 14, leading: 14, bottom: 18, trailing: 14))
      .frame(maxWidth: .infinity, alignment: .leading)
      .waits(desk.presses.shows("entry-\(entry.key)"), in: .rect(cornerRadius: 20))
      .background(entry.kind.colour, in: .rect(cornerRadius: 20))
      .shadow(color: Color(hex: 0x141432).opacity(0.14), radius: 10, y: 8)
    }
    .buttonStyle(Gives(to: 0.97))
    .spot(spot)
    .accessibilityIdentifier("entry-\(entry.key)")
  }
}
extension Entry {
  /// "SCP page, Keter", "SCP tale by qntm".
  var says: String {
    var out = Finder.name(kind)
    if kind != .scp, let author { out += " by \(author)" }
    if let grade { out += ", \(grade)" }
    return out
  }
  var guessedHeight: CGFloat {
    70 + (CGFloat(title.count) / 12).rounded(.up) * 28 + (CGFloat(blurb?.count ?? 0) / 22).rounded(
      .up) * 20
  }
}

/// Six sheets that are not written on yet.
struct BlankTable: View {
  @State private var shows = false
  var body: some View {
    HStack(alignment: .top, spacing: 12) {
      ForEach(0..<2, id: \.self) { side in
        VStack(spacing: 12) {
          ForEach(0..<3, id: \.self) { at in
            Blank(
              height: [[210, 250, 190], [250, 190, 230]][side][at], colour: Tone.sheet, radius: 20)
          }
        }
      }
    }
    .opacity(shows || Motion.isStill ? 1 : 0)
    .task {
      // (under 120 ms nothing shows)
      try? await Task.sleep(for: .milliseconds(120))
      withAnimation(.easeOut(duration: 0.2)) { shows = true }
    }
    .accessibilityElement().accessibilityLabel("On the way")
  }
}

/// Something is being looked for: a boat goes by, on a strip of water that ends in the paper.
struct Passing: View {
  var body: some View {
    SeaView(.passing).frame(height: 44).padding(.horizontal, -Measure.margin)
      .mask {
        LinearGradient(
          stops: [.init(color: .black, location: 0.6), .init(color: .clear, location: 1)],
          startPoint: .top, endPoint: .bottom
        )
        .padding(.horizontal, -Measure.margin)
      }
  }
}
/// A page with nothing on it: its own place on the same sea, what it is, and what can be done.
struct EmptyPage: View {
  let scene: SeaScene
  let title: String
  let text: String
  let verb: String?
  let waits: Bool
  let action: @MainActor () -> Void
  init(
    _ scene: SeaScene, _ title: String, _ text: String, _ verb: String? = nil, waits: Bool = false,
    action: @escaping @MainActor () -> Void = {}
  ) {
    self.scene = scene
    self.title = title
    self.text = text
    self.verb = verb
    self.waits = waits
    self.action = action
  }
  var body: some View {
    VStack(spacing: 0) {
      SeaView(scene).frame(height: 150)
      VStack(alignment: .leading, spacing: 4) {
        Text(title).font(Face.name(24, .title2)).foregroundStyle(Tone.ink)
          .accessibilityAddTraits(.isHeader)
        Text(text).ui(15, .regular).foregroundStyle(Tone.soft)
        if let verb { Key(verb, .main, waits: waits, height: 50, action: action).padding(.top, 14) }
      }
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(EdgeInsets(top: 14, leading: 20, bottom: 20, trailing: 20))
    }
    .background(Tone.sheet)
    .clipShape(.rect(cornerRadius: 28))
    .shadow(color: Color(hex: 0x141432).opacity(0.16), radius: 12, y: 9)
  }
}

extension View {
  /// With no signal what is on the table loses a little of its colour.
  func grey(_ on: Bool) -> some View {
    saturation(on ? 0.72 : 1).animation(.easeInOut(duration: 0.6), value: on)
  }
}
