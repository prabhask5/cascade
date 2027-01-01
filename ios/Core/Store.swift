import Foundation
import Observation
import Wire

/// What the whole app shows, and everything that can be done. The screen reads `library` and never waits: what the
/// owner does is in it before the next frame, in a file right after, and sent when it can be.
///
/// There is one in the app. `open()` once, `sight(_:)` and `signal(_:)` as they change.
@MainActor @Observable
public final class Store {
  /// What the app gives it.
  public struct Parts: Sendable {
    public var folder: URL
    public var vault: any Vault
    public var transport: any Transport
    public var carrier: any Carrier
    /// What other devices call this one, in "Further on the iPhone": a name, and something that no other one has.
    public var device: String
    public var pace = Pace()
    public var now: @Sendable () -> Date = { Date() }
    /// How much room is left, in bytes. Nil: as the system says.
    public var room: (@Sendable () -> Int64)?
    /// For a test: how the file is emptied.
    var clears: (@Sendable (Shelf) async throws -> Void)?

    public init(
      folder: URL, vault: any Vault, transport: any Transport, carrier: any Carrier, device: String
    ) {
      self.folder = folder
      self.vault = vault
      self.transport = transport
      self.carrier = carrier
      self.device = device
    }
  }
  public enum Stage: Equatable, Sendable {
    /// What is here is being read.
    case opening
    /// No server was given yet.
    case unconnected
    /// The first copy comes: how many stories and episodes of how many. What is there can be used already.
    case filling(Int, of: Int)
    case ready
  }
  /// What is wrong with keeping things.
  public enum Keeping: Equatable, Sendable {
    case fine
    /// The iPhone is full: what is done now is in memory alone.
    case full
    /// A newer version of the app wrote the file. It is as it was; `goOnWithout()` lays it aside.
    case newer(waiting: Int)
  }
  /// A change that the server did not take.
  public struct NotTaken: Identifiable, Equatable, Sendable {
    public let note: Note
    public let why: String
    public var id: String { note.id }
  }
  /// What happened, as it does: for the island and the messages.
  public enum News: Equatable, Sendable {
    case elsewhere(Elsewhere)
    /// There is no signal, or the server does not answer.
    case lost(Reach.State)
    /// It is back, and so many things were sent.
    case back(sent: Int)
    /// The token is no good any more.
    case signedOut
    /// A change was not taken: `notTaken`.
    case notTaken
    /// An episode has all come.
    case came(Int)
  }
  /// What was done on another device.
  public struct Elsewhere: Equatable, Sendable {
    /// Stories that were here, and are others now.
    public var changed: [String]
    /// Those that came to Browse.
    public var come: [String]
    public var heard: [Listen]
    public var sources: [String]
    public init(
      changed: [String] = [], come: [String] = [], heard: [Listen] = [], sources: [String] = []
    ) {
      self.changed = changed
      self.come = come
      self.heard = heard
      self.sources = sources
    }
    public var isEmpty: Bool {
      changed.isEmpty && come.isEmpty && heard.isEmpty && sources.isEmpty
    }
  }

  // MARK: What is shown

  public private(set) var library = Library()
  public private(set) var stage = Stage.opening
  public private(set) var account: Account?
  public private(set) var about: About?
  public private(set) var reach = Reach()
  /// Changes are heard as they happen. Without it the app looks by itself.
  public private(set) var isLive = false
  /// How many things wait to be sent.
  public private(set) var waiting = 0
  /// Before everything is taken off the iPhone: what plays ends, and says its last place to the one it was heard from.
  @ObservationIgnored public var leaves: @MainActor () -> Void = {}
  public private(set) var notTaken: [NotTaken] = []
  /// Kept, and not taken yet, though the server answers.
  public private(set) var held: [Outbox.Held] = []
  public private(set) var sentAt: Date?
  public private(set) var sent = 0
  public internal(set) var isDealing = false
  public private(set) var keeping = Keeping.fine
  public private(set) var titles: Titles?
  public private(set) var counts: Counts?
  public let episodes: Episodes
  public let pictures: Pictures
  public let tape: Tape

  public var hasSignal: Bool { reach.state == .unknown || reach.state == .fine }
  public var isSignedOut: Bool { reach.state == .signedOut }

  // MARK: What is behind it

  @ObservationIgnored let parts: Parts
  @ObservationIgnored let cellar: Cellar
  @ObservationIgnored var memory: Memory
  @ObservationIgnored private var shelf: Shelf?
  @ObservationIgnored private var outbox: Outbox?
  @ObservationIgnored private var live: Live?
  @ObservationIgnored private let token = TokenBox()
  @ObservationIgnored private var seq: Int64 = 0
  /// Another one for each who is signed in: what was asked before comes too late then.
  @ObservationIgnored private(set) var life = 0
  /// Done here and not surely in the file, in order, and whether it is by now.
  @ObservationIgnored private var fresh: [(note: Note, isKept: Bool)] = []
  @ObservationIgnored private var last = 0.0
  @ObservationIgnored private var line: Task<Void, Never>?
  @ObservationIgnored private var sending: Task<Void, Never>?
  @ObservationIgnored private var hearing: [Task<Void, Never>] = []
  @ObservationIgnored private var pulling: Task<Bool, Never>?
  @ObservationIgnored private var pullsAgain = false
  @ObservationIgnored private var retry: Task<Void, Never>?
  @ObservationIgnored private var failures = 0
  @ObservationIgnored private var bringing: Task<Void, Never>?
  @ObservationIgnored private var bringsAgain = false
  @ObservationIgnored private var isArriving = false
  @ObservationIgnored private var refreshing = false
  @ObservationIgnored private var refreshesAgain = false
  @ObservationIgnored private var isSeen = true
  /// It has caught up since it was last out of sight: what comes from now on is news.
  @ObservationIgnored private var hasCaughtUp = false
  @ObservationIgnored private var sentSinceLost = 0
  @ObservationIgnored private var taps: [Int: AsyncStream<News>.Continuation] = [:]
  @ObservationIgnored private var tapCount = 0
  /// What plays is never taken away.
  @ObservationIgnored public var playing: Int?

  /// The file whose shelf this is.
  private var file: URL { parts.folder.appendingPathComponent("cascade.shelf") }
  private var memoryFile: URL { parts.folder.appendingPathComponent("iphone.json") }

  public init(_ parts: Parts) {
    self.parts = parts
    Cellar.make(parts.folder)
    tape = Tape(parts.transport)
    cellar = Cellar(parts.folder)
    pictures = Pictures(cellar, parts.pace)
    memory = Memory.kept(at: parts.folder.appendingPathComponent("iphone.json"))
    counts = memory.counts
    let folder = parts.folder.appendingPathComponent("episodes")
    let free = { @Sendable in Crate.freeRoom(at: folder) }
    episodes = Episodes(
      Crate(folder, room: parts.room ?? free, now: parts.now), parts.carrier, parts.pace)
  }

  // MARK: Opening

  /// The file could not be opened, and what is done now lies in another that is gone with the app.
  @ObservationIgnored private var isMakeshift = false

  private struct Opened: Sendable {
    var shelf: Shelf?
    var isMakeshift = false
    var library = Library()
    var seq: Int64 = 0
    var isNew = true
    var keeping = Keeping.fine
  }

  /// Reads what is here, and begins to hear and to send. Comes back once there is something to show.
  public func open() async {
    guard stage == .opening else { return }
    let opened = await Self.read(file, cellar)
    shelf = opened.shelf
    keeping = opened.keeping
    isMakeshift = opened.isMakeshift
    seq = opened.seq
    var all = opened.library
    for one in fresh { all.did(one.note) }
    library = all
    last = max(last, library.notes.last?.at.ms ?? 0)
    account = Account.kept(in: parts.vault)
    episodes.server = { [weak self] in
      guard let self, self.hasSignal else { return nil }
      return self.server
    }
    episodes.changed = { [weak self] in
      guard let self else { return }
      self.remember {
        $0.wants = self.episodes.wants.sorted()
        $0.pinned = self.episodes.pinned.sorted()
      }
    }
    episodes.came = { [weak self] number in
      self?.say(.came(number))
      self?.kick()  // the server has read its page for it, and knows its parts now
    }
    await refresh()
    stage = account == nil ? .unconnected : library.isFilled ? .ready : .filling(0, of: 0)
    await episodes.open(wants: memory.wants, pinned: memory.pinned)
    Task { titles = await cellar.titles() }
    if account != nil { await begin() }
  }

  @concurrent private nonisolated static func read(_ file: URL, _ cellar: Cellar) async -> Opened {
    var out = Opened()
    do {
      out.shelf = try Shelf.open(at: file)
    } catch Shelf.Wrong.newer(let waiting, _) {
      out.keeping = .newer(waiting: waiting.count)
    } catch {
      out.keeping = .full
    }
    if out.shelf == nil {
      out.isMakeshift = true
      // For as long as the app is open. (Where not even that can be written, memory is all there is.)
      let other = FileManager.default.temporaryDirectory
        .appendingPathComponent("cascade-\(UUID().uuidString)").appendingPathComponent("open.shelf")
      out.shelf = try? Shelf.open(at: other)
    }
    let texts = await cellar.open()
    guard let holding = await out.shelf?.now else { return out }
    let sayings = holding.rows(Table.stories)
    out.isNew = sayings.isEmpty
    var all = Library()
    all.take(
      stories: sayings.values.compactMap(Story.init(row:)),
      listens: holding.rows(Table.listens).values.compactMap(Listen.init(row:)),
      episodes: holding.rows(Table.episodes).values.compactMap(Episode.init(row:)),
      sources: holding.rows(Table.sources).values.compactMap(Source.init(row:)),
      settings: holding.rows(Table.settings)[Table.mine].map(Settings.init(row:)))
    all.texts = texts
    all.isFilled = holding.marks["filled"]?.bool ?? false
    all.keep(notes: Self.notes(of: holding))
    out.library = all
    out.seq = holding.marks["seq"]?.int ?? 0
    return out
  }
  /// What was done here and is not in what the server says: waiting, or taken and not come back.
  private nonisolated static func notes(of holding: Holding) -> [Note] {
    holding.rows(Table.notes).values.compactMap(Note.init(row:)).sorted {
      ($0.at, $0.id) < ($1.at, $1.id)
    }
  }

  /// Goes on without a file that a newer version of the app wrote. It is kept beside.
  public func goOnWithout() async {
    guard case .newer = keeping else { return }
    try? Shelf.putAside(at: file)
    await pause()
    library = Library()
    stage = .opening
    keeping = .fine
    await open()
  }

  // MARK: The server

  /// What is asked for by itself. Nil while there is no account.
  public var server: Server? { connection.map { Server($0) } }
  var connection: Connection? {
    account.map { Connection(address: $0.address, token: $0.token, transport: tape) }
  }

  private func begin() async {
    guard let connection, let shelf else { return }
    token.value = connection
    await pictures.use(connection)
    let (token, mine) = (token, life)
    let outbox = await shelf.outbox(
      most: 2000, first: parts.pace.first, longest: parts.pace.longest,
      send: { try await Self.send($0, over: token.value) },
      drained: { [weak self] _ in _ = await self?.pull(of: mine) })
    guard mine == life else { return }
    self.outbox = outbox
    let changes = await shelf.changes()
    let states = await outbox.states()
    hearing.append(
      Task { [weak self] in for await _ in changes { await self?.refresh() } })
    hearing.append(
      Task { [weak self] in for await state in states { self?.hear(state) } })
    await outbox.now()
    if isSeen { await listen() }
  }

  private func listen() async {
    guard let connection, !isSignedOut else { return }
    let live = Live(connection, rules: parts.pace.live)
    self.live = live
    let words = await live.words()
    hearing.append(Task { [weak self] in for await word in words { await self?.hear(word) } })
  }

  private func pause() async {
    for task in hearing { task.cancel() }
    hearing = []
    retry?.cancel()
    looking?.cancel()
    bringing?.cancel()
    pulling?.cancel()
    await live?.stop()
    await outbox?.stop()
    (live, outbox, isLive) = (nil, nil, false)
  }

  /// Sends what waits, each once: where one is in a text is said many times, and the last of them says it all.
  private nonisolated static func send(_ some: [Change], over connection: Connection?) async throws
    -> [String: Outbox.Answer]
  {
    struct Answer: Decodable {
      struct One: Decodable {
        let id: String
        let status: String
        let code: String?
        let message: String?
      }
      let results: [One]
    }
    guard let connection else { throw Trouble.signedOut }
    var out: [String: Outbox.Answer] = [:]
    let notes = some.compactMap { $0.body.object.flatMap(Note.init(row:)) }
    // (one that this version cannot read any more would stand in the way for ever)
    for change in some where !notes.contains(where: { $0.id == change.id }) {
      out[change.id] = .refused(.init(status: 0, code: "unknown", message: ""))
    }
    // (a hundred at most, as the server takes them: what is not answered for goes with the next)
    let squeezed = Note.squeezed(notes).prefix(100)
    guard !squeezed.isEmpty else { return out }
    let answer = try await connection.act(
      "POST", "notes", sending: ["notes": .list(squeezed.map { .object($0.note.row) })] as JSON,
      as: Answer.self)
    let said = Dictionary(
      answer.results.map { ($0.id.lowercased(), $0) }, uniquingKeysWith: { $1 })
    for (note, stands) in squeezed {
      guard let one = said[note.id.lowercased()] else { continue }
      var became = Outbox.Answer.taken
      if one.status == "refused" {
        switch note.deed {
        // Where one is in a text or an episode is said again by itself.
        case .place, .listen: break
        default:
          became = .refused(
            .init(
              status: 200, code: one.code ?? "refused",
              message: one.message ?? "Your server gave no reason."))
        }
      }
      for id in stands { out[id] = became }
    }
    return out
  }

  private func hear(_ state: Outbox.State) {
    if held != state.held { held = state.held }
    if state.doing == .signedOut { signedOut() }
  }
  private func signedOut() {
    if let news = reach.heard(.signedOut, now: parts.now()), !wasSignedOut {
      wasSignedOut = true
      tell(news)
    }
    isLive = false
  }
  @ObservationIgnored private var wasSignedOut = false

  private func hear(_ word: Live.Word) async {
    switch word {
    case .ready(let data):
      isLive = true
      await outbox?.now()
      await hear(newest: data)
      // (what was on its way when the signal went says nothing of now: a pull finds out)
      if reach.state != .noSignal, let news = reach.heard(word, now: parts.now()) { tell(news) }
      episodes.carryOn()
    case .change(let data):
      tape.heard("Something changed", at: parts.now())
      await hear(newest: data)
    case .look: await pull()
    case .lost(let why, _):
      isLive = false
      // (only that nobody tells it: whether the server answers at all is what a pull finds out)
      if case .wait = why { lookByItself() } else { kick() }
    case .signedOut: signedOut()
    case .resting:
      isLive = false
      looking?.cancel()
    case .connecting, .other: break
    }
  }
  /// The server does not let it listen for now, and the stream says nothing meanwhile: so it is looked without one.
  private func lookByItself() {
    guard looking == nil else { return }
    looking = Task { [every = parts.pace.live.lookWithout] in
      while !Task.isCancelled, !isLive, live != nil {
        if mayAsk.map({ $0 <= .now }) ?? true { await pull() }
        try? await Task.sleep(for: every)
      }
      looking = nil
    }
  }
  @ObservationIgnored private var looking: Task<Void, Never>?
  /// The server said how long to wait.
  @ObservationIgnored private var mayAsk: ContinuousClock.Instant?
  private func hear(newest data: Data) async {
    guard let newest = JSON(parsing: data)?["seq"]?.int else {
      _ = await pull()
      return
    }
    // (a smaller one is another database's)
    if newest != seq || !library.isFilled || !library.notes.isEmpty { await pull() }
  }

  /// Whether the iPhone has signal, as the system says it.
  public func signal(_ has: Bool) {
    if let news = reach.signal(has, now: parts.now()) { tell(news) }
    guard has else {
      timesLost += 1
      return
    }
    Task {
      await live?.now()
      await outbox?.now()
      await pull()
    }
  }
  @ObservationIgnored private var timesLost = 0
  /// Whether the app is in front.
  public func sight(_ inFront: Bool) {
    guard isSeen != inFront else { return }
    isSeen = inFront
    if !inFront { hasCaughtUp = false }
    Task {
      if inFront, live == nil, outbox != nil { await listen() } else { await live?.sight(inFront) }
      if inFront {
        await outbox?.now()
        await arrive()
      }
    }
  }
  /// *Try now.* Says whether the server was reached.
  @discardableResult public func tryNow() async -> Bool {
    await live?.now()
    await outbox?.now()
    return await pull()
  }
  /// The app was opened, or came back to the front.
  public func arrive() async {
    let isReached = await pull()
    let now = parts.now()
    episodes.tidy(library.listens, playing: playing, now: now)
    guard isReached else { return }
    episodes.carryOn()
    bring()
    if about == nil, let server { about = try? await server.about() }
    // A phone that has just joined shows what is there: it is no reason to ask for more.
    guard let last = memory.dealtAt else { return remember { $0.dealtAt = now } }
    let few = library.onTable < 6
    if few || now.timeIntervalSince(last) > 4 * 3600 {
      await deal(few ? 20 : 8, isQuiet: true)
    }
  }

  private func tell(_ news: Reach.News) {
    switch news {
    case .noSignal, .notAnswering:
      sentSinceLost = 0
      say(.lost(reach.state))
    case .back:
      say(.back(sent: sentSinceLost))
      sentSinceLost = 0
    case .signedOut: say(.signedOut)
    }
  }
  private func say(_ news: News) { for tap in taps.values { tap.yield(news) } }
  /// What happened, as it does: for the island and the messages.
  public func news() -> AsyncStream<News> {
    let (stream, tap) = AsyncStream<News>.makeStream()
    tapCount += 1
    let mine = tapCount
    taps[mine] = tap
    tap.onTermination = { [weak self] _ in
      Task { @MainActor in self?.taps[mine] = nil }
    }
    return stream
  }

  // MARK: What the owner does

  /// Done here at once; sent soon after.
  @discardableResult func act(_ deed: Deed) -> Note {
    // (signed out, there is nobody it could be for)
    guard account != nil || stage == .opening else {
      return Note(at: Moment(parts.now()), deed)
    }
    // Two things done in the same thousandth still have an order.
    last = max(last + 1, (parts.now().timeIntervalSince1970 * 1000).rounded(.down))
    let note = Note(at: Moment(ms: last), deed)
    fresh.append((note, false))
    library.did(note)
    count()
    keep(note)
    return note
  }
  private func keep(_ note: Note) {
    let before = line
    line = Task {
      await before?.value
      guard let shelf else { return }
      // (signed out meanwhile: it is nobody's any more)
      guard fresh.contains(where: { $0.note.id == note.id }) else { return }
      do {
        if refusesToKeep { throw CocoaError(.fileWriteOutOfSpace) }
        try await shelf.did(note.change)
        if let at = fresh.firstIndex(where: { $0.note.id == note.id }) { fresh[at].isKept = true }
        if keeping == .full, !isMakeshift { keeping = .fine }
        sendSoon()
      } catch {
        keeping = .full  // it is shown, and tried again with the next thing that happens
      }
    }
  }
  private func keepAgain() {
    guard keeping == .full else { return }
    for one in fresh where !one.isKept { keep(one.note) }
  }
  private func sendSoon() {
    sending?.cancel()
    sending = Task { [pace = parts.pace] in
      try? await Task.sleep(for: pace.send)
      if !Task.isCancelled { await outbox?.now() }
    }
  }
  /// Once everything that was done so far is in the file.
  public func settled() async { await line?.value }

  /// What the file says is in order with what is shown.
  private func refresh() async {
    guard let shelf else { return count() }
    if refreshing || isArriving {
      refreshesAgain = true
      return
    }
    refreshing = true
    repeat {
      refreshesAgain = false
      let sure = Set(fresh.filter(\.isKept).map(\.note.id))
      let now = await shelf.now
      if isArriving {
        refreshesAgain = true
        break
      }
      take(now, sure)
    } while refreshesAgain
    refreshing = false
  }
  private func take(_ now: Holding, _ sure: Set<String>) {
    fresh.removeAll { sure.contains($0.note.id) }
    let before = library.notes
    let kept = Self.notes(of: now)
    let known = Set(kept.map(\.id))
    let notes = (kept + fresh.map(\.note).filter { !known.contains($0.id) })
      .sorted { ($0.at, $0.id) < ($1.at, $1.id) }
    if notes != library.notes { library.keep(notes: notes) }
    let wait = Set(now.waiting.map(\.id))
    let went = unsent.subtracting(wait).filter { id in !fresh.contains { $0.note.id == id } }
    let wasUnsent = unsent
    unsent = wait
    let refused = now.refused.filter { !seen.contains($0.change.id) }.compactMap { one in
      one.change.body.object.flatMap(Note.init(row:)).map {
        NotTaken(
          note: $0, why: one.message.isEmpty ? "Your server gave no reason." : one.message)
      }
    }
    if refused.count > notTaken.count { say(.notTaken) }
    if refused != notTaken { notTaken = refused }
    // (counted as it waited: a place that was said every five seconds is one thing)
    let gone = went.subtracting(refused.map(\.id))
    let waited = before.filter { wasUnsent.contains($0.id) }
    let taken =
      Note.squeezed(waited).count - Note.squeezed(waited.filter { !gone.contains($0.id) }).count
    if taken > 0 {
      sent += taken
      sentSinceLost += taken
      sentAt = parts.now()
    }
    count()
  }
  /// Refused, and decided since.
  @ObservationIgnored private var seen: Set<String> = []
  /// The ids of what waited when it was last looked.
  @ObservationIgnored private var unsent: Set<String> = []
  private func count() {
    let some = library.notes.filter { note in
      unsent.contains(note.id) || fresh.contains { $0.note.id == note.id }
    }
    let now = Note.squeezed(some).count
    if waiting != now { waiting = now }
  }

  /// What the server did not take is done once more, as if it were done now; or let go.
  public func decide(_ one: NotTaken, again: Bool) async {
    guard let shelf, notTaken.contains(one) else { return }
    if again { act(one.note.deed) }
    seen.insert(one.id)
    notTaken.removeAll { $0.id == one.id }
    try? await shelf.seen(refused: one.id)
    await refresh()
  }

  // MARK: What the server says

  func kick() { Task { await pull() } }

  /// Takes what is new, and everything the first time. One at a time; whoever asks meanwhile gets what comes after.
  @discardableResult func pull(of mine: Int? = nil) async -> Bool {
    guard mine == nil || mine == life, account != nil, shelf != nil, !isSignedOut else {
      return false
    }
    if let pulling {
      pullsAgain = true
      return await pulling.value
    }
    let now = life
    let work = Task { () -> Bool in
      var isWell = false
      repeat {
        pullsAgain = false
        isWell = await run()
      } while pullsAgain && isWell && !Task.isCancelled
      // (here, in the same breath as the last look at `pullsAgain`: who asks from now on begins another one)
      if now == life { pulling = nil }
      return isWell
    }
    pulling = work
    return await work.value
  }

  private func run() async -> Bool {
    let (mine, lost) = (life, timesLost)
    keepAgain()
    let why: Trouble
    do throws(Trouble) {
      try await takeAll(mine)
      guard mine == life else { return false }
      failures = 0
      retry?.cancel()
      if library.isFilled {
        if stage != .ready { stage = .ready }
        if isSeen { hasCaughtUp = true }
      }
      guard lost == timesLost else { return false }
      if let news = reach.heard(.ready(Data()), now: parts.now()) {
        tell(news)
        episodes.carryOn()
      }
      bring()
      return true
    } catch {
      why = error
    }
    guard mine == life, !Task.isCancelled else { return false }
    switch why {
    case .signedOut:
      signedOut()
      await live?.stop()
      return false
    case .notKept: keeping = .full
    default: break
    }
    failures += 1
    var pause = parts.pace.pause(after: failures)
    if case .wait(let seconds, _) = why {
      pause = max(pause, .seconds(seconds))  // it answers, and says when
      mayAsk = .now + pause
    } else if let news = reach.heard(.lost(why, again: pause), now: parts.now()) {
      tell(news)
    }
    retry?.cancel()
    retry = Task {
      try? await Task.sleep(for: pause)
      if !Task.isCancelled { await pull() }
    }
    return false
  }

  private func takeAll(_ mine: Int) async throws(Trouble) {
    guard let connection, let shelf else { return }
    let asked = await shelf.asks()
    var after = seq
    var isAnew = after == 0 && !library.stories.isEmpty && library.isFilled
    // (the file was damaged: what it had is here, but not up to where)
    if after == 0, !library.stories.isEmpty, !library.isFilled { isAnew = true }
    var new = Library()
    var isFirst = true
    var have = library.isFilled ? 0 : library.stories.count + library.episodes.count
    while true {
      guard
        let got = try await connection.read(
          "sync", ["after": String(after), "limit": "500"], etag: nil)
      else { throw .notUnderstood }
      guard let page = await Self.read(page: got.body) else { throw .notUnderstood }
      guard mine == life, !Task.isCancelled else { throw .notAnswering }
      // The server's numbers never go down. If they have, it is another database: a fresh copy of it.
      if page.seq < after {
        (after, isAnew, isFirst, new, have) = (0, true, true, Library(), 0)
        continue
      }
      let isLast = !page.more
      if isFirst, isLast, page.rows.isEmpty, page.seq == after, library.isFilled, !isAnew,
        library.notes.isEmpty
      {
        return
      }
      let isFilled = isLast || library.isFilled && !isAnew
      let arrival = Arrival(
        asked: asked, anew: isAnew, isFirst: isFirst, isLast: isLast, rows: page.rows,
        marks: ["seq": .int(page.seq), "filled": .bool(isFilled)])
      isArriving = true
      do {
        try await shelf.arrived(arrival)
      } catch {
        isArriving = false
        if error as? Shelf.Wrong == .tooLate { throw .notAnswering }
        throw .notKept
      }
      guard mine == life else {
        isArriving = false
        return
      }
      if isAnew {
        new.take(
          stories: page.stories, listens: page.listens, episodes: page.episodes,
          sources: page.sources, settings: page.settings)
        if isLast {
          library = library.carried(into: new)
        }
      } else {
        show(page)
      }
      after = page.seq
      if !isAnew || isLast { seq = after }
      have += page.count
      if isFilled, !library.isFilled || isAnew && isLast { library.isFilled = true }
      if stage != .ready, !library.isFilled, let total = page.total ?? total {
        self.total = total
        stage = .filling(min(have, total), of: total)
      }
      isArriving = false
      await refresh()
      isFirst = false
      if isLast { return }
    }
  }
  @ObservationIgnored private var total: Int?
  @concurrent private nonisolated static func read(page: Data) async -> Page? { Page(page) }

  private func show(_ page: Page) {
    let isNews = hasCaughtUp && isSeen && library.isFilled
    let stories = page.stories.map { library.stories[$0.id] }
    let listens = page.listens.map { library.listens[$0.number] }
    let sources = isNews ? library.sources : []
    library.take(
      stories: page.stories, listens: page.listens, episodes: page.episodes, sources: page.sources,
      settings: page.settings)
    guard isNews else { return }
    // What is done here is shown at once, so whatever this changes on the screen was done elsewhere.
    var news = Elsewhere()
    for (was, id) in zip(stories, page.stories.map(\.id)) {
      guard let now = library.stories[id] else { continue }
      if let was {
        if was.state != now.state || was.kept != now.kept || now.place - was.place > 0.01 {
          news.changed.append(id)
        }
      } else if now.state == .table, !isDealing {
        news.come.append(id)
      }
    }
    for (was, number) in zip(listens, page.listens.map(\.number)) {
      guard let now = library.listens[number] else { continue }
      let was = was ?? Listen(number: number)
      if was.second != now.second || was.heard != now.heard || was.onList != now.onList {
        news.heard.append(now)
      }
    }
    if !isDealing {
      for source in page.sources {
        if let was = sources.first(where: { $0.id == source.id }),
          was.isOn != source.isOn || was.isRemoved != source.isRemoved
        {
          news.sources.append(source.id)
        }
      }
    }
    if !news.isEmpty { say(.elsewhere(news)) }
  }

  /// What the app changed on the server itself is shown before it comes back.
  func put(_ source: Source) { library.take(sources: [source]) }

  // MARK: For when there is no signal

  /// Brings the texts of what is here, and their pictures, and now and then the library's names.
  func bring() {
    guard bringing == nil else {
      bringsAgain = true
      return
    }
    let mine = life
    bringing = Task {
      repeat {
        bringsAgain = false
        await bringAll(mine)
      } while bringsAgain && mine == life && !Task.isCancelled
      if mine == life { bringing = nil }
    }
  }
  /// For the background task, a ride and the tests: once all of it is here, or nothing more is to be had.
  public func brought() async {
    bring()
    while let bringing, !Task.isCancelled { await bringing.value }
  }

  private func bringAll(_ mine: Int) async {
    guard let connection else { return }
    let old = library.unneeded(now: parts.now())
    if !old.isEmpty {
      library.texts.subtract(old)
      await cellar.drop(texts: old)
    }
    var tried: Set<String> = []
    var some: [Picture] = []
    while mine == life, !Task.isCancelled {
      let ids = Array(library.wanting().lazy.filter { !tried.contains($0) }.prefix(60))
      if ids.isEmpty { break }
      tried.formUnion(ids)
      guard let got = try? await Self.texts(ids, over: connection), mine == life else { return }
      var all = got.bodies
      for id in got.missing.prefix(10) {
        do throws(Trouble) {
          all.append(try await Self.text(id, over: connection))
        } catch {
          // Its page is gone: it says so when it is opened. Anything else is over for now.
          if error.isPassing || error == .signedOut { break }
        }
      }
      for body in all {
        guard mine == life else { return }
        guard await keep(body) else { return }
        some += Cellar.pictures(in: body.html)
      }
    }
    guard mine == life, !Task.isCancelled else { return }
    let held = library.held
    var wanted = held.flatMap { [Picture.card($0.art), .wide($0.art)] }
    wanted += episodes.all.keys.map { .episode($0) }
    await pictures.bring(wanted.filter { $0 != .card("") && $0 != .wide("") } + some)
    guard mine == life, !Task.isCancelled else { return }
    if memory.titlesAt.map({ parts.now().timeIntervalSince($0) > 86_400 }) ?? true,
      let got = try? await connection.read("catalogue/titles", [:], etag: nil), mine == life
    {
      await take(titles: got.body)
    }
    guard mine == life, !Task.isCancelled,
      memory.tidiedAt.map({ parts.now().timeIntervalSince($0) > 86_400 }) ?? true
    else { return }
    let shown =
      library.stories.values.flatMap { [Picture.card($0.art), .wide($0.art)] }
      + library.episodes.keys.map { .episode($0) }
    await cellar.tidy(keeping: shown)
    remember { $0.tidiedAt = parts.now() }
  }
  private func take(titles body: Data) async {
    guard let new = await Self.read(titles: body) else { return }
    try? await cellar.keep(titles: body)
    titles = new
    remember { $0.titlesAt = parts.now() }
  }
  @concurrent private nonisolated static func read(titles: Data) async -> Titles? { Titles(titles) }

  struct Body: Decodable, Sendable {
    let id: String
    let html: String
  }
  private struct Bodies: Decodable {
    let bodies: [Body]
    let missing: [String]
  }
  private nonisolated static func texts(_ ids: [String], over connection: Connection)
    async throws(Trouble) -> Bodies
  {
    try await connection.act(
      "POST", "items/bodies", sending: ["ids": .list(ids.map { .text($0) })] as JSON,
      as: Bodies.self)
  }
  nonisolated static func text(_ id: String, over connection: Connection) async throws(Trouble)
    -> Body
  {
    struct Whole: Decodable { let body: Body }
    return try await connection.read("items/\(Address.part(id))", as: Whole.self).body
  }
  /// False where the iPhone is full.
  @discardableResult func keep(_ body: Body) async -> Bool {
    do {
      try await cellar.keep(body.html, of: body.id)
      library.texts.insert(body.id)
      return true
    } catch {
      keeping = .full
      return false
    }
  }

  func remember(_ change: (inout Memory) -> Void) {
    change(&memory)
    if counts != memory.counts { counts = memory.counts }
    memory.keep(at: memoryFile)
  }

  /// For a test: nothing more fits on the iPhone.
  func fillsUp(_ isFull: Bool) async { refusesToKeep = isFull }
  @ObservationIgnored private var refusesToKeep = false
  /// For a test: the app ends. What it had open is let go of.
  func stops() async {
    life += 1
    await pause()
    await line?.value
    shelf = nil
  }

  // MARK: Connecting, and leaving

  /// Whether what is here comes from another Cascade than this. What is not known to be the same is another.
  func isAnother(_ new: Memory.Home) -> Bool {
    guard
      !library.stories.isEmpty || !library.episodes.isEmpty || waiting > 0 || !notTaken.isEmpty
        || isMakeshift || Self.names(of: file).count > 1
    else { return false }
    let known =
      memory.home ?? account.map { Memory.Home(address: $0.address.name, supabase: nil) }
    guard let known else { return true }
    if let was = known.supabase, let now = new.supabase { return was != now }
    return known.address != new.address
  }

  /// The account is good: it is kept, and everything begins.
  /// False: the keychain did not keep it, and nothing has begun.
  func use(_ new: Account, _ found: About, _ home: Memory.Home) async -> Bool {
    guard new.keep(in: parts.vault) else { return false }
    await pause()
    life += 1
    pulling = nil
    bringing = nil
    account = new
    about = found
    (reach, wasSignedOut, failures) = (Reach(), false, 0)
    remember {
      $0.home = .init(address: home.address, supabase: home.supabase ?? $0.home?.supabase)
    }
    if stage != .ready { stage = library.isFilled ? .ready : .filling(0, of: 0) }
    await begin()
    await outbox?.signedIn()
    episodes.carryOn()
    await arrive()
    return true
  }
  /// The keychain gave no answer at the start, as it does before the iPhone was unlocked once: it is asked again.
  /// True when one was found only now.
  @discardableResult public func rereadAccount() async -> Bool {
    guard stage == .unconnected, account == nil, let found = Account.kept(in: parts.vault) else {
      return false
    }
    account = found
    stage = library.isFilled ? .ready : .filling(0, of: 0)
    await begin()
    await arrive()
    return true
  }
  func know(_ found: About) { about = found }

  /// Nothing of the owner's stays on this iPhone.
  /// False: it could not be taken off, and is never sent to another server all the same.
  @discardableResult func forget() async -> Bool {
    leaves()
    await pause()
    life += 1
    pulling = nil
    bringing = nil
    sending?.cancel()
    fresh = []
    await settled()
    Account.forget(in: parts.vault)
    account = nil
    token.value = nil
    await pictures.use(nil)
    let isEmpty = await empties()
    await episodes.clear()
    await cellar.clear()
    let home = memory.home
    memory = Memory()
    if isEmpty {
      try? FileManager.default.removeItem(at: memoryFile)
    } else {
      remember { $0.home = home }
    }
    library = Library()
    (seq, unsent, notTaken, held, waiting, sent, sentAt) = (0, [], [], [], 0, 0, nil)
    (titles, counts, about, total) = (nil, nil, nil, nil)
    (reach, wasSignedOut, failures, hasCaughtUp) = (Reach(), false, 0, false)
    keeping = .fine
    stage = .unconnected
    return isEmpty
  }
  /// The file and whatever was laid beside it.
  private static func names(of file: URL) -> [URL] {
    let (folder, name) = (file.deletingLastPathComponent(), file.lastPathComponent)
    let all = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
    return all.filter { $0.hasPrefix(name) && !$0.hasSuffix(".lock") }
      .map { folder.appendingPathComponent($0) }
  }
  /// A full iPhone cannot write that its file is empty. Then the file goes, which takes no room.
  private func empties() async -> Bool {
    if isMakeshift {
      // (what could not be opened goes as well: nothing of it may turn up in another Cascade later)
      for name in Self.names(of: file) {
        do { try FileManager.default.removeItem(at: name) } catch CocoaError.fileNoSuchFile {} catch
        {
          return false
        }
      }
      shelf = try? Shelf.open(at: file)
      isMakeshift = shelf == nil
      return true
    }
    guard let old = shelf else { return true }
    do {
      if let clears = parts.clears { try await clears(old) } else { try await old.clear() }
      // (and what a newer version wrote and was laid beside it)
      for name in Self.names(of: file) where name.lastPathComponent != file.lastPathComponent {
        try FileManager.default.removeItem(at: name)
      }
      return true
    } catch {
      shelf = nil
      do { try FileManager.default.removeItem(at: file) } catch CocoaError.fileNoSuchFile {} catch {
        shelf = old
        return false
      }
      shelf = try? Shelf.open(at: file)
      return true
    }
  }

  /// Signed out of the web app's point of view it is the same sign-in: what sends reads the connection each time.
  private final class TokenBox: Sendable {
    private let box = Mutexed<Connection?>(nil)
    var value: Connection? {
      get { box.get() }
      set { box.set(newValue) }
    }
  }
}
