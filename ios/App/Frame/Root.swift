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
        pages.accessibilityHidden(desk.lock.isLocked)
        if desk.before == .filling {
          FirstTime(desk: desk) { desk.before = nil }.zIndex(2)
        }
      }
      if !desk.lock.isLocked { DoneMessage(messages: desk.done, over: over).zIndex(3) }
      // (a page over the whole screen has its own)
      if !desk.changing { FromBelow(desk: desk).zIndex(desk.isForgotten ? 6.4 : 4) }
      if let wave = desk.wave {
        DayNightWave(toNight: wave == .night || (wave == .system && desk.systemIsDark ?? false)) {
          desk.waved()
        }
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
          land: desk.lock.isLocked
            ? nil : desk.landing.map { CGPoint(x: $0.frame.minX + 110, y: $0.frame.midY + 8) },
          waits: desk.store.stage == .opening
        ) { opening = false }
        .zIndex(8)
      }
    }
    .onGeometryChange(for: CGFloat.self) {
      $0.safeAreaInsets.top
    } action: {
      top = $0
    }
    .environment(\.pictures, album)
    .environment(\.isSpokenOver, desk.island.word != nil)
    // (a message takes the place of the clock, as the island's own do)
    .statusBarHidden(desk.island.word != nil && top >= 55 && !desk.lock.isLocked)
    .animation(Move.house(300), value: desk.island.word == nil)
    .preferredColorScheme(look)
    .onChange(of: system, initial: true) { if look == nil { desk.systemIsDark = system == .dark } }
    // (what stands outside the app, in widgets and in Spotlight, goes at once when it is locked)
    .onChange(of: desk.lock.isOn) { desk.tellWidgets() }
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
        .tint(Tone.ink)
        if desk.isSearching {
          SearchScreen(desk: desk, model: models.search)
            .modifier(Circled(q: desk.searching.q)).ignoresSafeArea(.keyboard)
        }
      }
      .modifier(Under(layer: desk.page, to: 0.94))
      if let story = desk.story {
        StoryScreen(desk: desk, id: story.id).id(story.id)
          .modifier(Grown(q: desk.page.q, from: story.from, radius: 20))
      }
      if let card = desk.folding.card {
        FoldView(
          picture: album.now(.card(card.story.art), side: 200), colour: card.story.kind.colour,
          from: card.from, backwards: card.isBack, waterTop: waterTop
        ) { desk.folding.ended(card.id) }
        .id(card.id)
      }
    }
    .modifier(Under(layer: desk.playing, to: 0.95))
    .overlay {
      if desk.player.episode != nil {
        PlayerScreen(desk: desk)
          .environment(\.isSeen, desk.playing.q > 0.001 || desk.playing.isOpen)
          .modifier(Grown(q: desk.playing.q, from: smallPlayer, radius: 31))
          .opacity(desk.playing.q > 0.001 || desk.playing.isOpen ? 1 : 0)
          .allowsHitTesting(desk.playing.isOpen)
          .accessibilityHidden(!desk.playing.isOpen)
      }
    }
    .overlay {
      if let held = desk.held { HeldMenu(desk: desk, held: held).id(held.id) }
    }
  }
  @State private var size = CGSize(width: 402, height: 874)
  private var waterTop: CGFloat { size.height - 85 }
  private var smallPlayer: CGRect {
    CGRect(
      x: Measure.glass, y: size.height - 95 - 62, width: size.width - 2 * Measure.glass, height: 62)
  }

  private var tabs: some View {
    GeometryReader { room in
      let wide = room.size.width
      ZStack {
        page(.browse, wide) { BrowseScreen(desk: desk, model: models.browse) }
        page(.listen, wide) { ListenScreen(desk: desk, model: models.listen) }
        page(.saved, wide) { SavedScreen(desk: desk, model: models.saved) }
        FootBar(desk: desk)
      }
    }
    .background(Tone.ground.ignoresSafeArea())
    .ignoresSafeArea(.keyboard)
    .onGeometryChange(for: CGSize.self) {
      CGSize(
        width: $0.size.width,
        height: $0.size.height + $0.safeAreaInsets.top + $0.safeAreaInsets.bottom)
    } action: {
      size = $0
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
    let mini = desk.player.episode != nil && (desk.tab == .listen || desk.player.isPlaying)
    return mini && !desk.bar.isSmall ? 169 : 97
  }

  // MARK: In front, and away

  private func moved(_ now: ScenePhase) {
    switch now {
    case .active:
      Veil.shared.covers(false)
      desk.lock.comesBack()
      desk.store.sight(true)
      Task {
        await Updates.shared.check()
        desk.sayIfNewer()
      }
    case .inactive:
      // (Face ID takes the front, too: then nothing is covered)
      Veil.shared.covers(desk.lock.isOn && desk.lock.face == .no)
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
private struct Circled: ViewModifier, Animatable {
  var q: CGFloat
  var animatableData: CGFloat {
    get { q }
    set { q = newValue }
  }
  func body(content: Content) -> some View {
    content.mask {
      GeometryReader { room in
        let high = room.size.height + room.safeAreaInsets.top + room.safeAreaInsets.bottom
        let side = 2 * 950 * max(0, q)
        Circle().frame(width: side, height: side)
          .position(x: room.size.width - 53, y: high - 53)
      }
      .ignoresSafeArea()
    }
  }
}

/// Two sheets of paper rise over the page; at the top the colours change under them.
private struct DayNightWave: View {
  let toNight: Bool
  let changed: @MainActor () -> Void
  @State private var up = false
  @State private var gone = false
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
    .ignoresSafeArea().opacity(gone ? 0 : 1).accessibilityHidden(true)
    .onAppear {
      withAnimation(.timingCurve(0.45, 0, 0.35, 1, duration: 0.56)) {
        up = true
      } completion: {
        changed()
      }
    }
    .onDisappear {}
    .transition(.opacity.animation(.easeOut(duration: 0.36)))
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
