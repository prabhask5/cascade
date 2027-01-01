import Foundation
import Observation
import Wire

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// The episodes on this iPhone: having the server get one, bringing it here in pieces, and letting go of it. What was
/// asked for is remembered, so a download goes on after the app was closed, and one that was asked for with no signal
/// begins when there is some.
@MainActor @Observable
public final class Episodes {
  public private(set) var all: [Int: Download] = [:]
  /// False until the iPhone was asked what it holds.
  public private(set) var isKnown = false
  /// Kept here also after they are heard.
  public private(set) var pinned: Set<Int> = []

  public var here: Set<Int> { Set(all.values.filter { $0.step == .here }.map(\.number)) }
  /// What they take.
  public var bytes: Int64 { all.values.reduce(0) { $0 + $1.bytes } }

  static let noRoom = "This phone has no room for it."
  static let notGiven = "The show\u{2019}s site did not give it."

  private let crate: Crate
  private let carrier: any Carrier
  private let pace: Pace
  /// Nil while there is no server to ask, or no signal.
  @ObservationIgnored var server: () -> Server? = { nil }
  /// What is wanted or pinned changed: it is to be remembered.
  @ObservationIgnored var changed: () -> Void = {}
  /// One has all come.
  @ObservationIgnored var came: (Int) -> Void = { _ in }

  @ObservationIgnored private(set) var wants: Set<Int> = []
  @ObservationIgnored private var kept: [Int: Crate.Kept] = [:]
  @ObservationIgnored private var asking: [Int: Task<Void, Never>] = [:]
  /// Names of pieces on their way, and how much of each is here.
  @ObservationIgnored private var flying: [String: Int64] = [:]
  @ObservationIgnored private var misses: [Int: Int] = [:]
  @ObservationIgnored private var listening: Task<Void, Never>?

  /// Room for those that are just beginning.
  private var reserved: [Int: Int64] = [:]

  init(_ crate: Crate, _ carrier: any Carrier, _ pace: Pace) {
    self.crate = crate
    self.carrier = carrier
    self.pace = pace
  }
  isolated deinit {
    listening?.cancel()
    for task in asking.values { task.cancel() }
  }

  func open(wants: [Int], pinned: [Int]) async {
    guard !isKnown else { return }
    self.wants.formUnion(wants)
    self.pinned.formUnion(pinned)
    for one in await crate.open() {
      kept[one.number] = one
      if one.isWhole { self.wants.remove(one.number) } else { self.wants.insert(one.number) }
      show(one)
    }
    for number in self.wants where all[number] == nil { put(number, .wanted) }
    for name in await carrier.underway() { flying[name] = 0 }
    isKnown = true
    let words = carrier.words()
    listening = Task { [weak self] in
      for await word in words { await self?.hear(word) }
    }
  }

  // MARK: What the owner does

  public func get(_ number: Int) {
    guard all[number]?.step != .here else { return }
    wants.insert(number)
    misses[number] = nil
    changed()
    if all[number]?.step != .coming { put(number, .wanted) }
    ask(number)
  }
  /// Takes it off the iPhone, or calls it off.
  public func drop(_ number: Int) {
    wants.remove(number)
    pinned.remove(number)
    changed()
    asking.removeValue(forKey: number)?.cancel()
    let names = Set(flying.keys.filter { Piece($0)?.number == number })
    for name in names { flying[name] = nil }
    carrier.stop(names)
    kept[number] = nil
    all[number] = nil
    Task { [crate] in await crate.drop(number) }
  }
  public func pin(_ number: Int, _ on: Bool) {
    if on { pinned.insert(number) } else { pinned.remove(number) }
    changed()
  }

  /// The file of one that is here.
  public func file(_ number: Int) -> URL? {
    guard all[number]?.step == .here, let one = kept[number] else { return nil }
    return crate.file(number, one.type)
  }
  /// Where the player gets one that is not here, and with what: nil with no signal.
  public func address(_ number: Int) -> (url: URL, headers: [String: String])? {
    guard let connection = server()?.connection else { return nil }
    return (
      connection.address.url("episodes/\(number)/audio"),
      connection.token.map { ["Authorization": "Bearer \($0)"] } ?? [:]
    )
  }

  /// Lets go of what was heard more than a day ago, unless it was kept, or plays.
  func tidy(_ listens: [Int: Listen], playing: Int?, now: Date) {
    for number in here where number != playing && !pinned.contains(number) {
      guard let listen = listens[number], listen.heard, let heard = listen.heardAt?.date,
        // (one that was fetched to be heard again has its day from then on)
        case let at = max(heard, kept[number]?.at ?? .distantPast),
        now.timeIntervalSince(at) > 86_400
      else { continue }
      drop(number)
    }
  }

  // MARK: How it comes

  /// Takes up everything that was asked for and is not here: there is signal, or the app was opened.
  func carryOn() {
    guard isKnown, server() != nil else { return }
    for number in wants { ask(number) }
  }

  private func put(
    _ number: Int, _ step: Download.Step, part: Double = 0, size: Int64 = 0,
    _ message: String? = nil
  ) {
    let new = Download(number: number, step: step, part: part, size: size, message: message)
    if all[number] != new { all[number] = new }
  }
  private func show(_ one: Crate.Kept) {
    if one.isWhole { return put(one.number, .here, part: 1, size: one.size) }
    let more = flying.reduce(0) { Piece($1.key)?.number == one.number ? $0 + $1.value : $0 }
    let part = one.size > 0 ? min(1, Double(one.bytes + more) / Double(one.size)) : 0
    // (a piece that is asked for anew begins at nothing: the water does not run back for that)
    let was = all[one.number].map { $0.step == .coming ? $0.part : 0 } ?? 0
    put(one.number, .coming, part: max(part, was), size: one.size)
  }
  private func fail(_ number: Int, _ message: String) {
    wants.remove(number)
    changed()
    put(number, .failed, message)
  }
  private func isFlying(_ number: Int) -> Bool {
    flying.keys.contains { Piece($0)?.number == number }
  }

  private func ask(_ number: Int, after: Duration? = nil) {
    guard asking[number] == nil, !isFlying(number), server() != nil else { return }
    asking[number] = Task { [weak self] in
      if let after { try? await Task.sleep(for: after) }
      guard !Task.isCancelled else { return }
      let again = await self?.goOn(number) ?? nil
      guard !Task.isCancelled, let self else { return }
      self.asking[number] = nil
      if let again { self.ask(number, after: again) }
    }
  }

  /// Until its pieces are on their way, or it cannot be had; or how long to wait before all of this again.
  private func goOn(_ number: Int) async -> Duration? {
    var hasAsked = false
    while wants.contains(number), let server = server() {
      let sound: Sound
      do throws(Trouble) {
        let now = try await server.sound(number)
        if now.state == .none || now.state == .failed && !hasAsked {
          sound = try await server.getSound(number)
        } else {
          sound = now
        }
        hasAsked = true
      } catch {
        guard !Task.isCancelled, wants.contains(number) else { return nil }
        switch error {
        case .refused(let no) where !error.isPassing:
          fail(number, no.message.isEmpty ? Self.notGiven : no.message)
          return nil
        case .wait(let seconds, _): return .seconds(seconds)
        case .signedOut, .noSignal:
          put(number, .wanted)
          return nil  // (taken up again with the signal, or a new token)
        default:
          if kept[number] == nil { put(number, .wanted) }
          return missed(number)
        }
      }
      guard !Task.isCancelled, wants.contains(number) else { return nil }
      switch sound.state {
      case .ready: return await bring(number, sound)
      case .failed:
        fail(number, sound.message ?? Self.notGiven)
        return nil
      case .none, .fetching:
        let part = sound.size.map { $0 > 0 ? Double(sound.have) / Double($0) : 0 } ?? 0
        put(number, .server, part: part, size: sound.size ?? 0)
        try? await Task.sleep(for: pace.poll)
        if Task.isCancelled { return nil }
      }
    }
    return nil
  }
  private func missed(_ number: Int) -> Duration {
    misses[number, default: 0] += 1
    return pace.pause(after: misses[number] ?? 1)
  }

  private func bring(_ number: Int, _ sound: Sound) async -> Duration? {
    guard let size = sound.size, size > 0 else { return missed(number) }
    let begun: Crate.Kept
    do {
      // (the others that are on their way need their room, too)
      reserved[number] = size
      defer { reserved[number] = nil }
      let others =
        kept.values.reduce(Int64(0)) {
          $1.isWhole || $1.number == number ? $0 : $0 + $1.size - $1.bytes
        }
        // (begun at the same moment, and not written down yet)
        + reserved.reduce(Int64(0)) {
          $1.key == number || kept[$1.key] != nil ? $0 : $0 + $1.value
        }
      if kept[number]?.size != size, await !crate.fits(size + others) {
        fail(number, Self.noRoom)
        return nil
      }
      begun = try await crate.begin(number, size: size, type: sound.type ?? "audio/mpeg")
    } catch {
      fail(number, Self.noRoom)
      return nil
    }
    guard !Task.isCancelled, wants.contains(number) else { return nil }
    kept[number] = begun
    show(begun)
    if begun.isWhole {
      ended(number)
      return nil
    }
    guard let (url, headers) = address(number) else { return nil }
    // All at once: the system brings them while the app is closed, and does not have to wake it for each.
    for piece in begun.missing {
      let name = Piece(number: number, piece: piece, size: size).name
      guard flying[name] == nil else { continue }
      flying[name] = 0
      var request = URLRequest(url: url)
      for (key, value) in headers { request.setValue(value, forHTTPHeaderField: key) }
      let from = Int64(piece) * Crate.piece
      let to = from + Crate.Kept.length(piece, of: size) - 1
      request.setValue("bytes=\(from)-\(to)", forHTTPHeaderField: "Range")
      carrier.carry(request, as: name)
    }
    return nil
  }
  private func ended(_ number: Int) {
    wants.remove(number)
    misses[number] = nil
    changed()
    came(number)
  }

  /// What a piece is called on its way: of which episode, which one, and of a file of what size.
  struct Piece: Equatable {
    let number: Int
    let piece: Int
    let size: Int64
    var name: String { "\(number)/\(piece)/\(size)" }
    init(number: Int, piece: Int, size: Int64) {
      (self.number, self.piece, self.size) = (number, piece, size)
    }
    init?(_ name: String) {
      let parts = name.split(separator: "/").compactMap { Int64($0) }
      guard parts.count == 3 else { return nil }
      self.init(number: Int(parts[0]), piece: Int(parts[1]), size: parts[2])
    }
  }

  private func hear(_ word: Carried) async {
    switch word {
    case .rest(let done): done()
    case .moved(let name, let bytes):
      guard let piece = Piece(name), flying[name] != nil, let one = kept[piece.number] else {
        return
      }
      flying[name] = bytes
      show(one)
    case .lost(let name, let why):
      flying[name] = nil
      guard let piece = Piece(name), wants.contains(piece.number) else { return }
      if why == .notKept { return await full(piece.number) }
      if why == .noSignal { return }  // (there is a word when it is back)
      again(piece.number)
    case .came(let name, let status, let headers, let file):
      defer { try? FileManager.default.removeItem(at: file) }
      guard let piece = Piece(name), wants.contains(piece.number), let one = kept[piece.number],
        one.size == piece.size
      else {
        flying[name] = nil
        return
      }
      switch status {
      case 206 where Self.total(headers) ?? one.size == one.size: break
      case 200 where piece.piece == 0 && Crate.Kept.count(one.size) == 1: break
      case 401:
        flying[name] = nil
        return put(piece.number, .wanted)
      case 200, 206, 404, 409, 410, 416:
        // It is another file by now, or the server let go of it: from the beginning.
        flying[name] = nil
        await anew(piece.number)
        return
      default:
        flying[name] = nil
        again(piece.number)
        return
      }
      do {
        let new = try await crate.take(file, piece: piece.piece, of: one)
        flying[name] = nil
        // (called off meanwhile)
        guard wants.contains(piece.number), kept[piece.number] != nil else {
          await crate.drop(piece.number)
          return
        }
        kept[piece.number] = new
        misses[piece.number] = nil
        show(new)
        if new.isWhole {
          ended(piece.number)
        } else if !isFlying(piece.number) {
          ask(piece.number)  // (one before it was lost)
        }
      } catch is Crate.Wrong {
        flying[name] = nil
        again(piece.number)
      } catch {
        flying[name] = nil
        await full(piece.number)
      }
    }
  }
  /// When the last of its pieces has come or not: what is missing is asked for once more.
  private func again(_ number: Int) {
    guard !isFlying(number) else { return }
    ask(number, after: missed(number))
  }
  private func anew(_ number: Int) async {
    let names = Set(flying.keys.filter { Piece($0)?.number == number })
    for name in names { flying[name] = nil }
    carrier.stop(names)
    kept[number] = nil
    await crate.drop(number)
    guard wants.contains(number) else { return }
    let pause = missed(number)
    if misses[number] ?? 0 > 4 { return fail(number, Self.notGiven) }
    put(number, .wanted)
    ask(number, after: pause)
  }
  private func full(_ number: Int) async {
    let names = Set(flying.keys.filter { Piece($0)?.number == number })
    for name in names { flying[name] = nil }
    carrier.stop(names)
    kept[number] = nil
    await crate.drop(number)
    fail(number, Self.noRoom)
  }
  private static func total(_ headers: [String: String]) -> Int64? {
    headers["content-range"]?.split(separator: "/").last.flatMap { Int64($0) }
  }

  /// Signed out: nothing of it stays.
  func clear() async {
    for task in asking.values { task.cancel() }
    asking = [:]
    carrier.stop(Set(flying.keys))
    (flying, kept, all, wants, pinned, misses) = ([:], [:], [:], [], [], [:])
    await crate.clear()
  }
}

/// How often and how soon. Shorter in a test.
public struct Pace: Sendable {
  /// After the last thing that was done, before it is sent.
  public var send = Duration.milliseconds(400)
  public var poll = Duration.milliseconds(1200)
  public var first = Duration.seconds(1)
  public var longest = Duration.seconds(30)
  public var live = Live.Rules(lookWithout: .seconds(2))
  public init() {}
  func pause(after times: Int) -> Duration {
    min(first * (1 << min(max(times - 1, 0), 16)), longest)
  }
}
