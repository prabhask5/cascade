import Foundation

/// Episodes as files: pieces of four megabytes, which may come in any order, put where they belong in the one file.
actor Crate {
  struct Kept: Codable, Equatable, Sendable {
    let number: Int
    let size: Int64
    var type: String
    var have: Set<Int>
    /// When it was asked for.
    var at: Date?

    /// How many pieces a file of this size is.
    static func count(_ size: Int64) -> Int { Int((size + Crate.piece - 1) / Crate.piece) }
    static func length(_ piece: Int, of size: Int64) -> Int64 {
      min(Crate.piece, size - Int64(piece) * Crate.piece)
    }
    var isWhole: Bool { have.count >= Self.count(size) }
    var missing: [Int] { (0..<Self.count(size)).filter { !have.contains($0) } }
    var bytes: Int64 { have.reduce(0) { $0 + Self.length($1, of: size) } }
  }
  enum Wrong: Error { case cutShort }

  static let piece: Int64 = 4_194_304
  nonisolated let folder: URL
  private let room: @Sendable () -> Int64

  private let now: @Sendable () -> Date

  init(
    _ folder: URL, room: @escaping @Sendable () -> Int64,
    now: @escaping @Sendable () -> Date = { Date() }
  ) {
    self.folder = folder
    self.room = room
    self.now = now
  }

  /// (AVFoundation knows a file by the end of its name.)
  nonisolated func file(_ number: Int, _ type: String) -> URL {
    let end = type.contains("mp4") || type.contains("m4a") || type.contains("aac") ? "m4a" : "mp3"
    return folder.appendingPathComponent("\(number).\(end)")
  }
  private func about(_ number: Int) -> URL { folder.appendingPathComponent("\(number).json") }

  func open() -> [Kept] {
    Cellar.make(folder)
    let all = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
    return all.filter { $0.hasSuffix(".json") }.compactMap { name in
      guard let data = try? Data(contentsOf: folder.appendingPathComponent(name)),
        let kept = try? JSONDecoder().decode(Kept.self, from: data),
        // (what it says counts only where the file is there)
        FileManager.default.fileExists(atPath: file(kept.number, kept.type).path)
      else { return nil }
      return kept
    }
  }
  /// Whether this much more fits, with something left over for everything else on the iPhone.
  func fits(_ bytes: Int64) -> Bool { room() - bytes > 100_000_000 }

  func begin(_ number: Int, size: Int64, type: String) throws -> Kept {
    if let data = try? Data(contentsOf: about(number)),
      let kept = try? JSONDecoder().decode(Kept.self, from: data), kept.size == size,
      FileManager.default.fileExists(atPath: file(number, kept.type).path)
    {
      return kept
    }
    drop(number)
    try Data().write(to: file(number, type))
    let new = Kept(number: number, size: size, type: type, have: [], at: now())
    try write(new)
    return new
  }
  private func write(_ kept: Kept) throws {
    try JSONEncoder().encode(kept).write(to: about(kept.number), options: .atomic)
  }

  /// Puts a piece where it belongs. It counts once it is written, never before.
  func take(_ from: URL, piece: Int, of kept: Kept) throws -> Kept {
    let body = try Data(contentsOf: from, options: .mappedIfSafe)
    guard Int64(body.count) == Kept.length(piece, of: kept.size) else { throw Wrong.cutShort }
    let to = try FileHandle(forWritingTo: file(kept.number, kept.type))
    defer { try? to.close() }
    try to.seek(toOffset: UInt64(Int64(piece) * Self.piece))
    try to.write(contentsOf: body)
    try to.synchronize()
    var new = kept
    new.have.insert(piece)
    try write(new)
    return new
  }

  func drop(_ number: Int) {
    for end in ["json", "mp3", "m4a"] {
      try? FileManager.default.removeItem(at: folder.appendingPathComponent("\(number).\(end)"))
    }
  }
  func clear() {
    try? FileManager.default.removeItem(at: folder)
    Cellar.make(folder)
  }

  static func freeRoom(at folder: URL) -> Int64 {
    #if canImport(Darwin)
      let asked = try? folder.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]
      )
      if let free = asked?.volumeAvailableCapacityForImportantUsage { return free }
    #endif
    let about = try? FileManager.default.attributesOfFileSystem(forPath: folder.path)
    return (about?[.systemFreeSize] as? NSNumber)?.int64Value ?? .max
  }
}
