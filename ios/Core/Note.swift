import Foundation
import Wire

/// What the owner does, of which the server is told later.
public enum Deed: Hashable, Sendable {
  /// Opened, so it is under Carry on.
  case open(String)
  case place(String, Double)
  case done(String)
  case keep(String, Bool)
  case remove(String)
  /// Back to what it was. `kept` nil: as it is now.
  case undo(String, Standing, kept: Bool?)
  /// As an older device says that it saved one.
  case later(String)
  /// `base`: the `at` of the place it went on from.
  case listen(Int, second: Double, duration: Double?, device: String?, base: Moment?)
  case heard(Int, Bool)
  case list(Int, Bool, order: Int?)
  case settings([Settings.Change])

  var story: String? {
    switch self {
    case .open(let id), .place(let id, _), .done(let id), .keep(let id, _), .remove(let id),
      .undo(let id, _, _), .later(let id):
      id
    default: nil
    }
  }
  var episode: Int? {
    switch self {
    case .listen(let number, _, _, _, _), .heard(let number, _), .list(let number, _, _): number
    default: nil
    }
  }
  var kind: String {
    switch self {
    case .open: "open"
    case .place: "place"
    case .done: "done"
    case .keep: "keep"
    case .remove: "remove"
    case .undo: "undo"
    case .later: "later"
    case .listen: "listen"
    case .heard: "heard"
    case .list: "list"
    case .settings: "settings"
    }
  }
}

public struct Note: Hashable, Identifiable, Sendable {
  public let id: String
  public let at: Moment
  public var deed: Deed

  /// (In small letters: Postgres answers an id in those, whatever it was given.)
  public init(id: String = UUID().uuidString.lowercased(), at: Moment, _ deed: Deed) {
    self.id = id
    self.at = at
    self.deed = deed
  }

  /// As `POST /notes` takes it.
  public var row: Row {
    var row: Row = ["id": .text(id), "at": .text(at.raw), "kind": .text(deed.kind)]
    if let story = deed.story { row["item"] = .text(story) }
    if let episode = deed.episode { row["number"] = .int(Int64(episode)) }
    switch deed {
    case .open, .done, .remove, .later: break
    case .place(_, let place): row["place"] = .double(place)
    case .keep(_, let kept): row["kept"] = .bool(kept)
    case .undo(_, let state, let kept):
      row["state"] = .text(state.rawValue)
      if let kept { row["kept"] = .bool(kept) }
    case .listen(_, let second, let duration, let device, let base):
      row["second"] = .double(second)
      if let duration, duration > 0 { row["duration"] = .double(duration) }
      if let device { row["device"] = .text(device) }
      if let base { row["base"] = .text(base.raw) }
    case .heard(_, let heard): row["heard"] = .bool(heard)
    case .list(_, let on, let order):
      row["on"] = .bool(on)
      if let order { row["order"] = .int(Int64(order)) }
    case .settings(let changes):
      row["changes"] = .object(changes.reduce(into: [:]) { $0.merge($1.row) { $1 } })
    }
    return row
  }

  public init?(row: Row) {
    guard let id = row["id"]?.text, let at = row["at"]?.text, let kind = row["kind"]?.text else {
      return nil
    }
    let story = row["item"]?.text ?? ""
    let number = row["number"]?.int.map(Int.init) ?? 0
    let deed: Deed
    switch kind {
    case "open": deed = .open(story)
    case "done": deed = .done(story)
    case "remove": deed = .remove(story)
    case "later": deed = .later(story)
    case "place":
      guard let place = row["place"]?.number else { return nil }
      deed = .place(story, place)
    case "keep":
      guard let kept = row["kept"]?.bool else { return nil }
      deed = .keep(story, kept)
    case "undo":
      guard let state = row["state"]?.text.flatMap(Standing.init) else { return nil }
      deed = .undo(story, state, kept: row["kept"]?.bool)
    case "listen":
      guard let second = row["second"]?.number else { return nil }
      deed = .listen(
        number, second: second, duration: row["duration"]?.number, device: row["device"]?.text,
        base: row["base"]?.text.map { Moment($0) })
    case "heard":
      guard let heard = row["heard"]?.bool else { return nil }
      deed = .heard(number, heard)
    case "list":
      guard let on = row["on"]?.bool else { return nil }
      deed = .list(number, on, order: row["order"]?.int.map(Int.init))
    case "settings":
      guard let changes = row["changes"]?.object else { return nil }
      deed = .settings(Settings.Change.all(in: changes))
    default: return nil
    }
    self.init(id: id, at: Moment(at), deed)
  }

  /// What the shelf keeps. Its touches change no field: what a note does is worked out from what the server says now
  /// (`Rules`), also when that changed after the note was made. The note itself is a row of a table of its own, which
  /// stays for exactly as long as it is not in what the server says.
  var change: Change {
    var touches = [Change.Touch(Table.notes, id, row)]
    if let story = deed.story { touches.append(.init(Table.stories, story, [:])) }
    if let episode = deed.episode { touches.append(.init(Table.listens, String(episode), [:])) }
    if case .settings = deed { touches.append(.init(Table.settings, Table.mine, [:])) }
    return Change(
      id: id, kind: deed.kind, body: .object(row), touches: touches, at: at.date ?? .distantPast)
  }

  /// The notes that have to be sent of these, and for each the ids of those it stands for. Where one is in a text or an
  /// episode is said many times, and the last of them says it all; but not where it went back, for then the furthest
  /// would be lost.
  static func squeezed(_ notes: [Note]) -> [(note: Note, stands: [String])] {
    var out: [(note: Note, stands: [String])] = []
    var last: [String: Int] = [:]
    for note in notes {
      switch note.deed {
      case .place(let story, let place):
        let key = "s" + story
        if let at = last[key], case .place(_, let was) = out[at].note.deed {
          out[at] = (
            was <= place ? note : Note(id: note.id, at: note.at, .place(story, was)),
            out[at].stands + [note.id]
          )
          continue
        }
        last[key] = out.count
      case .listen(let number, let second, let duration, let device, _):
        let key = "e\(number)"
        if let at = last[key],
          case .listen(_, let was, let long, device, let base) = out[at].note.deed,
          was <= second
        {
          let deed = Deed.listen(
            number, second: second, duration: duration ?? long, device: device, base: base)
          out[at] = (Note(id: note.id, at: note.at, deed), out[at].stands + [note.id])
          continue
        }
        last[key] = out.count
      default:
        if let number = note.deed.episode { last["e\(number)"] = nil }
      }
      out.append((note, [note.id]))
    }
    return out
  }
}

/// The names of the shelf's tables.
enum Table {
  static let stories = "items"
  static let sources = "sources"
  static let episodes = "episodes"
  static let listens = "listens"
  static let settings = "settings"
  static let notes = "notes"
  /// The one row of the settings.
  static let mine = "mine"
}
