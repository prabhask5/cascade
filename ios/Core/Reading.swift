import Foundation

/// Where one is in a story, and what of it is worth telling: read this far, or this long, it is begun.
public struct Reading: Sendable {
  public struct Step: Equatable, Sendable {
    /// It moves to Carry on.
    public var begins = false
    public var place: Double?
    public var isNothing: Bool { !begins && place == nil }
  }
  static let begun = 0.04
  static let begunAfter = 25.0
  static let every = 1.0

  /// Where it opens.
  public let start: Double
  private var saved: Double
  private var savedAt: Date
  private let since: Date
  private var hasBegun: Bool

  public init(_ story: Story, now: Date = Date()) {
    start = story.isFinished || story.place <= Self.begun ? 0 : story.place
    saved = story.isFinished ? 1 : story.place
    savedAt = .distantPast
    since = now
    hasBegun = story.state != .table
  }
  /// The place of a page that is scrolled this far. One that fits the screen has none: a look is no beginning.
  public static func place(offset: Double, content: Double, screen: Double) -> Double {
    content <= screen + 40 ? 0 : min(max(offset / (content - screen), 0), 1)
  }
  /// It was scrolled, or a moment passed. `isLeaving`: whatever was not told is told now.
  public mutating func at(_ place: Double, now: Date = Date(), isLeaving: Bool = false) -> Step {
    var step = Step()
    if !hasBegun, place > Self.begun || now.timeIntervalSince(since) >= Self.begunAfter {
      hasBegun = true
      step.begins = true
    }
    guard place > Self.begun, place > saved,
      isLeaving || now.timeIntervalSince(savedAt) >= Self.every
    else { return step }
    saved = place
    savedAt = now
    step.place = (place * 1000).rounded() / 1000
    return step
  }
}
