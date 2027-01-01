import Foundation

// What a note does, on the iPhone: `packages/local/src/rules.ts`, line for line, which Postgres has too
// (`cr_apply_note`). `Tests/Core/RulesTests.swift` runs it over what those made of the same notes.

extension Story {
  /// As it is after a note about it.
  public func after(_ note: Note) -> Story {
    var new = self
    switch note.deed {
    case .place(_, let to): new.place = max(place, min(1, max(0, to)))
    case .undo(_, let state, let kept):
      guard at <= note.at else { return self }
      new.state = state
      new.kept = kept ?? self.kept
      new.at = note.at
      new.finishedAt = state == .finished ? finishedAt ?? note.at : nil
    case .done:
      guard state != .finished else { return self }
      new.state = .finished
      new.place = 1
      new.at = note.at
      new.finishedAt = note.at
    case .keep(_, let kept):
      // Out of Browse, and here until it is taken out, also when it is finished. That it is read says nothing about
      // whether it is saved; anything else later than this does.
      guard state == .finished || at <= note.at else { return self }
      new.kept = kept
      guard state != .finished else { return new }
      let to: Standing = kept ? .later : state == .later ? (place > 0 ? .open : .table) : state
      guard to != state else { return new }
      new.state = to
      new.at = note.at
      new.finishedAt = nil
    case .open, .later, .remove:
      guard state != .finished, at <= note.at else { return self }
      new.at = note.at
      new.finishedAt = nil
      switch note.deed {
      case .open:
        guard state == .table else { return self }
        new.state = .open
      case .later:
        new.state = .later
        new.kept = true
      default:
        new.state = .removed
        new.kept = false
      }
    case .listen, .heard, .list, .settings: break
    }
    return new
  }
}

extension Listen {
  public func after(_ note: Note) -> Listen {
    var new = self
    switch note.deed {
    case .listen(_, let second, let duration, let device, let base):
      // It goes on from what is here: by the same device, or by one that had seen this.
      let follows = at <= note.at && (self.device == device || at == base ?? .never)
      // Two devices, and neither knew of the other: the furthest stays.
      guard follows || second > self.second else { return self }
      new.second = second
      new.furthest = max(furthest, second)
      new.duration = duration ?? self.duration
      new.device = device
      new.at = max(at, note.at)
    case .heard(_, let heard):
      new.heard = heard
      new.heardAt = heard ? note.at : nil
      if !heard { (new.second, new.furthest) = (0, 0) }
      new.at = max(at, note.at)
    case .list(_, let on, let order):
      new.onList = on
      new.listOrder = order ?? listOrder
    default: break
    }
    return new
  }
}

extension Settings {
  public func after(_ note: Note) -> Settings {
    guard case .settings(let changes) = note.deed else { return self }
    return changes.reduce(self) { $0.with($1) }
  }

  public func with(_ change: Change) -> Settings {
    var new = self
    switch change {
    case .theme(let it): new.theme = it
    case .textSize(let it): new.textSize = it
    case .speed(let it): new.speed = it
    case .widths(let it): new.widths = it
    case .webLockAfter(let it): new.webLockAfter = it
    }
    return new
  }
}
