import Foundation
import Synchronization
import Testing
import Wire

@testable import Core

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// A server that nobody has set up, which answers from a list and keeps what it was asked.
private final class Bare: Transport {
  let asked = Mutex<[URLRequest]>([])
  let says: @Sendable (String) -> (status: Int, body: String)
  init(_ says: @escaping @Sendable (String) -> (status: Int, body: String)) { self.says = says }

  private func name(_ request: URLRequest) -> String {
    (request.httpMethod ?? "GET") + " " + (request.url?.path ?? "").dropFirst(8)
  }
  func answer(_ request: URLRequest) async throws -> Reply {
    asked.withLock { $0.append(request) }
    let (status, body) = says(name(request))
    return Reply(
      status: status, headers: ["Content-Type": "application/json"], body: Data(body.utf8))
  }
  func pour(_ request: URLRequest) async throws -> Pouring {
    asked.withLock { $0.append(request) }
    let (status, body) = says(name(request))
    let (stream, tap) = AsyncThrowingStream<Data, any Error>.makeStream()
    // (in pieces that end in the middle of a line)
    let bytes = Array(body.utf8)
    for at in stride(from: 0, to: bytes.count, by: 17) {
      tap.yield(Data(bytes[at..<min(at + 17, bytes.count)]))
    }
    tap.finish()
    return Pouring(head: Reply(status: status), pieces: stream)
  }
  func bodies(_ of: String) -> [JSON] {
    asked.withLock { all in
      all.filter { name($0) == of }.compactMap { $0.httpBody.flatMap { JSON(parsing: $0) } }
    }
  }
}

@Suite struct FoundingTests {
  private func founding(_ bare: Bare) throws -> Founding {
    Founding(try Address(typed: "reader.example.com"), transport: bare)
  }

  @Test func theTablesAreSetOneAfterAnother() async throws {
    let bare = Bare { _ in
      (
        200,
        """
        {"type":"plan","steps":[{"version":1,"name":"core"},{"version":2,"name":"sync"}]}
        {"type":"step","version":1,"status":"running"}
        {"type":"step","version":1,"status":"done"}
        {"type":"step","version":2,"status":"failed"}
        {"type":"result","ok":false,"method":"manual","applied":[1],"schema_version":1,"latest_version":2,"message":"By hand.","state":{}}
        """
      )
    }
    var words: [Founding.Word] = []
    for try await word in try founding(bare).makeTables() { words.append(word) }
    #expect(words.count == 5)
    guard case .steps(let last) = words[3], case .ended(let tables) = words[4] else {
      Issue.record("\(words)")
      return
    }
    #expect(last.map(\.status) == [.done, .failed])
    #expect(tables.isByHand)
    #expect(tables.message == "By hand.")
  }

  @Test func whatBreaksOffIsNoSuccess() async throws {
    let cut = Bare { _ in (200, "{\"type\":\"plan\",\"steps\":[]}\n{\"type\":\"st") }
    await #expect(throws: Trouble.unanswered) {
      for try await _ in try founding(cut).makeTables() {}
    }
    let no = Bare { _ in
      (409, "{\"error\":{\"code\":\"conflict\",\"message\":\"Connect Supabase first.\"}}")
    }
    await #expect(
      throws: Trouble.refused(
        .init(status: 409, code: "conflict", message: "Connect Supabase first."))
    ) {
      for try await _ in try founding(no).makeTables() {}
    }
  }

  @Test func theAppMakesItsOwnTokenAndSignsOutAgain() async throws {
    let bare = Bare { name in
      switch name {
      case "POST auth/passcode": (200, "{\"access_token\":\"once\",\"refresh_token\":\"r\"}")
      case "POST setup/sources":
        (
          200,
          "{\"steps\":[{\"id\":\"wiki\",\"state\":\"working\",\"count\":3,\"message\":null}],\"ready\":0,\"done\":false}"
        )
      case "POST tokens":
        (
          201,
          "{\"id\":\"t\",\"name\":\"iPhone app\",\"hint\":\"cr_a\",\"last_used_at\":null,\"created_at\":\"2026-12-31T10:00:00Z\",\"token\":\"cr_abc\"}"
        )
      default: (200, "{\"ok\":true}")
      }
    }
    let founding = try founding(bare)
    try await founding.choose(passcode: "135790")
    let guest = try await founding.signIn(passcode: "135790", device: "iPhone")
    var likes = Founding.Likes()
    likes.feeds = ["example.com"]
    likes.tales = false
    #expect(try await founding.start(likes, as: guest).steps.first?.state == .working)
    #expect(try await founding.token(named: "iPhone app", as: guest) == "cr_abc")
    #expect(bare.bodies("POST setup/passcode") == [["passcode": "135790", "confirm": "135790"]])
    #expect(bare.bodies("POST setup/sources").first?["tale"] == false)
    let asked = bare.asked.withLock { $0 }
    #expect(asked.last?.url?.path == "/api/v1/auth/logout")
    #expect(asked.first?.value(forHTTPHeaderField: "Authorization") == nil)
    #expect(asked.last?.value(forHTTPHeaderField: "Authorization") == "Bearer once")
  }
}
