import Foundation
import Wire

// What the pages call. Everything in the first part is done here at once, signal or not.

/// How a story stood before something was done with it.
public struct Undo: Equatable, Sendable {
  public let story: String
  public let title: String
  let state: Standing
  let kept: Bool
}

extension Store {
  private func before(_ id: String) -> Undo? {
    library.stories[id].map { Undo(story: id, title: $0.title, state: $0.state, kept: $0.kept) }
  }
  @discardableResult public func done(_ id: String) -> Undo? {
    guard let was = before(id) else { return nil }
    act(.done(id))
    return was
  }
  @discardableResult public func remove(_ id: String) -> Undo? {
    guard let was = before(id) else { return nil }
    act(.remove(id))
    return was
  }
  /// Into Saved, or out of it.
  @discardableResult public func save(_ id: String, _ kept: Bool = true) -> Undo? {
    guard let was = before(id) else { return nil }
    act(.keep(id, kept))
    return was
  }
  /// Back on the table, from Finished or from a search.
  @discardableResult public func putBack(_ id: String) -> Undo? {
    guard let was = before(id) else { return nil }
    act(.undo(id, .table, kept: nil))
    return was
  }
  public func undo(_ was: Undo) { act(.undo(was.story, was.state, kept: was.kept)) }

  /// What `Reading` says while a story is read.
  public func read(_ id: String, _ step: Reading.Step) {
    if step.begins, library.stories[id]?.state == .table { act(.open(id)) }
    if let place = step.place { act(.place(id, place)) }
  }

  /// Every five seconds while it plays, and each time it stops or jumps.
  ///
  /// `base`: the `at` of the row that the player took its place from. Nil: what is shown here now. Answers the `at` to
  /// go on from: another device's place, which it has not seen, is never taken for one it went back from.
  @discardableResult public func keepPlace(
    _ number: Int, second: Double, duration: Double?, base: Moment? = nil
  ) -> Moment? {
    guard second.isFinite, second >= 1 else { return base }
    let length = duration.flatMap { $0.isFinite && $0 > 0 ? $0 : nil }
    // It goes on from what is shown here.
    act(
      .listen(
        number, second: second, duration: length, device: parts.device,
        base: base ?? library.listens[number]?.at ?? .never))
    guard let now = library.listens[number], now.device == parts.device else { return base }
    return now.at
  }
  public func heard(_ number: Int, _ heard: Bool = true) { act(.heard(number, heard)) }
  public func list(_ number: Int, _ on: Bool) {
    guard on else {
      act(.list(number, false, order: nil))
      return
    }
    let last = library.listens.values.filter(\.onList).compactMap(\.listOrder).max() ?? 0
    act(.list(number, true, order: last + 1))
  }
  /// My list in another order: only what moved is said.
  public func order(list numbers: [Int]) {
    for (at, number) in numbers.enumerated() where library.listens[number]?.listOrder != at + 1 {
      act(.list(number, true, order: at + 1))
    }
  }
  public func set(_ changes: Settings.Change...) { act(.settings(changes)) }

  // MARK: Waits for the server

  public enum Dealt: Equatable, Sendable {
    case came(Int)
    /// "Nothing new is ready yet. More is being fetched."
    case nothingYet
    case noSignal
    /// "The server was not reached. What you have is all here."
    case notReached
    case refused(String)
    /// It is being asked already.
    case busy
  }
  /// New stories in Browse: on top, or under what is there.
  @discardableResult public func deal(
    _ count: Int = 12, below: Bool = false, kind: Kind? = nil, isQuiet: Bool = false
  ) async -> Dealt {
    guard let connection, !isDealing else { return .busy }
    isDealing = true
    defer { isDealing = false }
    if !hasSignal {
      guard !isQuiet else { return .noSignal }
      guard await tryNow() else {
        return reach.state == .noSignal ? .noSignal : .notReached
      }
    }
    struct Answer: Decodable { let dealt: Int }
    var body: Row = ["count": .int(Int64(count)), "below": .bool(below)]
    if let kind { body["kind"] = .text(kind.rawValue) }
    do throws(Trouble) {
      let answer = try await connection.act(
        "POST", "table/deal", sending: JSON.object(body), as: Answer.self)
      remember { $0.dealtAt = parts.now() }
      await pull()
      return answer.dealt > 0 ? .came(answer.dealt) : .nothingYet
    } catch {
      switch error {
      case .noSignal: return .noSignal
      case .refused(let no), .wait(_, let no):
        return no.message.isEmpty ? .notReached : .refused(no.message)
      default: return .notReached
      }
    }
  }

  /// Why a text is not there.
  public enum NoText: Error, Equatable, Sendable {
    /// Not on this phone, and there is no signal.
    case notHere
    /// "Its text did not come", and why.
    case notCome(String)
  }
  private static func why(_ trouble: Trouble) -> NoText {
    switch trouble {
    case .noSignal: .notHere
    case .refused(let no), .wait(_, let no):
      .notCome(no.message.isEmpty ? "Your server gave no reason." : no.message)
    case .signedOut: .notCome("The token was stopped.")
    case .gate: .notCome("Something in front of Cascade answered.")
    case .notAnswering, .unanswered, .notUnderstood, .notKept:
      .notCome("Your server can\u{2019}t be reached.")
    }
  }

  /// The text of a story: from here, or fetched and kept.
  public func text(of id: String) async throws(NoText) -> Written {
    if let html = await cellar.text(of: id) { return await Self.written(html) }
    guard let connection, hasSignal || isSignedOut else { throw .notHere }
    do throws(Trouble) {
      let body = try await Self.text(id, over: connection)
      await keep(body)
      bring()
      return await Self.written(body.html)
    } catch {
      throw Self.why(error)
    }
  }
  @concurrent private nonisolated static func written(_ html: String) async -> Written {
    Written(html: html)
  }

  /// Fetches a story of the library, with its text, and puts it on the table.
  public func fetch(_ key: String) async throws(NoText) -> (story: Story, text: Written) {
    guard hasSignal else { throw .notHere }
    do throws(Trouble) {
      let (story, html) = try await get(key)
      return (story, await Self.written(html))
    } catch {
      throw Self.why(error)
    }
  }

  private struct Fetched: Decodable {
    let item: JSON
    let body: Body
  }
  private func get(_ key: String) async throws(Trouble) -> (story: Story, html: String) {
    guard let connection else { throw .signedOut }
    let got = try await connection.act(
      "POST", "catalogue/fetch", sending: ["key": .text(key)] as JSON,
      as: Fetched.self)
    guard let story = got.item.object.flatMap(Story.init(row:)) else { throw .notUnderstood }
    await keep(got.body)
    await pull()
    return (library.stories[story.id] ?? story, got.body.html)
  }
  /// An episode with its parts, as far as they can be had.
  public func withParts(_ number: Int) async -> Episode? {
    let known = library.episodes[number]
    guard known?.acts.isEmpty ?? true, hasSignal, let server else { return known }
    return (try? await server.episode(number)) ?? known
  }

  /// A row of the search, what the server finds of it too. `entries` of the last answer stand meanwhile.
  public func find(_ text: String, _ which: Which = .all, entries: [Entry] = [], asked: String = "")
    async -> [Found]
  {
    let finder = Finder(
      library: library, titles: hasSignal ? nil : titles, downloads: episodes.all,
      hasSignal: hasSignal, entries: entries, asked: asked)
    return await Self.found(finder, text, which, parts.now())
  }
  @concurrent private nonisolated static func found(
    _ finder: Finder, _ text: String, _ which: Which, _ now: Date
  ) async -> [Found] { finder.find(text, which, now: now) }

  /// How many there are of each kind in the library: as last known with no signal.
  public func lookAtCounts() async {
    guard hasSignal, let connection,
      let new = try? await connection.read("catalogue/counts", as: Counts.self)
    else { return }
    remember { $0.counts = new }
  }

  // Sources are changed on the server first. What it answers is shown before it comes back by itself.
  public func add(source address: String) async throws(Trouble) -> Source {
    guard let server else { throw .signedOut }
    let new = try await server.add(source: address)
    put(new)
    kick()
    return new
  }
  public func turn(source id: String, on: Bool) async throws(Trouble) {
    guard let server else { throw .signedOut }
    put(try await server.turn(source: id, on: on))
    kick()
  }
  /// Checks a feed now.
  @discardableResult public func check(source id: String) async throws(Trouble) -> Source {
    guard let server else { throw .signedOut }
    let now = try await server.check(source: id)
    put(now)
    kick()
    return now
  }
  public func remove(source id: String) async throws(Trouble) {
    guard let server else { throw .signedOut }
    try await server.remove(source: id)
    if var was = library.sources.first(where: { $0.id == id }) {
      was.isRemoved = true
      put(was)
    }
    kick()
  }
  /// After something was brought in, or put on My list by numbers.
  public func look() async { await pull() }

  // MARK: For a ride

  /// The texts of everything in Browse, and the first three of My list that were not heard. How many stories are here
  /// then; nil with no signal.
  public func fetchForRide() async -> Int? {
    guard await tryNow() else { return nil }
    for episode in library.myList.lazy.filter({ self.library.listens[$0.number]?.heard != true })
      .prefix(3) where episodes.all[episode.number]?.step != .here
    {
      episodes.get(episode.number)
    }
    await brought()
    return ready.stories
  }
  /// What can be read and heard with no signal.
  public var ready: (stories: Int, episodes: Int) {
    (library.held.count { library.texts.contains($0.id) }, episodes.here.count)
  }
  public var heardHere: [Int] {
    episodes.here.filter { library.listens[$0]?.heard == true && $0 != playing }.sorted()
  }
  /// Lets go of those that were heard, and says which: Undo is `episodes.get` for each.
  @discardableResult public func clearHeard() -> [Int] {
    let all = heardHere
    for number in all { episodes.drop(number) }
    return all
  }
  public func storyBytes() async -> Int64 { await cellar.size() }

  /// While the app is closed: what is new, its texts and its pictures, and new stories if it is time.
  public func refreshUnseen() async {
    await outboxGoes()
    await arrive()
    await brought()
  }
  private func outboxGoes() async { await tryNow() }

  /// How many lines a list of the server's had last time.
  public func length(of list: String) -> Int? { memory.lengths[list] }
  public func keep(length: Int, of list: String) { remember { $0.lengths[list] = length } }

  // MARK: Connecting

  public enum NotConnected: Error, Equatable, Sendable {
    case address(Address.Wrong)
    case server(NotThisOne)
    /// It is none of Cascade's.
    case notAToken
    /// "Your server does not know this token."
    case unknownToken
    /// What is on this iPhone comes from another Cascade, and so many changes were not sent to that one.
    case another(waiting: Int)
    /// It is another Cascade, and only the one that is here was asked for.
    case notThisOne
    case trouble(Trouble)
  }
  /// Whether a Cascade is there: asked before there is a token, and without one.
  public func find(_ typed: String) async throws(NotConnected) -> (
    address: Address, about: About
  ) {
    let address: Address
    do throws(Address.Wrong) { address = try Address(typed: typed) } catch { throw .address(error) }
    return (address, try await about(address))
  }
  private func about(_ address: Address) async throws(NotConnected) -> About {
    let bare = Connection(address: address, token: nil, transport: tape)
    do throws(NotThisOne) {
      _ = try await bare.instance(of: "Cascade")
    } catch {
      throw .server(error)
    }
    do throws(Trouble) { return try await Server(bare).about() } catch { throw .trouble(error) }
  }
  /// `onlyThis`: another Cascade than the one that is here is refused. `leaving`: what another Cascade did not get yet may be lost.
  public func connect(_ typed: String, token: String, leaving: Bool = false, onlyThis: Bool = false)
    async throws(NotConnected)
  {
    guard let token = Account.token(typed: token, begins: "cr_") else { throw .notAToken }
    let (address, about) = try await find(typed)
    let new = Account(address: address, token: token)
    let server = Server(Connection(address: address, token: token, transport: tape))
    do throws(Trouble) {
      _ = try await server.connection.read("settings", as: JSON.self)
    } catch {
      throw error == .signedOut ? .unknownToken : .trouble(error)
    }
    let home = Memory.Home(
      address: address.name, supabase: (try? await server.place())?.supabaseURL)
    // (before anything of this iPhone's can be sent there)
    if isAnother(home) {
      if onlyThis { throw .notThisOne }
      if waiting > 0, !leaving { throw .another(waiting: waiting) }
      guard await forget() else { throw .trouble(.notKept) }
    }
    guard await use(new, about, home) else { throw .trouble(.notKept) }
  }
  /// What the server says of itself now: how long its passcode is, whether it is new enough.
  public func lookAtServer() async throws(NotConnected) -> About {
    guard let account else { throw .trouble(.signedOut) }
    let now = try await about(account.address)
    know(now)
    return now
  }

  /// Stops this iPhone's own token, with the web app's passcode, and takes everything off it. Where the server did not
  /// say that it is done nothing is forgotten: a token that was not stopped goes on working for whoever finds it.
  public func disconnect(passcode: String) async throws(NotProven) {
    guard let server else {
      guard await forget() else { throw .trouble(.notKept) }
      return
    }
    do throws(NotProven) {
      try await server.signOut(passcode: passcode)
    } catch {
      guard error == .trouble(.signedOut) else { throw error }
    }
    guard await forget() else { throw .trouble(.notKept) }
  }
  /// Only here: with no signal, or without the passcode. The token goes on working until it is stopped.
  @discardableResult public func forgetHere() async -> Bool { await forget() }
}
