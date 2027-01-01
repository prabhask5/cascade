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
  /// What is in the air: a card that folds into a boat, one that was pushed off, one on its way to Saved.
  let flights = Flights()
  /// Where every card lies that is on a page now.
  @ObservationIgnored let places = Places()
  @ObservationIgnored weak var album: Album?
  /// The screen, in points.
  @ObservationIgnored var size = CGSize(width: 402, height: 874)
  /// The film of the opening: while it is down the bar, four cards and the mark on Carry on wait under it.
  enum Curtain { case down, bar, up }
  var curtain = Curtain.up
  /// What was begun last gives way when the boat lands on it.
  private(set) var landed = 0
  /// What was just changed on another device: a light goes over it.
  private(set) var changed: Set<String> = []
  /// Browse is scrolled down: what comes from elsewhere is said, and never put under the thumb.
  @ObservationIgnored var isDown = false

  private(set) var tab = Tab.browse
  var before: Before?
  /// The pages over the tabs, as the system stacks them.
  var path: [Setting] = []
  /// Two, so that one can still go back into its card while the next one comes.
  let pages = [StoryPage(0), StoryPage(1)]
  private var front = 0
  private var storyPage: StoryPage { pages[front] }
  var story: OpenStory? { storyPage.story }
  /// The page of a story, between its card and the whole screen.
  var page: Layer { storyPage.layer }
  private(set) var isSearching = false
  /// The circle out of which the search comes.
  let searching = Layer { Move.search }
  /// The player lies over everything: 0 folded, 1 unfolded. A finger moves it.
  let playing = Layer(stays: true) { Move.player }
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

  struct OpenStory: Identifiable, Equatable { let id: String }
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

  /// Something stands on the page that nobody else may read, also where there is no lock.
  var showsSecret = false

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
    guard story?.id != id || !page.isOpen else { return }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    held = nil
    if let same = pages.first(where: { $0.story?.id == id }) {
      // (it is on its way back into its card, and turns round)
      same.after = nil
      show(same)
      return same.layer.open()
    }
    let new = pages.first { $0.story == nil } ?? pages[1 - front]
    ended(new)
    new.place = place(of: id) ?? from.map { Place(box: $0) } ?? below
    new.story = OpenStory(id: id)
    new.layer.stand(false)
    new.layer.closed = { [self] in ended(new) }
    new.layer.leaves = { [self] in aim(new) }
    show(new)
    places.set(id, isOut: true)
    new.layer.open()
  }
  private func show(_ page: StoryPage) {
    page.order = (pages.map(\.order).max() ?? 0) + 1
    front = page.id
  }
  /// The story goes back to where its card lies now.
  func closeStory() {
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    page.close()
  }
  /// While it was read its card may have gone to Carry on or to Saved: the page goes after it.
  private func aim(_ page: StoryPage) {
    guard page.story != nil, page.after == nil else { return }
    page.place = goal(of: page)
    Task {
      // (what reading has moved is laid out by then, and the page has hardly left yet)
      try? await Task.sleep(for: .milliseconds(34))
      guard page.story != nil, page.after == nil else { return }
      let goal = goal(of: page)
      if goal != page.place { withAnimation(Move.page) { page.place = goal } }
    }
  }
  private func goal(of page: StoryPage) -> Place {
    guard let id = page.story?.id else { return below }
    if let place = place(of: id) { return place }
    // (Search has no card of it: back into the row it came from)
    if searching.isOpen, page.place.look == .plain, page.place.box.minY < size.height {
      return page.place
    }
    if tab != .saved, library.stories[id]?.isSaved == true, path.isEmpty {
      return Place(
        box: CGRect(x: savedKey.x - 44, y: savedKey.y - 28, width: 88, height: 56), look: .key)
    }
    return below
  }
  private func ended(_ page: StoryPage) {
    guard let story = page.story else { return }
    let after = page.after
    if page.place.look == .key, after == nil, !page.layer.isOpen { bar.gives(.card) }
    page.after = nil
    page.story = nil
    if let after { after() } else { places.set(story.id, isOut: false) }
  }
  /// Where its card can be seen. Under Search and Settings none can.
  private func place(of id: String) -> Place? {
    searching.isOut || !path.isEmpty ? nil : places.find(id, on: size)
  }
  private var below: Place {
    Place(box: CGRect(x: 0, y: size.height + 20, width: size.width, height: 200))
  }
  /// The middle of the key of Saved, where the bar is now.
  private var savedKey: CGPoint {
    let y = size.height - Measure.glass - 32
    guard !bar.isSmall else { return CGPoint(x: Measure.glass + 29, y: y) }
    let wide = size.width - 2 * Measure.glass - 74
    return CGPoint(x: Measure.glass + 4 + (wide - 8) / 6 * 5, y: y)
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
    if let was = story?.id { places.set(was, isOut: false) }
    places.set(id, isOut: true)
    withAnimation(Move.page) { storyPage.story = OpenStory(id: id) }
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
  /// Where the boat of the opening comes down: the river of what was begun last, and how far along it.
  @ObservationIgnored var landing: (spot: Spot, river: River)?
  /// On the screen, as long as somebody could see it there. Nil: the middle of the bar.
  var land: CGPoint? {
    guard !lock.isLocked, let (spot, river) = landing else { return nil }
    let box = spot.frame
    guard box.width > 1, box.minY > 50, box.maxY < size.height - 90 else { return nil }
    let at = river.mark(in: box.size)
    return CGPoint(x: box.minX + at.x, y: box.minY + at.y)
  }
  /// The first four cards wait under the water.
  func waitsUnderTheFilm() {
    guard curtain == .down else { return }
    for (at, story) in library.browse(.all).prefix(4).enumerated() {
      places.set(story.id, enters: .dealt(at, from: 300, waits: true))
    }
  }
  func raise(_ now: Curtain) {
    guard curtain != now, curtain != .up else { return }
    let isFirst = curtain == .down
    curtain = now
    if now == .up {
      landed += 1
      if land == nil { bar.gives(.boat) }
    }
    if isFirst { forgetEntrances() }
  }
  /// New cards are thrown on the table, the first six of them one after another.
  func deals(_ new: [String], from y: CGFloat) {
    for (at, id) in new.prefix(6).enumerated() { places.set(id, enters: .dealt(at, from: y)) }
    forgetEntrances(new)
  }
  /// One that nobody had on the screen does not come in later, when somebody scrolls to it.
  private func forgetEntrances(_ ids: [String]? = nil) {
    Task {
      try? await Task.sleep(for: .seconds(1.6))
      for id in ids ?? library.browse(.all).prefix(4).map(\.id) { places.set(id, enters: nil) }
    }
  }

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
    for page in pages {
      page.layer.stand(false)
      ended(page)
    }
    searching.stand(false)
    isSearching = false
    playing.stand(false)
    held = nil
    question = nil
    sheet = nil
  }

  // MARK: What is done to a story, with its Undo

  /// The card at `from`, or wherever it is seen, folds into a boat. With none in sight it is only said.
  func finish(_ story: Story, from: CGRect? = nil) {
    guard !story.isFinished else { return places.set(story.id, isOut: false) }
    Haptics.shared.play(.tap)
    Sounds.shared.play(.fold)
    let found = isCovered ? nil : place(of: story.id)
    let place =
      from.map { box in
        if let found, abs(found.box.minX - box.minX) < 2, abs(found.box.minY - box.minY) < 2 {
          return found
        }
        return Place(box: box, look: box.height < 130 ? .strip : .card(picture: 120))
      } ?? found
    let flies = place.map { flies(story, $0, .fold) } ?? false
    if !flies { places.set(story.id, isOut: false) }
    var was: Undo?
    withAnimation(Move.house(500).delay(flies ? 0.4 : 0)) { was = store.done(story.id) }
    guard let was else { return places.set(story.id, isOut: false) }
    undo("Done with \(Words.short(story.title))", after: flies ? 520 : 0) { [self] in
      Haptics.shared.play(.tap)
      Sounds.shared.play(.fold)
      guard let flight = flights.back(story.id) else { return put(back: was) }
      places.set(story.id, isOut: true)
      put(back: was)
      aim(flight)
    }
  }
  /// From its page: that folds up into the card first, and the card into the boat.
  func finishOpen(_ story: Story) {
    guard !story.isFinished, let page = pages.first(where: { $0.story?.id == story.id }) else {
      return
    }
    let seen = place(of: story.id)
    let isCard = if case .card? = seen?.look { true } else { false }
    // (no card of it is in sight: one in the middle of the page)
    let wide = (size.width - 44) / 2
    let middle = Place(
      box: CGRect(
        x: (size.width - wide) / 2, y: size.height * 0.37, width: wide, height: wide * 1.28),
      look: .card(picture: 120))
    let place = isCard ? seen ?? middle : middle
    page.after = { [self] in finish(story, from: place.box) }
    page.place = place
    page.layer.close()
  }
  /// The card leaves its place and is moved by `kind`. False: nothing may move.
  private func flies(_ story: Story, _ place: Place, _ kind: Flight.Kind) -> Bool {
    guard !Motion.isStill, !Move.isLess else { return false }
    var picture: UIImage?
    if case .fold = kind {
      picture = StoryFace.picture(story, place, album, isNight ? .dark : .light)
    }
    places.set(story.id, isOut: true)
    flights.add(Flight(story, place, kind, picture: picture))
    return true
  }
  private var isNight: Bool {
    switch library.settings.theme {
    case .day: false
    case .night: true
    case .system: systemIsDark ?? (UITraitCollection.current.userInterfaceStyle == .dark)
    }
  }
  /// The boat comes back to where the card has its place now.
  private func aim(_ flight: Flight) {
    Task {
      try? await Task.sleep(for: .milliseconds(34))
      if let place = place(of: flight.story.id) { flight.aim(place.box) }
    }
  }
  func comesDown(_ flight: Flight) {
    flights.end(flight)
    if case .saved = flight.kind {
      Haptics.shared.play(.thud)
      Sounds.shared.play(.plop)
      bar.gives(.card)
    }
    // (in Saved it stays where it was, and says that it was read)
    withAnimation(flight.time.isBack ? nil : Move.or(.easeOut(duration: 0.2))) {
      places.set(flight.story.id, isOut: false)
    }
  }
  private var isCovered: Bool { story != nil && page.isOpen || searching.isOut || !path.isEmpty }

  func remove(_ story: Story, pushed: Push? = nil) {
    Haptics.shared.play(.tap)
    Sounds.shared.play(.slide)
    var flies = false
    if !isCovered, let place = place(of: story.id) {
      let push = pushed ?? Push(x: 0, speed: 900, turn: 0)
      flies = self.flies(story, place, .off(push))
    }
    did("Removed. Search still finds it.", after: flies ? 0.14 : 0) {
      store.remove(story.id)
    } back: { [self] in
      guard let way = flights.side(story.id) else { return }
      places.set(story.id, isOut: false)
      places.set(story.id, enters: .side(way))
    }
  }
  func keep(_ story: Story, _ kept: Bool) {
    if kept {
      Haptics.shared.play(.success)
      Sounds.shared.play(.slide)
    } else {
      Haptics.shared.play(.tick)
      Sounds.shared.play(.paper)
    }
    if kept, tab == .browse, story.state == .table || story.state == .open, !isCovered,
      let place = place(of: story.id)
    {
      _ = flies(story, place, .saved(savedKey))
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
  private func did(
    _ text: String, after seconds: Double = 0, _ deed: () -> Undo?,
    back: @escaping @MainActor @Sendable () -> Void = {}
  ) {
    var was: Undo?
    withAnimation(Move.house(500).delay(seconds)) { was = deed() }
    guard let was else { return }
    undo(text) { [self] in
      back()
      put(back: was)
    }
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
  /// It was pressed again on the way: the wave goes down, and nothing has changed.
  private(set) var waveFalls = false
  @ObservationIgnored private var next: Settings.Theme?
  func turn(to theme: Settings.Theme) {
    if let wave {
      waveFalls = theme != wave
      next = theme
      return
    }
    guard theme != library.settings.theme else { return }
    guard !Move.isLess, !Motion.isStill else { return store.set(.theme(theme)) }
    waveFalls = false
    wave = theme
  }
  /// Night or day again, whichever it is not on its way to.
  func turnNight(_ isNight: Bool) { turn(night: wave == nil ? !isNight : waveFalls != isNight) }
  /// It is at the top, or down again.
  func waved() {
    if let wave, !waveFalls {
      store.set(.theme(wave))
    } else if let next, next != library.settings.theme {
      store.set(.theme(next))
    }
    (wave, next) = (nil, nil)
  }
  /// What the switch shows: where the wave leads, from the first moment.
  func showsNight(_ isNight: Bool) -> Bool { wave == nil || waveFalls ? isNight : !isNight }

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
    Exports.clear()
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
  /// Something came down on it: it gives way, and comes back.
  enum Weight: Equatable { case boat, card }
  private(set) var given = 0
  private(set) var weight = Weight.boat
  func gives(_ weight: Weight) {
    self.weight = weight
    given += 1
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

/// The page of a story, and the place it came out of and goes back to.
@MainActor @Observable final class StoryPage: Identifiable {
  let id: Int
  let layer = Layer { Move.page }
  fileprivate(set) var story: Desk.OpenStory?
  fileprivate(set) var place = Place(box: .zero)
  /// The newer one lies over the other.
  fileprivate(set) var order = 0
  /// What happens once it is folded up.
  @ObservationIgnored fileprivate var after: (() -> Void)?
  init(_ id: Int) { self.id = id }
}
