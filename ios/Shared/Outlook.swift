import ActivityKit
import Foundation
import Standards

/// What the widgets show, as the app wrote it last. Small: it lies in the keychain that the app and its parts share.
nonisolated struct Outlook: Codable, Hashable, Sendable {
  nonisolated struct Begun: Codable, Hashable, Identifiable, Sendable {
    /// "story/ID" or "episode/NUMBER": where a touch leads.
    var id: String
    var title: String
    /// 0 to 1.
    var place: Double
    var minutesLeft: Int
    /// "wiki", "scp", "tale", "feed"; "episode" plays at a touch.
    var kind: String
    /// A small picture.
    var picture: Data?
    var isEpisode: Bool { kind == "episode" }
  }
  var begun: [Begun] = []
  var stories = 0
  var episodes = 0
  /// What was read is not shown while the lock is on.
  var isLocked = false
  var isPlaying = false

  static let key = "outlook"
  static func read() -> Outlook { Standards.shared.value(Outlook.self, for: key) ?? Outlook() }
}

/// What plays, in the Dynamic Island and on the Lock Screen.
nonisolated struct PlayingActivity: ActivityAttributes {
  nonisolated struct ContentState: Codable, Hashable, Sendable {
    var title: String
    var part: String?
    var second: Double
    var duration: Double
    var isPlaying: Bool
    /// When `second` was true.
    var at: Date
    var speed: Double
    /// Minutes of each part.
    var parts: [Double]
    var place: Double { duration > 0 ? min(1, max(0, second / duration)) : 0 }
  }
  var number: Int
}

/// An episode that comes to this phone.
nonisolated struct ComingActivity: ActivityAttributes {
  nonisolated struct ContentState: Codable, Hashable, Sendable {
    var title: String
    /// 0 to 1.
    var part: Double
    var more: Int
    var isHere: Bool
  }
  var number: Int
}
