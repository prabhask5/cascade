import Core
import CoreGraphics
import Foundation
import Standards
import Testing

@testable import App

@MainActor @Suite struct DemoTests {
  @Test func everyStepIsListedOnce() {
    let all = Standards.steps.map(\.id)
    #expect(all.first == "browse")
    #expect(Set(all).count == all.count)
  }
  @Test func aStepHasSomethingToRead() async {
    let stage = await Staged("browse")
    #expect(stage.desk.store.stage == .ready)
    #expect(!stage.desk.library.browse().isEmpty)
    #expect(stage.desk.library.carryOn.episode?.number == 904)
  }
  @Test func whatIsDoneIsUndone() async throws {
    let stage = await Staged("browse")
    let desk = stage.desk
    let story = try #require(desk.library.browse().first)
    desk.finish(story)
    #expect(desk.library.stories[story.id]?.isFinished == true)
    #expect(desk.done.shown?.button?.label == "Undo")
    await desk.done.shown?.button?.run()
    #expect(desk.library.stories[story.id]?.state == .table)
  }
}

@MainActor @Suite struct PlayerTests {
  @Test func whatTheServerDoesNotHaveIsWaitedForAndTheWaitHasAnEnd() {
    let player = Player()
    var asked: [Int] = []
    var said: [String] = []
    player.hooks.fetch = { asked.append($0) }
    player.hooks.says = { said.append($0) }
    player.play(Episode(number: 7, title: "Seven"))
    #expect(asked == [7] && player.waits && player.wantsToPlay)
    player.hears([7: Download(number: 7, step: .coming)])
    #expect(player.waits)
    player.hears([7: Download(number: 7, step: .failed, message: "The show gives it no more.")])
    #expect(!player.waits && !player.wantsToPlay)
    #expect(player.trouble == "The show gives it no more.")
    #expect(said.last == "The show gives it no more.")
  }
  @Test func withNoSignalItSaysWhyItDoesNotPlay() {
    let player = Player()
    var said: [String] = []
    player.hooks.hasSignal = { false }
    player.hooks.says = { said.append($0) }
    player.play(Episode(number: 7, title: "Seven"))
    #expect(!player.wantsToPlay && said.count == 1)
  }
}

@MainActor @Suite struct PasscodeTests {
  /// A sheet that was closed ends its own deed, once, and never the one that came after it.
  @Test func anOldAnswerEndsNoOtherDeed() async throws {
    let desk = await Staged("browse").desk
    let first = Task { await desk.withPasscode { _ in } }
    while desk.proof == nil { await Task.yield() }
    let old = try #require(desk.proof)
    old.done(false)
    #expect(await first.value == false)
    let second = Task { await desk.withPasscode { _ in } }
    while desk.proof == nil { await Task.yield() }
    old.done(true)
    let new = try #require(desk.proof)
    #expect(new.id != old.id)
    new.done(true)
    #expect(await second.value)
  }
  @Test func connectingAgainOpensALockWhoseCodeIsForgotten() async {
    let desk = await Staged("locked").desk
    #expect(desk.lock.isLocked)
    desk.isForgotten = true
    desk.connected()
    #expect(!desk.lock.isLocked && !desk.lock.isOn && !desk.isForgotten)
    #expect(desk.library.stories.count > 3)
  }
}

@MainActor @Suite struct FilmTests {
  /// No frame of the opening jumps: the boat falls fast with the water and leaps, and its speed never changes at once.
  @Test func theOpeningHasNoJump() {
    let film = Film()
    let size = CGSize(width: 402, height: 874)
    var last: CGPoint?
    var step: CGVector?
    for frame in 0...312 {
      film.step(ms: Double(frame) * 1000 / 120, size, CGPoint(x: 120, y: 300))
      // (62 is half its length: before that it is beside the screen)
      guard let now = film.boat, now.x > -62 else { continue }
      if let last {
        let new = CGVector(dx: now.x - last.x, dy: now.y - last.y)
        #expect(hypot(new.dx, new.dy) < 40, "frame \(frame)")
        if let step { #expect(hypot(new.dx - step.dx, new.dy - step.dy) < 14, "frame \(frame)") }
        step = new
      }
      last = now
    }
  }
  @Test func aCardFoldsWithoutAJumpAndComesBack() {
    var last: CGPoint?
    for frame in 0...180 {
      var boat = Boat(x: 0, size: 40)
      _ = FoldAway.place(
        &boat, at: Double(frame) / 180, card: .init(x: 16, y: 300, w: 179, h: 240),
        screen: (402, 874),
        waterTop: 85)
      let now = CGPoint(x: boat.x, y: boat.y)
      if let last { #expect(hypot(now.x - last.x, now.y - last.y) < 24, "frame \(frame)") }
      last = now
    }
  }
}

@MainActor @Suite struct LockTests {
  private struct Never: Biometry {
    nonisolated init() {}
    var isThere: Bool { true }
    func knows(_ why: String) async -> Bool { false }
  }
  @Test func aKeychainThatGivesNoAnswerKeepsItShut() async {
    final class Answers { var gone = true }
    let (pocket, keychain) = (Pocket(), Answers())
    let other = Lock(in: pocket, rounds: 1000, biometry: Never())
    #expect(await other.choose("246810"))
    let data = pocket.data(for: "lock")
    _ = pocket.set(nil, for: "lock")
    let lock = Lock(
      in: pocket, rounds: 1000, biometry: Never(), isOutOfReach: { keychain.gone })
    #expect(lock.isLocked && lock.isOn)
    #expect(await lock.enter("111111") == .wrong)
    #expect(lock.isLocked)
    // It answers again, and there is a lock.
    _ = pocket.set(data, for: "lock")
    keychain.gone = false
    #expect(await lock.enter("111111") == .wrong)
    #expect(await lock.enter("246810") == .right)
    // Or there is none: then nothing stays shut.
    _ = pocket.set(nil, for: "lock")
    keychain.gone = true
    let none = Lock(in: pocket, rounds: 1000, biometry: Never(), isOutOfReach: { keychain.gone })
    keychain.gone = false
    none.reread()
    #expect(!none.isLocked && !none.isOn)
  }
  @Test func itIsOffUntilItIsSwitchedOnAndHoldsAfterFiveWrongOnes() async {
    let lock = Lock(in: Pocket(), rounds: 1000, biometry: Never())
    #expect(!lock.isOn && !lock.isLocked)
    #expect(await lock.choose("246810"))
    lock.close()
    #expect(lock.isLocked)
    for _ in 0..<4 { #expect(await lock.enter("111111") == .wrong) }
    #expect(await lock.enter("111111") == .rests)
    #expect(await lock.enter("246810") == .rests)
  }
}
