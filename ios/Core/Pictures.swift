import Foundation
import Wire

/// The server's pictures, kept here: of everything in Browse, begun or saved, and of every text.
public actor Pictures {
  private let cellar: Cellar
  private let pace: Pace
  private var connection: Connection?
  private var coming: [Picture: Task<URL?, Never>] = [:]

  init(_ cellar: Cellar, _ pace: Pace) {
    self.cellar = cellar
    self.pace = pace
  }
  func use(_ connection: Connection?) { self.connection = connection }

  /// Its file, where it is here: at once, for the first frame.
  public nonisolated func here(_ picture: Picture) -> URL? {
    cellar.has(picture) ? cellar.place(of: picture) : nil
  }
  /// Its file, fetched where it is not here: asked for up to seven times, each time a little later.
  public func file(_ picture: Picture) async -> URL? { await get(picture, tries: 7) }

  private func get(_ picture: Picture, tries: Int) async -> URL? {
    if let here = here(picture) { return here }
    if let task = coming[picture] { return await task.value }
    let task = Task { [cellar, pace] () -> URL? in
      for time in 1...max(tries, 1) {
        guard let connection = self.connection else { return nil }
        do throws(Trouble) {
          guard let got = try await connection.read(picture.path, [:], etag: nil), !got.body.isEmpty
          else { return nil }
          guard (try? await cellar.keep(got.body, as: picture)) != nil else { return nil }
          return cellar.place(of: picture)
        } catch {
          guard error.isPassing, time < tries else { return nil }
          try? await Task.sleep(for: pace.pause(after: time))
        }
      }
      return nil
    }
    coming[picture] = task
    let file = await task.value
    coming[picture] = nil
    return file
  }

  /// Brings all of these, four at a time; stops at the first that says that nothing is to be had now.
  func bring(_ all: [Picture]) async {
    var line = all.filter { !cellar.has($0) }.makeIterator()
    await withTaskGroup(of: Void.self) { group in
      for _ in 0..<4 {
        guard let next = line.next() else { break }
        group.addTask { _ = await self.get(next, tries: 1) }
      }
      while await group.next() != nil {
        guard !Task.isCancelled, let next = line.next() else { continue }
        group.addTask { _ = await self.get(next, tries: 1) }
      }
    }
  }
}
