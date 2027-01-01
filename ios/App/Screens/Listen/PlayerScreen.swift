import Core
import SwiftUI

/// The player over the whole screen: a sea that moves with the sound, the episode's river, its parts, and what it is
/// about. The keys float below.
struct PlayerScreen: View {
  let desk: Desk
  /// The small one it grows out of, on the screen.
  let small: CGRect
  private var layer: Layer { desk.playing }
  @State private var sea = SeaModel()
  @State private var under: Double?
  @State private var pulled: CGFloat = 0
  private var player: Player { desk.player }

  var body: some View {
    if let episode = player.episode {
      ZStack(alignment: .top) {
        Tone.ground
        SeaView(.player, model: sea).frame(height: 262)
          .overlay { Loud(player: player, sea: sea) }
          .modifier(Comes(layer: layer, from: 0.1, to: 0.5))
        ScrollView {
          VStack(spacing: 0) {
            CutEdge(turn: 1).fill(Tone.ground).frame(height: 35).padding(.bottom, -1)
              .shadow(color: Tone.shade, radius: 5, y: -5)
              .modifier(Comes(layer: layer, from: 0.2, to: 0.6))
            content(episode)
              .padding(.horizontal, Measure.text).padding(.top, 2).padding(.bottom, 204)
              .frame(maxWidth: .infinity, minHeight: 680, alignment: .topLeading)
              .background(Tone.ground.modifier(Comes(layer: layer, from: 0.2, to: 0.6)))
          }
        }
        .scrollIndicators(.hidden)
        .scrollBounceBehavior(.basedOnSize)
        .padding(.top, 226)
        FootWaves(
          colours: [Tone.apr, Tone.rose, Tone.aqua], height: 122,
          rests: !layer.isOpen, under: 110
        )
        .modifier(Comes(layer: layer, from: 0.35, to: 0.8))
        keys.modifier(Comes(layer: layer, from: 0.82, to: 1, up: 70))
        controls.modifier(Comes(layer: layer, from: 0.82, to: 1, up: 70))
      }
      .coordinateSpace(.named(Carried.space))
      .ignoresSafeArea()
      .background(Tone.ground.ignoresSafeArea())
      .contentShape(.rect)
      .simultaneousGesture(pull)
      .onChange(of: player.trouble) { _, new in
        if let new { AccessibilityNotification.Announcement(new).post() }
      }
    }
  }
  /// The waves are as high as the sound is loud.
  private struct Loud: View {
    @Environment(\.isSeen) private var isSeen
    let player: Player
    let sea: SeaModel
    var body: some View {
      TimelineView(
        .animation(minimumInterval: 1 / 15, paused: !player.isPlaying || Motion.isStill || !isSeen)
      ) { _ in
        let _ = { sea.loudness = player.isPlaying ? 0.4 + player.loudness * 0.6 : 0.1 }()
        Color.clear
      }
      .onChange(of: player.isPlaying, initial: true) { sea.loudness = player.isPlaying ? 0.6 : 0.1 }
      .allowsHitTesting(false)
    }
  }

  private var pull: some Gesture {
    // (on the screen: the page itself moves with the finger)
    DragGesture(minimumDistance: 12, coordinateSpace: .global)
      .onChanged { drag in
        // (from the picture of the sea alone: the page under it scrolls)
        guard drag.startLocation.y < 300, drag.translation.height > 0 || pulled > 0,
          abs(drag.translation.height) > abs(drag.translation.width)
        else { return }
        pulled = max(0, drag.translation.height)
        desk.playing.pulled(pulled / 620)
      }
      .onEnded { drag in
        guard pulled > 0 else { return }
        let away = pulled > 140 || drag.velocity.height > 600
        pulled = 0
        desk.playing.letGo(away)
        if away {
          Haptics.shared.play(.tap)
          Sounds.shared.play(.slide)
        }
      }
  }

  // MARK: The page

  @ViewBuilder private func content(_ episode: Episode) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(episode.title).font(Face.name(28, .title)).foregroundStyle(Tone.ink)
        .accessibilityAddTraits(.isHeader).accessibilityIdentifier("playing-title")
        .modifier(Carried(layer: layer, to: MiniPlayer.inside(small).name, scale: 16 / 28))
      Text(player.trouble ?? "This American Life, episode \(episode.number)")
        .ui(14, .semibold, like: .footnote)
        .foregroundStyle(player.trouble == nil ? Tone.soft : Tone.wrong)
        .accessibilityIdentifier("playing-line")
        .modifier(Comes(layer: layer, from: 0.96, to: 1))
      river
      VStack(alignment: .leading, spacing: 0) {
        if let ask = player.ask { asked(ask) }
        parts
        if !episode.summary.isEmpty {
          Text("About it").font(Face.name(22, .title2)).accessibilityAddTraits(.isHeader)
            .padding(.top, 20).padding(.bottom, 6)
          Text(episode.summary).font(Face.read(18)).lineSpacing(5).padding(.bottom, 16)
            .textSelection(.enabled)
        } else {
          Color.clear.frame(height: 16)
        }
        here(episode)
        onList(episode)
        if let url = URL(string: episode.url) {
          Link("Open its page", destination: url).ui(15, .bold).foregroundStyle(Tone.deep)
            .underline()
            .frame(minHeight: 44)
        }
      }
      .modifier(Comes(layer: layer, from: 0.82, to: 1, up: 70))
    }
    .foregroundStyle(Tone.ink)
    .fixedSize(horizontal: false, vertical: true)
  }

  private var river: some View {
    let length = max(1, player.duration)
    return VStack(spacing: 0) {
      CarriedRiver(
        player: player, under: under, layer: layer, to: MiniPlayer.inside(small).river,
        wide: riverWidth
      )
      .frame(height: 104).padding(.horizontal, -8).padding(.top, 2)
      .contentShape(.rect)
      .gesture(
        DragGesture(minimumDistance: 0)
          .onChanged { drag in
            if under == nil { Haptics.shared.play(.tick) }
            under = River(boat: 27, inset: 16).place(
              under: drag.location.x, in: CGSize(width: riverWidth, height: 104))
          }
          .onEnded { _ in
            if let under { player.seek(to: under * length) }
            under = nil
            Haptics.shared.play(.tap)
            Sounds.shared.play(.plop)
          }
      )
      .onGeometryChange(for: CGFloat.self) {
        $0.size.width
      } action: {
        riverWidth = $0
      }
      .accessibilityElement().accessibilityLabel("Where it is")
      .accessibilityValue("\(Words.clock(player.second)) of \(Words.clock(player.duration))")
      .accessibilityAdjustableAction { player.by($0 == .increment ? 30 : -15) }
      .accessibilityIdentifier("river")
      HStack {
        let at = under.map { $0 * length } ?? player.second
        Text(Words.clock(at))
        Spacer()
        Text("-" + Words.clock(max(0, player.duration - at)))
      }
      .ui(14, .semibold, like: .footnote).monospacedDigit().foregroundStyle(Tone.ink)
      .padding(.bottom, 10)
      .modifier(Comes(layer: layer, from: 0.96, to: 1))
    }
  }
  @State private var riverWidth: CGFloat = 370

  private func asked(_ ask: Playing.Ask) -> some View {
    Flow(spacing: 8) {
      Text("Carry on from").ui(14, .regular).foregroundStyle(Tone.soft).frame(minHeight: 44)
      Button(Words.clock(ask.here)) { player.seek(to: ask.here) }
        .buttonStyle(Pill(colour: Tone.but, ink: Tone.ink))
      Text("or").ui(14, .regular).foregroundStyle(Tone.soft).frame(minHeight: 44)
      Button(Words.clock(ask.there)) { player.seek(to: ask.there) }
        .buttonStyle(Pill(colour: Tone.but, ink: Tone.ink))
    }
    .padding(.bottom, 12)
  }
  @ViewBuilder private var parts: some View {
    let all = player.parts
    if all.count > 1 {
      let now = Playing.part(at: player.second, in: all)
      VStack(spacing: 6) {
        ForEach(all) { part in
          let on = part.id == now?.id
          Button {
            Haptics.shared.play(.tap)
            player.seek(to: part.from)
          } label: {
            HStack(spacing: 14) {
              Text(part.title).multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
              Text(
                on
                  ? "\(Words.clock(player.second - part.from)) of \(Int(part.minutes.rounded()))"
                  : "\(Int(part.minutes.rounded())) min"
              )
              .monospacedDigit().fixedSize()
            }
            .ui(on ? 16 : 14, on ? .bold : .semibold)
            .foregroundStyle(Tone.ink)
            .padding(.horizontal, 16).padding(.vertical, 8)
            .frame(minHeight: on ? 60 : 44)
            .background {
              Tone.part(part.id)
              if on {
                GeometryReader { room in
                  Tone.ink.opacity(0.13)
                    .frame(
                      width: room.size.width
                        * min(1, max(0, (player.second - part.from) / max(1, part.to - part.from))))
                }
              }
            }
            .clipShape(.rect(cornerRadius: 16))
          }
          .buttonStyle(Gives(to: 0.97))
          .accessibilityAddTraits(on ? .isSelected : [])
        }
      }
      .animation(Move.house(400), value: now?.id)
    }
  }
  private func here(_ episode: Episode) -> some View {
    let download = desk.episodes.all[episode.number]
    return Group {
      switch download?.step {
      case .here:
        Line(
          .download, "On this phone", "\(Words.size(download?.size ?? 0)), plays with no signal",
          "Remove"
        ) {
          desk.letGo(episode)
        }
      case .wanted, .server, .coming:
        let part = Int(((download?.part ?? 0) * 100).rounded())
        Line(
          .download, "Coming to this phone",
          download?.step == .coming ? "\(part)%. It plays meanwhile" : "Your server is getting it",
          "Stop"
        ) { desk.episodes.drop(episode.number) }
      case .failed:
        Line(.download, "Not on this phone", download?.message ?? "", "Try again") {
          desk.episodes.get(episode.number)
        }
      case nil:
        Line(.download, "Not on this phone", "Plays while there is signal", "Download") {
          desk.episodes.get(episode.number)
        }
      }
    }
  }
  private func onList(_ episode: Episode) -> some View {
    Group {
      if let place = desk.library.placeOnList(episode.number) {
        Line(.list, "On My list", "Number \(place.at) of \(place.of)", "Take off") {
          desk.store.list(episode.number, false)
        }
      } else {
        let count = desk.library.myListCount
        Line(.list, "Not on My list", count == 1 ? "1 is" : "\(count) are", "Put on") {
          desk.store.list(episode.number, true)
        }
      }
    }
  }
  private struct Line: View {
    let sign: Sign
    let name: String
    let about: String
    let verb: String
    let action: @MainActor () -> Void
    init(
      _ sign: Sign, _ name: String, _ about: String, _ verb: String,
      action: @escaping @MainActor () -> Void
    ) {
      self.sign = sign
      self.name = name
      self.about = about
      self.verb = verb
      self.action = action
    }
    var body: some View {
      HStack(spacing: 12) {
        Glyph(sign)
        VStack(alignment: .leading, spacing: 0) {
          Text(name).ui(15, .semibold)
          Text(about).ui(14, .medium, like: .footnote).foregroundStyle(Tone.soft).monospacedDigit()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        SmallKey(verb) {
          Haptics.shared.play(.tap)
          action()
        }
      }
      .padding(.leading, 16).padding(.trailing, 8).padding(.vertical, 6).frame(minHeight: 58)
      .background(Tone.sheet, in: .rect(cornerRadius: 20))
      .padding(.bottom, 8)
    }
  }

  // MARK: Over the page

  private var keys: some View {
    GlassEffectContainer(spacing: 8) {
      HStack(spacing: 8) {
        RoundKey(.down, "Fold it down") { desk.unfoldPlayer(false) }.accessibilityIdentifier("fold")
        Spacer()
        Button {
          Haptics.shared.play(.tick)
          Sounds.shared.play(.drop)
          let next = Playing.speed(after: player.speed)
          player.setSpeed(next)
          desk.store.set(.speed(next))
        } label: {
          Text(Self.said(player.speed)).font(.system(size: 15, weight: .bold)).monospacedDigit()
            .foregroundStyle(Tone.ink).padding(.horizontal, 16).frame(height: 44)
            .contentTransition(.numericText()).glassy(in: .capsule)
        }
        .buttonStyle(Gives()).accessibilityLabel("Speed").accessibilityValue(
          Self.said(player.speed)
        )
        .accessibilityIdentifier("speed")
        RoundKey(.moon, "Sleep timer", filled: player.sleep != nil) {
          Haptics.shared.play(.tap)
          Sounds.shared.play(.paper)
          desk.sheet = .sleep
        }
        .accessibilityIdentifier("sleep")
      }
    }
    .padding(.horizontal, Measure.margin).padding(.top, Measure.keys)
  }
  static func said(_ speed: Double) -> String {
    speed == speed.rounded() ? "\(Int(speed))×" : String(format: "%.1f×", speed)
  }
  private var controls: some View {
    HStack {
      skip(15, "Back 15 seconds", forward: false) { player.by(-15) }
      Spacer()
      Button {
        player.toggle()
      } label: {
        Glyph(player.wantsToPlay ? .pause : .play, 33).foregroundStyle(Color(hex: 0x25243F))
          .frame(width: 76, height: 76)
          .waits(player.waits, in: .rect(cornerRadius: 38))
          .background {
            RoundedRectangle(cornerRadius: player.wantsToPlay ? 38 : 28).fill(Color(hex: 0xF5E8B2))
              .overlay {
                RoundedRectangle(cornerRadius: player.wantsToPlay ? 38 : 28).fill(
                  LinearGradient(
                    colors: [.white.opacity(0.7), .clear], startPoint: .top, endPoint: .center))
              }
              .shadow(color: .black.opacity(0.22), radius: 7, y: 6)
          }
      }
      .buttonStyle(Gives())
      .animation(Move.house(400), value: player.wantsToPlay)
      .accessibilityLabel(player.wantsToPlay ? "Pause" : "Play")
      .accessibilityIdentifier("play")
      Spacer()
      skip(30, "Forward 30 seconds", forward: true) { player.by(30) }
    }
    .padding(.horizontal, 18).frame(height: 92)
    .wordGlass(in: .rect(cornerRadius: 46))
    .dynamicTypeSize(.large)
    .padding(.horizontal, Measure.glass).padding(.bottom, Measure.glass)
    .frame(maxHeight: .infinity, alignment: .bottom)
  }
  private func skip(
    _ seconds: Int, _ name: String, forward: Bool, action: @escaping @MainActor () -> Void
  )
    -> some View
  {
    Button {
      Haptics.shared.play(.tap)
      action()
    } label: {
      Image(systemName: forward ? "goforward.\(seconds)" : "gobackward.\(seconds)")
        .font(.system(size: 29, weight: .medium)).foregroundStyle(Tone.ink)
        .frame(width: 56, height: 56)
    }
    .buttonStyle(Gives()).accessibilityLabel(name)
  }
}

extension Tone {
  /// The sheet of a part, as its stretch of the river.
  static func part(_ index: Int) -> Color {
    [rose, but, aqua, lil, peri, apr, pis][index % 7]
  }
}

/// What the small player has too goes from its place there to its place here.
private struct Carried: ViewModifier {
  nonisolated static let space = "player"
  let layer: Layer
  /// Its corner in the small one.
  let to: CGPoint
  var scale: CGFloat = 1
  func body(content: Content) -> some View {
    content.modifier(Drawn(q: layer.q, x: to.x, y: to.y, scale: scale))
  }
  private struct Drawn: ViewModifier, Animatable {
    var q: CGFloat
    var x: CGFloat
    var y: CGFloat
    let scale: CGFloat
    @Environment(\.accessibilityReduceMotion) private var still
    var animatableData: AnimatablePair<CGFloat, AnimatablePair<CGFloat, CGFloat>> {
      get { .init(q, .init(x, y)) }
      set { (q, x, y) = (newValue.first, newValue.second.first, newValue.second.second) }
    }
    func body(content: Content) -> some View {
      let left = still ? 0 : 1 - min(1.03, max(0, q))
      let (toX, toY, small) = (x, y, scale)
      content.visualEffect { view, room in
        let here = room.frame(in: .named(Carried.space))
        return
          view
          .scaleEffect(1 - (1 - small) * left, anchor: .topLeading)
          .offset(x: (toX - here.minX) * left, y: (toY - here.minY) * left)
      }
    }
  }
}
/// The river of the small one widens into the large one: it is drawn for each size, so that the boat is never pressed
/// flat.
private struct CarriedRiver: View {
  let player: Player
  let under: Double?
  let layer: Layer
  let to: CGRect
  let wide: CGFloat
  var body: some View {
    Drawn(
      q: layer.q, high: to.height, narrow: to.width, player: player, under: under, wide: wide
    )
    .modifier(Carried(layer: layer, to: to.origin))
  }
  private struct Drawn: View, Animatable {
    var q: CGFloat
    let high: CGFloat
    let narrow: CGFloat
    let player: Player
    let under: Double?
    let wide: CGFloat
    @Environment(\.accessibilityReduceMotion) private var still
    var animatableData: CGFloat {
      get { q }
      set { q = newValue }
    }
    var body: some View {
      let t = still ? 1 : min(1, max(0, q))
      LiveRiver(
        player: player, swing: 7 + 15 * t, line: 6 + 16 * t, heard: 2.4 + 3.6 * t, boat: 9 + 18 * t,
        under: under,
        room: t >= 1
          ? nil : CGSize(width: narrow + (wide - narrow) * t, height: high + (104 - high) * t))
    }
  }
}
