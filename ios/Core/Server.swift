import Foundation
import Wire

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

// Everything the app asks its server for by itself, beside what the store sends and pulls. Each of these waits for the
// network, so each is shown to wait where it was pressed.

/// What a server says of itself (`GET /instance`), before there is a token.
public struct About: Decodable, Equatable, Sendable {
  public struct Passcode: Decodable, Equatable, Sendable { public let length: Int }
  public let name: String
  public let version: String
  public let configured: Bool
  public let apiVersion: Int
  /// How many digits the web app's passcode has; nil until there is one.
  public let passcode: Passcode?
  /// What a token may send beside it. Nil: the server is from before that, and has to be updated first.
  public let proof: [String]?
  public var takesPasscode: Bool { proof?.contains("passcode") == true }

  enum CodingKeys: String, CodingKey {
    case name, version, configured, passcode, proof
    case apiVersion = "api_version"
  }
}

public struct Device: Decodable, Identifiable, Hashable, Sendable {
  public let id: String
  public let name: String
  /// "web", "pwa" or "client".
  public let kind: String
  public let seenAt: Moment
  public let createdAt: Moment
  public let current: Bool
  enum CodingKeys: String, CodingKey {
    case id, name, kind, current
    case seenAt = "last_seen_at"
    case createdAt = "created_at"
  }
}

public struct Token: Decodable, Identifiable, Hashable, Sendable {
  public let id: String
  public let name: String
  /// Its first letters: "cr_7Kd".
  public let hint: String
  public let usedAt: Moment?
  public let createdAt: Moment
  /// The app's own.
  public let current: Bool?
  /// The whole of it, in the answer to making it and never again.
  public let token: String?
  public var isMine: Bool { current == true }
  enum CodingKeys: String, CodingKey {
    case id, name, hint, current, token
    case usedAt = "last_used_at"
    case createdAt = "created_at"
  }
}

public struct Passkey: Decodable, Identifiable, Hashable, Sendable {
  public let id: String
  public let name: String
  /// The address it was made at. It works nowhere else.
  public let host: String
  public let createdAt: Moment
  public let usedAt: Moment?
  enum CodingKeys: String, CodingKey {
    case id, name, host
    case createdAt = "created_at"
    case usedAt = "last_used_at"
  }
}

/// Why something that takes the web app's passcode was not done.
public enum NotProven: Error, Equatable, Sendable {
  /// "Not that one."
  case wrong
  /// Too many tries, everybody's together: this many seconds.
  case wait(Double)
  /// The server is from before an app could do this.
  case oldServer
  /// No answer came. It may be done all the same: look at the list, and never send it again by itself.
  case unanswered
  case trouble(Trouble)

  init(_ trouble: Trouble) {
    self =
      switch trouble {
      case .refused(let no) where no.code == "wrong_passcode": .wrong
      case .refused(let no) where no.code == "needs_proof" || no.code == "forbidden": .oldServer
      case .wait(let seconds, let no) where no.status == 429: .wait(seconds)
      case .unanswered: .unanswered
      default: .trouble(trouble)
      }
  }
}

/// What the server holds in its folder.
public struct Storage: Decodable, Equatable, Sendable {
  public struct One: Decodable, Equatable, Sendable {
    public let number: Int
    public let bytes: Int64
  }
  public let episodes: [One]
  public let pictures: Int64
  public let library: Int64
  public var episodeBytes: Int64 { episodes.reduce(0) { $0 + $1.bytes } }
  enum CodingKeys: String, CodingKey {
    case episodes
    case pictures = "pictures_bytes"
    case library = "library_bytes"
  }
}

/// What passes between the server and its Supabase (`GET /connection`).
public struct Traffic: Decodable, Equatable, Sendable {
  public struct Passed: Decodable, Equatable, Sendable {
    public let at: Double
    public let ms: Double
    public let ok: Bool
  }
  public struct Trouble: Decodable, Equatable, Sendable {
    public let at: Double
    public let message: String
    public let over: Double?
  }
  public struct Supabase: Decodable, Equatable, Sendable {
    public let answers: Bool
    public let requests: Int
    public let failed: Int
    public let sent: Int64
    public let received: Int64
    public let recent: [Passed]
    public let trouble: Trouble?
  }
  public struct Job: Decodable, Equatable, Sendable {
    public let name: String
    public let at: Double
    public let next: Double
    public let ok: Bool
  }
  public struct Devices: Decodable, Equatable, Sendable {
    public let signedIn: Int
    public let inStep: Int
    enum CodingKeys: String, CodingKey {
      case signedIn = "signed_in"
      case inStep = "in_step"
    }
  }
  public struct Tables: Decodable, Equatable, Sendable {
    public let version: Int?
    public let latest: Int
    public var areOld: Bool { version.map { $0 < latest } ?? false }
  }
  /// The server's clock, in milliseconds.
  public let now: Double
  public let since: Double
  public let supabase: Supabase
  public let jobs: [Job]
  public let listening: Int
  public let devices: Devices?
  public let tables: Tables
}

/// Where everything is kept (`GET /setup/connection`).
public struct Place: Decodable, Equatable, Sendable {
  public let supabaseURL: String
  public let reachable: Bool
  public let schemaVersion: Int?
  public let latestVersion: Int
  public let hasDatabaseURL: Bool
  public let secretFrom: String
  public let resetPasscodeIsSet: Bool
  public let version: String
  enum CodingKeys: String, CodingKey {
    case reachable, version
    case supabaseURL = "supabase_url"
    case schemaVersion = "schema_version"
    case latestVersion = "latest_version"
    case hasDatabaseURL = "has_database_url"
    case secretFrom = "secret_from"
    case resetPasscodeIsSet = "reset_passcode_env"
  }
}

public struct Check: Decodable, Identifiable, Equatable, Sendable {
  public let id: String
  public let label: String
  public let ok: Bool
  public let message: String
  public let hint: String?
}
public struct Checks: Decodable, Equatable, Sendable {
  public let ok: Bool
  public let checks: [Check]
}

public struct Counts: Codable, Equatable, Sendable {
  public struct One: Codable, Equatable, Sendable {
    public let all: Int
    public let classes: [String: Int]
  }
  public let counts: [String: One]
  public func of(_ kind: Kind, grade: String? = nil) -> Int? {
    let one = counts[kind.rawValue]
    return grade.map { one?.classes[$0] ?? 0 } ?? one?.all
  }
}

public struct BroughtFeeds: Decodable, Equatable, Sendable {
  public struct Failed: Decodable, Equatable, Sendable {
    public let address: String
    public let message: String
  }
  public let added: Int
  public let already: Int
  public let failed: [Failed]
}
public struct BroughtAll: Decodable, Equatable, Sendable {
  public let items: Int
  public let listens: Int
  public let sources: Int
}
public struct Listed: Decodable, Equatable, Sendable {
  public let added: Int
  public let unknown: [Int]
}
/// How far the server is with getting an episode.
public struct Sound: Decodable, Equatable, Sendable {
  public enum State: String, Decodable, Sendable { case none, fetching, ready, failed }
  public let state: State
  public let have: Int64
  public let size: Int64?
  public let type: String?
  public let message: String?
}
/// What came of making or updating the tables.
public struct Tables: Decodable, Equatable, Sendable {
  public let ok: Bool
  /// "manual": the server has no way in, and the owner runs the SQL.
  public let method: String
  public let applied: [Int]
  public let message: String
  public var isByHand: Bool { method == "manual" }
}

public struct Server: Sendable {
  public let connection: Connection
  public init(_ connection: Connection) { self.connection = connection }

  struct Nothing: Encodable {}
  struct Answered: Decodable {}

  private func send<Value: Decodable>(
    _ method: String, _ path: String, _ body: JSON = [:], as type: Value.Type
  ) async throws(Trouble) -> Value {
    try await connection.act(method, path, sending: body, as: type)
  }

  // MARK: Who it is

  public func about() async throws(Trouble) -> About {
    try await connection.read("instance", as: About.self)
  }

  // MARK: The library

  /// What there is of it, 50 at a time: after the last one that is shown.
  public func catalogue(
    words: String? = nil, kind: Kind? = nil, grade: String? = nil, after last: Entry? = nil,
    limit: Int = 50
  ) async throws(Trouble) -> [Entry] {
    struct Answer: Decodable { let entries: [Lenient<Entry>] }
    var query = ["limit": String(limit)]
    query["q"] = words.map { String($0.prefix(200)) }
    query["kind"] = kind?.rawValue
    query["class"] = grade
    query["after_title"] = last?.title
    query["after_key"] = last?.key
    return try await connection.read("catalogue", query, as: Answer.self).entries.compactMap(
      \.value)
  }
  public func series(of story: String) async throws(Trouble) -> Series {
    try await connection.read("items/\(Address.part(story))/next", as: Series.self)
  }

  // MARK: Episodes

  /// With its parts, which the server reads from the show's page the first time.
  func episode(_ number: Int) async throws(Trouble) -> Episode {
    let row = try await connection.read("episodes/\(number)", as: JSON.self)
    guard let episode = row.object.flatMap(Episode.init(row:)) else { throw .notUnderstood }
    return episode
  }
  func sound(_ number: Int) async throws(Trouble) -> Sound {
    try await connection.read("episodes/\(number)/fetch", as: Sound.self)
  }
  func getSound(_ number: Int) async throws(Trouble) -> Sound {
    try await send("POST", "episodes/\(number)/fetch", as: Sound.self)
  }
  /// "550, 513, 355", in this order. Those the archive does not have are named.
  public func putOnList(_ numbers: [Int]) async throws(Trouble) -> Listed {
    try await send(
      "POST", "episodes/list",
      ["numbers": .list(numbers.map { .int(Int64($0)) }), "replace": false],
      as: Listed.self)
  }

  // MARK: Sources

  private func source(_ json: JSON) throws(Trouble) -> Source {
    guard let source = json.object.flatMap(Source.init(row:)) else { throw .notUnderstood }
    return source
  }
  public func add(source address: String) async throws(Trouble) -> Source {
    try source(await send("POST", "sources", ["address": .text(address)], as: JSON.self))
  }
  public func turn(source id: String, on: Bool) async throws(Trouble) -> Source {
    try source(
      await send("PATCH", "sources/\(Address.part(id))", ["enabled": .bool(on)], as: JSON.self))
  }
  public func rename(source id: String, to title: String) async throws(Trouble) -> Source {
    try source(
      await send("PATCH", "sources/\(Address.part(id))", ["title": .text(title)], as: JSON.self))
  }
  public func check(source id: String) async throws(Trouble) -> Source {
    try source(await send("POST", "sources/\(Address.part(id))/check", as: JSON.self))
  }
  public func remove(source id: String) async throws(Trouble) {
    try await connection.act("DELETE", "sources/\(Address.part(id))")
  }

  // MARK: In and out

  public func feeds() async throws(Trouble) -> Data { try await file("sources/opml") }
  public func everything() async throws(Trouble) -> Data { try await file("export") }
  private func file(_ path: String) async throws(Trouble) -> Data {
    guard let got = try await connection.read(path, [:], etag: nil) else { throw .notUnderstood }
    return got.body
  }
  public func bring(feeds opml: String) async throws(Trouble) -> BroughtFeeds {
    try await send("POST", "sources/opml", ["opml": .text(opml)], as: BroughtFeeds.self)
  }
  /// A file that was taken out of here; `.refused` where it is none.
  public func bring(everything file: Data) async throws(Trouble) -> BroughtAll {
    let answer = try await connection.act("POST", "import", body: file)
    guard let brought = try? JSONDecoder().decode(BroughtAll.self, from: answer) else {
      throw .notUnderstood
    }
    return brought
  }

  // MARK: What it keeps, and how it is

  public func storage() async throws(Trouble) -> Storage {
    try await connection.read("storage", as: Storage.self)
  }
  public func clearStorage() async throws(Trouble) { try await connection.act("DELETE", "storage") }
  public func traffic() async throws(Trouble) -> Traffic {
    try await connection.read("connection", as: Traffic.self)
  }
  public func place() async throws(Trouble) -> Place {
    try await connection.read("setup/connection", as: Place.self)
  }
  public func test() async throws(Trouble) -> Checks {
    try await send("POST", "connection/test", as: Checks.self)
  }

  // MARK: Who may come in

  public func devices() async throws(Trouble) -> [Device] {
    struct Answer: Decodable { let devices: [Device] }
    return try await connection.read("devices", as: Answer.self).devices
  }
  public func tokens() async throws(Trouble) -> [Token] {
    struct Answer: Decodable { let tokens: [Token] }
    return try await connection.read("tokens", as: Answer.self).tokens
  }

  /// One request with the web app's passcode in it. It is sent once, and the passcode is kept nowhere.
  private func prove<Value: Decodable>(
    _ method: String, _ path: String, _ passcode: String, _ body: Row = [:], as type: Value.Type
  ) async throws(NotProven) -> Value {
    var body = body
    body["proof"] = ["passcode": .text(passcode)]
    do throws(Trouble) {
      return try await send(method, path, .object(body), as: type)
    } catch {
      throw NotProven(error)
    }
  }
  public func makeToken(_ name: String, passcode: String) async throws(NotProven) -> Token {
    try await prove("POST", "tokens", passcode, ["name": .text(name)], as: Token.self)
  }
  public func stop(token id: String, passcode: String) async throws(NotProven) {
    _ = try await prove("DELETE", "tokens/\(Address.part(id))", passcode, as: Answered.self)
  }
  public func signOut(device id: String, passcode: String) async throws(NotProven) {
    _ = try await prove("DELETE", "devices/\(Address.part(id))", passcode, as: Answered.self)
  }
  /// Every browser. Tokens go on working.
  public func signOutEverywhere(passcode: String) async throws(NotProven) {
    _ = try await prove("POST", "auth/logout-everywhere", passcode, as: Answered.self)
  }
  /// The app's own token is stopped.
  func signOut(passcode: String) async throws(NotProven) {
    _ = try await prove("POST", "auth/logout", passcode, as: Answered.self)
  }
  public func passkeys(passcode: String) async throws(NotProven) -> [Passkey] {
    struct Answer: Decodable { let passkeys: [Passkey] }
    return try await prove("POST", "auth/passkeys/read", passcode, as: Answer.self).passkeys
  }
  public func remove(passkey id: String, passcode: String) async throws(NotProven) {
    _ = try await prove("DELETE", "auth/passkeys/\(Address.part(id))", passcode, as: Answered.self)
  }
  /// Nobody is signed out by it.
  public func change(passcode: String, to new: String) async throws(NotProven) {
    _ = try await prove(
      "POST", "auth/passcode/change", passcode, ["passcode": .text(new), "confirm": .text(new)],
      as: Answered.self)
  }
  public func updateTables(passcode: String) async throws(NotProven) -> Tables {
    try await prove("POST", "setup/migrate", passcode, as: Tables.self)
  }
  /// What to run in Supabase's SQL editor.
  public func sql(passcode: String) async throws(NotProven) -> String {
    let body: JSON = ["proof": ["passcode": .text(passcode)]]
    do throws(Trouble) {
      let answer = try await connection.act("POST", "setup/sql/read", body: body.data)
      return String(decoding: answer, as: UTF8.self)
    } catch {
      throw NotProven(error)
    }
  }
}

/// One of a list that this version may not understand: the others are shown all the same.
struct Lenient<Value: Decodable & Sendable>: Decodable, Sendable {
  let value: Value?
  init(from decoder: any Decoder) throws { value = try? Value(from: decoder) }
}
