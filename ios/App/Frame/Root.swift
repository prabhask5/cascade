import Core
import Standards
import SwiftUI
import Wire

/// Everything in its order: the pages, what grows over them, what comes from below, what was done, what arrives.
struct Root: View {
  let desk: Desk
  let album: Album
  let models: Models
  /// The film plays over it.
  @State var opening: Bool
  @State private var top: CGFloat = 59
  @Environment(\.scenePhase) private var phase
  @Environment(\.colorScheme) private var system

  @MainActor final class Models {
    let browse = BrowseModel()
    let listen = ListenModel()
    let saved = SavedModel()
    let search = SearchModel()
  }

  private var look: ColorScheme? {
    switch desk.library.settings.theme {
    case .system: nil
    case .day: .light
    case .night: .dark
    }
  }

  var body: some View {
    @Bindable var desk = desk
    ZStack {
      if let owner = Updates.shared.closed {
        ClosedPage(owner: owner)
      } else if case .newer(let waiting) = desk.keeping {
        NewerFile(desk: desk, waiting: waiting)
      } else if desk.before == .connect {
        ConnectScreen(desk: desk, isAgain: desk.store.account != nil).transition(.opacity)
      } else {
        // (VoiceOver reads what is on top alone)
        pages.accessibilityHidden(
          desk.lock.isLocked || desk.before == .filling || desk.question != nil
            || desk.proof != nil || desk.sheet != nil)
        if desk.before == .filling {
          FirstTime(desk: desk) { desk.before = nil }.zIndex(2)
        }
      }
      if !desk.lock.isLocked { DoneMessage(messages: desk.done, over: over).zIndex(3) }
      // (a page over the whole screen has its own)
      if !desk.changing { FromBelow(desk: desk).zIndex(desk.isForgotten ? 6.4 : 4) }
      if let wave = desk.wave {
        DayNightWave(
          toNight: wave == .night || (wave == .system && desk.systemIsDark ?? false),
          falls: desk.waveFalls
        ) { desk.waved() }
        .zIndex(5)
      }
      if desk.lock.isLocked {
        LockPage(
          lock: desk.lock,
          opened: { withAnimation(Move.house(560)) { desk.lock.opened() } },
          waits: opening,
          forgotten: {
            withAnimation(Move.house(450)) { desk.isForgotten = true }
          }
        )
        .zIndex(6)
        if desk.isForgotten {
          ConnectScreen(desk: desk, isAgain: true).transition(.opacity).zIndex(6.2)
        }
      }
      // (what it says is the owner's: it waits until the lock is open)
      if !desk.lock.isLocked { IslandView(island: desk.island, top: top).zIndex(7) }
      if opening {
        OpeningView(
          land: { desk.land }, waits: desk.store.stage == .opening,
          isLocked: { desk.lock.isLocked },
          tells: { desk.raise($0 == .bar ? .bar : .up) }
        ) { opening = false }
        .zIndex(8)
      }
    }
    .onGeometryChange(for: CGFloat.self) {
      $0.safeAreaInsets.top
    } action: {
      top = $0
    }
    .onAppear {
      desk.album = album
      if opening {
        desk.curtain = .down
        if desk.store.stage != .opening { desk.waitsUnderTheFilm() }
      }
    }
    .onChange(of: opening && desk.store.stage != .opening) { _, isReady in
      if isReady { desk.waitsUnderTheFilm() }
    }
    .environment(\.pictures, album)
    .environment(\.isSpokenOver, desk.island.word != nil)
    // (a message takes the place of the clock, as the island's own do)
    .statusBarHidden(desk.island.word != nil && top >= 55 && !desk.lock.isLocked)
    .animation(Move.house(300), value: desk.island.word == nil)
    .preferredColorScheme(look)
    .onChange(of: system, initial: true) { if look == nil { desk.systemIsDark = system == .dark } }
    // (what stands outside the app, in widgets and in Spotlight, goes at once when it is locked)
    .onChange(of: desk.lock.isOn) {
      desk.tellWidgets()
      desk.player.tellsAgain()
    }
    .onChange(of: desk.lock.isLocked) { _, locked in if locked { Veil.shutsAll(desk) } }
    .onChange(of: phase, initial: true) { _, now in moved(now) }
    .fullScreenCover(item: $desk.choosing) { what in
      switch what {
      case .offerFace: OfferFace(desk: desk) { desk.sheet = nil }
      case .askPasscode:
        ChoosePasscode(desk: desk, changes: false) { done in
          desk.sheet = nil
          if done {
            desk.lock.switchOff()
            desk.say("The lock is off.")
          }
        }
      default:
        ChoosePasscode(desk: desk, changes: true) { done in
          let isNew = desk.sheet == .choosePasscode
          desk.sheet = done && isNew && desk.lock.hasFace ? .offerFace : nil
          if done, isNew, !desk.lock.hasFace {
            desk.say("The lock is on.", "It asks for your passcode.")
          }
          if done, !isNew { desk.say("The passcode is changed.") }
        }
      }
    }
    .fullScreenCover(isPresented: $desk.changing) {
      ChangeWebPasscode(desk: desk) { desk.changing = false }.environment(\.pictures, album)
    }
    .task {
      // (once the first page is there)
      try? await Task.sleep(for: .milliseconds(600))
      SeaPress.make {}
      await Sounds.shared.prepare()
    }
  }

  // MARK: The pages

  private var pages: some View {
    @Bindable var desk = desk
    return ZStack {
      ZStack {
        NavigationStack(path: $desk.path) {
          tabs.toolbarVisibility(.hidden, for: .navigationBar)
            .navigationDestination(for: Desk.Setting.self) { SettingsRoute(desk: desk, page: $0) }
        }
        .tint(Tone.ink).accessibilityHidden(desk.isSearching)
        if desk.isSearching {
          SearchScreen(desk: desk, model: models.search)
            .modifier(Circled(layer: desk.searching)).ignoresSafeArea(.keyboard)
            .allowsHitTesting(desk.searching.isOpen)
            .onAppear { desk.searching.appeared() }
        }
      }
      .spot(desk.places.inner)
      .modifier(Under(layers: desk.pages.map(\.layer), to: 0.94))
      ForEach(desk.pages) { page in
        if let story = page.story {
          StoryScreen(desk: desk, page: page, id: story.id)
            .onAppear { page.layer.appeared() }
            .id(story.id)
            .modifier(Grown(layer: page.layer, place: page.place, size: size))
            .allowsHitTesting(page.layer.isOpen)
            .accessibilityHidden(!page.layer.isOpen)
            .environment(\.isSeen, page.layer.isOpen && !desk.playerIsOpen)
            .zIndex(Double(page.order)).transition(.identity)
        }
      }
      ForEach(desk.flights.all) { flight in
        FlightView(flight: flight, desk: desk, waterTop: waterTop) { desk.comesDown(flight) }
          .transition(.identity)
      }
      .zIndex(100)
    }
    .spot(desk.places.outer)
    .modifier(Under(layers: [desk.playing], to: 0.95))
    .overlay {
      if desk.player.episode != nil {
        PlayerScreen(desk: desk, small: smallPlayer)
          .environment(\.isSeen, desk.playing.isOut)
          .modifier(Unfolded(layer: desk.playing, box: smallPlayer, size: size))
          .allowsHitTesting(desk.playing.isOpen)
          .accessibilityHidden(!desk.playing.isOpen)
          .onAppear { desk.playing.appeared() }
          .onDisappear { desk.playing.disappeared() }
      }
    }
    .overlay {
      if let held = desk.held { HeldMenu(desk: desk, held: held).id(held.id) }
    }
  }
  @State private var size = CGSize(width: 402, height: 874)
  private static var whole: CGSize? {
    let scene = UIApplication.shared.connectedScenes.first { $0 is UIWindowScene } as? UIWindowScene
    return scene?.effectiveGeometry.coordinateSpace.bounds.size
  }
  private var waterTop: CGFloat { size.height - 85 }
  /// The small player, where it stands now. Where there is none the large one comes from below the screen.
  private var smallPlayer: CGRect {
    let isSmall = desk.bar.isSmall
    let side = Measure.glass + (isSmall ? 68 : 0)
    let high: CGFloat = isSmall ? 58 : 62
    let low = hasMini ? Measure.glass + (isSmall ? 0 : 74) : -high - 20
    return CGRect(x: side, y: size.height - low - high, width: size.width - 2 * side, height: high)
  }
  private var hasMini: Bool {
    desk.player.episode != nil && (desk.tab == .listen || desk.player.isPlaying)
  }

  private var tabs: some View {
    GeometryReader { room in
      let wide = room.size.width
      ZStack {
        page(.browse, wide) { BrowseScreen(desk: desk, model: models.browse) }
        page(.listen, wide) { ListenScreen(desk: desk, model: models.listen) }
        page(.saved, wide) { SavedScreen(desk: desk, model: models.saved) }
        FootBar(desk: desk, hasMini: hasMini)
          .environment(\.isSeen, desk.story == nil && !desk.playerIsOpen && !desk.searching.isOpen)
      }
    }
    .background(Tone.ground.ignoresSafeArea())
    .ignoresSafeArea(.keyboard)
    // (not what is left between the safe areas: what grows and flies covers the whole screen)
    .onGeometryChange(for: CGSize.self) {
      $0.size
    } action: { _ in
      guard let whole = Self.whole else { return }
      size = whole
      desk.size = whole
    }
  }
  /// Side by side, and each keeps its place while the app lives.
  private func page(_ tab: Desk.Tab, _ wide: CGFloat, @ViewBuilder _ content: () -> some View)
    -> some View
  {
    let away = CGFloat(tab.rawValue - desk.tab.rawValue)
    let covered =
      desk.story != nil && desk.page.isOpen || desk.playerIsOpen || desk.searching.isOpen
    return content()
      .environment(\.isSeen, away == 0 && !covered && desk.path.isEmpty)
      .clipShape(Column())
      .offset(x: away * wide).opacity(away == 0 ? 1 : 0.45)
      .allowsHitTesting(away == 0).accessibilityHidden(away != 0)
  }

  /// Where what was done is said: above the bar, above the small player, or low where there is no bar.
  private var over: CGFloat {
    if desk.playerIsOpen { return 122 }
    if desk.story != nil { return 97 }
    if !desk.path.isEmpty { return 40 }
    return hasMini && !desk.bar.isSmall ? 169 : 97
  }

  // MARK: In front, and away

  private func moved(_ now: ScenePhase) {
    switch now {
    case .active:
      Veil.shared.covers(false)
      desk.lock.comesBack()
      desk.store.sight(true)
      Task {
        // (only where the keychain had no answer before: who is changing the address stays where they are)
        if await desk.store.rereadAccount(), !desk.lock.isLocked { desk.connected() }
      }
      Task {
        await Updates.shared.check()
        desk.sayIfNewer()
      }
    case .inactive:
      // (Face ID takes the front, too: then nothing is covered)
      Veil.shared.covers(desk.lock.isOn && desk.lock.face == .no || desk.showsSecret)
    case .background:
      desk.lock.goesAway()
      desk.player.keepPlace()
      desk.store.sight(false)
      desk.tellWidgets()
    @unknown default: break
    }
  }
}

/// The search comes out of its key as a circle.
private struct Circled: ViewModifier {
  let layer: Layer
  func body(content: Content) -> some View { content.modifier(Drawn(q: layer.q)) }
  private struct Drawn: ViewModifier, Animatable {
    var q: CGFloat
    @Environment(\.accessibilityReduceMotion) private var still
    var animatableData: CGFloat {
      get { q }
      set { q = newValue }
    }
    func body(content: Content) -> some View {
      content.mask {
        GeometryReader { room in
          let high = room.size.height + room.safeAreaInsets.top + room.safeAreaInsets.bottom
          let side = 2 * 950 * (still ? 1 : max(0, q))
          Circle().frame(width: side, height: side)
            .position(x: room.size.width - 53, y: high - 53)
        }
        .ignoresSafeArea()
      }
      .opacity(still ? q : 1)
    }
  }
}

/// Two sheets of paper rise over the page; at the top the colours change under them.
private struct DayNightWave: View {
  let toNight: Bool
  let falls: Bool
  let ends: @MainActor () -> Void
  @State private var up = false
  @State private var turn = 0
  var body: some View {
    GeometryReader { room in
      let high = room.size.height + 300
      ZStack(alignment: .top) {
        ForEach(0..<2, id: \.self) { at in
          ZStack(alignment: .top) {
            WaveShape(length: 260, height: 26, moved: CGFloat(at) * 120)
              .fill(
                toNight
                  ? [Color(hex: 0x35355A), Color(hex: 0x17172A)][at]
                  : [Color(hex: 0xDADCE6), Color(hex: 0xF3F4F8)][at]
              )
              .shadow(color: .black.opacity(0.25), radius: 12, y: -6)
          }
          .frame(height: high)
          .offset(y: up ? -130 + CGFloat(at) * 50 : room.size.height + 60 + CGFloat(at) * 50)
        }
      }
    }
    .ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true)
    .onAppear { goes(up: true) }
    // (pressed again on the way it turns round where it is)
    .onChange(of: falls) { goes(up: !falls) }
    .transition(.opacity.animation(.easeOut(duration: 0.36)))
  }
  private func goes(up: Bool) {
    turn += 1
    let mine = turn
    withAnimation(.timingCurve(0.45, 0, 0.35, 1, duration: 0.56)) {
      self.up = up
    } completion: {
      if mine == turn { ends() }
    }
  }
}

/// It is not shared with whoever has this iPhone any more.
/// As wide as its page and as high as anything: what hangs over at a side is not seen in the next page.
private nonisolated struct Column: Shape {
  func path(in box: CGRect) -> Path { Path(box.insetBy(dx: 0, dy: -400)) }
}

/// What the app switcher shows while the lock is on: in a window of its own, over every sheet.
@MainActor final class Veil {
  static let shared = Veil()
  private var window: UIWindow?
  func covers(_ on: Bool) {
    guard on else {
      window?.isHidden = true
      window = nil
      return
    }
    guard window == nil,
      let scene = UIApplication.shared.connectedScenes.first(where: { $0 is UIWindowScene })
        as? UIWindowScene
    else { return }
    let new = UIWindow(windowScene: scene)
    new.windowLevel = .alert + 1
    new.rootViewController = UIHostingController(rootView: Cover())
    new.isHidden = false
    window = new
  }
  /// It locks: no key of a keyboard reaches a page any more, and nothing lies over the lock.
  static func shutsAll(_ desk: Desk) {
    desk.choosing = nil
    desk.changing = false
    desk.question = nil
    desk.sheet = nil
    desk.held = nil
    if !desk.proofRuns { desk.proof?.done(false) }
    for scene in UIApplication.shared.connectedScenes {
      for window in (scene as? UIWindowScene)?.windows ?? [] where window.windowLevel == .normal {
        window.endEditing(true)
        window.rootViewController?.dismiss(animated: false)
      }
    }
  }
}

/// What is on the phone was written by a newer version: this one leaves it as it is.
private struct NewerFile: View {
  let desk: Desk
  let waiting: Int
  @State private var goes = false
  var body: some View {
    EmptyPage(
      .calm, "This Cascade is too old",
      "A newer one was on this phone, and this one can’t read what it kept. Get the newest one and everything is as it was. Or go on without: your stories come from your server again."
        + (waiting > 0
          ? " \(Words.plural(waiting, "change")) that your server doesn’t have yet would stay aside."
          : ""),
      "Go on without", waits: goes
    ) {
      goes = true
      Task {
        await desk.store.goOnWithout()
        goes = false
      }
    }
    .padding(Measure.margin).frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Tone.ground.ignoresSafeArea())
  }
}
private struct ClosedPage: View {
  let owner: String
  var body: some View {
    EmptyPage(.calm, "Not shared any more", "\(owner) no longer shares this app.")
      .padding(Measure.margin).frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Tone.ground.ignoresSafeArea())
  }
}
