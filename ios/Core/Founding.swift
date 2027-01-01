import Foundation
import Wire

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Setting up a Cascade that nobody has set up yet, from the iPhone: what the web app's three pages do. Until there is
/// a passcode everybody who has the address may do this; with it the app signs in once, makes its own token, and signs
/// out again.
public struct Founding: Sendable {
  public struct State: Decodable, Equatable, Sendable {
    public enum Stage: String, Decodable, Sendable { case connect, database, passcode, complete }
    public struct FromEnv: Decodable, Equatable, Sendable {
      public let supabaseURL: Bool
      public let anonKey: Bool
      public let serviceRoleKey: Bool
      public let databaseURL: Bool
      enum CodingKeys: String, CodingKey {
        case supabaseURL = "supabase_url"
        case anonKey = "anon_key"
        case serviceRoleKey = "service_role_key"
        case databaseURL = "database_url"
      }
    }
    public let stage: Stage
    /// The server has another APP_SECRET than what was saved.
    public let unreadable: Bool
    public let fromEnv: FromEnv
    public let supabaseURL: String?
    public let passcodeReset: Bool
    enum CodingKeys: String, CodingKey {
      case stage, unreadable
      case fromEnv = "from_env"
      case supabaseURL = "supabase_url"
      case passcodeReset = "passcode_reset"
    }
  }
  public struct Keys: Equatable, Sendable {
    public var supabaseURL = ""
    public var anonKey = ""
    public var serviceRoleKey = ""
    public var databaseURL = ""
    public init() {}
    var row: Row {
      [
        "supabase_url": supabaseURL, "anon_key": anonKey, "service_role_key": serviceRoleKey,
        "database_url": databaseURL,
      ].filter { !$0.value.isEmpty }.mapValues { .text($0) }
    }
  }
  public enum Field: String, Sendable {
    case supabaseURL = "supabase_url"
    case anonKey = "anon_key"
    case serviceRoleKey = "service_role_key"
  }
  public struct Look: Decodable, Equatable, Sendable {
    /// Nil: it cannot be told yet.
    public let ok: Bool?
    public let message: String
  }
  public struct Connected: Decodable, Equatable, Sendable {
    public let ok: Bool
    public let checks: [Check]
    public let state: State
  }
  /// One sheet of the table as it is set.
  public struct Step: Equatable, Sendable {
    public enum Status: String, Sendable { case pending, running, done, skipped, failed }
    public let version: Int
    public let name: String
    public var status: Status
  }
  public enum Word: Equatable, Sendable {
    case steps([Step])
    case ended(Tables)
  }
  public struct Likes: Equatable, Sendable {
    public var wiki = true
    public var scp = true
    public var tales = true
    public var episodes = true
    public var feeds: [String] = []
    public var opml: String?
    public init() {}
  }
  public struct Filling: Decodable, Equatable, Sendable {
    public struct Step: Decodable, Equatable, Identifiable, Sendable {
      public enum State: String, Decodable, Sendable { case waiting, working, done, failed }
      /// "wiki", "scp", "tale", "episodes".
      public let id: String
      public let state: State
      public let count: Int
      public let message: String?
    }
    public let steps: [Step]
    public let ready: Int
    public let done: Bool
  }

  private let open: Connection
  public init(_ address: Address, transport: any Transport) {
    open = Connection(address: address, token: nil, transport: transport)
  }

  public func state() async throws(Trouble) -> State {
    try await open.read("setup/state", as: State.self)
  }
  public func look(at field: Field, of keys: Keys) async throws(Trouble) -> Look {
    var row = keys.row
    row["database_url"] = nil
    row["field"] = .text(field.rawValue)
    return try await open.act("POST", "setup/check", sending: JSON.object(row), as: Look.self)
  }
  public func connect(_ keys: Keys) async throws(Trouble) -> Connected {
    try await open.act("POST", "setup/connect", sending: JSON.object(keys.row), as: Connected.self)
  }
  public func sql() async throws(Trouble) -> String {
    guard let got = try await open.read("setup/sql", [:], etag: nil) else { throw .notUnderstood }
    return String(decoding: got.body, as: UTF8.self)
  }

  /// Makes the tables, and says each step as it happens.
  public func makeTables() -> AsyncThrowingStream<Word, any Error> {
    var request = URLRequest(url: open.address.url("setup/migrate"))
    request.httpMethod = "POST"
    request.httpBody = Data("{}".utf8)
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("application/x-ndjson", forHTTPHeaderField: "Accept")
    let (asked, transport) = (request, open.transport)
    return AsyncThrowingStream { tap in
      let work = Task {
        do {
          let pouring = try await transport.pour(asked)
          var left = Data()
          var steps: [Step] = []
          var isOver = false
          func line(_ data: Data) throws {
            guard !data.isEmpty, let json = JSON(parsing: data) else { return }
            switch json["type"]?.text {
            case "plan":
              steps = (json["steps"]?.list ?? []).compactMap { step in
                guard let version = step["version"]?.int else { return nil }
                return Step(
                  version: Int(version), name: step["name"]?.text ?? "", status: .pending)
              }
              tap.yield(.steps(steps))
            case "step":
              guard let at = steps.firstIndex(where: { Int64($0.version) == json["version"]?.int }),
                let status = json["status"]?.text.flatMap(Step.Status.init)
              else { return }
              steps[at].status = status
              tap.yield(.steps(steps))
            case "result":
              isOver = true
              tap.yield(.ended(try JSONDecoder().decode(Tables.self, from: data)))
            default:
              // (a server that says it all at once)
              if let all = try? JSONDecoder().decode(Tables.self, from: data) {
                isOver = true
                tap.yield(.ended(all))
              }
            }
          }
          for try await piece in pouring.pieces {
            left.append(piece)
            guard pouring.head.status == 200 else { continue }
            while let end = left.firstIndex(of: 0x0A) {
              try line(Data(left[left.startIndex..<end]))
              left = Data(left[left.index(after: end)...])
            }
          }
          guard pouring.head.status == 200 else {
            throw Self.trouble(pouring.head.status, left)
          }
          try line(left)
          if !isOver { throw Trouble.unanswered }
          tap.finish()
        } catch let error as Trouble {
          tap.finish(throwing: error)
        } catch {
          tap.finish(throwing: Trouble.unanswered)
        }
      }
      tap.onTermination = { _ in work.cancel() }
    }
  }
  private static func trouble(_ status: Int, _ body: Data) -> Trouble {
    guard let said = JSON(parsing: body)?["error"], let code = said["code"]?.text else {
      return .notUnderstood
    }
    return .refused(.init(status: status, code: code, message: said["message"]?.text ?? ""))
  }

  public func choose(passcode: String) async throws(Trouble) {
    let body: JSON = ["passcode": .text(passcode), "confirm": .text(passcode)]
    try await open.act("POST", "setup/passcode", body: body.data)
  }

  /// The sign-in of this one time: for the token, and for what is liked. Kept nowhere.
  public struct Guest: Sendable {
    let connection: Connection
  }
  public func signIn(passcode: String, device: String) async throws(Trouble) -> Guest {
    struct Session: Decodable {
      let token: String
      enum CodingKeys: String, CodingKey { case token = "access_token" }
    }
    let body: JSON = [
      "passcode": .text(passcode), "device": ["name": .text(device), "kind": "client"],
    ]
    let session = try await open.act(
      "POST", "auth/passcode", sending: body, as: Session.self)
    return Guest(
      connection: Connection(address: open.address, token: session.token, transport: open.transport)
    )
  }
  public func start(_ likes: Likes, as guest: Guest) async throws(Trouble) -> Filling {
    var body: Row = [
      "wiki": .bool(likes.wiki), "scp": .bool(likes.scp), "tale": .bool(likes.tales),
      "episodes": .bool(likes.episodes), "feeds": .list(likes.feeds.map { .text($0) }),
    ]
    if let opml = likes.opml { body["opml"] = .text(opml) }
    return try await guest.connection.act(
      "POST", "setup/sources", sending: JSON.object(body), as: Filling.self)
  }
  /// The app's own token, for `Store.connect`. The sign-in it was made with has ended then.
  public func token(named name: String, as guest: Guest) async throws(Trouble) -> String {
    let made = try await guest.connection.act(
      "POST", "tokens", sending: ["name": .text(name)] as JSON, as: Token.self)
    guard let token = made.token else { throw .notUnderstood }
    _ = try? await guest.connection.act("POST", "auth/logout", body: Data("{}".utf8))
    return token
  }
  /// How far the table is set, every second until `done`.
  public static func filling(_ connection: Connection) async throws(Trouble) -> Filling {
    try await connection.read("setup/library", as: Filling.self)
  }
}
