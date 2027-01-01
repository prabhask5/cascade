import Core
import SwiftUI

@MainActor @Observable final class SearchModel {
  var words = ""
  var which = Which.all
  private(set) var found: [Found] = []
  private(set) var isLooking = false
  /// The server gave no answer: only this phone was searched.
  private(set) var failed = false
  @ObservationIgnored private var entries: [Entry] = []
  @ObservationIgnored private var asked = ""

  /// The phone at once, and the server a quarter of a second after the last letter.
  func look(_ store: Store) async {
    let text = words.trimmingCharacters(in: .whitespacesAndNewlines)
    guard text.count >= Finder.least else {
      (found, entries, asked, isLooking) = ([], [], "", false)
      return
    }
    found = await store.find(text, which, entries: entries, asked: asked)
    guard store.hasSignal, text != asked, let server = store.server else { return }
    try? await Task.sleep(for: .milliseconds(250))
    if Task.isCancelled { return }
    isLooking = true
    defer { isLooking = false }
    failed = false
    guard let got = try? await server.catalogue(words: text, limit: 60) else {
      if !Task.isCancelled { failed = true }
      return
    }
    if Task.isCancelled { return }
    (entries, asked) = (got, text)
    found = await store.find(text, which, entries: got, asked: text)
  }
  func clear() { (words, found, entries, asked, which) = ("", [], [], "", .all) }
  #if STEPS
    func pretend(_ words: String, _ found: [Found], isLooking: Bool = false) {
      self.words = words
      self.found = found
      self.isLooking = isLooking
      isPretended = true
    }
    @ObservationIgnored var isPretended = false
  #endif
}

/// Everything there is to read and to hear, by its name.
struct SearchScreen: View {
  let desk: Desk
  let model: SearchModel
  @FocusState private var writes: Bool
  private struct Turn: Equatable {
    let words: String
    let which: Which
    let hasSignal: Bool
    let notes: Int
  }

  var body: some View {
    VStack(spacing: 12) {
      HStack(spacing: 8) {
        HStack(spacing: 10) {
          Glyph(.search, 20).foregroundStyle(Tone.soft)
          TextField(
            "Search everything", text: Bindable(model).words,
            prompt: Text("Search everything").foregroundStyle(Tone.soft)
          )
          .ui(17, .medium).foregroundStyle(Tone.ink).tint(Tone.deep)
          .autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.search)
          .focused($writes).accessibilityIdentifier("search-field")
        }
        .padding(.horizontal, 18).frame(minHeight: 52)
        .waits(model.isLooking, blocks: false)
        .glassy(in: .capsule)
        RoundKey(.cross, "Close", size: 52) {
          writes = false
          desk.search(false)
        }
        .accessibilityIdentifier("close-search")
      }
      Chips(
        [(.all, "All"), (.unread, "Not read"), (.here, "On this phone"), (.read, "Read")],
        chosen: model.which, small: true
      ) { new in
        Haptics.shared.play(.tick)
        model.which = new
      }
      ScrollView {
        LazyVStack(spacing: 8) {
          if model.isLooking { Passing() }
          ForEach(model.found) { FoundRow(desk: desk, found: $0) { writes = false } }
          if model.found.isEmpty, !model.isLooking,
            model.words.trimmingCharacters(in: .whitespaces).count >= Finder.least
          {
            if model.failed, desk.store.hasSignal {
              EmptyPage(
                .nothing, "Nothing on this phone is",
                "Your server can’t be reached, so its library was not searched.", "Try again",
                waits: model.isLooking
              ) { Task { await model.look(desk.store) } }
            } else {
              EmptyPage(.nothing, "Nothing is called that", "Try fewer letters.")
            }
          }
          SmallPrint(
            desk.store.hasSignal && !model.failed
              ? "Searches the whole SCP library and every episode, not only what is on the table."
              : model.failed && desk.store.hasSignal
                ? "Your server can’t be reached: this is what is on this phone."
                : "No signal: this searches what is on this phone, and the names of the whole SCP library."
          )
        }
        .padding(.horizontal, Measure.margin).padding(.top, 2).padding(.bottom, 40)
      }
      .padding(.horizontal, -Measure.margin)
      .scrollIndicators(.hidden).scrollDismissesKeyboard(.immediately)
    }
    .padding(.horizontal, Measure.margin).padding(.top, 8)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    .background(Tone.ground.ignoresSafeArea())
    .gesture(EdgeBack(layer: desk.searching))
    .task(
      id: Turn(
        words: model.words, which: model.which, hasSignal: desk.store.hasSignal,
        notes: desk.library.finishedCount + desk.library.savedCount)
    ) {
      #if STEPS
        if model.isPretended { return }
      #endif
      await model.look(desk.store)
    }
    .onAppear { if !Motion.isStill { writes = true } }
  }
}

private struct FoundRow: View {
  let desk: Desk
  let found: Found
  let leaves: @MainActor () -> Void
  @State private var spot = Spot()
  private var key: String {
    if case .entry(let entry) = found.what { return "entry-\(entry.key)" }
    return "found-\(found.id)"
  }
  var body: some View {
    HStack(spacing: 6) {
      VStack(alignment: .leading, spacing: 0) {
        Text(found.title).font(Face.name(18)).foregroundStyle(Tone.ink)
        Text(found.says).ui(14, .medium, like: .footnote).foregroundStyle(Tone.soft)
      }
      .multilineTextAlignment(.leading)
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
      end
    }
    .padding(.leading, 14).padding(.trailing, 8).padding(.vertical, 10)
    .frame(minHeight: 72)
    .waits(desk.presses.shows(key), in: .rect(cornerRadius: 20))
    .background(found.kind?.colour ?? Tone.but, in: .rect(cornerRadius: 20))
    .shadow(color: Color(hex: 0x141432).opacity(0.12), radius: 3, y: 2)
    .contentShape(.rect(cornerRadius: 20))
    .onTapGesture { open() }
    .spot(spot)
    .accessibilityElement(children: .contain)
    .accessibilityAction { open() }
    .accessibilityIdentifier("found-\(found.id)")
  }
  @ViewBuilder private var end: some View {
    switch found.act {
    case .save: SignKey(.bookmark, "Save it") { act() }
    case .get: SignKey(.download, "Get it") { act() }
    case .putBack: SmallKey("Put back") { act() }
    case .says(let what):
      Text(what).ui(14, .bold, like: .footnote).foregroundStyle(Tone.ink).padding(.horizontal, 10)
    case .none: EmptyView()
    }
  }
  private func open() {
    leaves()
    switch found.what {
    case .story(let story): desk.open(story.id, from: spot.frame)
    case .entry(let entry): desk.openEntry(entry, from: spot.frame)
    case .episode(let episode): desk.openPlayer(episode)
    case .name: desk.say("Not on this phone. It opens when there is signal.")
    }
  }
  private func act() {
    switch (found.what, found.act) {
    case (.story(let story), .save): desk.keep(story, true)
    case (.story(let story), .putBack): desk.putBack(story)
    case (.entry(let entry), _): get(entry)
    case (.episode(let episode), _):
      Haptics.shared.play(.tap)
      Sounds.shared.play(.drop)
      desk.episodes.get(episode.number)
    default: break
    }
  }
  /// It is fetched, and lies on the table.
  private func get(_ entry: Entry) {
    guard desk.store.hasSignal else {
      return desk.say("Not on this phone. It opens when there is signal.")
    }
    desk.presses.press(key) {
      do {
        let (story, _) = try await desk.store.fetch(entry.key)
        if story.state == .removed { desk.store.putBack(story.id) }
        Haptics.shared.play(.success)
        desk.say("Here, and on the table")
      } catch {
        Haptics.shared.play(.error)
        if case .notCome(let why) = error as? Store.NoText {
          desk.say("Its text did not come", why)
        }
      }
    }
  }
}
