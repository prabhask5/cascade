import Core
import Standards
import SwiftUI
import Wire

/// Where one is, what lies over it, what is asked and what is said. Every page has it from `@Environment(Desk.self)`.
@MainActor @Observable final class Desk {
  enum Tab: Int, CaseIterable, Identifiable {
    case browse, listen, saved
    var id: Int { rawValue }
    var name: String {
      switch self {
      case .browse: "Browse"
      case .listen: "Listen"
      case .saved: "Saved"
      }
    }
    var sign: Sign {
      switch self {
      case .browse: .cards
      case .listen: .ear
      case .saved: .bookmark
      }
    }
  }
  /// What stands before the whole app.
  enum Before: Equatable {
    case connect
    /// The first copy comes.
    case filling
  }
  enum Setting: Hashable {
    case list, sources, here, looks, lock, passcode, devices, tokens, connection, files, about,
      refused
  }

  let store: Store
  var library: Library { store.library }
  let lock: Lock
  let player: Player
  var episodes: Episodes { store.episodes }
  /// What one did, above the bar.
  let done = Messages()
  /// What arrives, out of the Dynamic Island.
  let island = Island()
  /// Whatever asks the server goes through it: once, and it shows that it waits.
  let presses = Presses()
  let bar = Bar()
  /// The card that folds into a boat, or comes back as one.
  let folding = Folding()
  /// What was just changed on another device: a light goes over it.
  private(set) var changed: Set<String> = []
  /// Browse is scrolled down: what comes from elsewhere is said, and never put under the thumb.
  @ObservationIgnored var isDown = false

  private(set) var tab = Tab.browse
  var before: Before?
  /// The pages over the tabs, as the system stacks them.
  var path: [Setting] = []
  private(set) var story: OpenStory?
  /// The page of a story, between its card and the whole screen.
  let page = Layer { Move.page }
  private(set) var isSearching = false
  /// The circle out of which the search comes.
  let searching = Layer { Move.search }
  /// The player lies over everything: 0 folded, 1 unfolded. A finger moves it.
  let playing = Layer { Move.player }
  var playerIsOpen: Bool { playing.isOpen }
  var held: Held?
  var question: Question?
  var proof: Proof?
  var sheet: Sheet?
  /// What is asked for on a whole page of its own.
  var choosing: Sheet? {
    get { sheet == .sleep || sheet == .textSize ? nil : sheet }
    set { if newValue == nil, choosing != nil { sheet = nil } }
  }
  /// The web app's passcode is changed.
  var changing = false
  enum Sheet: Hashable, Identifiable {
    case sleep, textSize, choosePasscode, changePasscode, askPasscode, offerFace
    var id: Self { self }
  }

  struct OpenStory: Identifiable, Equatable {
    let id: String
    /// The card it came out of, on the screen. Nil: it comes from below.
    let from: CGRect?
  }
  struct Held: Identifiable {
    enum What {
      case story(Story)
      case episode(Episode)
    }
    let what: What
    /// Where it lies on the screen.
    let from: CGRect
    var id: String {
      switch what {
      case .story(let it): it.id
      case .episode(let it): "episode-\(it.number)"
      }
    }
  }

  init(store: Store, lock: Lock, player: Player) {
    self.store = store
    self.lock = lock
    self.player = player
  }

  /// What is wrong with keeping things on this iPhone, if anything.
  var keeping: Store.Keeping {
    #if STEPS
      if let pretended { return pretended }
    #endif
    return store.keeping
  }
  #if STEPS
    var pretended: Store.Keeping?
    @ObservationIgnored var madeToken: Core.Token?
  #endif

  /// The passcode was sent, and its answer is not here.
  var proofRuns = false
  /// The passcode of this phone is forgotten: connecting again shows whose phone it is.
  var isForgotten = false

  // MARK: Going on

  func go(_ to: Tab) {
    if to == tab { return bar.toTop() }
    Haptics.shared.play(.tick)
    Sounds.shared.play(.drop)
    withAnimation(Move.page) { tab = to }
    bar.open()
  }
  func show(_ setting: Setting) {
    guard path.last != setting else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    path.append(setting)
  }
  /// Opens a story: out of its card, or from below.
  func open(_ id: String, from: CGRect? = nil) {
    guard story?.id != id else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    held = nil
    story = OpenStory(id: id, from: from)
    page.closed = { [self] in story = nil }
    page.stand(false)
    page.open()
  }
  /// From the end of a tale to the next one: a page of its own in the place of this one.
  func goOn(to entry: Entry) {
    if let id = entry.storyID, library.stories[id] != nil { return turn(to: id) }
    presses.press("entry-\(entry.key)") { [self] in
      do { turn(to: try await store.fetch(entry.key).story.id) } catch {
        Haptics.shared.play(.error)
        say("Its text did not come")
      }
    }
  }
  private func turn(to id: String) {
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    withAnimation(Move.page) { story = OpenStory(id: id, from: nil) }
  }

  func search(_ open: Bool) {
    guard open != searching.isOpen else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.drop)
    searching.closed = { [self] in isSearching = false }
    if open {
      isSearching = true
      searching.open()
    } else {
      searching.close()
    }
  }
  /// Where the boat of the opening comes down.
  @ObservationIgnored var landing: Spot?

  func play(_ episode: Episode) {
    Haptics.shared.play(.tap)
    Sounds.shared.play(.bar)
    player.play(episode)
    parts(of: episode)
  }
  /// Its parts are read from the show's page the first time.
  private func parts(of episode: Episode) {
    guard episode.acts.isEmpty else { return }
    Task {
      if let whole = await store.withParts(episode.number), player.episode?.number == whole.number {
        player.load(whole)
      }
    }
  }
  func openPlayer(_ episode: Episode) {
    player.load(episode)
    parts(of: episode)
    unfoldPlayer(true)
  }
  func unfoldPlayer(_ open: Bool) {
    guard open != playing.isOpen else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    if open { playing.open() } else { playing.close() }
  }
  /// A widget, a control or Siri leads here: whatever lay over it is gone.
  func clear() {
    path = []
    page.stand(false)
    story = nil
    searching.stand(false)
    isSearching = false
    playing.stand(false)
    held = nil
    question = nil
    sheet = nil
  }

  // MARK: What is done to a story, with its Undo

  func finish(_ story: Story, from: CGRect? = nil) {
    guard !story.isFinished else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.fold)
    if let from { folding.away(story, from: from) }
    var was: Undo?
    withAnimation(Move.house(500).delay(from == nil ? 0 : 0.4)) { was = store.done(story.id) }
    guard let was else { return }
    undo("Done with \(Words.short(story.title))", after: from == nil ? 0 : 520) { [self] in
      Haptics.shared.play(.tap)
      Sounds.shared.play(.fold)
      if from != nil { folding.back(story) }
      put(back: was)
    }
  }
  func remove(_ story: Story) {
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    did("Removed. Search still finds it.") { store.remove(story.id) }
  }
  func keep(_ story: Story, _ kept: Bool) {
    if kept {
      Haptics.shared.play(.success)
      Sounds.shared.play(.slide)
    } else {
      Haptics.shared.play(.tick)
      Sounds.shared.play(.paper)
    }
    did(
      kept
        ? "Saved. It stays until you take it out."
        : story.isFinished ? "Out of Saved, still in Finished" : "Out of Saved, back in Browse"
    ) { store.save(story.id, kept) }
  }
  func putBack(_ story: Story) {
    Haptics.shared.play(.tap)
    Sounds.shared.play(.paper)
    did("Back on the table") { store.putBack(story.id) }
  }
  private func did(_ text: String, _ deed: () -> Undo?) {
    var was: Undo?
    withAnimation(Move.house(500)) { was = deed() }
    guard let was else { return }
    undo(text) { [self] in put(back: was) }
  }
  private func put(back was: Undo) { withAnimation(Move.house(500)) { store.undo(was) } }

  /// Takes an episode off this iPhone. Undo fetches it again.
  func letGo(_ episode: Episode) {
    store.episodes.drop(episode.number)
    undo("Removed from this phone") { [self] in store.episodes.get(episode.number) }
  }

  // MARK: What is said and asked

  func say(_ text: String, _ about: String? = nil) {
    done.say(.says(text, about: about, key: "did"))
  }
  func undo(
    _ text: String, after ms: Int = 0, _ run: @escaping @MainActor @Sendable () async -> Void
  ) {
    guard ms > 0 else { return done.say(.undo(text, key: "did", run: run)) }
    Task {
      try? await Task.sleep(for: .milliseconds(ms))
      done.say(.undo(text, key: "did", run: run))
    }
  }
  func ask(
    _ title: String, _ line: String, verb: String, run: @escaping @MainActor () async -> Void
  ) {
    guard question == nil else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.paper)
    question = Question(title: title, line: line, verb: verb, run: run)
  }

  /// What the server keeps from a token alone: asks for the web app's passcode and runs `work` with it. True when it
  /// is done, false when it was put away or came to nothing, which was said then.
  @discardableResult
  func withPasscode(
    _ failed: String = "Your server can’t be reached. It is as it was.",
    _ work: @escaping @MainActor (_ passcode: String) async throws -> Void
  ) async -> Bool {
    guard proof == nil else { return false }
    guard store.about?.takesPasscode ?? true else {
      say("Your Cascade has to be updated for this.", "The web app can do it now.")
      return false
    }
    return await withCheckedContinuation { goesOn in
      Haptics.shared.play(.tap)
      Sounds.shared.play(.paper)
      let id = UUID()
      proof = Proof(id: id, failed: failed, work: work) { [self] done in
        // (once, and by its own sheet alone)
        guard proof?.id == id else { return }
        proof = nil
        goesOn.resume(returning: done)
      }
    }
  }

  // MARK: The phone itself

  /// The small sign in the island, for as long as there is no signal.
  func signal() {
    let waiting = store.reach.state == .noSignal ? store.waiting : nil
    if island.waiting != waiting { island.waiting = waiting }
  }

  /// Day or night, against what the phone has; the same as the phone again is as the phone.
  func turn(night: Bool) {
    let system = UITraitCollection.current.userInterfaceStyle == .dark
    turn(to: night == systemIsDark ?? system ? .system : night ? .night : .day)
  }
  /// What iOS has, whatever is chosen here. The root says so.
  @ObservationIgnored var systemIsDark: Bool?
  /// A dark wave rises over the page, and the colours change under it.
  private(set) var wave: Settings.Theme?
  func turn(to theme: Settings.Theme) {
    guard theme != library.settings.theme else { return }
    guard !Move.isLess, !Motion.isStill else { return store.set(.theme(theme)) }
    wave = theme
  }
  func waved() {
    if let wave { store.set(.theme(wave)) }
    wave = nil
  }

  func switchLock() {
    if lock.isOn {
      Haptics.shared.play(.tap)
      Task {
        if await lock.knows("Switches the lock off") {
          lock.switchOff()
          say("The lock is off.")
        } else {
          sheet = .askPasscode
        }
      }
    } else {
      Haptics.shared.play(.tap)
      sheet = .choosePasscode
    }
  }
  /// It was connected: the first copy comes, or what is here goes on.
  func connected() {
    withAnimation(Move.house(450)) { before = library.isFilled ? nil : .filling }
    if lock.isLocked {
      // (its address and a token of it: that is its owner)
      lock.switchOff()
      withAnimation(Move.house(450)) { isForgotten = false }
      say("The lock is off.", "Choose a new passcode in Settings.")
    }
    island.take(back: "token")
  }
  /// Nothing of the owner's is here any more.
  func left() {
    clear()
    player.close()
    withAnimation(Move.house(450)) { before = .connect }
    tellWidgets()
  }
  @ObservationIgnored var tellWidgets: @MainActor () -> Void = {}
  func ride() {
    presses.press("ride") { [self] in
      if let stories = await store.fetchForRide() {
        Haptics.shared.play(.success)
        Sounds.shared.play(.twoBars)
        say("\(Words.plural(stories, "story is", "stories are")) here for the ride.")
      } else {
        Haptics.shared.play(.warning)
        say("No signal. What is here is here.")
      }
    }
  }

  // MARK: What asks the server

  /// Runs what was pressed, once, and says what came of it where it fails.
  func ask(_ key: String, _ work: @escaping @MainActor () async throws -> Void) {
    presses.press(key) { [self] in
      do { try await work() } catch {
        Haptics.shared.play(.error)
        say(Self.why(error))
      }
    }
  }
  static func why(_ error: any Error) -> String {
    switch error as? Trouble {
    case .noSignal: "No signal. It is as it was."
    case .refused(let no) where !no.message.isEmpty: no.message
    case .wait(_, let no) where !no.message.isEmpty: no.message
    case .gate: "Something in front of Cascade answered. It has to let /api through."
    default: "Your server can’t be reached. It is as it was."
    }
  }
  /// New stories on the table, and how many. What came to nothing is said.
  func deal(below: Bool, kind: Library.Filter) async -> Int {
    switch await store.deal(below: below, kind: kind.kind) {
    case .came(let count): return count
    case .nothingYet: say("Nothing new is ready yet. More is being fetched.")
    case .noSignal: sayNoSignal()
    case .notReached: say("The server was not reached. What you have is all here.")
    case .refused(let why): say(why)
    case .busy: break
    }
    return 0
  }
  func sayNoSignal() {
    Haptics.shared.play(.warning)
    island.say(.init("signal", "No signal", here, sea: .lost))
  }
  /// Something of the library: it is fetched with its text, and its page opens.
  func openEntry(_ entry: Entry, from: CGRect? = nil) {
    if let id = entry.storyID, library.stories[id] != nil { return open(id, from: from) }
    guard store.hasSignal else {
      Haptics.shared.play(.warning)
      return say("Not on this phone. It opens when there is signal.")
    }
    presses.press("entry-\(entry.key)") { [self] in
      do {
        let (story, _) = try await store.fetch(entry.key)
        open(story.id, from: from)
      } catch let error as Store.NoText {
        Haptics.shared.play(.error)
        switch error {
        case .notHere: say("Not on this phone. It opens when there is signal.")
        case .notCome(let why): say("Its text did not come", why)
        }
      } catch {}
    }
  }

  // MARK: What arrives

  /// A newer version of the app, or the end of its signature.
  func sayIfNewer() {
    if let newer = Updates.shared.newer {
      island.say(
        .init(
          "version", "A new Cascade is ready", "Version \(newer.version)", sea: .calm,
          verb: "Get it"
        ) {
          Updates.shared.install()
          return true
        })
    } else if let end = Updates.shared.runsOut {
      island.say(
        .init(
          "version", "Cascade has to be renewed", "It opens until \(Words.day(end)).", sea: .calm,
          verb: "Renew"
        ) {
          Updates.shared.install()
          return true
        })
    }
  }

  /// "11 stories and 3 episodes are here."
  var here: String {
    let (stories, episodes) = store.ready
    let one = stories + episodes == 1
    let words = [
      stories > 0 ? Words.plural(stories, "story", "stories") : nil,
      episodes > 0 ? Words.plural(episodes, "episode") : nil,
    ].compactMap(\.self)
    return words.isEmpty
      ? "Nothing is here yet." : "\(words.joined(separator: " and ")) \(one ? "is" : "are") here."
  }

  func tell(_ news: Store.News) {
    switch news {
    case .lost(.noSignal):
      Haptics.shared.play(.warning)
      Sounds.shared.play(.lowBars)
      island.say(.init("signal", "No signal", here, sea: .lost))
    case .lost:
      island.say(
        .init(
          "signal", "Your server isn’t answering", "Nothing is lost. It keeps trying.", sea: .lost,
          verb: "Try now"
        ) { [self] in await store.tryNow() })
    case .back(let sent):
      island.take(back: "token")
      island.say(.init("signal", "Back online", sent > 0 ? "\(sent) sent." : nil, sea: .calm))
    case .signedOut:
      Haptics.shared.play(.warning)
      island.say(
        .init(
          "token", "The token was stopped", "What is here can be read.", sea: .storm, verb: "Change"
        ) { [self] in
          withAnimation(Move.house(450)) { before = .connect }
          return true
        })
    case .notTaken:
      Haptics.shared.play(.warning)
      island.say(
        .init("refused", "A change was not taken", "It is kept here.", sea: .storm, verb: "Look") {
          [self] in
          clear()
          show(.refused)
          return true
        })
    case .elsewhere(let what): tell(what)
    case .came(let number):
      player.came(number)
      if !player.isPlaying {
        Haptics.shared.play(.success)
        Sounds.shared.play(.twoBars)
      }
    }
  }
  private func tell(_ what: Store.Elsewhere) {
    if !what.changed.isEmpty {
      changed = Set(what.changed)
      Task {
        try? await Task.sleep(for: .seconds(1.9))
        changed = []
      }
    }
    if !what.come.isEmpty, isDown || tab != .browse || story != nil {
      island.say(
        .init(
          "more", "\(Words.count(what.come.count)) more from another device",
          "On the table, on top", sea: .fleet, verb: "Show"
        ) { [self] in
          clear()
          go(.browse)
          bar.toTop()
          return true
        })
    }
    for listen in what.heard {
      guard player.episode?.number == listen.number,
        Playing.isFurther(listen, than: player.second, device: player.device)
      else { continue }
      island.say(
        .init(
          "further", "Further on the \(Self.name(of: listen.device))",
          "\(Words.clock(listen.second)) there, \(Words.clock(player.second)) here", sea: .calm,
          verb: "Go there"
        ) { [self] in
          player.seek(to: listen.second)
          return true
        })
    }
  }
  /// (what a device calls itself has something behind its name that no other one has)
  static func name(of device: String?) -> String {
    device?.split(separator: "#").first.map { $0.trimmingCharacters(in: .whitespaces) }
      ?? "other device"
  }
}

extension Library.Filter {
  /// What the server calls it; nil for all of them.
  var kind: Kind? {
    switch self {
    case .all: nil
    case .wiki: .wiki
    case .scp: .scp
    case .tale: .tale
    case .feed: .feed
    }
  }
}

/// What is asked before something that cannot be undone.
@MainActor struct Question: Identifiable {
  let id = UUID()
  let title: String
  let line: String
  let verb: String
  let run: @MainActor () async -> Void
}
/// The web app's passcode, asked for one deed.
@MainActor struct Proof: Identifiable {
  let id: UUID
  let failed: String
  let work: @MainActor (String) async throws -> Void
  let done: @MainActor (Bool) -> Void
}

/// The movements of the board by name. With Reduce Motion each is a short fade.
enum Move {
  static var isLess: Bool { UIAccessibility.isReduceMotionEnabled }
  static func or(_ move: Animation) -> Animation? {
    Motion.isStill ? nil : isLess ? .plain : move
  }
  static var page: Animation? { or(.spring(response: 0.434, dampingFraction: 0.863)) }
  static var player: Animation? { or(.spring(response: 0.475, dampingFraction: 0.869)) }
  static var search: Animation? { or(.spring(response: 0.574, dampingFraction: 1)) }
  static func house(_ ms: Double) -> Animation { or(.house(ms)) ?? .linear(duration: 0) }
}

/// The bar at the foot: spread, or gathered while one scrolls down.
@MainActor @Observable final class Bar {
  private(set) var isSmall = false
  /// Goes up when the tab one is at was pressed again: its page goes to the top.
  private(set) var tops = 0
  @ObservationIgnored private var at: CGFloat = 0
  func scrolled(to y: CGFloat) {
    let down = y > at + 2
    let up = y < at - 6
    if down, y > 60, !isSmall {
      withAnimation(Move.house(450)) { isSmall = true }
    } else if isSmall, up || y < 40 {
      withAnimation(Move.house(450)) { isSmall = false }
    }
    if down || up || y < 40 { at = y }
  }
  func open() {
    at = 0
    if isSmall { withAnimation(Move.house(450)) { isSmall = false } }
  }
  func toTop() {
    tops += 1
    open()
  }
}

/// The card that is being folded, one at a time. A newer one takes its place.
@MainActor @Observable final class Folding {
  struct Card: Identifiable, Equatable {
    let id = UUID()
    let story: Story
    let from: CGRect
    var isBack = false
  }
  private(set) var card: Card?
  @ObservationIgnored private var was: [String: CGRect] = [:]
  func away(_ story: Story, from: CGRect) {
    was = [story.id: from]
    card = Motion.isStill || Move.isLess ? nil : Card(story: story, from: from)
  }
  func back(_ story: Story) {
    guard let from = was[story.id], !Motion.isStill, !Move.isLess else { return }
    card = Card(story: story, from: from, isBack: true)
  }
  func ended(_ id: UUID) { if card?.id == id { card = nil } }
}
