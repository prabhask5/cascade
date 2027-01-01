import Foundation
import Synchronization
import Wire

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Everything that goes between the iPhone and its server, for the page *Connection*: what was asked, how long it took,
/// what came of it. Never an address, a token or what was in it.
public final class Tape: Transport {
  public struct Line: Identifiable, Equatable, Sendable {
    public let id: Int
    public let at: Date
    /// "GET", "POST"; "LIVE" for what was heard.
    public let method: String
    public let what: String
    /// Nil: nothing answered.
    public let status: Int?
    public let milliseconds: Int?
    public var isWell: Bool { status.map { $0 < 400 } ?? (method == "LIVE") }
  }
  public struct Now: Equatable, Sendable {
    /// The latest first, at most 40.
    public var lines: [Line] = []
    /// How long the last 24 took, in milliseconds.
    public var times: [Int] = []
    public var requests = 0
    public var failed = 0
    public var sent: Int64 = 0
    public var received: Int64 = 0
    public var heard = 0
    public var heardAt: Date?
    public var usual: Int? {
      times.isEmpty ? nil : times.sorted()[times.count / 2]
    }
  }

  private let real: any Transport
  private let state = Mutex((now: Now(), count: 0))

  public init(_ real: any Transport) { self.real = real }

  public var now: Now { state.withLock { $0.now } }

  func heard(_ what: String, at: Date = Date()) {
    state.withLock {
      $0.now.heard += 1
      $0.now.heardAt = at
      Self.add(&$0, at, "LIVE", what, nil, nil)
    }
  }
  private static func add(
    _ state: inout (now: Now, count: Int), _ at: Date, _ method: String, _ what: String,
    _ status: Int?, _ time: Int?
  ) {
    state.count += 1
    state.now.lines.insert(
      Line(
        id: state.count, at: at, method: method, what: what, status: status, milliseconds: time),
      at: 0)
    if state.now.lines.count > 40 { state.now.lines.removeLast() }
  }

  private func note(_ request: URLRequest, _ began: Date, _ reply: Reply?) {
    let time = Int(Date().timeIntervalSince(began) * 1000)
    state.withLock {
      $0.now.requests += 1
      $0.now.sent += Int64(request.httpBody?.count ?? 0)
      $0.now.received += Int64(reply?.body.count ?? 0)
      if let reply, reply.status < 400 {
        $0.now.times.append(time)
        if $0.now.times.count > 24 { $0.now.times.removeFirst() }
      } else {
        $0.now.failed += 1
      }
      Self.add(
        &$0, began, request.httpMethod ?? "GET", Self.name(request), reply?.status, time)
    }
  }

  public func answer(_ request: URLRequest) async throws -> Reply {
    let began = Date()
    do {
      let reply = try await real.answer(request)
      note(request, began, reply)
      return reply
    } catch {
      // (called off by the app itself: that is no failure of anybody)
      if !(error is CancellationError), (error as? URLError)?.code != .cancelled {
        note(request, began, nil)
      }
      throw error
    }
  }
  public func pour(_ request: URLRequest) async throws -> Pouring { try await real.pour(request) }

  /// What a request is about, in words.
  static func name(_ request: URLRequest) -> String {
    let parts = (request.url?.path ?? "").split(separator: "/").map(String.init).dropFirst(2)
    let all = Array(parts)
    switch all.first {
    case "sync": return "What changed"
    case "notes":
      let many = request.httpBody.flatMap { JSON(parsing: $0)?["notes"]?.list?.count } ?? 1
      return Words.plural(many, "thing") + " you did"
    case "items":
      return all.last == "bodies" ? "Texts" : all.last == "next" ? "The next part" : "A text"
    case "pictures", "art": return "A picture"
    case "table": return "New stories"
    case "catalogue": return all.last == "fetch" ? "A story of the library" : "The library"
    case "episodes": return all.last == "audio" ? "Sound" : "An episode"
    case "sources": return "Sources"
    case "settings": return "Settings"
    case "storage": return "What your server holds"
    case "connection", "setup": return "How it is"
    case "devices", "tokens", "auth": return "Who may come in"
    case "export", "import": return "Everything as one file"
    default: return "Cascade"
    }
  }
}
