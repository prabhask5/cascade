#if STEPS
  import Core
  import Foundation
  import Synchronization
  import Wire

  /// A Cascade in memory, with invented contents: it answers what the app asks as the real server does, and it can be
  /// slow, away, or say no. Nothing here leaves the iPhone. (The app's steps have a copy of this file.)
  nonisolated final class World: Transport {
    static let token = "cr_invented"
    static let passcode = "135790"
    static let address = "reader.example.com"

    /// What goes wrong with a request, if anything.
    enum Mood: Sendable {
      case well
      case noSignal
      case notAnswering
      /// It is done, and the answer is lost.
      case lost
      case says(Int, String, String, retryAfter: Int?)
    }
    struct State: Sendable {
      var seq: Int64 = 0
      var items: [String: Row] = [:]
      var sources: [String: Row] = [:]
      var episodes: [Int: Row] = [:]
      var listens: [Int: Row] = [:]
      var settings: Row = [
        "theme": "system", "text_size": 19, "speed": 1,
        "widths": ["wiki": 34, "scp": 22, "tale": 20, "feed": 24], "lock_after_s": .null,
      ]
      var settingsSeq: Int64 = 0
      /// Of each row, when it was last changed.
      var changed: [String: Int64] = [:]
      var bodies: [String: String] = [:]
      /// What is ready to be dealt, by kind.
      var ready: [Row] = []
      /// Entries of the library that were not fetched yet.
      var catalogue: [Row] = []
      var said: Set<String> = []
      var tokens: [Row] = []
      var devices: [Row] = []
      var passkeys: [Row] = []
      var tries = 0
      var passcode = World.passcode
      /// What the server holds of an episode, and how large its file is.
      var sound: [Int: (have: Int64, size: Int64)] = [:]
      var soundFails: [Int: String] = [:]
      var size: Int64 = 9_000_000
      /// Of how large a file a look brings so much more.
      var pace: Int64 = 4_500_000
      var asked: [String] = []
      var notes: [Row] = []
      var moods: [@Sendable (String, String) -> Mood?] = []
      var slow: Duration?
      var taps: [Int: AsyncThrowingStream<Data, any Error>.Continuation] = [:]
      var tapCount = 0
      var takesProof = true
      var page = 500
      var configured = true
    }
    private let state = Mutex(State())
    private let now: @Sendable () -> Date

    init(
      now: @escaping @Sendable () -> Date = { Date() }, _ begin: (inout State) -> Void = { _ in }
    ) {
      self.now = now
      state.withLock { begin(&$0) }
    }

    // MARK: What a test does to it

    func with<Value: Sendable>(_ act: (inout State) -> Value) -> Value {
      state.withLock { act(&$0) }
    }
    /// From now on: by method and path, the last one that says something counts.
    func mood(_ mood: @escaping @Sendable (_ method: String, _ path: String) -> Mood?) {
      state.withLock { $0.moods.append(mood) }
    }
    func well() { state.withLock { $0.moods = [] } }
    var asked: [String] { state.withLock { $0.asked } }

    func add(
      _ id: String, _ kind: String = "wiki", _ title: String, body: String = "", more: Row = [:]
    ) {
      state.withLock { $0.add(id, kind, title, body: body, more: more) }
      tell()
    }
    /// Something done on another device.
    func elsewhere(_ notes: [Row]) {
      state.withLock { state in
        for note in notes { _ = state.take(note, now: now()) }
      }
      tell()
    }
    func item(_ id: String) -> Row? { state.withLock { $0.items[id] } }
    func listen(_ number: Int) -> Row? { state.withLock { $0.listens[number] } }

    /// Everybody who listens hears that there is something.
    func tell() {
      let (taps, seq) = state.withLock { (Array($0.taps.values), $0.seq) }
      for tap in taps { tap.yield(Data("event: change\ndata: {\"seq\":\(seq)}\n\n".utf8)) }
    }
    func hangUp() {
      let taps = state.withLock { state in
        defer { state.taps = [:] }
        return Array(state.taps.values)
      }
      for tap in taps { tap.finish() }
    }

    // MARK: Transport

    private func mood(of method: String, _ path: String) -> Mood {
      // (not under the lock: what is asked may look at what was asked before)
      for one in state.withLock({ $0.moods }).reversed() {
        if let it = one(method, path) { return it }
      }
      return .well
    }
    private static func path(_ request: URLRequest) -> String {
      let path = request.url?.path ?? ""
      return path.hasPrefix("/api/v1/") ? String(path.dropFirst(8)) : path
    }
    private static func says(
      _ status: Int, _ json: JSON, _ headers: [String: String] = [:]
    ) -> Reply {
      Reply(
        status: status, headers: ["Content-Type": "application/json"].merging(headers) { $1 },
        body: json.data)
    }
    private static func no(_ status: Int, _ code: String, _ message: String, after: Int? = nil)
      -> Reply
    {
      says(
        status, ["error": ["code": .text(code), "message": .text(message)]],
        after.map { ["Retry-After": String($0)] } ?? [:])
    }

    func answer(_ request: URLRequest) async throws -> Reply {
      let (method, path) = (request.httpMethod ?? "GET", Self.path(request))
      let slow = state.withLock { state in
        state.asked.append(method + " " + path)
        return state.slow
      }
      if let slow { try await Task.sleep(for: slow) }
      let mood = mood(of: method, path)
      switch mood {
      case .noSignal: throw URLError(.notConnectedToInternet)
      case .notAnswering: throw URLError(.cannotConnectToHost)
      case .says(let status, let code, let message, let after):
        return Self.no(status, code, message, after: after)
      case .well, .lost: break
      }
      let (reply, tells) = state.withLock { state in
        let was = state.seq
        let reply = state.answer(request, method, path, now: now())
        return (reply, state.seq != was)
      }
      if tells { tell() }
      if case .lost = mood { throw URLError(.networkConnectionLost) }
      return reply
    }

    func pour(_ request: URLRequest) async throws -> Pouring {
      let (stream, tap) = AsyncThrowingStream<Data, any Error>.makeStream()
      guard Self.path(request) == "live" else {
        let reply = try await answer(request)
        tap.yield(reply.body)
        tap.finish()
        return Pouring(head: Reply(status: reply.status, headers: reply.headers), pieces: stream)
      }
      switch mood(of: "GET", "live") {
      case .noSignal: throw URLError(.notConnectedToInternet)
      case .notAnswering, .lost: throw URLError(.cannotConnectToHost)
      case .says(let status, let code, let message, let after):
        let reply = Self.no(status, code, message, after: after)
        tap.yield(reply.body)
        tap.finish()
        return Pouring(head: Reply(status: status, headers: reply.headers), pieces: stream)
      case .well: break
      }
      let seq = state.withLock { state in
        state.tapCount += 1
        state.taps[state.tapCount] = tap
        return state.seq
      }
      tap.yield(Data("event: ready\ndata: {\"seq\":\(seq)}\n\n".utf8))
      return Pouring(
        head: Reply(status: 200, headers: ["Content-Type": "text/event-stream"]), pieces: stream)
    }

    fileprivate static func reply(_ status: Int, _ json: JSON) -> Reply { says(status, json) }
    fileprivate static func refuse(
      _ status: Int, _ code: String, _ message: String, after: Int? = nil
    )
      -> Reply
    { no(status, code, message, after: after) }
  }

  // MARK: What it does

  nonisolated extension World.State {
    mutating func add(
      _ id: String, _ kind: String, _ title: String, body: String = "", more: Row = [:]
    ) {
      let label = [
        "wiki": "Wikipedia", "scp": "SCP page", "tale": "SCP tale", "group": "SCP group",
      ]
      seq += 1
      let row: Row = [
        "id": .text(id), "source_id": .null, "kind": .text(kind), "title": .text(title),
        "label": .text(label[kind] ?? "Slow Signals"), "author": .null, "class": .null, "blurb": "",
        "minutes": 6, "url": "https://example.com/", "credit": "", "art": .text("\(kind)/\(id)"),
        "published_at": .null, "state": "table", "kept": false, "place": 0, "dealt": .int(seq),
        "at": "-infinity", "finished_at": .null,
      ]
      items[id] = row.merging(more) { $1 }
      bodies[id] = body.isEmpty ? "<p>\(title).</p>" : body
      changed["i" + id] = seq
    }
    mutating func add(episode number: Int, _ title: String, minutes: Int = 60, more: Row = [:]) {
      seq += 1
      let row: Row = [
        "number": .int(Int64(number)), "title": .text(title), "aired": "2015-03-06", "summary": "",
        "acts": [], "minutes": .int(Int64(minutes)), "url": "https://example.com/",
      ]
      episodes[number] = row.merging(more) { $1 }
      changed["e\(number)"] = seq
    }
    mutating func add(source id: String, _ kind: String, _ title: String, more: Row = [:]) {
      seq += 1
      let row: Row = [
        "id": .text(id), "kind": .text(kind), "title": .text(title), "subtitle": .null,
        "address": kind == "feed" ? "https://example.com/feed" : .null, "enabled": true,
        "removed": false, "last_checked_at": .null, "last_error": .null,
        "created_at": .text("2026-12-01T08:00:\(String(format: "%02d", sources.count))Z"),
      ]
      sources[id] = row.merging(more) { $1 }
      changed["s" + id] = seq
    }

    /// `cr_apply_note`, over rows as they are sent. Why it was refused, or nil.
    mutating func take(_ note: Row, now: Date) -> String? {
      let kind = note["kind"]?.text ?? ""
      // (a clock that is ahead does not win for ever)
      let at = min(
        Moment(note["at"]?.text ?? ""), Moment(ms: (now.timeIntervalSince1970 * 1000).rounded()))
      let when = JSON.text(at.raw)
      if let id = note["item"]?.text {
        guard var row = items[id] else { return "There is no such item." }
        let was = row
        let state = row["state"]?.text ?? ""
        let isLater = Moment(row["at"]?.text ?? "-infinity") > at
        let place = row["place"]?.number ?? 0
        func to(_ new: String) {
          row["state"] = .text(new)
          row["at"] = when
          row["finished_at"] = new == "finished" ? when : .null
        }
        switch kind {
        case "place": row["place"] = .double(max(place, min(1, max(0, note["place"]?.number ?? 0))))
        case "undo":
          if isLater { break }
          let before = row["finished_at"]
          to(note["state"]?.text ?? "table")
          if row["state"] == "finished", let before, !before.isNull { row["finished_at"] = before }
          if let kept = note["kept"] { row["kept"] = kept }
        case "done":
          if state == "finished" { break }
          to("finished")
          row["place"] = 1
        case "keep":
          if state != "finished", isLater { break }
          let kept = note["kept"]?.bool ?? true
          row["kept"] = .bool(kept)
          if state == "finished" { break }
          let new = kept ? "later" : state == "later" ? (place > 0 ? "open" : "table") : state
          if new != state { to(new) }
        case "open", "later", "remove":
          if state == "finished" || isLater || kind == "open" && state != "table" { break }
          to(kind == "remove" ? "removed" : kind)
          if kind != "open" { row["kept"] = .bool(kind == "later") }
        default: return "Unknown note: \(kind)."
        }
        if row != was {
          seq += 1
          items[id] = row
          changed["i" + id] = seq
        }
        return nil
      }
      if let number = note["number"]?.int.map(Int.init) {
        guard episodes[number] != nil else { return "There is no such episode." }
        var row =
          listens[number] ?? [
            "number": .int(Int64(number)), "second": 0, "furthest": 0, "duration": .null,
            "heard": false, "heard_at": .null, "on_list": false, "list_order": .null,
            "at": "-infinity", "device": .null,
          ]
        let before = Moment(row["at"]?.text ?? "-infinity")
        let here = row["second"]?.number ?? 0
        switch kind {
        case "listen":
          let second = note["second"]?.number ?? 0
          let isSame = (row["device"] ?? .null) == (note["device"] ?? .null)
          let knew = before == Moment(note["base"]?.text ?? "-infinity")
          guard before <= at && (isSame || knew) || second > here else { return nil }
          row["second"] = .double(second)
          row["furthest"] = .double(max(row["furthest"]?.number ?? 0, second))
          if let duration = note["duration"] { row["duration"] = duration }
          row["device"] = note["device"] ?? .null
          row["at"] = .text(max(before, at).raw)
        case "heard":
          let heard = note["heard"]?.bool ?? true
          row["heard"] = .bool(heard)
          row["heard_at"] = heard ? when : .null
          if !heard { (row["second"], row["furthest"]) = (0, 0) }
          row["at"] = .text(max(before, at).raw)
        case "list":
          row["on_list"] = .bool(note["on"]?.bool ?? true)
          if let order = note["order"] { row["list_order"] = order }
        default: return "Unknown note: \(kind)."
        }
        seq += 1
        listens[number] = row
        changed["l\(number)"] = seq
        return nil
      }
      guard kind == "settings", let changes = note["changes"]?.object else {
        return "Unknown note: \(kind)."
      }
      settings.merge(changes) { $1 }
      seq += 1
      settingsSeq = seq
      return nil
    }

    private func sync(after: Int64, limit: Int) -> JSON {
      var all: [(at: Int64, table: String, row: Row)] = []
      for (id, row) in items { all.append((changed["i" + id] ?? 0, "items", row)) }
      for (id, row) in sources { all.append((changed["s" + id] ?? 0, "sources", row)) }
      for (id, row) in episodes { all.append((changed["e\(id)"] ?? 0, "episodes", row)) }
      for (id, row) in listens { all.append((changed["l\(id)"] ?? 0, "listens", row)) }
      let new = all.filter { $0.at > after }.sorted { $0.at < $1.at }
      let some = new.prefix(limit)
      let more = new.count > some.count
      var out: Row = ["seq": .int(more ? some.last?.at ?? seq : seq), "more": .bool(more)]
      for (table, rows) in Dictionary(grouping: some, by: \.table) {
        out[table] = .list(rows.map { .object($0.row) })
      }
      if !more, settingsSeq > after { out["settings"] = .object(settings) }
      if after == 0 { out["total"] = .int(Int64(items.count + episodes.count)) }
      return .object(out)
    }

    /// Nil: the passcode was right.
    private mutating func proof(_ body: JSON) -> Reply? {
      guard let given = body["proof"]?["passcode"]?.text, takesProof else {
        return World.refuse(
          403, takesProof ? "needs_proof" : "forbidden", "An API token may not do this.")
      }
      if tries >= 5 { return World.refuse(429, "wait", "Too many wrong passcodes.", after: 28) }
      guard given == passcode else {
        tries += 1
        return tries >= 5
          ? World.refuse(429, "wait", "Too many wrong passcodes.", after: 30)
          : World.refuse(403, "wrong_passcode", "That is not the passcode.")
      }
      tries = 0
      return nil
    }

    mutating func answer(_ request: URLRequest, _ method: String, _ path: String, now: Date)
      -> Reply
    {
      let parts = path.split(separator: "/").map(String.init)
      let body = request.httpBody.flatMap { JSON(parsing: $0) } ?? [:]
      let ok = World.reply(200, ["ok": true])
      var query: [String: String] = [:]
      for one in URLComponents(url: request.url!, resolvingAgainstBaseURL: false)?.queryItems ?? []
      {
        query[one.name] = one.value
      }
      if path == "instance" {
        var about: Row = [
          "name": "Cascade", "version": "1.3.0", "api_version": 1, "configured": .bool(configured),
          "stage": "complete",
          "passcode": ["kind": "digits", "length": .int(Int64(passcode.count))],
        ]
        if takesProof { about["proof"] = ["passcode"] }
        return World.reply(200, .object(about))
      }
      if parts.first == "art" {
        return Reply(status: 200, headers: ["Content-Type": "image/webp"], body: Data("art".utf8))
      }
      let given = request.value(forHTTPHeaderField: "Authorization")
      guard let mine = tokens.firstIndex(where: { "Bearer " + ($0["token"]?.text ?? "") == given })
      else { return World.refuse(401, "unauthorized", "That token is not known.") }

      switch (method, parts.first ?? "", parts.count) {
      case ("GET", "settings", 1): return World.reply(200, .object(settings))
      case ("GET", "sync", 1):
        let limit = min(Int(query["limit"] ?? "") ?? 500, page)
        return World.reply(200, sync(after: Int64(query["after"] ?? "") ?? 0, limit: limit))
      case ("POST", "notes", 1):
        var results: [JSON] = []
        for case .object(let note) in body["notes"]?.list ?? [] {
          let id = note["id"]?.text ?? ""
          notes.append(note)
          if said.contains(id) {
            results.append(["id": .text(id), "status": "replayed"])
          } else if let why = take(note, now: now) {
            results.append(["id": .text(id), "status": "refused", "message": .text(why)])
          } else {
            said.insert(id)
            results.append(["id": .text(id), "status": "applied"])
          }
        }
        return World.reply(200, ["results": .list(results)])
      case ("POST", "items", 2):
        let ids = (body["ids"]?.list ?? []).compactMap(\.text)
        return World.reply(
          200,
          [
            "bodies": .list(
              ids.compactMap { id in
                bodies[id].map { ["id": .text(id), "html": .text($0), "words": 1] }
              }), "missing": .list(ids.filter { bodies[$0] == nil }.map { .text($0) }),
          ])
      case ("GET", "items", 2):
        guard let row = items[parts[1]], let html = bodies[parts[1]] else {
          return World.refuse(404, "not_found", "Its text could not be found.")
        }
        return World.reply(
          200,
          ["item": .object(row), "body": ["id": .text(parts[1]), "html": .text(html), "words": 1]])
      case ("GET", "items", 3): return World.reply(200, ["series": .null, "next": .null])
      case ("GET", "pictures", 2):
        return Reply(
          status: 200, headers: ["Content-Type": "image/png"], body: Data("picture".utf8))
      case ("POST", "table", 2):
        let kind = body["kind"]?.text
        let many = Int(body["count"]?.int ?? 20)
        var dealt = 0
        while dealt < many,
          let at = ready.firstIndex(where: { kind == nil || $0["kind"]?.text == kind })
        {
          let row = ready.remove(at: at)
          var more: Row = [:]
          if body["below"]?.bool == true {
            let low = items.values.compactMap { $0["dealt"]?.number }.min() ?? 0
            more["dealt"] = .double(low - 1)
          }
          add(
            row["id"]?.text ?? "", row["kind"]?.text ?? "wiki", row["title"]?.text ?? "",
            more: row.merging(more) { $1 })
          dealt += 1
        }
        return World.reply(200, ["dealt": .int(Int64(dealt)), "ready": .int(Int64(ready.count))])
      case ("GET", "catalogue", 1):
        let words = query["q"]?.lowercased()
        let all = catalogue.filter { row in
          (words.map { row["title"]?.text?.lowercased().contains($0) ?? false } ?? true)
            && (query["kind"].map { row["kind"]?.text == $0 } ?? true)
            && (query["class"].map { row["class"]?.text == $0 } ?? true)
            && (query["after_title"].map { (row["title"]?.text ?? "") > $0 } ?? true)
        }.sorted { ($0["title"]?.text ?? "") < ($1["title"]?.text ?? "") }
        return World.reply(
          200, ["entries": .list(all.prefix(Int(query["limit"] ?? "") ?? 50).map { .object($0) })])
      case ("GET", "catalogue", 2) where parts[1] == "counts":
        let scp = catalogue.filter { $0["kind"] == "scp" }
        let classes = Dictionary(grouping: scp) { $0["class"]?.text ?? "" }
          .mapValues { JSON.int(Int64($0.count)) }
        return World.reply(
          200, ["counts": ["scp": ["all": .int(Int64(scp.count)), "classes": .object(classes)]]])
      case ("GET", "catalogue", 2):
        return World.reply(
          200,
          [
            "version": "1",
            "titles": .list(
              catalogue.map {
                .list([
                  $0["key"] ?? .null, $0["title"] ?? .null, $0["author"] ?? .null,
                  $0["class"] ?? .null,
                ])
              }),
          ])
      case ("POST", "catalogue", 2):
        guard let at = catalogue.firstIndex(where: { $0["key"] == body["key"] }) else {
          return World.refuse(404, "not_found", "The catalogue has no such entry.")
        }
        let row = catalogue[at]
        let id = row["item_id"]?.text ?? "fetched-\(at)"
        add(
          id, row["kind"]?.text ?? "scp", row["title"]?.text ?? "",
          more: ["author": row["author"] ?? .null, "class": row["class"] ?? .null])
        catalogue[at]["item_id"] = .text(id)
        return World.reply(
          200,
          [
            "item": .object(items[id] ?? [:]),
            "body": ["id": .text(id), "html": .text(bodies[id] ?? ""), "words": 1],
          ])
      case ("POST", "episodes", 2):
        var unknown: [JSON] = []
        var order: Int64 = listens.values.compactMap { $0["list_order"]?.int }.max() ?? 0
        var added: Int64 = 0
        for one in (body["numbers"]?.list ?? []).compactMap(\.int) {
          guard episodes[Int(one)] != nil else {
            unknown.append(.int(one))
            continue
          }
          order += 1
          added += 1
          _ = take(
            ["kind": "list", "number": .int(one), "on": true, "order": .int(order)], now: now)
        }
        return World.reply(200, ["added": .int(added), "unknown": .list(unknown)])
      case (_, "episodes", 2...3):
        guard let number = Int(parts[1]), let row = episodes[number] else {
          return World.refuse(404, "not_found", "There is no such episode.")
        }
        if parts.count == 2 { return World.reply(200, .object(row)) }
        if parts[2] == "audio" { return audio(number, request) }
        return World.reply(200, sound(number, begins: method == "POST"))
      case ("GET", "sources", 1):
        return World.reply(200, ["sources": .list(sources.values.map { .object($0) })])
      case ("POST", "sources", 1):
        let address = body["address"]?.text ?? ""
        guard address.contains("example.com") else {
          return World.refuse(400, "bad_request", "There is no feed at that address.")
        }
        let id = "source-\(sources.count)"
        add(source: id, "feed", "Field Notes", more: ["address": .text(address)])
        return World.reply(201, .object(sources[id] ?? [:]))
      case (_, "sources", 2...3) where sources[parts[1]] != nil:
        let id = parts[1]
        if method == "DELETE" {
          sources[id]?["removed"] = true
        } else if let on = body["enabled"] {
          sources[id]?["enabled"] = on
        } else {
          sources[id]?["last_checked_at"] = .text(Moment(now).raw)
          sources[id]?["last_error"] = .null
        }
        seq += 1
        changed["s" + id] = seq
        return method == "DELETE" ? ok : World.reply(200, .object(sources[id] ?? [:]))
      case ("GET", "devices", 1):
        return World.reply(200, ["devices": .list(devices.map { .object($0) })])
      case ("GET", "tokens", 1):
        let all = tokens.enumerated().map { n, row -> JSON in
          var row = row
          row["token"] = nil
          if n == mine { row["current"] = true }
          return .object(row)
        }
        return World.reply(200, ["tokens": .list(all)])
      case ("GET", "storage", 1):
        let all = sound.map { number, file -> JSON in
          [
            "number": .int(Int64(number)), "bytes": .int(file.have),
            "fetched_at": .text(Moment(now).raw),
          ]
        }
        return World.reply(
          200, ["episodes": .list(all), "pictures_bytes": 38_000_000, "library_bytes": 61_000_000])
      case ("DELETE", "storage", 1):
        sound = [:]
        return ok

      // With the passcode
      case ("POST", "tokens", 1):
        if let no = proof(body) { return no }
        let id = "token-\(tokens.count)"
        let row: Row = [
          "id": .text(id), "name": body["name"] ?? "", "hint": "cr_new", "last_used_at": .null,
          "created_at": .text(Moment(now).raw), "token": .text("cr_new_\(tokens.count)"),
        ]
        tokens.append(row)
        return World.reply(201, .object(row))
      case ("DELETE", "tokens", 2):
        if let no = proof(body) { return no }
        tokens.removeAll { $0["id"]?.text == parts[1] }
        return ok
      case ("DELETE", "devices", 2):
        if let no = proof(body) { return no }
        devices.removeAll { $0["id"]?.text == parts[1] }
        return ok
      case ("POST", "auth", 3) where path == "auth/passkeys/read":
        return proof(body) ?? World.reply(200, ["passkeys": .list(passkeys.map { .object($0) })])
      case ("DELETE", "auth", 3):
        if let no = proof(body) { return no }
        passkeys.removeAll { $0["id"]?.text == parts[2] }
        return ok
      case ("POST", "auth", 3) where path == "auth/passcode/change":
        if let no = proof(body) { return no }
        passcode = body["passcode"]?.text ?? passcode
        return ok
      case ("POST", "auth", 2):
        if let no = proof(body) { return no }
        if path == "auth/logout" { tokens.remove(at: mine) } else { devices = [] }
        return ok
      default: return World.refuse(404, "not_found", "There is no such address.")
      }
    }

    private mutating func sound(_ number: Int, begins: Bool) -> JSON {
      if let why = soundFails[number] {
        return ["state": "failed", "have": 0, "size": .null, "type": .null, "message": .text(why)]
      }
      if begins, sound[number] == nil { sound[number] = (0, size) }
      guard var one = sound[number] else {
        return ["state": "none", "have": 0, "size": .null, "type": .null, "message": .null]
      }
      let isReady = one.have >= one.size
      let now = one
      one.have = min(one.size, one.have + pace)
      sound[number] = one
      return [
        "state": isReady ? "ready" : "fetching", "have": .int(now.have), "size": .int(now.size),
        "type": "audio/mpeg", "message": .null,
      ]
    }
    /// The byte at each place is known, so that a test can tell a file that was put together wrongly.
    static func byte(_ at: Int64) -> UInt8 { UInt8(truncatingIfNeeded: at &* 31 &+ at >> 12) }

    private func audio(_ number: Int, _ request: URLRequest) -> Reply {
      guard let one = sound[number], one.have >= one.size else {
        return World.refuse(
          409, "conflict", "The server does not have this episode yet. Ask it to fetch it first.")
      }
      let asked = request.value(forHTTPHeaderField: "Range") ?? "bytes=0-"
      let ends = asked.dropFirst(6).split(separator: "-").compactMap { Int64($0) }
      let from: Int64 = ends.first ?? 0
      let last: Int64 = ends.count > 1 ? ends[1] : one.size - 1
      let to: Int64 = min(last, from + 4_194_303, one.size - 1)
      guard from <= to else { return World.refuse(416, "bad_request", "There is no such piece.") }
      return Reply(
        status: 206,
        headers: [
          "Content-Type": "audio/mpeg", "Content-Range": "bytes \(from)-\(to)/\(one.size)",
        ],
        body: Data((from...to).map { Self.byte($0) }))
    }
  }

  // MARK: What is in it

  nonisolated extension World {
    /// A little of everything the board shows. All of it is made up for this, in our own words.
    static func invented(now: @escaping @Sendable () -> Date = { Date() }) -> World {
      World(now: now) { state in
        state.tokens = [
          [
            "id": "token-mine", "name": "iPhone app", "hint": "cr_inv", "token": .text(token),
            "last_used_at": .text(Moment(now()).raw), "created_at": "2026-12-20T09:00:00Z",
          ],
          [
            "id": "token-other", "name": "Kitchen display", "hint": "cr_7Kd", "token": "cr_other",
            "last_used_at": .null, "created_at": "2026-11-02T18:30:00Z",
          ],
        ]
        for (id, name, kind) in [("device-pad", "iPad", "pwa"), ("device-mac", "Mac", "web")] {
          state.devices.append([
            "id": .text(id), "name": .text(name), "kind": .text(kind), "current": false,
            "last_seen_at": .text(Moment(now().addingTimeInterval(-1200)).raw),
            "created_at": "2026-12-01T08:00:00Z",
          ])
        }
        state.passkeys = [
          [
            "id": "passkey-1", "name": "iPad", "host": .text(address),
            "created_at": "2026-12-01T08:00:00Z", "last_used_at": .null,
          ]
        ]
        state.add(
          source: "s-unusual", "wiki-unusual", "Unusual Wikipedia",
          more: ["subtitle": "The strange ones"])
        state.add(
          source: "s-best", "wiki-best", "Best of Wikipedia",
          more: ["subtitle": "Featured and good articles"])
        state.add(
          source: "s-scp", "scp-page", "SCP pages", more: ["subtitle": "By series and class"])
        state.add(
          source: "s-tale", "scp-tale", "SCP tales", more: ["subtitle": "Stories, by their authors"]
        )
        state.add(
          source: "s-slow", "feed", "Slow Signals",
          more: ["last_checked_at": .text(Moment(now().addingTimeInterval(-720)).raw)])

        let words =
          "<p>It is quiet here in the morning, and the light comes late over the water.</p>"
        let long = String(repeating: words, count: 12)
        func story(
          _ id: String, _ kind: String, _ title: String, _ blurb: String, _ minutes: Int64,
          _ more: Row = [:], body: String? = nil
        ) {
          state.add(
            id, kind, title,
            body: body ?? "<p class=\"lead\">\(blurb.isEmpty ? title : blurb)</p>" + long,
            more: [
              "blurb": .text(blurb), "minutes": .int(minutes), "credit": "Invented for this app",
            ]
            .merging(more) { $1 })
        }
        story(
          "w-blood", "wiki", "Blood Falls",
          "A glacier in Antarctica that pours out rust-red water.",
          6, body: everything)
        story(
          "w-emu", "wiki", "The Emu War",
          "In 1932 Australia sent soldiers against emus. The emus did well.", 7)
        story(
          "w-tiles", "wiki", "Toynbee tiles",
          "Messages pressed into city streets, and nobody is sure by whom.", 5)
        story(
          "w-dance", "wiki", "Dancing plague of 1518",
          "People in Strasbourg danced for days and could not stop.", 8)
        story(
          "c-1772", "scp", "SCP-1772", "A pocket dictionary with flaws no other printing has.", 5,
          ["class": "Safe", "label": "SCP page, Safe", "author": "a_reader"])
        story(
          "c-7328", "scp", "SCP-7328", "An immense interstellar spacecraft of unknown origin.", 2,
          ["class": "Neutralized", "label": "SCP page, Neutralized"])
        story(
          "t-intro", "tale", "Introductory Antimemetics", "", 14,
          ["label": "SCP tale by qntm", "author": "qntm"])
        story(
          "f-keeper", "feed", "The last lighthouse keeper\u{2019}s log", "", 9,
          ["source_id": "s-slow", "label": "Slow Signals"])
        let ready: [(String, String, String)] = [
          ("w-lake", "wiki", "A lake that rings"), ("w-clock", "wiki", "The clock that lost a day"),
          ("t-boat", "tale", "A boat for nobody"), ("f-tide", "feed", "Notes on a slow tide"),
        ]
        state.ready = ready.map { ["id": .text($0), "kind": .text($1), "title": .text($2)] }
        let names: [(String, String, String?)] = [
          ("SCP-055", "Keter", nil), ("SCP-3125", "Keter", nil), ("SCP-7055", "Safe", nil),
          ("SCP-1389", "Euclid", nil),
        ]
        state.catalogue = names.map { title, grade, author in
          [
            "key": .text("scp:" + title.lowercased()), "kind": "scp", "list": .null,
            "title": .text(title), "author": author.map { .text($0) } ?? .null,
            "class": .text(grade),
            "url": "https://example.com/", "words": .null, "item_id": .null, "state": .null,
            "finished_at": .null, "at": .null, "minutes": .null, "blurb": .null,
          ]
        }
        let shows: [(Int, String, Int, String)] = [
          (550, "Three Miles", 46, "2015-03-13"), (513, "129 Cars", 73, "2013-12-13"),
          (355, "The Giant Pool of Money", 59, "2008-05-09"),
          (109, "Notes on Camp", 58, "1998-08-28"),
          (487, "Harper High School, Part One", 64, "2013-02-15"), (218, "Act V", 60, "2002-08-09"),
          (241, "20 Acts in 60 Minutes", 60, "2003-07-11"),
        ]
        for (number, title, minutes, aired) in shows {
          state.add(
            episode: number, title, minutes: minutes,
            more: [
              "aired": .text(aired),
              "summary": "People tell of one afternoon, each in another way.",
              "acts": [
                ["title": "Before it", "minutes": 8], ["title": "The long middle", "minutes": 29],
                ["title": "What was left", "minutes": 9],
              ],
            ])
        }
        for (order, number) in [550, 513, 355].enumerated() {
          _ = state.take(
            [
              "kind": "list", "number": .int(Int64(number)), "on": true,
              "order": .int(Int64(order + 1)),
            ],
            now: now())
        }
      }
    }

    /// A text with everything a text can have.
    static let everything = """
      <p class="lead">At the edge of a glacier a slow red stream runs out of the ice.</p>
      <details><summary>Facts</summary><div class="facts"><table><tbody><tr><th>Where</th><td>Antarctica</td></tr>\
      <tr><th>Found</th><td>1911</td></tr></tbody></table></div></details>
      <h2 id="a-Colour">Its colour</h2>
      <p>The water is <b>salty</b> and holds <i>iron</i>, which <a href="https://example.com/rust" \
      target="_blank">rusts</a> in the air.<sup><a id="a-footnoteref-1" href="#a-footnote-1">1</a></sup> \
      The name was <span class="redacted">never</span> changed.</p>
      <figure><img src="/api/v1/pictures/0123456789abcdef01234567" alt="Red ice" width="640" height="400" />\
      <figcaption>The stream in summer</figcaption></figure>
      <blockquote><p>It looks like a wound.</p></blockquote>
      <ul><li>Cold</li><li>Dark<ol start="3"><li>Very</li></ol></li></ul>
      <div class="table"><table><caption>By year</caption><thead><tr><th>Year</th><th>Metres</th></tr></thead>\
      <tbody><tr><td>1911</td><td style="text-align:right">12</td></tr></tbody></table></div>
      <pre><code>depth = 400
        salt = 2</code></pre>
      <p>So <img class="math" src="/api/v1/pictures/abcdef012345678901234567" alt="x squared" width="20" height="14" /> grows.</p>
      <hr />
      <div><h3>Footnotes</h3><div id="a-footnote-1"><a href="#a-footnoteref-1">1</a>. As iron does everywhere.</div></div>
      """
  }
#endif
