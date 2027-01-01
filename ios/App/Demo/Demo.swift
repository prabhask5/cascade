#if STEPS
  import Core
  import Standards
  import SwiftUI
  import Synchronization
  import UIKit
  import Wire

  /// Every screen and state on invented data, without a server. Demo/steps.json is the list.
  struct Demo: View {
    let step: String
    let show: (String?) -> Void
    @State private var stage: Staged?

    var body: some View {
      ZStack {
        Tone.ground.ignoresSafeArea()
        if let stage { view(stage).id(step) }
      }
      .overlay(alignment: .topTrailing) {
        if !Standards.still { menu.padding(.trailing).padding(.top, 40) }
      }
      .transaction { if Standards.still { $0.animation = nil } }
      .task(id: step) {
        stage = nil
        stage = await Staged(step)
      }
    }

    @ViewBuilder private func view(_ stage: Staged) -> some View {
      switch step {
      case "cover": Cover()
      case "lock-wrong": LockPage(lock: stage.desk.lock, pretend: "", said: "Not that one.")
      case "choose-passcode": ChoosePasscode(desk: stage.desk, changes: true) { _ in }
      case "offer-face": OfferFace(desk: stage.desk) {}
      case "founding", "founding-supabase":
        FoundingScreen(desk: stage.desk, model: stage.founding(step == "founding-supabase")) {}
      case "first-time": FirstTime(desk: stage.desk) {}
      default:
        Root(desk: stage.desk, album: stage.album, models: stage.models, opening: step == "opening")
      }
    }

    private var menu: some View {
      Menu("Show…") {
        ForEach(Standards.steps) { one in Button(one.name) { show(one.id) } }
        Divider()
        Button("Leave the demo") {
          Standards.leaveDemo()
          show(nil)
        }
      }
      .buttonStyle(.glass).font(.caption)
    }
  }

  nonisolated final class Pocket: Vault {
    private let all = Mutex<[String: Data]>([:])
    func data(for key: String) -> Data? { all.withLock { $0[key] } }
    func set(_ data: Data?, for key: String) -> Bool {
      all.withLock { $0[key] = data }
      return true
    }
  }

  /// One step: an app of its own on a world of its own, brought to where the step shows it.
  @MainActor final class Staged {
    /// The same each time.
    nonisolated static let day = Date(timeIntervalSince1970: 1_798_700_000)
    let world: World
    let desk: Desk
    let album: Album
    let models = Root.Models()
    private var store: Store { desk.store }

    init(_ step: String) async {
      _ = Face.ready
      let day = Self.day
      world = World.invented(now: { day })
      world.with { $0.fill(step) }
      let folder = FileManager.default.temporaryDirectory.appending(
        path: "step-\(UUID().uuidString)")
      var parts = Store.Parts(
        folder: folder, vault: Pocket(),
        transport: ShoresServer(world: world, step: step),
        carrier: PlainCarrier(world),
        device: "iPhone #demo")
      parts.now = { day }
      let store = Store(parts)
      let player = Player()
      player.device = "iPhone #demo"
      let vault = Pocket()
      let lock = Lock(in: vault, rounds: 1000, biometry: NoFace())
      if ["locked", "lock-wrong", "settings-locked", "lock-settings"].contains(step) {
        _ = await lock.choose("123456")
        if step == "locked" { lock.close() }
      }
      album = Album(store.pictures)
      album.invented = Self.picture
      desk = Desk(store: store, lock: lock, player: player)
      if step != "opening", step != "loading" {
        await store.open()
      } else {
        Task { await store.open() }
      }
      if !["connect", "founding", "founding-supabase", "loading", "first-time"].contains(step) {
        try? await store.connect(World.address, token: World.token)
        for _ in 0..<300 where store.stage != .ready || store.library.texts.count < 3 {
          try? await Task.sleep(for: .milliseconds(10))
          if step == "story-waits" || step == "story-failed", store.stage == .ready { break }
        }
      }
      Live.join(desk, album)
      await go(step)
    }

    private func episode(_ number: Int) -> Episode {
      store.library.episodes[number] ?? Episode(number: number, title: "There’s a Word for That")
    }
    private func plays(
      _ second: Double = 1390, paused: Bool = false, waits: Bool = false, trouble: String? = nil,
      ask: Playing.Ask? = nil, sleep: Playing.Sleep? = nil
    ) {
      desk.player.pretend(
        episode(904), second: second, plays: !paused && trouble == nil && !waits, waits: waits,
        trouble: trouble, ask: ask, sleep: sleep)
    }
    private func reads(_ id: String) {
      desk.open(id)
      desk.page.stand(true)
    }

    private func go(_ step: String) async {
      switch step {
      case "browse-down":
        plays()
        desk.bar.scrolled(to: 200)
      case "scp":
        let entries = (try? await store.server?.catalogue(kind: .scp)) ?? []
        models.browse.pretend(.scp, entries, Counts(["scp": 9990, "tale": 6858, "group": 848]))
      case "feed-quiet": models.browse.filter = .feed
      case "seen-all": models.browse.filter = .feed
      case "seen-all-offline":
        models.browse.filter = .feed
        store.signal(false)
      case "offline", "no-signal":
        store.signal(false)
        desk.signal()
        if step == "no-signal" { desk.tell(.lost(.noSignal)) }
      case "held", "held-finished":
        let id = step == "held" ? "w-blood" : "w-emu"
        if step == "held-finished" { store.done(id) }
        if let story = store.library.stories[id] {
          desk.held = .init(
            what: .story(story), from: CGRect(x: 16, y: 300, width: 179, height: 246))
        }
      case "story", "story-waits", "story-failed", "story-offline", "text-size":
        if step == "story-offline" { store.signal(false) }
        reads("w-blood")
        if step == "text-size" { desk.sheet = .textSize }
      case "story-scp": reads("c-1772")
      case "story-tale": reads("t-intro")
      case "story-end":
        if let story = store.library.stories["c-7328"] {
          var reading = Reading(story, now: Self.day)
          store.read(story.id, reading.at(1, now: Self.day, isLeaving: true))
        }
        reads("c-7328")
      case "story-saved":
        store.save("w-tiles")
        reads("w-tiles")
      case "story-finished":
        store.done("w-emu")
        reads("w-emu")
      case "listen", "listen-year", "listen-find", "listen-nothing", "listen-empty",
        "listen-none-here",
        "listen-archive", "listen-states", "listen-held":
        desk.go(.listen)
        switch step {
        case "listen": plays()
        case "listen-year": models.listen.shelf = .year
        case "listen-find": models.listen.words = "cars"
        case "listen-nothing": models.listen.words = "xyzzy"
        case "listen-empty": for number in [550, 513, 355] { store.list(number, false) }
        case "listen-none-here": models.listen.shelf = .here
        case "listen-states":
          models.listen.shelf = .unheard
          for number in [550, 109, 487, 218] { store.episodes.get(number) }
          try? await Task.sleep(for: .milliseconds(1500))
        case "listen-held":
          desk.held = .init(
            what: .episode(episode(550)), from: CGRect(x: 16, y: 330, width: 370, height: 72))
        default: break
        }
      case "player", "player-paused", "player-further", "player-away", "player-stopped",
        "player-waits", "sleep", "sleep-on":
        switch step {
        case "player-paused": plays(paused: true)
        case "player-further":
          plays(
            paused: true,
            ask: Playing.asks(
              Listen(number: 904, second: 1390, furthest: 2465, device: "iPad #other"),
              device: "iPhone #demo"))
        case "player-away":
          plays(paused: true, trouble: "It is not on this phone, and there is no signal.")
        case "player-stopped": plays(trouble: "The sound stopped. Press play to go on.")
        case "player-waits": plays(waits: true)
        case "sleep-on": plays(sleep: .at(Date().addingTimeInterval(24 * 60)))
        default: plays()
        }
        desk.playing.stand(true)
        if step.hasPrefix("sleep") { desk.sheet = .sleep }
      case "saved", "finished", "saved-none", "finished-none":
        desk.go(.saved)
        models.saved.showsFinished = step.hasPrefix("finished")
        if !step.hasSuffix("none") {
          for id in ["t-intro", "f-keeper", "w-blood"] { store.save(id) }
          for id in ["w-blood", "w-emu", "w-tiles"] { store.done(id) }
        }
      case "search", "search-found", "search-looks", "search-none", "search-offline":
        desk.search(true)
        desk.searching.stand(true)
        switch step {
        case "search-found":
          store.done("w-emu")
          let found = await store.find(
            "th", entries: (try? await store.server?.catalogue(words: "th")) ?? [], asked: "th")
          models.search.pretend("th", found)
        case "search-looks": models.search.pretend("glacier", [], isLooking: true)
        case "search-none": models.search.pretend("xyzzy", [])
        case "search-offline":
          for _ in 0..<300 where store.titles == nil {
            try? await Task.sleep(for: .milliseconds(10))
          }
          store.signal(false)
          models.search.pretend("055", await store.find("055", .all))
        default: break
        }
      case "settings", "settings-locked": desk.path = [.list]
      case "sources": desk.path = [.list, .sources]
      case "source-takes":
        desk.path = [.list, .sources]
        desk.ask(
          "Take away Slow Signals?", "No new stories come from it. What came stays.",
          verb: "Take it away"
        ) {}
      case "here": desk.path = [.list, .here]
      case "looks": desk.path = [.list, .looks]
      case "lock-settings": desk.path = [.list, .lock]
      case "passcode": desk.path = [.list, .passcode]
      case "devices", "disconnect":
        desk.path = [.list, .devices]
        if step == "disconnect" {
          desk.ask(
            "Disconnect this phone?", "Your stories are taken off it. They stay in your Supabase.",
            verb: "Disconnect"
          ) {}
        }
      case "tokens", "token-made", "proof":
        desk.path = [.list, .tokens]
        if step == "token-made", let server = store.server {
          desk.madeToken = try? await server.makeToken("Shortcut", passcode: World.passcode)
        }
        if step == "proof" { Task { await desk.withPasscode { _ in } } }
      case "connection", "connection-bad": desk.path = [.list, .connection]
      case "files": desk.path = [.list, .files]
      case "about": desk.path = [.list, .about]
      case "refused", "refused-none":
        if step == "refused" {
          world.with { $0.items["w-tiles"] = nil }
          store.save("w-tiles")
          for _ in 0..<200 where store.notTaken.isEmpty {
            try? await Task.sleep(for: .milliseconds(10))
          }
        }
        desk.path = [.list, .refused]
      case "phone-full":
        desk.pretended = .full
        desk.path = [.list, .here]
      case "newer-file": desk.pretended = .newer(waiting: 2)
      case "connect": desk.before = .connect
      case "connect-again": desk.before = .connect
      case "done":
        if let story = store.library.stories["w-tiles"] { desk.finish(story) }
      case "not-answering": desk.tell(.lost(.notAnswering))
      case "back-online": desk.tell(.back(sent: 2))
      case "token-stopped": desk.tell(.signedOut)
      case "more-elsewhere":
        desk.go(.saved)
        desk.tell(.elsewhere(.init(come: ["a", "b", "c"])))
      case "newer": Updates.shared.pretend(newer: .init(version: "1.3.0", notes: ["New seas"]))
      case "closed": Updates.shared.pretend(closed: "Alex")
      default: break
      }
      if step != "newer", step != "closed" { Updates.shared.pretend() }
      desk.sayIfNewer()
    }

    func founding(_ isFirst: Bool) -> FoundingModel {
      let model = FoundingModel(try! Address(typed: World.address))
      model.pretend(isFirst ? .supabase : .new)
      return model
    }

    /// Cut paper from the board, by a story's name.
    static func picture(_ picture: Picture) -> UIImage? {
      let name: String
      switch picture {
      case .card(let art), .wide(let art):
        name = art.split(separator: "/").last.map(String.init) ?? ""
      case .episode(let number): name = number == 904 ? "e-904" : "e-550"
      case .inText: name = "x-3"
      }
      let all = ["x-1", "x-2", "x-3", "e-904"]
      let other = all[Int(name.utf8.reduce(UInt32(7)) { $0 &* 31 &+ UInt32($1) } % 4)]
      return drawn(name) ?? drawn(other)
    }
    private static var ready: [String: UIImage] = [:]
    private static func drawn(_ name: String) -> UIImage? {
      if let there = ready[name] { return there }
      let file =
        Bundle.main.url(forResource: "art-\(name)", withExtension: "jpg")
        ?? Bundle.main.url(forResource: "art-\(name)", withExtension: "jpg", subdirectory: "Art")
      let image = file.flatMap { UIImage(contentsOfFile: $0.path) }
      ready[name] = image
      return image
    }
  }
  /// The invented server, and what it says of itself and its Supabase.
  nonisolated struct ShoresServer: Transport {
    let world: World
    let step: String
    private var isBad: Bool { step == "connection-bad" }
    func pour(_ request: URLRequest) async throws -> Pouring { try await world.pour(request) }
    func answer(_ request: URLRequest) async throws -> Reply {
      switch request.url?.path() {
      case "/api/v1/connection": return reply(traffic)
      case "/api/v1/connection/test": return reply(checks)
      case "/api/v1/setup/connection": return reply(place)
      case let path? where step == "story-waits" && path.hasPrefix("/api/v1/items"):
        try await Task.sleep(for: .seconds(3600))
        return try await world.answer(request)
      default: return try await world.answer(request)
      }
    }
    private func reply(_ json: JSON) -> Reply {
      Reply(
        status: 200, headers: ["Content-Type": "application/json"],
        body: (try? JSONEncoder().encode(json)) ?? Data())
    }
    private var now: Double { (Date().timeIntervalSince1970 * 1000).rounded() }
    private var traffic: JSON {
      let times: [Double] = [31, 28, 44, 30, 26, 38, 29, 61, 33, 27, 30, 35, 42, 29, 31, 28]
      let recent = times.enumerated().map { at, ms -> JSON in
        ["at": .double(now - Double(times.count - at) * 9000), "ms": .double(ms), "ok": true]
      }
      let trouble: JSON = ["at": .double(now - 60000), "message": "Nothing answered in 10 seconds"]
      return [
        "now": .double(now), "since": .double(now - 86_400_000),
        "supabase": [
          "answers": .bool(!isBad), "requests": 1284, "failed": .int(isBad ? 9 : 0),
          "sent": 412_000, "received": 3_870_000, "recent": .list(recent),
          "trouble": isBad ? trouble : .null,
        ],
        "jobs": [
          [
            "name": "feeds", "at": .double(now - 720_000), "next": .double(now + 1_080_000),
            "ok": true,
          ]
        ],
        "listening": 2, "devices": ["signed_in": 3, "in_step": 3],
        "tables": ["version": 12, "latest": 12],
      ]
    }
    private var place: JSON {
      [
        "supabase_url": "https://database.example.com", "reachable": .bool(!isBad),
        "schema_version": 12, "latest_version": 12, "has_database_url": false,
        "secret_from": "file", "reset_passcode_env": false, "version": "1.3.0",
      ]
    }
    private var checks: JSON {
      func one(_ id: String, _ label: String) -> JSON {
        ["id": .text(id), "label": .text(label), "ok": true, "message": "", "hint": .null]
      }
      return [
        "ok": true,
        "checks": .list([
          one("reach", "Reached it"), one("keys", "Both keys work"),
          one("live", "Live updates are on"), one("tables", "Tables are ready"),
        ]),
      ]
    }
  }
  struct NoFace: Biometry {
    nonisolated init() {}
    var isThere: Bool { true }
    func knows(_ why: String) async -> Bool { false }
  }

  nonisolated extension Counts {
    init(_ all: [String: Int]) {
      let body = ["counts": all.mapValues { Counted(all: $0, classes: [:]) }]
      self = try! JSONDecoder().decode(Counts.self, from: JSONEncoder().encode(body))
    }
    private struct Counted: Codable { let all: Int, classes: [String: Int] }
  }

  nonisolated extension World.State {
    /// What a step needs beside what everybody has.
    mutating func fill(_ step: String) {
      let now = Staged.day
      func at(_ back: Double) -> JSON { .text(Moment(now.addingTimeInterval(-back)).raw) }
      add(
        episode: 904, "There’s a Word for That", minutes: 53,
        more: [
          "aired": "2026-02-13",
          "summary":
            "Stories about the words we have, the ones we borrow, and the moments when none of them is right.",
          "acts": [
            ["title": "Prologue", "minutes": 6],
            ["title": "Act One: Grandmother Tongue", "minutes": 24],
            ["title": "Act Two: Homo se Dice?", "minutes": 12],
            ["title": "Act Three: The Details Are Left Up to the Reader", "minutes": 11],
          ],
        ])
      var notes: [Row] = [
        [
          "kind": "listen", "number": 904, "second": 1390, "duration": 3180,
          "device": "iPhone #demo", "at": at(300),
        ],
        [
          "kind": "listen", "number": 513, "second": 3300, "duration": 4380,
          "device": "iPhone #demo", "at": at(90000),
        ],
        ["kind": "heard", "number": 355, "heard": true, "at": at(7200)],
        ["kind": "open", "item": "w-emu", "at": at(3600)],
        ["kind": "place", "item": "w-emu", "place": .double(0.35), "at": at(3500)],
        ["kind": "open", "item": "t-intro", "at": at(7200)],
        ["kind": "place", "item": "t-intro", "place": .double(0.7), "at": at(7100)],
      ]
      switch step {
      case "one-begun": notes = [notes[0]]
      case "seen-all", "seen-all-offline":
        notes.append(["kind": "done", "item": "f-keeper", "at": at(100)])
      case "listen-archive": episodes = [:]
      case "no-source": for id in sources.keys { sources[id]?["enabled"] = false }
      case "feed-quiet", "sources":
        sources["s-slow"]?["last_error"] = "Nothing answered at example.com"
      case "long-names":
        add(
          "l-1", "scp", "SCP-████-J, or: What Happened to the Sleeping Wing of Site-19",
          more: [
            "label": "SCP page, Safe", "blurb": "A long account in eleven parts.", "dealt": 900,
          ])
        add(
          "l-2", "feed", "Donaudampfschifffahrtsgesellschaft",
          more: ["blurb": "One word, and it is a company.", "dealt": 901])
        add("l-3", "feed", "מדוע הים צויר בפסים", more: ["label": "Feeds", "dealt": 902])
      case "story-failed":
        moods.append { _, path in
          guard path.hasPrefix("items") else { return nil }
          return .says(
            503, "upstream_error", "The source does not answer just now.", retryAfter: nil)
        }
      case "story-offline", "not-here":
        moods.append { _, path in path.hasPrefix("items") ? .notAnswering : nil }
      case "refused":
        break
      default: break
      }
      for note in notes { _ = take(note, now: now) }
    }
  }
#endif
