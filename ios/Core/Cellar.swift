import Foundation
import Wire

/// The files beside the shelf: texts, pictures, the names of the library. All of them can be fetched again.
actor Cellar {
  nonisolated let folder: URL
  private nonisolated var texts: URL { folder.appendingPathComponent("texts") }
  private nonisolated var pictures: URL { folder.appendingPathComponent("pictures") }
  private nonisolated var names: URL { folder.appendingPathComponent("titles.json") }

  init(_ folder: URL) { self.folder = folder }

  /// Makes the folders; says whose text is here.
  func open() -> Set<String> {
    for one in [texts, pictures] { Self.make(one) }
    let all = (try? FileManager.default.contentsOfDirectory(atPath: texts.path)) ?? []
    return Set(all.filter { $0.hasSuffix(".html") }.map { String($0.dropLast(5)) })
  }
  /// Kept out of the backup: it is as large as it is easy to have again.
  static func make(_ folder: URL) {
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    #if canImport(Darwin)
      var here = folder
      var about = URLResourceValues()
      about.isExcludedFromBackup = true
      try? here.setResourceValues(about)
    #endif
  }
  /// (An id is the server's word: it never names a place outside of the folder.)
  private nonisolated func file(_ id: String) -> URL {
    texts.appendingPathComponent(Self.safe(id) + ".html")
  }
  static func safe(_ name: String) -> String {
    String(
      name.unicodeScalars.map {
        $0.isASCII && ($0.properties.isAlphabetic || ("0"..."9").contains($0) || $0 == "-")
          ? Character($0) : "_"
      })
  }

  func keep(_ html: String, of id: String) throws {
    try Data(html.utf8).write(to: file(id), options: .atomic)
  }
  func text(of id: String) -> String? {
    (try? Data(contentsOf: file(id))).map { String(decoding: $0, as: UTF8.self) }
  }
  func drop(texts ids: [String]) {
    for id in ids { try? FileManager.default.removeItem(at: file(id)) }
  }

  nonisolated func place(of picture: Picture) -> URL {
    pictures.appendingPathComponent(Self.safe(picture.path))
  }
  nonisolated func has(_ picture: Picture) -> Bool {
    FileManager.default.fileExists(atPath: place(of: picture).path)
  }
  func keep(_ body: Data, as picture: Picture) throws {
    try body.write(to: place(of: picture), options: .atomic)
  }
  /// The pictures of cards that no story here has any more, and those no text has.
  func tidy(keeping wanted: [Picture]) {
    var names = Set(wanted.map { Self.safe($0.path) })
    for one in (try? FileManager.default.contentsOfDirectory(atPath: texts.path)) ?? [] {
      guard let html = try? String(contentsOf: texts.appendingPathComponent(one), encoding: .utf8)
      else { continue }
      names.formUnion(Self.pictures(in: html).map { Self.safe($0.path) })
    }
    for one in (try? FileManager.default.contentsOfDirectory(atPath: pictures.path)) ?? []
    where !names.contains(one) {
      try? FileManager.default.removeItem(at: pictures.appendingPathComponent(one))
    }
  }

  func keep(titles body: Data) throws { try body.write(to: names, options: .atomic) }
  func titles() -> Titles? { (try? Data(contentsOf: names)).flatMap { Titles($0) } }

  /// What stories take here.
  func size() -> Int64 { Self.size(of: texts) + Self.size(of: pictures) }
  static func size(of folder: URL) -> Int64 {
    let all = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
    return all.reduce(0) { sum, name in
      let about = try? FileManager.default.attributesOfItem(
        atPath: folder.appendingPathComponent(name).path)
      return sum + ((about?[.size] as? NSNumber)?.int64Value ?? 0)
    }
  }

  func clear() {
    for one in [texts, pictures, names] { try? FileManager.default.removeItem(at: one) }
    _ = open()
  }

  /// The pictures a text names.
  static func pictures(in html: String) -> [Picture] {
    var out: [Picture] = []
    var rest = html[...]
    while let at = rest.range(of: "/api/v1/pictures/") {
      rest = rest[at.upperBound...]
      let hash = String(rest.prefix { $0.isHexDigit })
      if !hash.isEmpty, !out.contains(.inText(hash)) { out.append(.inText(hash)) }
    }
    return out
  }
}

extension Picture {
  /// As `Block.Image.source` names one of a story; nil for one that is not the server's.
  public init?(source: String) {
    let begins = "/api/v1/pictures/"
    guard let at = source.range(of: begins) else { return nil }
    let hash = String(source[at.upperBound...].prefix { $0.isHexDigit })
    guard !hash.isEmpty else { return nil }
    self = .inText(hash)
  }
}

/// Small things this iPhone remembers of itself. They are about the iPhone, and no server knows them.
struct Memory: Codable, Sendable {
  var wants: [Int] = []
  var pinned: [Int] = []
  /// When new stories were last asked for.
  var dealtAt: Date?
  var titlesAt: Date?
  /// When pictures that nothing shows any more were last taken away.
  var tidiedAt: Date?
  var counts: Counts?
  /// How many lines a list of the server's had, to keep its room.
  var lengths: [String: Int] = [:]
  /// Whose it is, what is kept here. It outlives a sign-in that the keychain lost.
  var home: Home?
  struct Home: Codable, Equatable, Sendable {
    var address: String
    /// The same Supabase at another address is the same Cascade.
    var supabase: String?
  }

  init() {}
  // (each by itself: what one version did not write another does not stumble over)
  init(from decoder: any Decoder) throws {
    let all = try decoder.container(keyedBy: CodingKeys.self)
    wants = (try? all.decode([Int].self, forKey: .wants)) ?? []
    pinned = (try? all.decode([Int].self, forKey: .pinned)) ?? []
    dealtAt = try? all.decode(Date.self, forKey: .dealtAt)
    titlesAt = try? all.decode(Date.self, forKey: .titlesAt)
    tidiedAt = try? all.decode(Date.self, forKey: .tidiedAt)
    counts = try? all.decode(Counts.self, forKey: .counts)
    lengths = (try? all.decode([String: Int].self, forKey: .lengths)) ?? [:]
    home = try? all.decode(Home.self, forKey: .home)
  }

  static func kept(at file: URL) -> Memory {
    (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(Memory.self, from: $0) }
      ?? Memory()
  }
  func keep(at file: URL) { try? JSONEncoder().encode(self).write(to: file, options: .atomic) }
}
