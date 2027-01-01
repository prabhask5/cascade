import Foundation
import Wire

// What Cascade keeps, as the app shows it. Each is made of a row of the server's; the row itself stays on the shelf
// with whatever else a newer server wrote into it. A row this version does not understand is not shown.

/// What a story is.
public enum Kind: String, Codable, Sendable, CaseIterable {
  case wiki, scp, tale, group, feed
}

/// Where a story stands.
public enum Standing: String, Codable, Sendable {
  /// In Browse.
  case table
  /// Begun: under Carry on.
  case open
  /// Saved, as an older device says it.
  case later
  case finished
  /// Only search finds it.
  case removed
}

public struct Story: Identifiable, Hashable, Sendable {
  public let id: String
  public var sourceID: String?
  public var kind: Kind
  public var title: String
  /// The line above the title: "Wikipedia", "SCP page, Safe", the feed's name.
  public var label: String
  public var author: String?
  /// The class of an SCP page: "Safe", "Keter".
  public var grade: String?
  public var blurb: String
  public var minutes: Int
  public var url: String
  public var credit: String
  /// The name of its picture, for `Picture.card` and `Picture.wide`.
  public var art: String
  public var publishedAt: Moment?
  public var state: Standing
  public var kept: Bool
  /// How far it is read, 0 to 1.
  public var place: Double
  /// Its order in Browse: higher is nearer the top.
  public var dealt: Double
  public var at: Moment
  public var finishedAt: Moment?

  public init(
    id: String, sourceID: String? = nil, kind: Kind, title: String, label: String,
    author: String? = nil, grade: String? = nil, blurb: String = "", minutes: Int = 5,
    url: String = "https://example.com/", credit: String = "", art: String = "",
    publishedAt: Moment? = nil, state: Standing = .table, kept: Bool = false, place: Double = 0,
    dealt: Double = 0, at: Moment = .never, finishedAt: Moment? = nil
  ) {
    self.id = id
    self.sourceID = sourceID
    self.kind = kind
    self.title = title
    self.label = label
    self.author = author
    self.grade = grade
    self.blurb = blurb
    self.minutes = minutes
    self.url = url
    self.credit = credit
    self.art = art
    self.publishedAt = publishedAt
    self.state = state
    self.kept = kept
    self.place = place
    self.dealt = dealt
    self.at = at
    self.finishedAt = finishedAt
  }

  public var isSaved: Bool { kept || state == .later }
  public var isFinished: Bool { state == .finished }
  /// Whether its text stays on the iPhone.
  public var isHeld: Bool { kept || state == .table || state == .open || state == .later }
  /// Of its minutes, never none.
  public func minutesLeft(at place: Double) -> Int {
    max(1, Int((Double(minutes) * (1 - min(max(place, 0), 1))).rounded(.up)))
  }
  public var minutesLeft: Int { minutesLeft(at: place) }
}

public struct Source: Identifiable, Hashable, Sendable {
  public enum Kind: String, Sendable {
    case wikiUnusual = "wiki-unusual"
    case wikiBest = "wiki-best"
    case scpPage = "scp-page"
    case scpTale = "scp-tale"
    case scpGroup = "scp-group"
    case feed
  }
  public let id: String
  public var kind: Kind
  public var title: String
  public var subtitle: String?
  public var address: String?
  public var isOn: Bool
  public var isRemoved: Bool
  public var checkedAt: Moment?
  /// Why it does not answer.
  public var trouble: String?
  public var createdAt: Moment

  public init(
    id: String, kind: Kind, title: String, subtitle: String? = nil, address: String? = nil,
    isOn: Bool = true, isRemoved: Bool = false, checkedAt: Moment? = nil, trouble: String? = nil,
    createdAt: Moment = .never
  ) {
    self.id = id
    self.kind = kind
    self.title = title
    self.subtitle = subtitle
    self.address = address
    self.isOn = isOn
    self.isRemoved = isRemoved
    self.checkedAt = checkedAt
    self.trouble = trouble
    self.createdAt = createdAt
  }
}

public struct Act: Hashable, Codable, Sendable {
  public let title: String
  public let minutes: Double
  public init(title: String, minutes: Double) {
    self.title = title
    self.minutes = minutes
  }
}

public struct Episode: Identifiable, Hashable, Sendable {
  public let number: Int
  public var title: String
  /// "2009-05-22".
  public var aired: String?
  public var summary: String
  public var acts: [Act]
  public var minutes: Int?
  public var url: String
  public var id: Int { number }

  public init(
    number: Int, title: String, aired: String? = nil, summary: String = "", acts: [Act] = [],
    minutes: Int? = nil, url: String = "https://example.com/"
  ) {
    self.number = number
    self.title = title
    self.aired = aired
    self.summary = summary
    self.acts = acts
    self.minutes = minutes
    self.url = url
  }

  public var year: String { aired.map { String($0.prefix(4)) } ?? "No date" }
}

/// How far an episode is heard.
public struct Listen: Hashable, Sendable {
  public let number: Int
  public var second: Double
  public var furthest: Double
  public var duration: Double?
  public var heard: Bool
  public var heardAt: Moment?
  public var onList: Bool
  public var listOrder: Int?
  public var at: Moment
  public var device: String?

  public init(
    number: Int, second: Double = 0, furthest: Double = 0, duration: Double? = nil,
    heard: Bool = false, heardAt: Moment? = nil, onList: Bool = false, listOrder: Int? = nil,
    at: Moment = .never, device: String? = nil
  ) {
    self.number = number
    self.second = second
    self.furthest = furthest
    self.duration = duration
    self.heard = heard
    self.heardAt = heardAt
    self.onList = onList
    self.listOrder = listOrder
    self.at = at
    self.device = device
  }
}

public struct Widths: Hashable, Sendable {
  public enum Group: String, CaseIterable, Sendable { case wiki, scp, tale, feed }
  public var wiki, scp, tale, feed: Int

  public init(wiki: Int, scp: Int, tale: Int, feed: Int) {
    (self.wiki, self.scp, self.tale, self.feed) = (wiki, scp, tale, feed)
  }

  public subscript(_ group: Group) -> Int {
    get {
      switch group {
      case .wiki: wiki
      case .scp: scp
      case .tale: tale
      case .feed: feed
      }
    }
    set {
      switch group {
      case .wiki: wiki = newValue
      case .scp: scp = newValue
      case .tale: tale = newValue
      case .feed: feed = newValue
      }
    }
  }

  /// The edge after the group at `edge`, moved by so many hundredths. The sum stays as it is.
  public func moving(edge: Int, by: Double) -> Widths {
    let all = Group.allCases
    guard edge >= 0, edge + 1 < all.count, by.isFinite else { return self }
    let (a, b) = (all[edge], all[edge + 1])
    let step = Int(max(-Double(self[a]), min(Double(self[b]), by.rounded())))
    var new = self
    new[a] += step
    new[b] -= step
    return new
  }
}

public struct Settings: Hashable, Sendable {
  public enum Theme: String, Sendable, CaseIterable { case system, day, night }
  public var theme = Theme.system
  /// 15 to 27.
  public var textSize = 19
  public var speed = 1.0
  public var widths = Widths(wiki: 34, scp: 22, tale: 20, feed: 24)
  /// The web app's lock: how many seconds it may be out of sight. Nil: it never asks. (The iPhone's own is not this.)
  public var webLockAfter: Int?

  public init() {}

  public enum Change: Hashable, Sendable {
    case theme(Theme)
    case textSize(Int)
    case speed(Double)
    case widths(Widths)
    /// 0, 60, 300, 3600, or nil for never.
    case webLockAfter(Int?)
  }
}

/// Something of the library that may not have been fetched yet.
public struct Entry: Identifiable, Hashable, Decodable, Sendable {
  public let key: String
  public let kind: Kind
  public let list: String?
  public let title: String
  public let author: String?
  public let grade: String?
  public let url: String
  public let words: Int?
  /// The story it became when it was fetched before.
  public let storyID: String?
  public let state: Standing?
  public let finishedAt: Moment?
  public let at: Moment?
  public let minutes: Int?
  public let blurb: String?
  public var id: String { key }

  enum CodingKeys: String, CodingKey {
    case key, kind, list, title, author, url, words, state, at, minutes, blurb
    case grade = "class"
    case storyID = "item_id"
    case finishedAt = "finished_at"
  }

  public init(
    key: String, kind: Kind, list: String? = nil, title: String, author: String? = nil,
    grade: String? = nil, url: String = "https://example.com/", words: Int? = nil,
    storyID: String? = nil, state: Standing? = nil, finishedAt: Moment? = nil, at: Moment? = nil,
    minutes: Int? = nil, blurb: String? = nil
  ) {
    self.key = key
    self.kind = kind
    self.list = list
    self.title = title
    self.author = author
    self.grade = grade
    self.url = url
    self.words = words
    self.storyID = storyID
    self.state = state
    self.finishedAt = finishedAt
    self.at = at
    self.minutes = minutes
    self.blurb = blurb
  }
}

/// The series a tale belongs to, and its next part.
public struct Series: Hashable, Decodable, Sendable {
  public let series: String?
  public let next: Entry?
  public init(series: String? = nil, next: Entry? = nil) {
    self.series = series
    self.next = next
  }
}

/// A picture of the server's.
public enum Picture: Hashable, Sendable {
  /// The cut paper of a card.
  case card(String)
  /// The same, wide, for the top of a page.
  case wide(String)
  /// One in a text, by its hash.
  case inText(String)
  /// The picture of an episode.
  case episode(Int)

  /// Below `/api/v1/`.
  public var path: String {
    switch self {
    case .card(let art): "art/\(Self.parts(art))/card.webp"
    case .wide(let art): "art/\(Self.parts(art))/wide.webp"
    case .inText(let hash): "pictures/\(Address.part(hash))"
    case .episode(let number): "art/episode/\(number)/card.webp"
    }
  }
  private static func parts(_ art: String) -> String {
    art.split(separator: "/").map { Address.part(String($0)) }.joined(separator: "/")
  }
}
