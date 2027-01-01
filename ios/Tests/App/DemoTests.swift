import AVFoundation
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

@MainActor @Suite struct SoundTests {
  /// A second of a tone in a real file, as the phone has an episode.
  private func tone(_ seconds: Double) throws -> URL {
    let url = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).caf")
    let format = try #require(AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 1))
    let file = try AVAudioFile(forWriting: url, settings: format.settings)
    let count = AVAudioFrameCount(44_100 * seconds)
    let buffer = try #require(AVAudioPCMBuffer(pcmFormat: format, frameCapacity: count))
    buffer.frameLength = count
    for at in 0..<Int(count) {
      buffer.floatChannelData?[0][at] = 0.5 * sin(Float(at) * 2 * .pi * 440 / 44_100)
    }
    try file.write(from: buffer)
    return url
  }
  /// The sound's own thread reads how loud it is: that ended the app where the main actor's closure did it.
  @Test func aFileIsPlayedToItsEndAndCanBePlayedAgain() async throws {
    let url = try tone(3)
    defer { try? FileManager.default.removeItem(at: url) }
    let player = Player()
    var heard = 0
    var loudest = 0.0
    player.hooks.file = { _ in url }
    player.hooks.heard = { _ in heard += 1 }
    player.play(Episode(number: 7, title: "Seven"))
    for _ in 0..<300 where heard == 0 {
      loudest = max(loudest, player.loudness)
      try await Task.sleep(for: .milliseconds(50))
    }
    #expect(heard == 1)
    #expect(loudest > 0.05)
    #expect(player.second < 1 && !player.wantsToPlay)
    player.play()
    for _ in 0..<200 where !player.isPlaying { try await Task.sleep(for: .milliseconds(50)) }
    #expect(player.isPlaying)
    player.close()
  }
  @Test func anotherDevicesPlaceIsTakenWhileNothingPlays() {
    let player = Player()
    player.device = "iPhone"
    var row = Listen(number: 7, second: 600, at: Moment(ms: 1000), device: "iPhone")
    player.hooks.listen = { _ in row }
    player.load(Episode(number: 7, title: "Seven"))
    #expect(player.second == 600)
    row = Listen(number: 7, second: 3000, furthest: 3000, at: Moment(ms: 2000), device: "iPad")
    player.looksAgain()
    #expect(player.second == 3000)
  }
}

extension SoundTests {
  @Test func whoGoesOnHereWhileTheOtherWasFurtherKeepsTheirPlace() {
    let player = Player()
    player.device = "iPhone"
    var row = Listen(number: 7, second: 600, at: Moment(ms: 1000), device: "iPhone")
    var bases: [Double] = []
    player.hooks.listen = { _ in row }
    player.hooks.keeps = { _, _, _, base in
      bases.append(base.ms)
      return base
    }
    player.load(Episode(number: 7, title: "Seven", minutes: 60))
    player.hears(upTo: 605)
    row = Listen(number: 7, second: 3000, furthest: 3000, at: Moment(ms: 2000), device: "iPad")
    player.looksAgain()
    // At first it is asked, and the iPad's place is not touched.
    #expect(player.ask?.there == 3000 && player.second == 605)
    player.hears(upTo: 620)
    #expect(bases.last == 1000)
    // A minute further it is meant, and a pause does not take it away.
    player.hears(upTo: 1200)
    #expect(bases.last == 2000 && player.ask == nil)
    player.falls()
    player.looksAgain()
    #expect(player.second == 1200)
  }
}

@MainActor @Suite struct QuestionTests {
  @Test func aLockShutsWhatWasAsked() async {
    let desk = await Staged("locked").desk
    desk.ask("Take it away?", "For good.", verb: "Take it away") {}
    #expect(desk.question != nil)
    Veil.shutsAll(desk)
    #expect(desk.question == nil && desk.sheet == nil)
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
