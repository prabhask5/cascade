import Foundation
import Wire

/// The names of the whole SCP library, for searching with no signal.
public struct Titles: Sendable {
  public struct One: Sendable {
    public let key: String
    public let title: String
    public let author: String?
    public let grade: String?
    let folded: Folded
  }
  public let version: String
  public let all: [One]

  public init?(_ body: Data) {
    guard let json = JSON(parsing: body), let version = json["version"]?.text,
      let rows = json["titles"]?.list
    else { return nil }
    self.version = version
    all = rows.compactMap { row in
      guard let row = row.list, row.count >= 2, let key = row[0].text, let title = row[1].text
      else {
        return nil
      }
      let author = row.count > 2 ? row[2].text : nil
      return One(
        key: key, title: title, author: author, grade: row.count > 3 ? row[3].text : nil,
        folded: Folded(title + "\n" + (author ?? "")))
    }
  }
}

/// A row of the search.
public struct Found: Identifiable, Sendable {
  public enum What: Sendable {
    case story(Story)
    /// Of the library, and not fetched yet.
    case entry(Entry)
    case episode(Episode)
    /// Only its name is here, and there is no signal.
    case name
  }
  /// The one thing to do with it.
  public enum Act: Equatable, Sendable {
    case save, get, putBack
    /// Nothing, and why: "Saved", "Read", "Heard", "Coming".
    case says(String)
    case none
  }
  public let id: String
  public let title: String
  public let says: String
  public let kind: Kind?
  public let what: What
  public let act: Act
  public let isHere: Bool
  public let isRead: Bool
}

public enum Which: String, CaseIterable, Sendable { case all, unread, here, read }

/// Everything of the iPhone, and of the server's library what it found.
public struct Finder: Sendable {
  public var library: Library
  public var titles: Titles?
  public var downloads: [Int: Download]
  public var hasSignal: Bool
  /// What the server found, and for which words.
  public var entries: [Entry]
  public var asked: String
  public init(
    library: Library, titles: Titles? = nil, downloads: [Int: Download] = [:],
    hasSignal: Bool = true, entries: [Entry] = [], asked: String = ""
  ) {
    self.library = library
    self.titles = titles
    self.downloads = downloads
    self.hasSignal = hasSignal
    self.entries = entries
    self.asked = asked
  }

  public static let least = 2

  /// What the owner has touched first, then the library, then the archive. Not on the main thread.
  public func find(
    _ text: String, _ which: Which = .all, now: Date = Date(), in calendar: Calendar = .current
  )
    -> [Found]
  {
    let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
    let words = Folded(text)
    guard text.count >= Self.least else { return [] }
    var out: [Found] = []
    var seen: Set<String> = []
    func add(_ one: Found) { if seen.insert(one.id).inserted { out.append(one) } }
    func day(_ at: Moment?) -> String {
      at?.date.map { " " + Words.shortDay($0, now: now, in: calendar) } ?? ""
    }
    func from(_ story: Story) -> Found {
      let isRead = story.isFinished
      let isRemoved = story.state == .removed
      return Found(
        id: story.id, title: story.title,
        says: story.label + ", "
          + (isRead
            ? "read" + day(story.finishedAt)
            : isRemoved ? "removed" + day(story.at) : "\(story.minutes) min"),
        kind: story.kind, what: .story(story),
        act: isRemoved ? .putBack : isRead ? .says("Read") : story.isSaved ? .says("Saved") : .save,
        isHere: library.texts.contains(story.id), isRead: isRead)
    }
    for story in library.stories.values.filter({
      Folded($0.title).contains(words) || $0.author.map { Folded($0).contains(words) } == true
    }).sorted(by: { ($0.at, $0.dealt, $0.id) > ($1.at, $1.dealt, $1.id) }) {
      add(from(story))
    }
    // (what was found for the first letters stands until the next answer)
    if asked == text || !asked.isEmpty && text.hasPrefix(asked) {
      for entry in entries {
        if let mine = entry.storyID.flatMap({ library.stories[$0] }) {
          add(from(mine))
          continue
        }
        let isRead = entry.state == .finished
        let isRemoved = entry.state == .removed
        var says = [Self.name(entry.kind)]
        if let author = entry.author, entry.kind != .scp { says[0] += " by \(author)" }
        if let grade = entry.grade { says.append(grade) }
        if isRead {
          says.append("read" + day(entry.finishedAt))
        } else if isRemoved {
          says.append("removed" + day(entry.at))
        } else if let minutes = entry.minutes {
          says.append("\(minutes) min")
        }
        let isBack = isRemoved && entry.storyID != nil
        add(
          Found(
            id: entry.storyID ?? entry.key, title: entry.title,
            says: says.joined(separator: ", "), kind: entry.kind, what: .entry(entry),
            act: isBack ? .putBack : isRead ? .says("Read") : .get, isHere: false, isRead: isRead))
      }
    }
    if !hasSignal {
      let titlesHere = Set(out.map(\.title))
      for one in titles?.all ?? []
      where one.folded.contains(words) && !titlesHere.contains(one.title) {
        if out.count > 80 { break }
        let about = ["SCP", one.grade, one.author.map { "by \($0)" }].compactMap(\.self)
        add(
          Found(
            id: one.key, title: one.title,
            says: about.joined(separator: ", ") + ", not on this phone", kind: .scp, what: .name,
            act: .none, isHere: false, isRead: false))
      }
    }
    for episode in library.episodes.values.sorted(by: { $0.number > $1.number }) {
      guard
        Folded(episode.title).contains(words) || String(episode.number) == text
          || text.count > 3 && Folded(episode.summary).contains(words)
      else { continue }
      let step = downloads[episode.number]?.step
      let isHeard = library.listens[episode.number]?.heard ?? false
      let isComing = [.wanted, .server, .coming].contains(step)
      add(
        Found(
          id: "e\(episode.number)", title: episode.title,
          says: "This American Life \(episode.number)"
            + (isHeard ? ", heard" : episode.minutes.map { ", \($0) min" } ?? ""),
          kind: nil, what: .episode(episode),
          act: isHeard ? .says("Heard") : step == .here ? .none : isComing ? .says("Coming") : .get,
          isHere: step == .here, isRead: isHeard))
    }
    return Array(
      out.lazy.filter {
        switch which {
        case .all: true
        case .unread: !$0.isRead
        case .here: $0.isHere
        case .read: $0.isRead
        }
      }.prefix(120))
  }

  /// What a thing of the library is called.
  public static func name(_ kind: Kind) -> String {
    switch kind {
    case .scp: "SCP page"
    case .tale: "SCP tale"
    case .group: "SCP group piece"
    case .wiki: "Wikipedia"
    case .feed: "Feed"
    }
  }
}
