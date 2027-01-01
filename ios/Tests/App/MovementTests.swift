import Core
import CoreGraphics
import Foundation
import Testing

@testable import App

/// Every movement is asked for frame by frame: none jumps, each turns round where it is.
@MainActor @Suite struct MovementTests {
  private let card = CGRect(x: 16, y: 300, width: 179, height: 240)
  private func boat(_ t: Double) -> Boat {
    var boat = Boat(x: 0, size: 40)
    _ = FoldAway.place(
      &boat, at: t, card: .init(x: 16, y: 300, w: 179, h: 240), screen: (402, 874), waterTop: 789)
    return boat
  }

  @Test func theEyeOfTheOpeningComesNearAndGoesBackWithoutAJump() {
    let film = Film()
    var last = 1.0
    for frame in 0...312 {
      film.step(
        ms: Double(frame) * 1000 / 120, CGSize(width: 402, height: 874), CGPoint(x: 120, y: 300))
      #expect(abs(film.zoom - last) < 0.01, "frame \(frame)")
      last = film.zoom
    }
    #expect(last == 1)
  }
  @Test func aCardFoldsWithoutAJumpAndLandsOnTheBar() {
    var last: CGPoint?
    for frame in 0...180 {
      let now = boat(Double(frame) / 180)
      // (the boat sails off fast at the very end)
      if let last, frame < 165 {
        #expect(hypot(now.x - last.x, now.y - last.y) < 30, "frame \(frame)")
      }
      last = CGPoint(x: now.x, y: now.y)
    }
    // It begins as the card, and floats at the top of the bar.
    let first = boat(0)
    #expect(first.x == card.midX && first.y == 874 - card.midY && first.fold == 0)
    #expect(abs(874 - boat(0.8).y - 780) < 14)
  }
  @Test func undoTurnsTheBoatRoundWhereItIs() {
    let began = Date(timeIntervalSince1970: 0)
    var time = Turning(at: began)
    let half = began.addingTimeInterval(0.75)
    #expect(abs(time.at(half) - 0.5) < 0.001)
    time.turnBack(at: half)
    #expect(abs(time.at(half) - 0.5) < 0.001)
    // Once more changes nothing.
    time.turnBack(at: half.addingTimeInterval(0.1))
    #expect(time.at(half.addingTimeInterval(0.1)) < 0.5)
    #expect(time.isOver(half.addingTimeInterval(0.5)))
    // One that has sailed off comes back from there.
    var gone = Turning(at: began)
    #expect(gone.isOver(began.addingTimeInterval(1.5)))
    gone.turnBack(at: began.addingTimeInterval(4))
    #expect(gone.at(began.addingTimeInterval(4)) == 0.98)
    #expect(!gone.isOver(began.addingTimeInterval(4)))
  }
  @Test func aPushedCardGoesOnAsFastAsTheHand() {
    for speed in [-1400.0, -620, 620, 900, 2200] {
      let x = speed < 0 ? -80.0 : 80
      let push = Push(x: x, speed: speed, turn: x / 16)
      let (a, b) = (push.at(0), push.at(1 / 120))
      #expect(a.x == x && a.y == -4 && a.turn == x / 16 && abs(a.lean - x / 9) < 0.001)
      #expect(abs((b.x - a.x) * 120 - speed) < abs(speed) * 0.02)
      var s = 0.0
      while !push.isOver(s) { s += 1 / 120 }
      #expect(s <= 1.21)
    }
    #expect(Push(x: -90, speed: 0, turn: 0).speed == -620)
  }
  @Test func aSavedCardEndsInTheKey() {
    let way = CGSize(width: 180, height: 420)
    let (first, last) = (ToSaved.at(0, way: way), ToSaved.at(1, way: way))
    #expect(first.x == 0 && first.y == 0 && first.scale == 1)
    #expect(abs(last.x - 180) < 0.01 && abs(last.y - 420) < 0.01 && abs(last.scale - 0.05) < 0.001)
  }
  @Test func aPlaceIsWhereItIsOnceThePageHasComeForward() {
    let outer = CGRect(x: 0, y: 59, width: 402, height: 781)
    let inner = CGRect(
      x: 402 * 0.03, y: 59 + 781 * 0.03, width: 402 * 0.94, height: 781 * 0.94)
    let seen = CGRect(
      x: inner.minX + 16 * 0.94, y: inner.minY + 241 * 0.94, width: 179 * 0.94,
      height: 240 * 0.94)
    let box = Places.forward(seen, inner: inner, outer: outer)
    #expect(abs(box.minX - 16) < 0.01 && abs(box.minY - 300) < 0.01)
    #expect(abs(box.width - 179) < 0.01 && abs(box.height - 240) < 0.01)
  }
  @Test func anAnswerChangesHowFastABoatGoesAndNeverWhereItIs() {
    var boat = Crossing(at: 0.1)
    var last = boat.over
    var was = boat.looks
    for frame in 1...1200 {
      // A new answer every two seconds.
      boat.step(to: 800_000_000 + Double(frame) / 60, answer: [24, 90, 41, 140][frame / 120 % 4])
      // (the fastest round takes 0.96 s: its middle is 0.12 of the strait a frame, its turn three frames)
      #expect(abs(boat.over - last) < 0.13 && abs(boat.looks - was) < 0.9, "frame \(frame)")
      (last, was) = (boat.over, boat.looks)
    }
  }
  @Test func theDotsBobForAsLongAsItTakes() {
    for dot in 0..<6 {
      let late = (0..<60).map { Dots.bob(20 + Double($0) / 60, dot) }
      #expect((late.min() ?? 0) < -5.5 && (late.max() ?? -9) > -0.5)
    }
    #expect(Dots.bob(0, 3) == 0)
  }
  @Test func theNameAndTheRiverOfTheSmallPlayerAreInsideIt() {
    for box in [
      CGRect(x: 21, y: 717, width: 360, height: 62), CGRect(x: 89, y: 795, width: 224, height: 58),
    ] {
      let inside = MiniPlayer.inside(box)
      #expect(box.contains(inside.name) && box.contains(inside.river))
    }
  }

  @Test func aLayerThatIsNotThereYetOpensOnceItIsSeen() async {
    let layer = Layer { nil }
    layer.open()
    #expect(layer.isOpen && layer.isOut && layer.q == 0)
    layer.appeared()
    for _ in 0..<50 where layer.q == 0 { try? await Task.sleep(for: .milliseconds(5)) }
    #expect(layer.q == 1)
    var wasClosed = false
    layer.closed = { wasClosed = true }
    layer.close()
    #expect(wasClosed && !layer.isOut && layer.q == 0)
    // Closed again before it was seen: it stays shut.
    layer.open()
    layer.stand(false)
    layer.appeared()
    try? await Task.sleep(for: .milliseconds(20))
    #expect(layer.q == 0 && !layer.isOpen)
  }
  @Test func aWaveThatIsPressedAgainChangesNothing() async {
    let stage = await Staged("browse")
    let desk = stage.desk
    let was = desk.library.settings.theme
    // (as if it were on its way)
    desk.turn(to: was == .night ? .day : .night)
    // (with Reduce Motion there is no wave)
    guard desk.wave != nil else { return }
    desk.turn(to: was)
    #expect(desk.waveFalls)
    desk.waved()
    #expect(desk.library.settings.theme == was && desk.wave == nil)
  }
  @Test func whatIsDoneOnItsPageIsDoneWhenThePageIsTakenAway() async throws {
    let stage = await Staged("browse")
    let desk = stage.desk
    let story = try #require(desk.library.browse().first)
    desk.open(story.id)
    desk.page.stand(true)
    desk.finishOpen(story)
    // A widget leads somewhere else before the page is folded up.
    desk.clear()
    #expect(desk.library.stories[story.id]?.isFinished == true)
    #expect(desk.story == nil)
  }
}
