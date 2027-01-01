import Core
import SwiftUI
import Wire

/// Three paper waves that drift at the foot of a page: what the glass over them has to bend.
struct FootWaves: View {
  var colours = [Tone.peri, Tone.peri, Tone.peri]
  var height: CGFloat = 76
  /// The page fades before it reaches the bar.
  var ground = Tone.ground
  /// They rest while the page is scrolled, and where nobody sees them.
  var rests = false
  /// How high the glass over them stands: no line of the page can be read through it.
  var under: CGFloat = 88
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.isSeen) private var isSeen

  var body: some View {
    ZStack(alignment: .bottom) {
      LinearGradient(
        stops: [
          .init(color: ground.opacity(0), location: 0),
          .init(color: ground, location: 56 / (under + 56)),
          .init(color: ground, location: 1),
        ], startPoint: .top, endPoint: .bottom
      )
      .frame(height: under + 56)
      Drifting(colours: colours, drifts: !still && !Motion.isStill && !rests && isSeen)
        .frame(height: height + Drifting.above)
    }
    .frame(maxHeight: .infinity, alignment: .bottom)
    .ignoresSafeArea()
    .allowsHitTesting(false)
    .accessibilityHidden(true)
  }
}
/// Each wave is one picture, painted once, that the system slides: the main thread has nothing to do with it.
private struct Drifting: UIViewRepresentable {
  /// Room for the crests and their shadow.
  static let above: CGFloat = 14
  private static let beside: CGFloat = 60
  let colours: [Color]
  let drifts: Bool

  func makeUIView(context: Context) -> Waves { Waves() }
  func updateUIView(_ view: Waves, context: Context) {
    let night = context.environment.colorScheme == .dark
    view.show(colours.map { UIColor($0) }, night: night, drifts: drifts)
  }

  final class Waves: UIView {
    private let sheets = (0..<3).map { _ in CALayer() }
    private var colours: [UIColor] = []
    private var night = false
    private var drifts = false
    private var painted = ""
    private static let kept = NSCache<NSString, UIImage>()
    /// How high it stands, how long it takes to one side, and to which.
    private static let ways: [(top: CGFloat, seconds: Double, way: CGFloat)] = [
      (0.18, 5.5, 24), (0.46, 4.4, -24), (0.76, 3.6, 24),
    ]

    override init(frame: CGRect) {
      super.init(frame: frame)
      isUserInteractionEnabled = false
      clipsToBounds = true
      for sheet in sheets { layer.addSublayer(sheet) }
      // (what slides is forgotten by the system while the app is away)
      NotificationCenter.default.addObserver(
        self, selector: #selector(comesBack), name: UIApplication.willEnterForegroundNotification,
        object: nil)
    }
    @available(*, unavailable) required init?(coder: NSCoder) { nil }

    func show(_ new: [UIColor], night: Bool, drifts: Bool) {
      let isOther = new != colours || night != self.night
      (colours, self.night) = (new, night)
      if isOther { setNeedsLayout() }
      guard drifts != self.drifts else { return }
      self.drifts = drifts
      slide()
    }
    override func layoutSubviews() {
      super.layoutSubviews()
      guard bounds.width > 1, colours.count == 3 else { return }
      let size = CGSize(width: bounds.width + 2 * Drifting.beside, height: bounds.height)
      let look = UITraitCollection(userInterfaceStyle: night ? .dark : .light)
      let key = "\(size) \(night) \(colours.map { $0.resolvedColor(with: look).description })"
      guard key != painted else { return }
      painted = key
      CATransaction.begin()
      CATransaction.setDisableActions(true)
      for (i, sheet) in sheets.enumerated() {
        sheet.frame = CGRect(origin: CGPoint(x: -Drifting.beside, y: 0), size: size)
        sheet.contentsScale = traitCollection.displayScale
        sheet.contents = picture(i, size, look, key: "\(i) \(key)").cgImage
      }
      CATransaction.commit()
      slide()
    }
    override func didMoveToWindow() {
      super.didMoveToWindow()
      if window != nil { slide() }
    }
    @objc private func comesBack() { slide() }

    private func slide() {
      for (sheet, way) in zip(sheets, Self.ways) {
        guard drifts, window != nil else {
          if sheet.animation(forKey: "drift") != nil {
            let now = sheet.presentation()?.transform ?? CATransform3DIdentity
            sheet.removeAnimation(forKey: "drift")
            let rest = CABasicAnimation(keyPath: "transform")
            rest.fromValue = now
            rest.duration = 0.6
            rest.timingFunction = CAMediaTimingFunction(name: .easeOut)
            sheet.add(rest, forKey: "rest")
          }
          continue
        }
        guard sheet.animation(forKey: "drift") == nil else { continue }
        let drift = CABasicAnimation(keyPath: "transform.translation.x")
        drift.fromValue = 0
        drift.toValue = way.way
        drift.duration = way.seconds
        drift.autoreverses = true
        drift.repeatCount = .infinity
        drift.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
        sheet.add(drift, forKey: "drift")
      }
    }

    private func picture(_ i: Int, _ size: CGSize, _ look: UITraitCollection, key: String)
      -> UIImage
    {
      if let there = Self.kept.object(forKey: key as NSString) { return there }
      let how = UIGraphicsImageRendererFormat(for: traitCollection)
      how.opaque = false
      let high = size.height - Drifting.above
      let top = Self.ways[i].top
      let image = UIGraphicsImageRenderer(size: size, format: how).image { context in
        let path = UIBezierPath()
        path.move(to: CGPoint(x: 0, y: size.height))
        for x in stride(from: CGFloat(0), through: size.width + 6, by: 6) {
          let wave =
            sin(x / 150 * 2 * .pi + top * 9) * 8 + sin(x / 78 * 2 * .pi + top * 4) * 2
          path.addLine(to: CGPoint(x: x, y: Drifting.above + high * top + wave))
        }
        path.addLine(to: CGPoint(x: size.width + 6, y: size.height))
        path.close()
        let pen = context.cgContext
        pen.saveGState()
        pen.setShadow(
          offset: CGSize(width: 0, height: -3), blur: 8,
          color: UIColor(Tone.shade).resolvedColor(with: look).cgColor)
        colours[i].resolvedColor(with: look).setFill()
        path.fill()
        pen.restoreGState()
        UIColor(Self.shades[i]).resolvedColor(with: look).setFill()
        path.fill(with: .normal, alpha: 1)
      }
      Self.kept.setObject(image, forKey: key as NSString)
      return image
    }
    /// The nearer, the deeper.
    private static let shades = [
      Tone.pair(0x25243F, 0xECEBF6).opacity(0.09), Color(hex: 0x4A63B8).opacity(0.14),
      Color(hex: 0x2F4696).opacity(0.42),
    ]
  }
}

/// The bar, Search beside it, and the small player over them or, while one scrolls, between them.
struct FootBar: View {
  let desk: Desk
  let hasMini: Bool
  private var small: Bool { desk.bar.isSmall }

  var body: some View {
    GlassEffectContainer(spacing: 10) {
      // (the small player is one thing: it goes between the two drops, and up again)
      ZStack(alignment: .bottom) {
        HStack(spacing: 10) {
          tabs
          if small { Spacer(minLength: 0) }
          Button {
            desk.search(true)
          } label: {
            Glyph(.search, 25, weight: 2).foregroundStyle(Tone.ink)
              .frame(width: small ? 58 : 64, height: small ? 58 : 64)
              .glassy(in: .circle)
          }
          .buttonStyle(Gives())
          .accessibilityLabel("Search").accessibilityIdentifier("search")
        }
        .modifier(GivesWay(times: desk.bar.given, by: desk.bar.weight == .boat ? 5 : 4))
        if hasMini {
          MiniPlayer(player: desk.player, library: desk.library, small: small) {
            desk.unfoldPlayer(true)
          }
          .padding(.horizontal, small ? 68 : 0).padding(.bottom, small ? 0 : 74)
          .transition(.offset(y: 130).combined(with: .opacity))
        }
      }
    }
    .dynamicTypeSize(...DynamicTypeSize.xLarge)
    .padding(.horizontal, Measure.glass).padding(.bottom, Measure.glass)
    .frame(maxHeight: .infinity, alignment: .bottom)
    .offset(y: desk.curtain == .down ? 130 : 0)
    .ignoresSafeArea()
    .animation(Move.house(500), value: hasMini)
    .animation(Move.house(500), value: desk.curtain == .down)
  }

  private var tabs: some View {
    HStack(spacing: 0) {
      ForEach(Desk.Tab.allCases) { tab in
        if !small || tab == desk.tab { key(tab) }
      }
    }
    .padding(4)
    .background(alignment: .leading) { if !small { drop } }
    .frame(height: small ? 58 : 64)
    .frame(maxWidth: small ? 58 : .infinity)
    .glassy(in: .capsule)
  }
  /// The drop that stands under the tab one is at.
  private var drop: some View {
    GeometryReader { room in
      let wide = (room.size.width - 8) / 3
      Capsule().fill(Tone.pair(0xFFFFFF, 0x0A0A1C).opacity(0.42))
        .overlay(alignment: .bottom) {
          WaveShape(length: 46, height: 6).fill(Tone.deep.opacity(0.28)).frame(height: 20)
        }
        .clipShape(.capsule)
        .overlay { Capsule().strokeBorder(.white.opacity(0.35), lineWidth: 1) }
        .frame(width: wide, height: room.size.height - 8)
        .offset(x: 4 + wide * CGFloat(desk.tab.rawValue), y: 4)
        .animation(Move.page, value: desk.tab)
    }
  }
  private func key(_ tab: Desk.Tab) -> some View {
    let on = desk.tab == tab
    return Button {
      if small { return desk.bar.toTop() }
      desk.go(tab)
    } label: {
      VStack(spacing: 1) {
        Glyph(tab.sign, 24, weight: on ? 2.1 : 1.8)
        if !small {
          Text(tab.name).font(.system(size: 11, weight: .semibold)).lineLimit(1).fixedSize()
            .transition(
              .asymmetric(
                insertion: .opacity.animation(.easeOut(duration: 0.16).delay(0.2)),
                removal: .opacity.animation(.easeOut(duration: 0.07))))
        }
      }
      .foregroundStyle(on ? Tone.here : Tone.ink)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .contentShape(.capsule)
    }
    .buttonStyle(Gives())
    .accessibilityLabel(tab.name)
    .accessibilityAddTraits(on ? .isSelected : [])
    .accessibilityShowsLargeContentViewer { Label(tab.name, systemImage: "circle") }
    .accessibilityIdentifier("tab-\(tab)")
  }
}
/// Something came down on it: it goes down a little, and comes back.
struct GivesWay: ViewModifier {
  let times: Int
  var by: CGFloat = 5
  @Environment(\.accessibilityReduceMotion) private var still
  private nonisolated struct At {
    var y: CGFloat = 0
    var wide: CGFloat = 1
    var high: CGFloat = 1
  }
  func body(content: Content) -> some View {
    content.keyframeAnimator(initialValue: At(), trigger: still ? 0 : times) { view, at in
      view.scaleEffect(x: at.wide, y: at.high).offset(y: at.y)
    } keyframes: { _ in
      KeyframeTrack(\.y) {
        CubicKeyframe(by, duration: 0.17)
        CubicKeyframe(-by * 0.4, duration: 0.17)
        CubicKeyframe(0, duration: 0.17)
      }
      KeyframeTrack(\.wide) {
        CubicKeyframe(1.012, duration: 0.17)
        CubicKeyframe(0.996, duration: 0.17)
        CubicKeyframe(1, duration: 0.17)
      }
      KeyframeTrack(\.high) {
        CubicKeyframe(0.95, duration: 0.17)
        CubicKeyframe(1.015, duration: 0.17)
        CubicKeyframe(1, duration: 0.17)
      }
    }
  }
}

/// What plays: its name, its river, and the key that stops it.
struct MiniPlayer: View {
  private static let river: CGFloat = 214
  /// Where its name and its river are, for the large one that grows out of it.
  static func inside(_ box: CGRect) -> (name: CGPoint, river: CGRect) {
    let lead: CGFloat = box.height < 60 ? 16 : 20
    let top = box.midY - 22
    let wide = min(river, max(40, box.width - lead - 61))
    return (
      CGPoint(x: box.minX + lead, y: top),
      CGRect(x: box.minX + lead - 8, y: top + 18, width: wide + 8, height: 28)
    )
  }
  let player: Player
  let library: Library
  let small: Bool
  let open: @MainActor () -> Void
  var body: some View {
    if let episode = player.episode {
      HStack(spacing: 8) {
        Button(action: open) {
          VStack(alignment: .leading, spacing: 0) {
            Text(episode.title).font(Face.name(16)).lineLimit(1).foregroundStyle(Tone.ink)
            LiveRiver(player: player, swing: 7, line: 6, heard: 2.4, boat: 9)
              .frame(height: 28).padding(.vertical, -2).padding(.leading, -8)
              .frame(maxWidth: Self.river, alignment: .leading)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(episode.title), \(Words.clock(player.second))")
        .accessibilityHint("Opens the player")
        .accessibilityIdentifier("mini")
        Button {
          player.toggle()
        } label: {
          Glyph(player.wantsToPlay ? .pause : .play, 26).foregroundStyle(Tone.ink)
            .frame(width: 44, height: 44).waits(player.waits, in: .circle)
        }
        .buttonStyle(Gives())
        .accessibilityLabel(player.wantsToPlay ? "Pause" : "Play")
      }
      .padding(.leading, small ? 16 : 20).padding(.trailing, 9)
      .frame(height: small ? 58 : 62)
      .wordGlass(in: .capsule)
      .contentShape(.capsule)
    }
  }
}

/// The river of what plays. It runs while there is sound, and breathes in a pause.
struct LiveRiver: View {
  let player: Player
  var swing: CGFloat = 22
  var line: CGFloat = 22
  var heard: CGFloat = 6
  var boat: CGFloat = 27
  /// Under a finger.
  var under: Double?
  /// Drawn in so much of its room, from the corner at the top.
  var room: CGSize?
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.isSeen) private var isSeen
  /// One for all of them: the small river and the large one run together.
  private static let shared = Flow()
  private var flow: Flow { Self.shared }

  @MainActor private final class Flow {
    var phase = 0.0
    var loud = 1.0
    var swing = 1.0
    var last: Date?
    func step(to now: Date, plays: Bool, loudness: Double) {
      let dt = min(0.1, max(0, last.map { now.timeIntervalSince($0) } ?? 0))
      last = now
      loud += ((plays ? 0.8 + 0.35 * loudness : 0.5) - loud) * min(1, dt * 5)
      swing += ((plays ? 1 : 0.42) - swing) * min(1, dt * 2.6)
      phase += dt * (plays ? 1.15 * loud : 0.22)
    }
  }
  var body: some View {
    TimelineView(
      .animation(
        minimumInterval: line > 12 ? nil : 1 / 30, paused: still || Motion.isStill || !isSeen)
    ) {
      clock in
      let now = clock.date
      Canvas { pen, size in
        flow.step(to: now, plays: player.isPlaying, loudness: player.loudness)
        river.draw(in: pen, room ?? size)
      }
    }
    .accessibilityHidden(true)
  }
  private var river: River {
    let parts = player.parts.map(\.minutes)
    let length = max(1, player.duration)
    return River(
      parts: parts.isEmpty ? [1] : parts, place: under ?? min(1, player.second / length),
      phase: flow.phase, swing: swing * (flow.swing * (0.8 + 0.25 * flow.loud)), line: line,
      heard: heard, boat: under == nil ? boat : boat * 1.18, inset: boat * 0.6)
  }
}

/// What one did, above the bar or the small player. With Undo a line runs out at its foot.
struct DoneMessage: View {
  let messages: Messages
  /// From the bottom of the screen.
  let over: CGFloat
  @State private var pulled: CGFloat = 0
  @Environment(\.dynamicTypeSize) private var size

  var body: some View {
    VStack {
      Spacer(minLength: 0)
      if let message = messages.shown {
        capsule(message)
          .id(message.text)
          .offset(y: max(0, pulled))
          .gesture(
            DragGesture(minimumDistance: 6)
              .onChanged { pulled = $0.translation.height }
              .onEnded {
                if $0.translation.height > 18 { messages.putAway() }
                withAnimation(Move.house(350)) { pulled = 0 }
              }
          )
          .transition(.offset(y: 90).combined(with: .scale(scale: 0.92)).combined(with: .opacity))
      }
    }
    .padding(.horizontal, Measure.margin).padding(.bottom, over)
    .ignoresSafeArea()
    .animation(Move.house(500), value: messages.shown?.text)
    .animation(Move.house(450), value: over)
    .onChange(of: messages.shown?.text) {
      if let shown = messages.shown {
        AccessibilityNotification.Announcement(
          [shown.text, shown.about ?? ""].joined(separator: " ")
        )
        .post()
      }
    }
  }
  private func capsule(_ message: Messages.Message) -> some View {
    HStack(spacing: 10) {
      VStack(alignment: .leading, spacing: 0) {
        Text(message.text).ui(15, .semibold).accessibilityIdentifier("said")
        if let about = message.about { Text(about).ui(13.5, .regular).foregroundStyle(Tone.soft) }
      }
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
      if let button = message.button {
        Button {
          messages.pressButton()
        } label: {
          Text(button.label).ui(15, .bold).foregroundStyle(Tone.onDeep).fixedSize()
            .padding(.horizontal, 17).frame(minHeight: 42)
            .waits(messages.isWorking)
            .background(Tone.deep, in: .capsule)
            .frame(minHeight: 44)
        }
        .buttonStyle(Gives())
        .accessibilityIdentifier("said-key")
      }
    }
    .foregroundStyle(Tone.ink)
    .padding(EdgeInsets(top: 6, leading: 20, bottom: 6, trailing: 7))
    .frame(minHeight: 56)
    .overlay(alignment: .bottom) {
      if message.button != nil, let end = messages.goesAt { RunsOut(until: end).id(end) }
    }
    .wordGlass(in: .rect(cornerRadius: 28))
  }
}
/// How long there is left for Undo.
private struct RunsOut: View {
  let until: ContinuousClock.Instant
  @State private var left = 1.0
  var body: some View {
    Capsule().fill(Tone.deep.opacity(0.8)).frame(height: 3)
      .scaleEffect(x: left, anchor: .leading)
      .padding(.horizontal, 22)
      .onAppear {
        guard !Motion.isStill else {
          left = 0.62
          return
        }
        let time = ContinuousClock.now.duration(to: until) / .seconds(1)
        left = min(1, max(0, time / 6))
        withAnimation(.linear(duration: max(0, time))) { left = 0 }
      }
      .accessibilityHidden(true)
  }
}
