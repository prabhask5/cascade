import Foundation
import Synchronization
import Testing
import Wire

@testable import Core

@MainActor @Suite(.serialized) struct StoreTests {
  @Test func theFirstCopyComesPageByPage() async throws {
    let world = World.invented()
    world.with { $0.page = 4 }
    let phone = Phone(world)
    await phone.store.open()
    #expect(phone.store.stage == .unconnected)
    var steps: [Store.Stage] = []
    let watch = Task {
      while !Task.isCancelled {
        if steps.last != phone.store.stage { steps.append(phone.store.stage) }
        try? await Task.sleep(for: .milliseconds(1))
      }
    }
    world.with { $0.slow = .milliseconds(5) }
    try await phone.store.connect(
      " https://Reader.example.com/settings ", token: "Bearer \(World.token)")
    #expect(await eventually { phone.store.stage == .ready })
    watch.cancel()
    #expect(
      steps.contains {
        if case .filling(let have, let of) = $0 { have > 0 && of == 15 } else { false }
      })
    let library = phone.store.library
    #expect(library.onTable == 8)
    #expect(library.browse().first?.id == "f-keeper")
    #expect(library.browse(.scp).map(\.id) == ["t-intro", "c-7328", "c-1772"])
    #expect(library.myList.map(\.number) == [550, 513, 355])
    #expect(library.activeSources.map(\.title).first == "Unusual Wikipedia")
    await phone.store.brought()
    #expect(phone.store.ready.stories == 8)
    #expect(phone.store.pictures.here(.card("wiki/w-blood")) != nil)
    #expect(phone.store.pictures.here(.inText("0123456789abcdef01234567")) != nil)
    #expect(phone.store.titles?.all.count == 4)
  }

  @Test func aFirstCopyThatWasCutOffGoesOn() async throws {
    let world = World.invented()
    world.with { $0.page = 4 }
    world.mood { _, path in
      path == "sync" && world.asked.count { $0 == "GET sync" } > 2 ? .notAnswering : nil
    }
    let phone = Phone(world)
    await phone.store.open()
    try await phone.store.connect(World.address, token: World.token)
    #expect(!phone.store.library.isFilled)
    let had = phone.store.library.stories.count
    #expect(had > 0)
    await phone.restarts()
    #expect(phone.store.library.stories.count == had)
    world.well()
    #expect(await eventually { phone.store.stage == .ready })
    #expect(phone.store.library.stories.count == 8)
  }

  @Test func withNoSignalEverythingGoesOnAndIsSentLater() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    await phone.store.brought()
    var news: [Store.News] = []
    let heard = phone.store.news()
    let listening = Task { for await one in heard { news.append(one) } }
    phone.store.signal(false)
    world.mood { _, _ in .noSignal }
    world.hangUp()
    #expect(!phone.store.hasSignal)

    let was = try #require(phone.store.done("w-blood"))
    #expect(phone.store.library.stories["w-blood"]?.state == .finished)
    #expect(phone.store.library.finished.map(\.id) == ["w-blood"])
    phone.store.undo(was)
    #expect(phone.store.library.stories["w-blood"]?.state == .table)
    phone.store.save("w-emu")
    phone.store.remove("w-tiles")
    for second in stride(from: 5.0, through: 500, by: 5) {
      phone.store.keepPlace(550, second: second, duration: 2760)
    }
    phone.store.set(.theme(.night))
    #expect(phone.store.waiting == 6)  // the place is one thing, however often it was said
    #expect(phone.store.library.carryOn.episode?.number == 550)
    #expect(try await phone.store.text(of: "w-emu").blocks.first?.text.hasPrefix("In 1932") == true)
    #expect(await phone.store.deal() == .noSignal)

    // The app is ended and opened again under the ground: all of it is there.
    await phone.restarts()
    phone.store.signal(false)
    #expect(phone.store.library.stories["w-tiles"]?.state == .removed)
    #expect(phone.store.library.saved.map(\.id) == ["w-emu"])
    #expect(phone.store.library.listens[550]?.second == 500)
    #expect(phone.store.library.settings.theme == .night)
    #expect(phone.store.waiting == 6)

    let again = phone.store.news()
    let listeningAgain = Task { for await one in again { news.append(one) } }
    world.well()
    phone.store.signal(true)
    #expect(await eventually { phone.store.waiting == 0 })
    #expect(await eventually { world.item("w-tiles")?["state"] == "removed" })
    #expect(world.item("w-blood")?["state"] == "table")
    #expect(world.item("w-emu")?["kept"] == true)
    #expect(world.listen(550)?["second"]?.number == 500)
    #expect(world.with { $0.settings["theme"] } == "night")
    #expect(world.with { $0.notes.count { $0["kind"] == "listen" } } == 1)
    #expect(await eventually { phone.store.library.notes.isEmpty })
    #expect(phone.store.library.stories["w-tiles"]?.state == .removed)
    #expect(news.first == .lost(.noSignal))
    #expect(await eventually { news.contains { if case .back = $0 { true } else { false } } })
    #expect(!news.contains { if case .elsewhere = $0 { true } else { false } })
    listening.cancel()
    listeningAgain.cancel()
  }

  @Test func anAnswerThatIsLostDoesNothingTwice() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    let times = Mutex(0)
    world.mood { _, path in
      guard path == "notes" else { return nil }
      return times.withLock {
        $0 += 1
        return $0 < 3 ? .lost : nil
      }
    }
    phone.store.done("w-emu")
    phone.store.list(487, true)
    #expect(await eventually { phone.store.waiting == 0 })
    #expect(times.withLock { $0 } >= 3)
    #expect(world.item("w-emu")?["state"] == "finished")
    #expect(phone.store.notTaken.isEmpty)
    #expect(world.listen(487)?["list_order"]?.int == 4)
  }

  @Test func twoDevicesAgreeInTheEnd() async throws {
    let world = World.invented()
    let phone = try await Phone(world, "iPhone ab1").connected()
    let pad = try await Phone(world, "iPad cd2").connected()
    #expect(await eventually { phone.store.isLive && pad.store.isLive })

    phone.store.done("w-emu")
    #expect(await eventually { pad.store.library.stories["w-emu"]?.state == .finished })

    // Both with no signal, and neither knows of the other.
    world.mood { _, _ in .noSignal }
    world.hangUp()
    for one in [phone, pad] { one.store.signal(false) }
    pad.store.keepPlace(513, second: 1800, duration: 4380)
    pad.passes(60)
    phone.passes(300)
    phone.store.keepPlace(513, second: 900, duration: 4380)
    phone.store.remove("c-1772")
    pad.store.read("t-intro", .init(begins: true, place: 0.6))
    phone.store.read("t-intro", .init(begins: true, place: 0.2))
    await pad.store.settled()
    await phone.store.settled()
    world.well()
    pad.store.signal(true)
    #expect(await eventually { pad.store.waiting == 0 })
    phone.store.signal(true)
    #expect(await eventually { phone.store.waiting == 0 })
    for one in [phone, pad] {
      #expect(await eventually { one.store.library.listens[513]?.second == 1800 })
      #expect(await eventually { one.store.library.stories["c-1772"]?.state == .removed })
      #expect(await eventually { one.store.library.stories["t-intro"]?.place == 0.6 })
      #expect(await eventually { one.store.library.notes.isEmpty })
    }
    #expect(phone.store.library.stories == pad.store.library.stories)
    #expect(phone.store.library.listens == pad.store.library.listens)

    // Whoever has seen where it is may go back.
    phone.store.keepPlace(513, second: 60, duration: 4380)
    #expect(await eventually { pad.store.library.listens[513]?.second == 60 })
    #expect(pad.store.library.listens[513]?.furthest == 1800)
  }

  @Test func whatComesWhileANoteWaitsIsNotHidden() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    world.mood { _, path in
      path == "notes" ? .says(500, "internal_error", "Try again later.", retryAfter: nil) : nil
    }
    phone.store.read("w-dance", .init(begins: true, place: 0.2))
    phone.store.save("w-emu")
    await phone.store.settled()
    world.elsewhere([
      ["kind": "place", "item": "w-dance", "place": .double(0.7), "at": "2026-12-31T00:00:00Z"],
      ["kind": "done", "item": "w-emu", "at": "2026-12-31T00:00:00Z"],
    ])
    // The rules are applied to what the server says now: the furthest stays, and finished is finished.
    #expect(await eventually { phone.store.library.stories["w-dance"]?.place == 0.7 })
    #expect(await eventually { phone.store.library.stories["w-emu"]?.state == .finished })
    #expect(phone.store.library.stories["w-emu"]?.kept == true)
    #expect(phone.store.waiting > 0)
    world.well()
    #expect(await eventually { phone.store.waiting == 0 && phone.store.library.notes.isEmpty })
  }

  @Test func whatIsRefusedIsKeptUntilItIsDecided() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    world.with { $0.items["w-tiles"] = nil }
    phone.store.done("w-tiles")
    phone.store.done("w-emu")
    #expect(await eventually { phone.store.notTaken.count == 1 })
    #expect(await eventually { world.item("w-emu")?["state"] == "finished" })
    #expect(phone.store.notTaken.first?.why == "There is no such item.")
    #expect(phone.store.library.stories["w-tiles"]?.state == .table)
    await phone.restarts()
    #expect(phone.store.notTaken.count == 1)
    world.with { $0.add("w-tiles", "wiki", "Toynbee tiles") }
    await phone.store.decide(phone.store.notTaken[0], again: true)
    #expect(phone.store.notTaken.isEmpty)
    #expect(await eventually { world.item("w-tiles")?["state"] == "finished" })
  }

  @Test func aServerThatIsAwayIsSaidOnceAndThatItIsBack() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    #expect(await eventually { phone.store.isLive })
    var news: [Store.News] = []
    let heard = phone.store.news()
    let listening = Task { for await one in heard { news.append(one) } }
    world.mood { _, _ in .notAnswering }
    world.hangUp()
    #expect(await eventually { phone.store.reach.state == .notAnswering })
    phone.store.done("w-emu")
    try await Task.sleep(for: .milliseconds(200))
    #expect(news == [.lost(.notAnswering)])
    world.well()
    #expect(await eventually { news.contains(.back(sent: 1)) || news.contains(.back(sent: 0)) })
    #expect(await eventually { phone.store.waiting == 0 && phone.store.isLive })
    #expect(news.count { if case .back = $0 { true } else { false } } == 1)
    listening.cancel()
  }

  @Test func withoutTheStreamItAsksByItself() async throws {
    let world = World.invented()
    world.mood { _, path in
      path == "live"
        ? .says(429, "rate_limited", "Too many devices are listening.", retryAfter: 1) : nil
    }
    let phone = try await Phone(world).connected()
    #expect(!phone.store.isLive)
    world.elsewhere([["kind": "done", "item": "w-emu", "at": "2026-12-31T00:00:00Z"]])
    #expect(await eventually { phone.store.library.stories["w-emu"]?.state == .finished })
    #expect(phone.store.hasSignal)
  }

  @Test func aStoppedTokenKeepsEverythingAndANewOneGoesOn() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    world.with { $0.tokens.removeAll() }
    phone.store.done("w-emu")
    #expect(await eventually { phone.store.isSignedOut })
    #expect(phone.store.library.stories["w-emu"]?.state == .finished)
    #expect(phone.store.library.stories.count == 8)
    await #expect(throws: Store.NotConnected.unknownToken) {
      try await phone.store.connect(World.address, token: World.token)
    }
    await #expect(throws: Store.NotConnected.notAToken) {
      try await phone.store.connect(World.address, token: "sp_other")
    }
    world.with { $0.tokens = [["id": "t", "name": "new", "token": "cr_second"]] }
    try await phone.store.connect(World.address, token: "cr_second")
    #expect(await eventually { world.item("w-emu")?["state"] == "finished" })
    #expect(!phone.store.isSignedOut)
  }

  @Test func anotherDatabaseTakesThePlaceOfWhatIsHere() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    world.with {
      $0.items = [:]
      $0.episodes = [:]
      $0.listens = [:]
      $0.sources = [:]
      $0.changed = [:]
      $0.seq = 0
      $0.add("n-1", "wiki", "Another one")
    }
    world.tell()
    #expect(await eventually { phone.store.library.stories.map(\.key) == ["n-1"] })
    #expect(phone.store.library.episodes.isEmpty)
    #expect(phone.store.stage == .ready)
    await phone.restarts()
    #expect(phone.store.library.stories.map(\.key) == ["n-1"])
  }

  @Test func newStoriesAreDealtAndThatIsNoNews() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    #expect(await eventually { phone.store.isLive })
    var news: [Store.News] = []
    let heard = phone.store.news()
    let listening = Task { for await one in heard { news.append(one) } }
    #expect(await phone.store.deal(kind: .tale) == .came(1))
    #expect(phone.store.library.browse().first?.id == "t-boat")
    #expect(await phone.store.deal(below: true) == .came(3))
    #expect(phone.store.library.browse().last?.id == "f-tide")
    #expect(await phone.store.deal() == .nothingYet)
    #expect(news.isEmpty)
    world.add("x-1", "wiki", "From the iPad")
    #expect(await eventually { news.contains(.elsewhere(.init(come: ["x-1"]))) })
    world.mood { _, path in
      path == "table/deal"
        ? .says(503, "upstream_error", "Could not reach it.", retryAfter: nil) : nil
    }
    #expect(await phone.store.deal() == .refused("Could not reach it."))
    #expect(!phone.store.isDealing)
    listening.cancel()
  }

  @Test func itLooksForNewStoriesAfterFourHours() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    await phone.store.arrive()
    #expect(!world.asked.contains("POST table/deal"))
    phone.passes(4 * 3600 + 1)
    await phone.store.arrive()
    #expect(world.asked.count { $0 == "POST table/deal" } == 1)
    await phone.store.arrive()
    #expect(world.asked.count { $0 == "POST table/deal" } == 1)
  }

  @Test func aStoryOfTheLibraryIsFetched() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    let server = try #require(phone.store.server)
    let entries = try await server.catalogue(kind: .scp, grade: "Keter")
    #expect(
      try await server.catalogue(kind: .scp, after: entries[0]).map(\.title).first == "SCP-1389")
    #expect(entries.map(\.title) == ["SCP-055", "SCP-3125"])
    let story = try await phone.store.fetch(entries[0].key).story
    #expect(story.grade == "Keter")
    #expect(phone.store.library.stories[story.id]?.state == .table)
    #expect(phone.store.library.texts.contains(story.id))
    await phone.store.lookAtCounts()
    #expect(phone.store.counts?.of(.scp, grade: "Keter") == 2)
    #expect(phone.store.counts?.of(.scp) == 4)
  }

  @Test func textsThatNobodyNeedsGoAfterADay() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    await phone.store.brought()
    phone.store.done("w-emu")
    await phone.store.brought()
    #expect(phone.store.library.texts.contains("w-emu"))
    phone.passes(86_500)
    await phone.store.brought()
    #expect(!phone.store.library.texts.contains("w-emu"))
    // It is there again when it is opened.
    #expect(try await phone.store.text(of: "w-emu").words > 5)
    world.with { $0.bodies["w-dance"] = nil }
    await #expect(throws: Store.NoText.notCome("Its text could not be found.")) {
      phone.passes(1)
      phone.store.remove("w-dance")
      phone.passes(86_500)
      await phone.store.brought()
      _ = try await phone.store.text(of: "w-dance")
    }
    phone.store.signal(false)
    await #expect(throws: Store.NoText.notHere) { try await phone.store.text(of: "nowhere") }
  }

  @Test func searchFindsWhatIsHereAndTheNamesOfTheRest() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    await phone.store.brought()
    let server = try #require(phone.store.server)
    let entries = try await server.catalogue(words: "scp", limit: 60)
    let found = await phone.store.find("scp", entries: entries, asked: "scp")
    #expect(found.count == 6)
    #expect(found.last?.act == .get)
    #expect(found.last?.says == "SCP page, Keter" || found.last?.says == "SCP page, Safe")
    #expect(await phone.store.find("keeper\u{2019}s", .all).map(\.id) == ["f-keeper"])
    #expect(await phone.store.find("KEEPER's", .all).map(\.act) == [.save])
    #expect(await phone.store.find("qntm", .all).map(\.title) == ["Introductory Antimemetics"])
    #expect(await phone.store.find("a", .all).isEmpty)
    #expect(await phone.store.find("550", .all).map(\.says) == ["This American Life 550, 46 min"])
    phone.store.done("w-blood")
    #expect(await phone.store.find("blood", .unread).isEmpty)
    #expect(
      await phone.store.find("blood", .read).first?.says.hasPrefix("Wikipedia, read ") == true)
    phone.store.signal(false)
    let names = await phone.store.find("055", .all)
    #expect(names.map(\.says) == ["SCP, Keter, not on this phone", "SCP, Safe, not on this phone"])
    #expect(names.map(\.act) == [.none, .none])
  }

  @Test func aFullIPhoneGoesOnInMemory() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    await phone.store.fillsUp(true)
    phone.store.done("w-emu")
    await phone.store.settled()
    #expect(phone.store.keeping == .full)
    #expect(phone.store.library.stories["w-emu"]?.state == .finished)
    #expect(phone.store.waiting == 1)
    await phone.store.fillsUp(false)
    await phone.store.tryNow()
    #expect(await eventually { world.item("w-emu")?["state"] == "finished" })
    #expect(phone.store.keeping == .fine)
  }

  @Test func sourcesAreChangedOnTheServerFirst() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    let new = try await phone.store.add(source: "https://example.com/notes")
    #expect(phone.store.library.sources.contains { $0.id == new.id })
    try await phone.store.turn(source: "s-slow", on: false)
    #expect(Words.sources(phone.store.library.sources) == "Wikipedia, SCP, tales and 1 feed")
    try await phone.store.remove(source: new.id)
    #expect(!phone.store.library.activeSources.contains { $0.id == new.id })
    await #expect(throws: Trouble.self) { try await phone.store.add(source: "nowhere") }
    world.mood { _, _ in .noSignal }
    await #expect(throws: Trouble.noSignal) {
      try await phone.store.turn(source: "s-slow", on: true)
    }
    #expect(phone.store.library.sources.first { $0.id == "s-slow" }?.isOn == false)
  }

  @Test func whatNeedsThePasscode() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    let server = try #require(phone.store.server)
    #expect(try await phone.store.lookAtServer().passcode?.length == 6)
    #expect(try await server.devices().map(\.name) == ["iPad", "Mac"])
    #expect(try await server.tokens().map(\.isMine) == [true, false])
    await #expect(throws: NotProven.wrong) {
      try await server.makeToken("Watch", passcode: "000000")
    }
    let made = try await server.makeToken("Watch", passcode: World.passcode)
    #expect(made.token?.hasPrefix("cr_") == true)
    #expect(try await server.tokens().allSatisfy { $0.token == nil })
    try await server.stop(token: made.id, passcode: World.passcode)
    try await server.signOut(device: "device-mac", passcode: World.passcode)
    #expect(try await server.devices().map(\.name) == ["iPad"])
    #expect(try await server.passkeys(passcode: World.passcode).map(\.name) == ["iPad"])
    try await server.remove(passkey: "passkey-1", passcode: World.passcode)
    #expect(try await server.passkeys(passcode: World.passcode).isEmpty)
    try await server.change(passcode: World.passcode, to: "24682468")
    #expect(try await phone.store.lookAtServer().passcode?.length == 8)
    for _ in 0..<4 {
      await #expect(throws: NotProven.wrong) { try await server.signOutEverywhere(passcode: "1") }
    }
    await #expect(throws: NotProven.wait(30)) { try await server.signOutEverywhere(passcode: "1") }
    await #expect(throws: NotProven.wait(28)) {
      try await server.signOutEverywhere(passcode: "24682468")
    }
    #expect(try await server.devices().count == 1)
    // No answer says nothing of whether it was done, and it is not asked a second time.
    world.with { $0.tries = 0 }
    world.mood { _, path in path == "tokens" ? .lost : nil }
    let before = world.asked.count { $0 == "POST tokens" }
    await #expect(throws: NotProven.unanswered) {
      try await server.makeToken("B", passcode: "24682468")
    }
    #expect(world.asked.count { $0 == "POST tokens" } == before + 1)
    world.well()
    world.with { $0.takesProof = false }
    #expect(try await !phone.store.lookAtServer().takesPasscode)
    await #expect(throws: NotProven.oldServer) {
      try await server.makeToken("C", passcode: "24682468")
    }
    // None of that is a word of the token's.
    #expect(!phone.store.isSignedOut)
  }

  @Test func disconnectingTakesEverythingOffAndOnlyWhenItIsDone() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    await phone.store.brought()
    world.mood { _, path in
      path == "auth/logout" ? .says(503, "upstream_error", "Away.", retryAfter: nil) : nil
    }
    await #expect(throws: NotProven.self) {
      try await phone.store.disconnect(passcode: World.passcode)
    }
    #expect(phone.store.account != nil)
    world.well()
    try await phone.store.disconnect(passcode: World.passcode)
    #expect(world.with { $0.tokens.count } == 1)
    #expect(phone.store.stage == .unconnected)
    #expect(phone.store.library.stories.isEmpty)
    #expect(Account.kept(in: phone.vault) == nil)
    #expect(Cellar.size(of: phone.folder.appendingPathComponent("texts")) == 0)
    await phone.restarts()
    #expect(phone.store.library.stories.isEmpty)
    world.with { $0.tokens.append(["id": "n", "name": "n", "token": "cr_next"]) }
    try await phone.store.connect(World.address, token: "cr_next")
    #expect(await eventually { phone.store.library.stories.count == 8 })
    phone.store.done("w-emu")
    #expect(await eventually { world.item("w-emu")?["state"] == "finished" })
  }

  /// An iPhone that was restored from a backup: its file is there, and the keychain has no sign-in.
  @Test func whatWasNotSentNeverGoesToAnotherCascade() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    await phone.store.brought()
    world.mood { _, path in path == "notes" ? .notAnswering : nil }
    phone.store.done("w-emu")
    await phone.restarts()
    #expect(phone.store.waiting == 1)
    Account.forget(in: phone.vault)
    await phone.restarts()
    #expect(phone.store.stage == .unconnected)
    world.well()
    let sent = world.asked.count { $0 == "POST notes" }
    await #expect(throws: Store.NotConnected.another(waiting: 1)) {
      try await phone.store.connect("other.example.com", token: World.token)
    }
    #expect(Account.kept(in: phone.vault) == nil && phone.store.account == nil)
    #expect(phone.store.waiting == 1)
    try await phone.store.connect("other.example.com", token: World.token, leaving: true)
    #expect(await eventually { phone.store.stage == .ready })
    #expect(phone.store.library.stories["w-emu"]?.state == .table)
    await phone.restarts()
    #expect(phone.store.waiting == 0)
    #expect(world.asked.count { $0 == "POST notes" } == sent)
  }
  @Test func whatWasNotSentGoesToItsOwnCascadeAfterALostSignIn() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    world.mood { _, path in path == "notes" ? .notAnswering : nil }
    phone.store.done("w-emu")
    await phone.restarts()
    Account.forget(in: phone.vault)
    await phone.restarts()
    world.well()
    try await phone.store.connect(World.address, token: World.token)
    #expect(await eventually { world.item("w-emu")?["state"] == "finished" })
  }
  /// A full iPhone: its file cannot be written anew, and nothing of it may come back.
  @Test func aFileThatCannotBeEmptiedIsTakenAway() async throws {
    let world = World.invented()
    let phone = Phone(world)
    phone.clearsFail = true
    _ = try await phone.connected()
    world.mood { _, path in path == "notes" ? .notAnswering : nil }
    phone.store.done("w-emu")
    await phone.store.settled()
    #expect(await phone.store.forgetHere())
    await phone.restarts()
    #expect(phone.store.waiting == 0 && phone.store.library.stories.isEmpty)
  }

  /// 10:00 on the iPhone, then 50:00 on the iPad: what the player took long ago is no step back.
  @Test func anOldPlaceOfThePlayerDoesNotPutTheOtherDeviceBack() async throws {
    let world = World.invented()
    let phone = try await Phone(world, "iPhone ab1").connected()
    let base = phone.store.keepPlace(513, second: 600, duration: 4380)
    #expect(await eventually { phone.store.waiting == 0 })
    let pad = try await Phone(world, "iPad cd2").connected()
    pad.passes(600)
    phone.passes(1200)
    pad.store.keepPlace(513, second: 3000, duration: 4380)
    #expect(await eventually { phone.store.library.listens[513]?.second == 3000 })
    let next = phone.store.keepPlace(513, second: 605, duration: 4380, base: base)
    #expect(next == base)
    phone.store.keepPlace(513, second: 610, duration: 4380, base: next)
    #expect(await eventually { phone.store.waiting == 0 })
    #expect(world.listen(513)?["second"]?.number == 3000)
    #expect(phone.store.library.listens[513]?.second == 3000)
  }
  /// After "Go on without": what a newer version wrote lies beside the file, and waits there for its own Cascade alone.
  @Test func whatLiesAsideGoesBeforeAnotherCascadeComes() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    await phone.store.forgetHere()
    let aside = phone.folder.appendingPathComponent("cascade.shelf.newer")
    try Data("a change that was never sent".utf8).write(to: aside)
    try await phone.store.connect("other.example.com", token: World.token)
    #expect(!FileManager.default.fileExists(atPath: aside.path))
    #expect(phone.store.account != nil)
  }
  @Test func nothingIsDoneForNobody() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    var left = 0
    phone.store.leaves = { left += 1 }
    await phone.store.forgetHere()
    #expect(left == 1)
    phone.store.keepPlace(513, second: 100, duration: 4380)
    await phone.store.settled()
    #expect(phone.store.waiting == 0)
    try await phone.store.connect("other.example.com", token: World.token)
    #expect(phone.store.account != nil)
  }
  @Test func aForgottenPasscodeIsNoWayInForAnotherCascade() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    await #expect(throws: Store.NotConnected.notThisOne) {
      try await phone.store.connect("other.example.com", token: World.token, onlyThis: true)
    }
    #expect(phone.store.library.stories.count == 8)
    try await phone.store.connect(World.address, token: World.token, onlyThis: true)
  }
  @Test func whatIsSaidAsSentIsCountedAsItWaited() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    world.mood { _, path in path == "notes" ? .noSignal : nil }
    for second in stride(from: 5.0, through: 300, by: 5) {
      phone.store.keepPlace(550, second: second, duration: 2760)
    }
    await phone.store.settled()
    #expect(phone.store.waiting == 1)
    let before = phone.store.sent
    world.well()
    phone.store.signal(false)
    phone.store.signal(true)
    #expect(await eventually { phone.store.waiting == 0 })
    #expect(phone.store.sent == before + 1)
  }

  @Test func wrongAddresses() async throws {
    let world = World.invented()
    let store = Phone(world).store
    await #expect(throws: Store.NotConnected.address(.notSafe)) {
      _ = try await store.find("http://reader.example.com")
    }
    world.with { $0.configured = false }
    await #expect(throws: Store.NotConnected.server(.notSetUp)) {
      _ = try await store.find(World.address)
    }
    world.mood { _, _ in .notAnswering }
    await #expect(throws: Store.NotConnected.server(.trouble(.notAnswering))) {
      _ = try await store.find(World.address)
    }
  }

  @Test func theTapeHasNoSecrets() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    phone.store.done("w-emu")
    #expect(
      await eventually { phone.store.tape.now.lines.contains { $0.what == "1 thing you did" } })
    let tape = phone.store.tape.now
    #expect(tape.requests > 3)
    #expect(tape.usual != nil)
    #expect(!"\(tape)".contains("cr_"))
    #expect(!"\(tape)".contains("example.com"))
  }
}

@MainActor @Suite struct LargeTests {
  /// Of a library of many years: how long until there is something to show.
  @Test func aLargeLibraryOpens() async throws {
    let world = World.invented()
    world.with { state in
      for n in 0..<5000 {
        state.add(
          "many-\(n)", "wiki", "A story about the number \(n)",
          more: ["state": "finished", "at": "2026-12-01T00:00:00Z", "blurb": "What it is about."])
      }
    }
    let phone = Phone(world)
    await phone.store.open()
    let clock = ContinuousClock()
    let first = try await clock.measure {
      try await phone.store.connect(World.address, token: World.token)
      #expect(await eventually { phone.store.stage == .ready })
    }
    #expect(phone.store.library.stories.count == 5008)
    let second = await clock.measure { await phone.restarts() }
    #expect(phone.store.library.finishedCount == 5000)
    print("[times] first copy of 5,000 \(first), opened again \(second)")
  }
}
