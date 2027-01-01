import Foundation

// The archive of the show, as its page has it, and what the player works out.

public enum EpisodeShelf: String, CaseIterable, Sendable { case mine, here, unheard, year }

extension Library {
  /// My list, in its order: what plays next is the next one of it.
  public var myList: [Episode] {
    listens.values.filter { $0.onList }
      .sorted { ($0.listOrder ?? .max, $0.number) < ($1.listOrder ?? .max, $1.number) }
      .compactMap { episodes[$0.number] }
  }
  public var myListCount: Int { listens.values.count { $0.onList && episodes[$0.number] != nil } }
  /// From 1, and of how many.
  public func placeOnList(_ number: Int) -> (at: Int, of: Int)? {
    let all = myList
    return all.firstIndex { $0.number == number }.map { ($0 + 1, all.count) }
  }
  /// The next of My list after this one that was not heard; from its beginning for one that is not on it.
  public func next(after number: Int) -> Episode? {
    let all = myList
    let from = all.firstIndex { $0.number == number }.map { $0 + 1 } ?? 0
    return all[from...].first { $0.number != number && listens[$0.number]?.heard != true }
  }

  public func episodes(on shelf: EpisodeShelf, here: Set<Int>) -> [Episode] {
    switch shelf {
    case .mine: myList
    case .here: here.compactMap { episodes[$0] }.sorted { $0.number > $1.number }
    case .unheard:
      episodes.values.filter { listens[$0.number]?.heard != true }.sorted { $0.number > $1.number }
    case .year:
      episodes.values.sorted { ($0.aired ?? "", $0.number) > ($1.aired ?? "", $1.number) }
    }
  }
  public struct Year: Identifiable, Sendable {
    public let name: String
    public var episodes: [Episode]
    public var id: String { name }
  }
  public var years: [Year] {
    episodes(on: .year, here: []).reduce(into: []) { all, episode in
      if all.last?.name == episode.year {
        all[all.count - 1].episodes.append(episode)
      } else {
        all.append(Year(name: episode.year, episodes: [episode]))
      }
    }
  }
  /// By number, title or topic.
  public func episodes(matching words: String) -> [Episode] {
    let words = Folded(words.trimmingCharacters(in: .whitespacesAndNewlines))
    guard !words.isEmpty else { return [] }
    if let number = Int(words.text), number >= 0 {
      return episodes.values.filter { String($0.number).hasPrefix(words.text) }
        .sorted {
          ($0.number == number ? 0 : 1, $0.number) < ($1.number == number ? 0 : 1, $1.number)
        }
    }
    return episodes.values.compactMap { episode -> (Episode, Int)? in
      if Folded(episode.title).contains(words) { return (episode, 0) }
      let more = episode.summary + " " + episode.acts.map(\.title).joined(separator: " ")
      return Folded(more).contains(words) ? (episode, 1) : nil
    }.sorted { ($0.1, -$0.0.number) < ($1.1, -$1.0.number) }.map(\.0)
  }
}

/// How an episode stands in its strip.
public struct Strip: Equatable, Sendable {
  public enum Look: Equatable, Sendable { case away, here, begun, heard, coming }
  public let look: Look
  /// How far it is heard, 0 to 1.
  public let heard: Double
  /// How much of it has come, 0 to 1, while it does.
  public let come: Double
  /// The line under its title.
  public let says: String

  /// Less than this is no beginning: it was only tried.
  static let begins = 20.0

  public init(_ episode: Episode, _ listen: Listen?, _ download: Download?, hasSignal: Bool) {
    let step = download?.step
    let heard = listen?.heard ?? false
    let begun = !heard && (listen?.second ?? 0) > Self.begins
    let isComing = step == .wanted || step == .server || step == .coming
    look = isComing ? .coming : heard ? .heard : begun ? .begun : step == .here ? .here : .away
    self.heard = heard ? 1 : begun ? listen.map { $0.part(of: episode) } ?? 0 : 0
    come = step == .coming ? download?.part ?? 0 : 0
    says =
      switch step {
      case .failed: download?.message ?? "It could not be fetched"
      case .wanted: hasSignal ? "Asking your server" : "Waiting for signal"
      case .server: "The server is getting it"
      case .coming: "Coming, \(Int(((download?.part ?? 0) * 100).rounded()))%"
      default:
        if heard {
          "Heard"
        } else if begun, let listen {
          "\(listen.minutesLeft(of: episode)) min left\(step == .here ? "" : ", not on this phone")"
        } else if step == .here {
          episode.minutes.map { "\($0) min, on this phone" } ?? "On this phone"
        } else {
          "Not on this phone"
        }
      }
  }
}

extension Listen {
  public func length(of episode: Episode) -> Double {
    duration ?? Double(episode.minutes ?? 60) * 60
  }
  public func part(of episode: Episode) -> Double {
    let length = length(of: episode)
    return length > 0 ? min(max(second / length, 0), 1) : 0
  }
  public func minutesLeft(of episode: Episode) -> Int {
    max(1, Int(((length(of: episode) - second) / 60).rounded()))
  }
}

/// What the player knows without playing.
public enum Playing {
  public struct Part: Identifiable, Hashable, Sendable {
    public let id: Int
    public let title: String
    public let from: Double
    public let to: Double
    public let minutes: Double
  }
  /// Where each part begins and ends, stretched to the length of the file.
  public static func parts(of episode: Episode, duration: Double) -> [Part] {
    let total = episode.acts.reduce(0) { $0 + $1.minutes }
    guard total > 0, duration > 0 else { return [] }
    var at = 0.0
    return episode.acts.enumerated().map { n, act in
      let from = at / total * duration
      at += act.minutes
      return Part(
        id: n, title: act.title, from: from, to: at / total * duration, minutes: act.minutes)
    }
  }
  public static func part(at second: Double, in parts: [Part]) -> Part? {
    parts.last { $0.from <= second } ?? parts.first
  }

  /// Where it goes on: from its beginning once it was heard.
  public static func start(_ listen: Listen?) -> Double {
    listen.map { $0.heard ? 0 : $0.second } ?? 0
  }

  /// It was heard further than it is now, on another device: which one is meant?
  public struct Ask: Equatable, Sendable {
    public let here: Double
    public let there: Double
  }
  public static func asks(_ listen: Listen?, device: String) -> Ask? {
    guard let listen, !listen.heard, listen.device != device, listen.furthest - listen.second > 120
    else { return nil }
    return Ask(here: listen.second, there: listen.furthest)
  }
  /// What plays never moves by itself: that it was heard further elsewhere is said.
  public static func isFurther(_ listen: Listen, than second: Double, device: String) -> Bool {
    !listen.heard && listen.device != device && listen.second >= second + 15
  }

  public static let speeds: [Double] = [1, 1.2, 1.5, 1.7, 2, 0.8]
  public static func speed(after now: Double) -> Double {
    let at = speeds.firstIndex { abs($0 - now) < 0.01 }
    return at.map { speeds[($0 + 1) % speeds.count] } ?? 1
  }

  /// When it stops by itself.
  public enum Sleep: Equatable, Sendable {
    case at(Date)
    /// A second of the episode: the end of a part.
    case end(Double)

    public func isOver(now: Date, second: Double) -> Bool {
      switch self {
      case .at(let time): now >= time
      case .end(let end): second >= end
      }
    }
  }
  /// The place is kept this often while it plays, and each time it stops.
  public static let keepsEvery = 5.0
}
