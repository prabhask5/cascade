import Foundation
import Wire

// From what the server says to what the app shows. Nil for a row that this version does not understand: it stays on the
// shelf, and is not shown.

extension Story {
  init?(row: Row) {
    guard let id = row["id"]?.text, let kind = row["kind"]?.text.flatMap(Kind.init),
      let title = row["title"]?.text, let state = row["state"]?.text.flatMap(Standing.init)
    else { return nil }
    self.init(
      id: id, sourceID: row["source_id"]?.text, kind: kind, title: title,
      label: row["label"]?.text ?? "", author: row["author"]?.text, grade: row["class"]?.text,
      blurb: row["blurb"]?.text ?? "", minutes: row["minutes"]?.int.map(Int.init) ?? 1,
      url: row["url"]?.text ?? "", credit: row["credit"]?.text ?? "", art: row["art"]?.text ?? "",
      publishedAt: row["published_at"]?.text.map { Moment($0) }, state: state,
      kept: row["kept"]?.bool ?? false, place: row["place"]?.number ?? 0,
      dealt: row["dealt"]?.number ?? 0, at: row["at"]?.text.map { Moment($0) } ?? .never,
      finishedAt: row["finished_at"]?.text.map { Moment($0) })
  }
}

extension Source {
  init?(row: Row) {
    guard let id = row["id"]?.text, let kind = row["kind"]?.text.flatMap(Kind.init) else {
      return nil
    }
    self.init(
      id: id, kind: kind, title: row["title"]?.text ?? "", subtitle: row["subtitle"]?.text,
      address: row["address"]?.text, isOn: row["enabled"]?.bool ?? true,
      isRemoved: row["removed"]?.bool ?? false,
      checkedAt: row["last_checked_at"]?.text.map { Moment($0) }, trouble: row["last_error"]?.text,
      createdAt: row["created_at"]?.text.map { Moment($0) } ?? .never)
  }
}

extension Episode {
  init?(row: Row) {
    guard let number = row["number"]?.int else { return nil }
    self.init(
      number: Int(number), title: row["title"]?.text ?? "", aired: row["aired"]?.text,
      summary: row["summary"]?.text ?? "",
      acts: (row["acts"]?.list ?? []).compactMap { act in
        act["title"]?.text.map { Act(title: $0, minutes: act["minutes"]?.number ?? 0) }
      }, minutes: row["minutes"]?.int.map(Int.init), url: row["url"]?.text ?? "")
  }
}

extension Listen {
  init?(row: Row) {
    guard let number = row["number"]?.int else { return nil }
    self.init(
      number: Int(number), second: row["second"]?.number ?? 0,
      furthest: row["furthest"]?.number ?? 0, duration: row["duration"]?.number,
      heard: row["heard"]?.bool ?? false, heardAt: row["heard_at"]?.text.map { Moment($0) },
      onList: row["on_list"]?.bool ?? false, listOrder: row["list_order"]?.int.map(Int.init),
      at: row["at"]?.text.map { Moment($0) } ?? .never, device: row["device"]?.text)
  }
}

extension Widths {
  init?(_ json: JSON?) {
    guard let wiki = json?["wiki"]?.int, let scp = json?["scp"]?.int, let tale = json?["tale"]?.int,
      let feed = json?["feed"]?.int
    else { return nil }
    self.init(wiki: Int(wiki), scp: Int(scp), tale: Int(tale), feed: Int(feed))
  }
  var json: JSON {
    [
      "wiki": .int(Int64(wiki)), "scp": .int(Int64(scp)), "tale": .int(Int64(tale)),
      "feed": .int(Int64(feed)),
    ]
  }
}

extension Settings {
  init(row: Row) { self = Change.all(in: row).reduce(Settings()) { $0.with($1) } }
}

extension Settings.Change {
  var row: Row {
    switch self {
    case .theme(let it): ["theme": .text(it.rawValue)]
    case .textSize(let it): ["text_size": .int(Int64(it))]
    case .speed(let it): ["speed": .double(it)]
    case .widths(let it): ["widths": it.json]
    case .webLockAfter(let it): ["lock_after_s": it.map { .int(Int64($0)) } ?? .null]
    }
  }
  static func all(in row: Row) -> [Settings.Change] {
    var all: [Settings.Change] = []
    if let it = row["theme"]?.text.flatMap(Settings.Theme.init) { all.append(.theme(it)) }
    if let it = row["text_size"]?.int { all.append(.textSize(Int(it))) }
    if let it = row["speed"]?.number { all.append(.speed(it)) }
    if let it = Widths(row["widths"]) { all.append(.widths(it)) }
    if let it = row["lock_after_s"] { all.append(.webLockAfter(it.int.map(Int.init))) }
    return all
  }
}

/// One answer of `GET /sync`, read: for the shelf as it came, and for the screen.
struct Page: Sendable {
  let seq: Int64
  let more: Bool
  let total: Int?
  var rows: [String: [String: Row]] = [:]
  var stories: [Story] = []
  var sources: [Source] = []
  var episodes: [Episode] = []
  var listens: [Listen] = []
  var settings: Settings?

  init?(_ body: Data) {
    guard let json = JSON(parsing: body), let seq = json["seq"]?.int,
      let more = json["more"]?.bool
    else { return nil }
    self.seq = seq
    self.more = more
    total = json["total"]?.int.map(Int.init)
    for (table, key) in [
      (Table.stories, "id"), (Table.sources, "id"), (Table.episodes, "number"),
      (Table.listens, "number"),
    ] {
      guard let list = json[table]?.list, !list.isEmpty else { continue }
      var all: [String: Row] = [:]
      for case .object(let row) in list {
        guard let id = row[key]?.text ?? row[key]?.int.map(String.init) else { continue }
        all[id] = row
        switch table {
        case Table.stories: if let it = Story(row: row) { stories.append(it) }
        case Table.sources: if let it = Source(row: row) { sources.append(it) }
        case Table.episodes: if let it = Episode(row: row) { episodes.append(it) }
        default: if let it = Listen(row: row) { listens.append(it) }
        }
      }
      rows[table] = all
    }
    if let row = json[Table.settings]?.object {
      rows[Table.settings] = [Table.mine: row]
      settings = Settings(row: row)
    }
  }
  var count: Int { stories.count + episodes.count }
}
