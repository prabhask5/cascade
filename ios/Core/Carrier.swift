import Foundation
import Synchronization
import Wire

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Brings pieces of files, also while the app is closed. Each has a name that says what it is a piece of, so that one
/// that comes after the app was started again still finds its place.
public protocol Carrier: Sendable {
  func carry(_ request: URLRequest, as name: String)
  func stop(_ names: Set<String>)
  /// What is on its way, also since before the app was started.
  func underway() async -> Set<String>
  /// One listener.
  func words() -> AsyncStream<Carried>
}
public enum Carried: Sendable {
  /// So many bytes of it are here.
  case moved(String, Int64)
  /// The file is the listener's: it takes it away.
  case came(String, status: Int, headers: [String: String], file: URL)
  case lost(String, Trouble)
  /// Everything before it was told: then the system may put the app to sleep.
  case rest(@Sendable () -> Void)
}

/// Over the app's own transport, for as long as it is open.
public final class PlainCarrier: Carrier {
  private let transport: any Transport
  private let folder: URL
  private let state = Mutex<
    (tap: AsyncStream<Carried>.Continuation?, tasks: [String: Task<Void, Never>])
  >(
    (nil, [:]))

  public init(_ transport: any Transport, folder: URL = FileManager.default.temporaryDirectory) {
    self.transport = transport
    self.folder = folder
  }
  public func words() -> AsyncStream<Carried> {
    let (stream, tap) = AsyncStream<Carried>.makeStream()
    state.withLock { $0.tap = tap }
    return stream
  }
  public func underway() async -> Set<String> { state.withLock { Set($0.tasks.keys) } }
  public func stop(_ names: Set<String>) {
    for name in names { state.withLock { $0.tasks.removeValue(forKey: name) }?.cancel() }
  }
  public func carry(_ request: URLRequest, as name: String) {
    let (transport, file) = (transport, folder.appendingPathComponent("piece-\(UUID().uuidString)"))
    state.withLock { state in
      guard state.tasks[name] == nil else { return }
      state.tasks[name] = Task {
        let word: Carried
        do {
          let reply = try await transport.answer(request)
          try reply.body.write(to: file)
          word = .came(name, status: reply.status, headers: reply.headers, file: file)
        } catch let error as CocoaError where error.code == .fileWriteOutOfSpace {
          word = .lost(name, .notKept)
        } catch {
          word = .lost(name, .notAnswering)
        }
        let tap = self.state.withLock { $0.tasks.removeValue(forKey: name) == nil ? nil : $0.tap }
        if let tap { tap.yield(word) } else { try? FileManager.default.removeItem(at: file) }
      }
    }
  }
}

#if os(iOS)
  /// The system's own, which goes on while the app is closed and wakes it when all has come.
  ///
  /// The app delegate hands over `handleEventsForBackgroundURLSession`'s handler with `wakes(_:)`. There is one of these
  /// in the app, and it is made at every start: what came meanwhile is told then.
  public final class BackgroundCarrier: NSObject, Carrier, URLSessionDownloadDelegate {
    private struct State {
      var tap: AsyncStream<Carried>.Continuation?
      var early: [Carried] = []
      var done: (@Sendable () -> Void)?
      var session: URLSession?
    }
    private let state = Mutex(State())
    private let name: String
    private let folder: URL

    /// `folder`: where a piece lies until it was taken.
    public init(name: String, folder: URL) {
      self.name = name
      self.folder = folder
      super.init()
      // (pieces nobody took before the app ended: they are asked for again)
      try? FileManager.default.removeItem(at: folder)
      try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
      _ = session
    }
    private var session: URLSession {
      state.withLock { state in
        if let there = state.session { return there }
        let how = URLSessionConfiguration.background(withIdentifier: name)
        how.sessionSendsLaunchEvents = true
        how.isDiscretionary = false
        how.allowsCellularAccess = true
        how.httpMaximumConnectionsPerHost = 2
        how.httpCookieStorage = nil
        how.urlCredentialStorage = nil
        let new = URLSession(configuration: how, delegate: self, delegateQueue: nil)
        state.session = new
        return new
      }
    }
    private func say(_ word: Carried) {
      state.withLock { if let tap = $0.tap { tap.yield(word) } else { $0.early.append(word) } }
    }

    public func words() -> AsyncStream<Carried> {
      let (stream, tap) = AsyncStream<Carried>.makeStream()
      state.withLock {
        $0.tap = tap
        for word in $0.early { tap.yield(word) }
        $0.early = []
      }
      return stream
    }
    public func carry(_ request: URLRequest, as name: String) {
      let task = session.downloadTask(with: request)
      task.taskDescription = name
      task.resume()
    }
    public func stop(_ names: Set<String>) {
      session.getAllTasks { all in
        for task in all where names.contains(task.taskDescription ?? "") { task.cancel() }
      }
    }
    public func underway() async -> Set<String> {
      Set(await session.allTasks.compactMap(\.taskDescription))
    }
    public func wakes(_ done: @escaping @Sendable () -> Void) { state.withLock { $0.done = done } }

    public func urlSession(
      _ session: URLSession, downloadTask: URLSessionDownloadTask,
      didFinishDownloadingTo location: URL
    ) {
      guard let name = downloadTask.taskDescription else { return }
      // (the system takes the file away as soon as this comes back)
      let file = folder.appendingPathComponent(UUID().uuidString)
      do {
        try FileManager.default.moveItem(at: location, to: file)
      } catch {
        return say(.lost(name, .notKept))
      }
      let http = downloadTask.response as? HTTPURLResponse
      var headers: [String: String] = [:]
      for (key, value) in http?.allHeaderFields ?? [:] {
        headers["\(key)".lowercased()] = "\(value)"
      }
      say(.came(name, status: http?.statusCode ?? 0, headers: headers, file: file))
    }
    public func urlSession(
      _ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData: Int64,
      totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64
    ) {
      if let name = downloadTask.taskDescription { say(.moved(name, totalBytesWritten)) }
    }
    public func urlSession(
      _ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?
    ) {
      guard let error, let name = task.taskDescription else { return }
      let code = (error as? URLError)?.code
      // (called off here, nobody waits for it any more; called off by the system, it is asked for again)
      let isFull = code == .cannotCreateFile || code == .cannotWriteToFile
      say(
        .lost(name, isFull ? .notKept : code == .notConnectedToInternet ? .noSignal : .notAnswering)
      )
    }
    /// No redirect: the token goes to the owner's address and nowhere else.
    public func urlSession(
      _ session: URLSession, task: URLSessionTask,
      willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
      completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) { completionHandler(nil) }
    public func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
      let done = state.withLock { state in
        defer { state.done = nil }
        return state.done
      }
      if let done { say(.rest { DispatchQueue.main.async(execute: done) }) }
    }
  }
#endif
