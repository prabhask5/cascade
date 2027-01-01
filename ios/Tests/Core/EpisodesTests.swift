import Foundation
import Synchronization
import Testing
import Wire

@testable import Core

@MainActor @Suite(.serialized) struct EpisodesTests {
  private func isRight(_ file: URL, _ size: Int64) -> Bool {
    guard let data = try? Data(contentsOf: file), data.count == size else { return false }
    for at in stride(from: Int64(0), to: size, by: 4099) where data[Int(at)] != World.State.byte(at)
    {
      return false
    }
    return data.last == World.State.byte(size - 1)
  }

  @Test func anEpisodeComesInPiecesAndIsWhole() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    let episodes = phone.store.episodes
    var steps: [Download.Step] = []
    episodes.get(550)
    #expect(episodes.all[550]?.step == .wanted)
    #expect(
      await eventually {
        if let step = episodes.all[550]?.step, steps.last != step { steps.append(step) }
        return episodes.all[550]?.step == .here
      })
    #expect(steps.contains(.server) && steps.contains(.coming))
    let file = try #require(episodes.file(550))
    #expect(isRight(file, 9_000_000))
    #expect(episodes.bytes == 9_000_000)
    #expect(world.asked.count { $0 == "GET episodes/550/audio" } == 3)
    await phone.restarts()
    #expect(phone.store.episodes.here == [550])
    #expect(phone.store.library.episodes(on: .here, here: [550]).map(\.title) == ["Three Miles"])
    phone.store.episodes.drop(550)
    #expect(phone.store.episodes.all.isEmpty)
    #expect(await eventually { !FileManager.default.fileExists(atPath: file.path) })
  }

  @Test func whatWasAskedForWithNoSignalBeginsWhenThereIsSome() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    phone.store.signal(false)
    world.mood { _, _ in .noSignal }
    phone.store.episodes.get(513)
    #expect(phone.store.episodes.all[513]?.step == .wanted)
    #expect(phone.store.episodes.address(513) == nil)
    await phone.restarts()
    #expect(phone.store.episodes.all[513]?.step == .wanted)
    world.well()
    phone.store.signal(true)
    #expect(await eventually { phone.store.episodes.all[513]?.step == .here })
  }

  @Test func oneThatIsCutOffGoesOnFromThePiecesThatAreHere() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    let pieces = Mutex(0)
    world.mood { _, path in
      path == "episodes/550/audio"
        && pieces.withLock {
          $0 += 1
          return $0 > 1
        } ? .notAnswering : nil
    }
    phone.store.episodes.get(550)
    #expect(
      await eventually {
        phone.store.episodes.all[550]?.step == .coming
          && (phone.store.episodes.all[550]?.part ?? 0) > 0.3
      })
    await phone.restarts()
    #expect(phone.store.episodes.all[550]?.step == .coming)
    #expect((phone.store.episodes.all[550]?.part ?? 0) > 0.3)
    let before = world.asked.count { $0 == "GET episodes/550/audio" }
    world.well()
    await phone.store.tryNow()
    #expect(await eventually { phone.store.episodes.all[550]?.step == .here })
    #expect(isRight(try #require(phone.store.episodes.file(550)), 9_000_000))
    #expect(world.asked.count { $0 == "GET episodes/550/audio" } >= before + 1)
  }

  @Test func whatCannotBeHadSaysWhy() async throws {
    let world = World.invented()
    world.with { $0.soundFails[109] = "The show no longer gives it." }
    let phone = try await Phone(world).connected()
    let episodes = phone.store.episodes
    episodes.get(109)
    #expect(await eventually { episodes.all[109]?.step == .failed })
    #expect(episodes.all[109]?.message == "The show no longer gives it.")
    episodes.get(9999)
    #expect(await eventually { episodes.all[9999]?.message == "There is no such episode." })
    phone.room.set(105_000_000)
    episodes.get(218)
    #expect(await eventually { episodes.all[218]?.step == .failed })
    #expect(episodes.all[218]?.message == "This phone has no room for it.")
    phone.room.set(.max)
    world.with { $0.soundFails = [:] }
    episodes.get(109)
    #expect(await eventually { episodes.all[109]?.step == .here })
  }

  @Test func theServerLetGoOfItOnTheWay() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    let times = Mutex(0)
    world.mood { _, path in
      guard path == "episodes/550/audio" else { return nil }
      return times.withLock {
        $0 += 1
        return $0 == 2
          ? .says(409, "conflict", "The server does not have it yet.", retryAfter: nil) : nil
      }
    }
    phone.store.episodes.get(550)
    #expect(await eventually { phone.store.episodes.all[550]?.step == .here })
    #expect(isRight(try #require(phone.store.episodes.file(550)), 9_000_000))
    // For ever: it is not asked for without end.
    world.mood { _, path in
      path == "episodes/355/audio" ? .says(404, "not_found", "Gone.", retryAfter: nil) : nil
    }
    phone.store.episodes.get(355)
    #expect(await eventually { phone.store.episodes.all[355]?.step == .failed })
  }

  @Test func oneThatIsCalledOffLeavesNothing() async throws {
    let world = World.invented()
    world.with { $0.slow = .milliseconds(20) }
    let phone = try await Phone(world).connected()
    phone.store.episodes.get(550)
    #expect(await eventually { phone.store.episodes.all[550]?.step == .coming })
    phone.store.episodes.drop(550)
    try await Task.sleep(for: .milliseconds(200))
    #expect(phone.store.episodes.all.isEmpty)
    #expect(Cellar.size(of: phone.folder.appendingPathComponent("episodes")) == 0)
    await phone.restarts()
    #expect(phone.store.episodes.all.isEmpty)
  }

  @Test func heardOnesGoAfterADayUnlessTheyAreKept() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    for number in [550, 513, 355] { phone.store.episodes.get(number) }
    #expect(await eventually { phone.store.episodes.here.count == 3 })
    phone.store.episodes.pin(513, true)
    for number in [550, 513, 355] { phone.store.heard(number) }
    phone.store.playing = 355
    #expect(phone.store.heardHere == [513, 550])
    await phone.store.arrive()
    #expect(phone.store.episodes.here.count == 3)
    phone.passes(86_500)
    await phone.store.arrive()
    #expect(phone.store.episodes.here == [513, 355])
    #expect(phone.store.clearHeard() == [513])
  }

  @Test func thoseThatBeginTogetherShareTheRoom() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    phone.store.episodes.get(550)
    #expect(await eventually { phone.store.episodes.here == [550] })
    let size = try #require(phone.store.episodes.all[550]?.size)
    phone.room.set(100_000_000 + size + size / 2)
    for number in [513, 355, 487] { phone.store.episodes.get(number) }
    #expect(
      await eventually {
        [513, 355, 487].allSatisfy {
          [.here, .failed].contains(phone.store.episodes.all[$0]?.step ?? .wanted)
        }
      })
    #expect(phone.store.episodes.here.count == 2)
  }
  @Test func oneThatIsFetchedToBeHeardAgainStaysItsDay() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    phone.store.heard(550)
    phone.passes(5 * 86_400)
    phone.store.episodes.get(550)
    #expect(await eventually { phone.store.episodes.here == [550] })
    await phone.store.arrive()
    #expect(phone.store.episodes.here == [550])
    phone.passes(86_500)
    await phone.store.arrive()
    #expect(phone.store.episodes.here.isEmpty)
  }

  @Test func aRideTakesTheNextThreeAlong() async throws {
    let world = World.invented()
    let phone = try await Phone(world).connected()
    phone.store.heard(550)
    phone.store.list(487, true)
    #expect(await phone.store.fetchForRide() == 8)
    #expect(await eventually { phone.store.episodes.here == [513, 355, 487] })
    world.mood { _, _ in .noSignal }
    #expect(await phone.store.fetchForRide() == nil)
  }
}
