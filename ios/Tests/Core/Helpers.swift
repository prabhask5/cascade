import Foundation
import Synchronization
import Testing
import Wire

@testable import Core

final class MemoryVault: Vault {
  private let all = Mutex<[String: Data]>([:])
  func data(for key: String) -> Data? { all.withLock { $0[key] } }
  func set(_ data: Data?, for key: String) -> Bool {
    all.withLock { $0[key] = data }
    return true
  }
}

/// One iPhone: what it has in its file is still there when it is started again.
@MainActor final class Phone {
  let folder: URL
  let vault = MemoryVault()
  let world: World
  let clock = Mutexed(Date(timeIntervalSince1970: 1_798_000_000))
  let room = Mutexed<Int64>(.max)
  var name: String
  private(set) var store: Store
  /// Before it is opened: its file can not be emptied.
  var clearsFail = false {
    didSet { store = Self.make(folder, vault, world, name, clock, room, clearsFail) }
  }

  init(_ world: World, _ name: String = "iPhone ab1") {
    self.world = world
    self.name = name
    folder = FileManager.default.temporaryDirectory.appendingPathComponent(
      "cascade-test-\(UUID().uuidString)")
    store = Self.make(folder, vault, world, name, clock, room)
  }
  isolated deinit { try? FileManager.default.removeItem(at: folder) }

  private static func make(
    _ folder: URL, _ vault: MemoryVault, _ world: World, _ name: String, _ clock: Mutexed<Date>,
    _ room: Mutexed<Int64>, _ clearsFail: Bool = false
  ) -> Store {
    var parts = Store.Parts(
      folder: folder, vault: vault, transport: world, carrier: PlainCarrier(world), device: name)
    parts.pace.send = .milliseconds(10)
    parts.pace.poll = .milliseconds(10)
    parts.pace.first = .milliseconds(20)
    parts.pace.longest = .milliseconds(80)
    parts.pace.live = Live.Rules(lookWithout: .milliseconds(60))
    parts.pace.live.first = .milliseconds(20)
    parts.pace.live.longest = .milliseconds(80)
    parts.now = { clock.get() }
    parts.room = { room.get() }
    if clearsFail { parts.clears = { _ in throw CocoaError(.fileWriteOutOfSpace) } }
    return Store(parts)
  }
  func connected() async throws -> Phone {
    await store.open()
    try await store.connect(World.address, token: World.token)
    #expect(await eventually { self.store.stage == .ready })
    return self
  }
  /// The app is ended, whatever it was doing, and started once more.
  func restarts() async {
    await store.settled()
    await store.stops()
    store = Self.make(folder, vault, world, name, clock, room, clearsFail)
    await store.open()
  }
  func passes(_ seconds: Double) { clock.set(clock.get().addingTimeInterval(seconds)) }
}

/// Waits for something another task does, and gives up after ten seconds.
@MainActor func eventually(_ holds: () async -> Bool) async -> Bool {
  for _ in 0..<1000 {
    if await holds() { return true }
    try? await Task.sleep(for: .milliseconds(10))
  }
  return false
}
