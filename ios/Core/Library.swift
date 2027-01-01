import Foundation

/// Everything that is on the iPhone, as it is shown: what the server said, with what was done here and it has not said
/// back yet. A value, so a page that draws it never sees it change half way.
public struct Library: Sendable {
  /// What the server said, without what was done here.
  private var saidStories: [String: Story] = [:]
  private var saidListens: [Int: Listen] = [:]
  private var saidSettings = Settings()
  /// What was done here, in order.
  private(set) var notes: [Note] = []

  public private(set) var stories: [String: Story] = [:]
  public private(set) var episodes: [Int: Episode] = [:]
  public private(set) var listens: [Int: Listen] = [:]
  public private(set) var settings = Settings()
  /// The oldest first, those that were taken away too.
  public private(set) var sources: [Source] = []
  /// The stories whose text is here.
  public internal(set) var texts: Set<String> = []
  /// Everything there is has come at least once.
  public internal(set) var isFilled = false

  /// Who is where, so that no page goes through thousands of finished ones to find the twenty in Browse.
  private var standing: [Standing: Set<String>] = [:]
  private var kept: Set<String> = []

  public init() {}
  /// For a test, and for a page that is drawn by itself.
  public init(
    stories: [Story], episodes: [Episode] = [], listens: [Listen] = [], sources: [Source] = [],
    settings: Settings = Settings(), texts: Set<String> = []
  ) {
    take(
      stories: stories, listens: listens, episodes: episodes, sources: sources, settings: settings)
    self.texts = texts
    isFilled = true
  }

  // MARK: How it changes

  mutating func take(
    stories new: [Story] = [], listens heard: [Listen] = [], episodes more: [Episode] = [],
    sources from: [Source] = [], settings: Settings? = nil
  ) {
    for story in new { saidStories[story.id] = story }
    for listen in heard { saidListens[listen.number] = listen }
    if let settings { saidSettings = settings }
    show(Set(new.map(\.id)), Set(heard.map(\.number)), settings: settings != nil)
    for episode in more { episodes[episode.number] = episode }
    if !from.isEmpty {
      var all = Dictionary(sources.map { ($0.id, $0) }, uniquingKeysWith: { $1 })
      for source in from { all[source.id] = source }
      sources = all.values.sorted { ($0.createdAt, $0.id) < ($1.createdAt, $1.id) }
    }
  }

  /// Something was done here.
  mutating func did(_ note: Note) {
    notes.append(note)
    if let id = note.deed.story, let was = stories[id] { put(was.after(note)) }
    if let number = note.deed.episode {
      listens[number] = (listens[number] ?? Listen(number: number)).after(note)
    }
    if case .settings = note.deed { settings = settings.after(note) }
  }

  /// What of it still counts: the rest is in what the server says by now, or was not taken.
  mutating func keep(notes now: [Note]) {
    let (was, new) = (Set(notes), Set(now))
    guard was != new else { return }
    notes = now
    let others = was.symmetricDifference(new).map(\.deed)
    show(
      Set(others.compactMap(\.story)), Set(others.compactMap(\.episode)),
      settings: others.contains { $0.kind == "settings" })
  }

  private mutating func show(_ ids: Set<String>, _ numbers: Set<Int>, settings changes: Bool) {
    var about: [String: [Note]] = [:]
    var of: [Int: [Note]] = [:]
    for note in notes {
      if let id = note.deed.story, ids.contains(id) { about[id, default: []].append(note) }
      if let number = note.deed.episode, numbers.contains(number) {
        of[number, default: []].append(note)
      }
    }
    for id in ids {
      if let said = saidStories[id] {
        put((about[id] ?? []).reduce(said) { $0.after($1) })
      } else if let was = stories.removeValue(forKey: id) {
        standing[was.state]?.remove(id)
        kept.remove(id)
      }
    }
    for number in numbers {
      let done = of[number] ?? []
      if saidListens[number] == nil, done.isEmpty {
        listens[number] = nil
      } else {
        listens[number] = done.reduce(saidListens[number] ?? Listen(number: number)) {
          $0.after($1)
        }
      }
    }
    if changes { settings = notes.reduce(saidSettings) { $0.after($1) } }
  }

  private mutating func put(_ story: Story) {
    if let was = stories.updateValue(story, forKey: story.id), was.state != story.state {
      standing[was.state]?.remove(story.id)
    }
    standing[story.state, default: []].insert(story.id)
    if story.isSaved { kept.insert(story.id) } else { kept.remove(story.id) }
  }

  /// The same notes over a library that was fetched anew.
  func carried(into new: Library) -> Library {
    var new = new
    new.texts = texts
    new.keep(notes: notes)
    return new
  }

  // MARK: Browse

  public enum Filter: String, CaseIterable, Sendable { case all, wiki, scp, tale, feed }

  private func all(_ state: Standing) -> [Story] {
    (standing[state] ?? []).compactMap { stories[$0] }
  }

  /// The nearest to the top first. Under SCP is everything of it, its tales and its pieces about groups too.
  public func browse(_ filter: Filter = .all) -> [Story] {
    all(.table).filter { story in
      switch filter {
      case .all: true
      case .wiki: story.kind == .wiki
      case .scp: [.scp, .tale, .group].contains(story.kind)
      case .tale: story.kind == .tale || story.kind == .group
      case .feed: story.kind == .feed
      }
    }.sorted { ($0.dealt, $0.id) > ($1.dealt, $1.id) }
  }
  public var onTable: Int { standing[.table]?.count ?? 0 }

  /// What was begun, the latest first.
  public struct CarryOn: Sendable {
    public let episode: Episode?
    public let stories: [Story]
    public var isEmpty: Bool { episode == nil && stories.isEmpty }
  }
  public var carryOn: CarryOn {
    let last = listens.values.filter { !$0.heard && $0.second > 0 && episodes[$0.number] != nil }
      .max { ($0.at, $0.number) < ($1.at, $1.number) }
    let begun = all(.open).sorted { ($0.at, $0.id) > ($1.at, $1.id) }
    return CarryOn(episode: last.flatMap { episodes[$0.number] }, stories: Array(begun.prefix(12)))
  }

  // MARK: Saved

  /// What was saved, read or not, the latest first.
  public var saved: [Story] { kept.compactMap { stories[$0] }.sorted(by: Self.lately) }
  public var finished: [Story] { all(.finished).sorted(by: Self.lately) }
  public var savedCount: Int { kept.count }
  public var finishedCount: Int { standing[.finished]?.count ?? 0 }

  private static func lately(_ a: Story, _ b: Story) -> Bool {
    (a.finishedAt ?? a.at, a.id) > (b.finishedAt ?? b.at, b.id)
  }

  /// Everything whose text stays here.
  public var held: [Story] {
    Set([Standing.table, .open, .later].flatMap { standing[$0] ?? [] }).union(kept)
      .compactMap { stories[$0] }
  }
  /// What should be readable with no signal and is not here yet, the top of the table first.
  func wanting() -> [String] {
    held.filter { !texts.contains($0.id) }.sorted { ($0.dealt, $0.id) > ($1.dealt, $1.id) }.map(
      \.id)
  }
  /// Texts that nothing needs any more. A day's grace: Undo, or a second look, needs no signal.
  func unneeded(now: Date) -> [String] {
    let before = Moment(now.addingTimeInterval(-86_400))
    return texts.filter { id in stories[id].map { !$0.isHeld && $0.at < before } ?? true }
  }

  // MARK: Sources

  public var activeSources: [Source] { sources.filter { !$0.isRemoved } }
  public var hasSource: Bool { sources.contains { $0.isOn && !$0.isRemoved } }
  /// A feed that does not answer any more, where its stories are looked at.
  public func quietSource(_ filter: Filter) -> Source? {
    filter == .all || filter == .feed
      ? sources.first { $0.kind == .feed && $0.isOn && !$0.isRemoved && $0.trouble != nil } : nil
  }
  public func source(of story: Story) -> Source? {
    story.sourceID.flatMap { id in sources.first { $0.id == id } }
  }
}
