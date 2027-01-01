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
    case list, sources, here, looks, lock, passcode, devices, tokens, connection, files, about, refused
  }

  let store: Store
  var library: Library { store.library }
  let lock: Lock
  let player: Player
  let downloads: Downloads
  /// What one did, above the bar.
  let done = Messages()
  /// What arrives, out of the Dynamic Island.
  let island = Island()
  /// Whatever asks the server goes through it: once, and it shows that it waits.
  let presses = Presses()
  let bar = Bar()
  /// The card that folds into a boat, or comes back as one.
  let folding = Folding()

  private(set) var tab = Tab.browse
  var before: Before?
  /// The pages over the tabs, as the system stacks them.
  var path: [Setting] = []
  private(set) var story: OpenStory?
  private(set) var isSearching = false
  /// The player lies over everything: 0 folded, 1 unfolded. A finger moves it.
  private(set) var playerIsOpen = false
  var held: Held?
  var question: Question?
  var proof: Proof?
  var sheet: Sheet?
  enum Sheet: Hashable { case sleep, textSize, choosePasscode, changePasscode, offerFace }

  struct OpenStory: Identifiable, Equatable {
    let id: String
    /// The card it came out of, on the screen. Nil: it comes from below.
    let from: CGRect?
  }
  struct Held: Identifiable {
    enum What { case story(Story), episode(Episode) }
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

  init(store: Store, lock: Lock, player: Player, downloads: Downloads) {
    self.store = store
    self.lock = lock
    self.player = player
    self.downloads = downloads
  }

  // MARK: Going on

  func go(_ to: Tab) {
    if to == tab, story == nil, !isSearching, path.isEmpty { return bar.toTop() }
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
  }
  /// The page has shrunk back into its card.
  func closedStory() { story = nil }

  func search(_ open: Bool) {
    guard open != isSearching else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.drop)
    isSearching = open
  }
  func unfoldPlayer(_ open: Bool) {
    guard open != playerIsOpen else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    playerIsOpen = open
  }
  /// A widget, a control or Siri leads here: whatever lay over it is gone.
  func clear() {
    path = []
    story = nil
    isSearching = false
    playerIsOpen = false
    held = nil
    question = nil
    sheet = nil
  }

  // MARK: What is done to a story, with its Undo

  /// On the iPhone at once, and sent when it can be.
  func does(_ deed: Deed) { store.does(deed) }

  func finish(_ story: Story, from: CGRect? = nil) {
    guard !story.isFinished else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.fold)
    if let from { folding.away(story, from: from) }
    withAnimation(Move.house(500).delay(from == nil ? 0 : 0.4)) { does(.done(story.id)) }
    undo("Done with \(Words.short(story.title))", after: from == nil ? 0 : 520) { [self] in
      Haptics.shared.play(.tap)
      Sounds.shared.play(.fold)
      if from != nil { folding.back(story) }
      put(back: story)
    }
  }
  func remove(_ story: Story) {
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    withAnimation(Move.house(500)) { does(.remove(story.id)) }
    undo("Removed. Search still finds it.") { [self] in put(back: story) }
  }
  func keep(_ story: Story, _ kept: Bool) {
    if kept {
      Haptics.shared.play(.success)
      Sounds.shared.play(.slide)
    } else {
      Haptics.shared.play(.tick)
      Sounds.shared.play(.paper)
    }
    withAnimation(Move.house(500)) { does(.keep(story.id, kept)) }
    let text =
      kept
      ? "Saved. It stays until you take it out."
      : story.isFinished ? "Out of Saved, still in Finished" : "Out of Saved, back in Browse"
    undo(text) { [self] in put(back: story) }
  }
  func putBack(_ story: Story) {
    Haptics.shared.play(.tap)
    Sounds.shared.play(.paper)
    withAnimation(Move.house(500)) { does(.undo(story.id, .table, kept: story.kept)) }
    undo("Back on the table") { [self] in put(back: story) }
  }
  private func put(back story: Story) {
    withAnimation(Move.house(500)) { does(.undo(story.id, story.state, kept: story.kept)) }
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
    guard store.takesProof else {
      say("Your Cascade has to be updated for this.", "The web app can do it now.")
      return false
    }
    return await withCheckedContinuation { goesOn in
      Haptics.shared.play(.tap)
      Sounds.shared.play(.paper)
      proof = Proof(failed: failed, work: work) { [self] done in
        guard proof != nil else { return }
        proof = nil
        goesOn.resume(returning: done)
      }
    }
  }

  // MARK: What arrives

  /// "11 stories and 3 episodes are here."
  var here: String {
    let stories = library.held.count { library.texts.contains($0.id) }
    let episodes = downloads.here.count
    let one = stories + episodes == 1
    let words = [
      stories > 0 ? Words.plural(stories, "story", "stories") : nil,
      episodes > 0 ? Words.plural(episodes, "episode") : nil,
    ].compactMap(\.self)
    return words.isEmpty
      ? "Nothing is here yet." : "\(words.joined(separator: " and ")) \(one ? "is" : "are") here."
  }

  func tell(_ news: News) {
    switch news {
    case .noSignal:
      Haptics.shared.play(.warning)
      Sounds.shared.play(.lowBars)
      island.say(.init("signal", "No signal", here, sea: .lost))
    case .notAnswering:
      island.say(
        .init(
          "signal", "Your server isn’t answering", "Nothing is lost. It keeps trying.",
          sea: .lost, verb: "Try now"
        ) { [self] in await store.tryNow() })
    case .back(let sent):
      island.say(
        .init("signal", "Back online", sent > 0 ? "\(sent) sent." : nil, sea: .calm))
    case .stopped:
      Haptics.shared.play(.warning)
      island.say(
        .init(
          "token", "The token was stopped", "What is here can be read.", sea: .storm,
          verb: "Change"
        ) { [self] in
          before = .connect
          return true
        })
    case .refused:
      Haptics.shared.play(.warning)
      island.say(
        .init("refused", "A change was not taken", "It is kept here.", sea: .storm, verb: "Look") {
          [self] in
          clear()
          show(.refused)
          return true
        })
    case .more(let count):
      island.say(
        .init(
          "more", "\(Words.count(count)) more from another device", "On the table, on top",
          sea: .fleet, verb: "Show"
        ) { [self] in
          clear()
          go(.browse)
          bar.toTop()
          return true
        })
    case .further(let listen):
      guard player.episode?.number == listen.number else { return }
      island.say(
        .init(
          "further", "Further on the \(listen.device ?? "other device")",
          "\(Words.clock(listen.second)) there, \(Words.clock(player.second)) here", sea: .calm,
          verb: "Go there"
        ) { [self] in
          player.seek(to: listen.second)
          return true
        })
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
  let id = UUID()
  let failed: String
  let work: @MainActor (String) async throws -> Void
  let done: @MainActor (Bool) -> Void
}

/// The movements of the board by name. With Reduce Motion each is a short fade.
enum Move {
  static var isLess: Bool { UIAccessibility.isReduceMotionEnabled }
  private static func or(_ move: Animation) -> Animation? {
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
