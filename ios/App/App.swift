import AVFoundation
import BackgroundTasks
import Core
import CoreSpotlight
import Network
import Standards
import SwiftUI
import UIKit
import WidgetKit
import Wire

@main
struct Main: App {
  @UIApplicationDelegateAdaptor private var delegate: Delegate
  @Environment(\.scenePhase) private var phase

  var body: some Scene {
    WindowGroup { Start() }
      .onChange(of: phase) { if phase == .background { Delegate.askForRefresh() } }
      .backgroundTask(.appRefresh(Delegate.refresh)) { await Live.shared.refreshUnseen() }
  }
}

/// The app itself, or in a test and a preview the step it was opened with.
struct Start: View {
  #if STEPS
    @State private var step = Standards.demo
  #endif
  var body: some View {
    #if STEPS
      if let step { Demo(step: step) { self.step = $0 } } else { LiveApp() }
    #else
      LiveApp()
    #endif
  }
}

private struct LiveApp: View {
  @State private var live = Live.shared
  var body: some View {
    Root(desk: live.desk, album: live.album, models: live.models, opening: live.takeOpening())
      .onOpenURL { live.open($0) }
      .onContinueUserActivity(CSSearchableItemActionType) { found in
        guard let id = found.userInfo?[CSSearchableItemActivityIdentifier] as? String,
          let url = URL(string: "cascade://story")?.appending(path: id)
        else { return }
        live.open(url)
      }
      .task { await live.start() }
  }
}

/// The one of everything there is in the app, made at its start: also when iOS starts it unseen.
@MainActor final class Live {
  static let shared = Live()
  let store: Store
  let desk: Desk
  let album: Album
  let models = Root.Models()
  let carrier: BackgroundCarrier
  private let path = NWPathMonitor()
  private var hasOpened = false
  private var starting: Task<Void, Never>?

  private init() {
    let folder = URL.applicationSupportDirectory.appending(path: "cascade")
    carrier = BackgroundCarrier(name: "episodes", folder: folder.appending(path: "coming"))
    let defaults = UserDefaults.standard
    defaults.register(defaults: ["sound": true, "haptics": true])
    Sounds.shared.isOn = defaults.bool(forKey: "sound")
    Haptics.shared.isOn = defaults.bool(forKey: "haptics")
    _ = Face.ready
    // (a name, and something behind it that no other device has)
    let own = defaults.string(forKey: "device") ?? String(UUID().uuidString.prefix(4)).lowercased()
    defaults.set(own, forKey: "device")
    let device = "\(UIDevice.current.name) #\(own)"
    store = Store(
      .init(
        folder: folder, vault: Standards.shared, transport: Wire.Network(), carrier: carrier,
        device: device))
    let player = Player()
    player.device = device
    album = Album(store.pictures)
    desk = Desk(
      store: store,
      lock: Lock(in: Standards.shared, isOutOfReach: { Keychain.isOutOfReach("lock") }),
      player: player)
    Self.join(desk, album)
    desk.tellWidgets = { [weak self] in self?.tellWidgets() }
  }

  /// The player asks the store for what it plays, and tells it how far it is.
  static func join(_ desk: Desk, _ album: Album) {
    let (store, player) = (desk.store, desk.player)
    store.leaves = { [weak player] in player?.close() }
    player.hooks = .init(
      file: { store.episodes.file($0) },
      away: { number in
        store.episodes.address(number).map { url, headers in
          AVURLAsset(url: url, options: ["AVURLAssetHTTPHeaderFieldsKey": headers])
        }
      },
      hasSignal: { store.hasSignal },
      listen: { store.library.listens[$0] },
      keeps: { store.keepPlace($0, second: $1, duration: $2, base: $3) ?? $3 },
      isPrivate: { [weak desk] in desk?.lock.isOn ?? false },
      heard: { number in
        store.heard(number)
        desk.say("Heard to the end.", "It goes from this phone a day later.")
        if let next = store.library.next(after: number) { player.load(next) }
      },
      fetch: { store.episodes.get($0) },
      picture: { await album.image(.episode($0), side: 430) },
      says: { [weak desk] in
        if let desk, !desk.playerIsOpen { desk.say($0) }
      },
      told: { [weak player] in
        store.playing = player?.episode?.number
        desk.tellWidgets()
      })
  }

  /// The film plays on every cold start, and never on coming back.
  func takeOpening() -> Bool {
    defer { hasOpened = true }
    return !hasOpened && UIApplication.shared.applicationState != .background
  }

  func start() async {
    if let starting { return await starting.value }
    let work = Task {
      path.pathUpdateHandler = { path in
        let has = path.status == .satisfied
        Task { @MainActor in
          Live.shared.store.signal(has)
          Live.shared.desk.signal()
        }
      }
      path.start(queue: .global(qos: .utility))
      await store.open()
      desk.player.setSpeed(store.library.settings.speed)
      switch store.stage {
      case .unconnected: desk.before = .connect
      case .filling: desk.before = .filling
      case .opening, .ready: break
      }
      // (what was heard last stands in the player, and is not played)
      if let episode = store.library.carryOn.episode { desk.player.load(episode) }
      Outside.tidy()
      Outside.join()
      listen()
      tellWidgets()
      desk.signal()
      if let wish = waitingLink { open(wish) }
      waitingLink = nil
    }
    starting = work
    await work.value
  }
  private func listen() {
    Task {
      for await news in store.news() {
        desk.tell(news)
        desk.signal()
      }
    }
    // (how many wait while there is no signal, and which speed another device chose)
    watch()
  }
  private func watch() {
    withObservationTracking {
      _ = (
        store.waiting, store.reach.state, store.library.settings.speed, store.isSignedOut,
        store.episodes.all,
        // (another device's place in what stands in the player)
        desk.player.episode.flatMap { store.library.listens[$0.number]?.at }
      )
    } onChange: {
      Task { @MainActor in
        let live = Live.shared
        live.desk.signal()
        live.desk.player.hears(live.store.episodes.all)
        live.desk.player.looksAgain()
        live.desk.player.setSpeed(live.store.library.settings.speed)
        Outside.tell(
          live.store.episodes, live.store.library, isLocked: live.desk.lock.isOn)
        live.watch()
      }
    }
  }

  // MARK: From outside

  private var waitingLink: URL?
  /// A widget, a control or Siri: `cascade://story/ID`, `episode/NUMBER`, `play`, `here`, `browse`, `ride`.
  func open(_ url: URL) {
    guard url.scheme == "cascade" else { return }
    guard store.stage != .opening else {
      waitingLink = url
      return
    }
    desk.clear()
    let what = url.pathComponents.dropFirst().first
    switch url.host() {
    case "story": if let what { desk.open(what) }
    case "episode":
      if let episode = what.flatMap(Int.init).flatMap({ store.library.episodes[$0] }) {
        desk.openPlayer(episode)
      }
    case "play": goOn()
    case "here": desk.show(.here)
    case "ride":
      desk.show(.here)
      desk.ride()
    case "connect": desk.before = .connect
    default: desk.go(.browse)
    }
  }
  /// What was begun last goes on, or stops if it plays. The store may have to be read first.
  func goOn() {
    if desk.player.wantsToPlay { return desk.player.pause() }
    if desk.player.episode == nil, let episode = store.library.carryOn.episode {
      desk.player.load(episode)
    }
    desk.player.play()
  }
  /// While the app is closed: what is new, its texts and pictures.
  func refreshUnseen() async {
    Delegate.askForRefresh()
    await start()
    await store.refreshUnseen()
    tellWidgets()
  }

  /// What the widgets show is written where they can read it.
  func tellWidgets() {
    Outside.write(store, desk.player, isLocked: desk.lock.isOn, album)
    Outside.index(store.library, isLocked: desk.lock.isOn, album)
  }
}

final class Delegate: NSObject, UIApplicationDelegate {
  static var refresh: String { (Bundle.main.bundleIdentifier ?? "cascade") + ".refresh" }

  func application(
    _ app: UIApplication,
    didFinishLaunchingWithOptions _: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    _ = Face.ready
    // (a widget, a control or Siri may start the app with no page at all)
    Outside.join()
    Exports.clear()
    return true
  }
  func application(
    _ app: UIApplication, handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) {
    nonisolated(unsafe) let done = completionHandler
    Live.shared.carrier.wakes { Task { @MainActor in done() } }
    Task { await Live.shared.start() }
  }
  /// Some time after four hours; iOS chooses when.
  static func askForRefresh() {
    let wish = BGAppRefreshTaskRequest(identifier: refresh)
    wish.earliestBeginDate = Date().addingTimeInterval(4 * 3600)
    // (the Simulator has none of it, and says so)
    Task { try? await BGTaskScheduler.shared.submitTaskRequest(wish) }
  }
}
