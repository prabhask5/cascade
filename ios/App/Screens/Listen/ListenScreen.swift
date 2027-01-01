import Core
import SwiftUI
import UIKit

@MainActor @Observable final class ListenModel {
  var shelf = EpisodeShelf.mine
  var words = ""
}

/// The archive of the show: a field, its shelves, and a strip for each episode.
struct ListenScreen: View {
  let desk: Desk
  let model: ListenModel
  @State private var top: CGFloat = 59
  @State private var isPinned = false
  @FocusState private var writes: Bool

  private var library: Library { desk.library }
  var body: some View {
    ZStack(alignment: .top) {
      ScrollViewReader { to in
        ScrollView {
          VStack(spacing: 0) {
            head.id("top")
            LazyVStack(spacing: 0, pinnedViews: .sectionHeaders) {
              Section {
                strips
              } header: {
                shelves
              }
            }
            .padding(.horizontal, Measure.margin)
            .padding(.bottom, 170)
            .frame(minHeight: 640, alignment: .top)
            .background(Tone.ground)
          }
        }
        .scrollIndicators(.hidden)
        .scrollDismissesKeyboard(.immediately)
        .onScrollGeometryChange(for: CGFloat.self) {
          $0.contentOffset.y + $0.contentInsets.top
        } action: {
          _, y in
          desk.bar.scrolled(to: y)
          let pinned = y > 212 - top - 6
          if isPinned != pinned { isPinned = pinned }
        }
        .onChange(of: desk.bar.tops) {
          if desk.tab == .listen { withAnimation(Move.page) { to.scrollTo("top", anchor: .top) } }
        }
      }
      FootWaves()
    }
    .background(Tone.ground.ignoresSafeArea())
  }

  private var head: some View {
    ZStack(alignment: .topLeading) {
      Text("This American Life").font(Face.name(34, .largeTitle)).foregroundStyle(Tone.ink)
        .accessibilityAddTraits(.isHeader)
        .fixedSize(horizontal: false, vertical: true)
        .padding(.leading, 20).padding(.trailing, 20).padding(.top, 112).padding(.bottom, 54)
      RoundKey(.gear, "Settings") { desk.show(.list) }
        .frame(maxWidth: .infinity, alignment: .trailing)
        .padding(.trailing, Measure.margin).padding(.top, Measure.keys)
    }
    .frame(minHeight: 212, alignment: .top)
    .background {
      // (as high as the name needs it with large letters)
      ArtView(picture: .wide("episode/show"), colour: Tone.but, position: 0.3, side: 430)
        .padding(-12).clipped()
    }
    .overlay(alignment: .bottom) {
      CutEdge(turn: 1).fill(Tone.ground).frame(height: 35).shadow(
        color: Tone.shade, radius: 5, y: -5
      )
      .offset(y: 1)
    }
    // (its picture goes up behind the clock; what is pinned later stands under it)
    .padding(.top, -top)
    .onGeometryChange(for: CGFloat.self) { _ in
      (UIApplication.shared.connectedScenes.first { $0 is UIWindowScene } as? UIWindowScene)?
        .keyWindow?.safeAreaInsets.top ?? 59
    } action: {
      top = $0
    }
  }
  private var shelves: some View {
    VStack(spacing: 12) {
      HStack(spacing: 10) {
        Glyph(.search, 20).foregroundStyle(Tone.soft)
        TextField(
          "Number, title or topic", text: Bindable(model).words,
          prompt: Text("Number, title or topic").foregroundStyle(Tone.soft)
        )
        .ui(17, .medium).foregroundStyle(Tone.ink).tint(Tone.deep)
        .autocorrectionDisabled().submitLabel(.search).focused($writes)
        .accessibilityIdentifier("find-episode")
        if !model.words.isEmpty {
          Button {
            model.words = ""
          } label: {
            Glyph(.cross, 18, weight: 2).foregroundStyle(Tone.soft).frame(width: 44, height: 44)
          }
          .accessibilityLabel("Clear")
        }
      }
      .padding(.leading, 18).padding(.trailing, 6).frame(minHeight: 52)
      .glassy(in: .capsule)
      Chips(
        [
          (.mine, "My list \(library.myListCount)"),
          (.here, "On this phone \(desk.episodes.here.count)"),
          (.unheard, "Not heard"), (.year, "By year"),
        ], chosen: model.shelf, small: true
      ) { new in
        Haptics.shared.play(.tick)
        Sounds.shared.play(.drop)
        withAnimation(Move.house(420)) { model.shelf = new }
      }
    }
    .padding(.top, 4).padding(.bottom, 14)
    .background(alignment: .bottom) {
      LinearGradient(
        stops: [
          .init(color: Tone.ground, location: 0.93),
          .init(color: Tone.ground.opacity(0), location: 1),
        ],
        startPoint: .top, endPoint: .bottom
      )
      .padding(.top, -top - 20).padding(.horizontal, -Measure.margin).opacity(isPinned ? 1 : 0)
    }
  }

  @ViewBuilder private var strips: some View {
    if desk.store.stage == .opening {
      VStack(spacing: 8) {
        ForEach(0..<7, id: \.self) { _ in Blank(height: 72, colour: Tone.sheet, radius: 20) }
      }
    } else if library.episodes.isEmpty {
      EmptyPage(
        .archive, "The archive is on its way",
        desk.store.hasSignal
          ? "The list of every episode is being fetched. It takes a few minutes, the first time only."
          : "There is no signal. It comes when there is some.")
    } else if !model.words.trimmingCharacters(in: .whitespaces).isEmpty {
      let found = library.episodes(matching: model.words)
      if found.isEmpty {
        EmptyPage(.nothing, "Nothing is called that", "Try fewer letters, or its number.")
      } else {
        list(Array(found.prefix(200)))
      }
    } else if model.shelf == .year {
      ForEach(library.years) { year in
        Text(year.name).font(Face.name(24, .title2)).foregroundStyle(Tone.ink)
          .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).padding(.leading, 4)
          .accessibilityAddTraits(.isHeader)
        list(year.episodes)
      }
    } else {
      let all = library.episodes(on: model.shelf, here: desk.episodes.here)
      if all.isEmpty {
        switch model.shelf {
        case .mine:
          EmptyPage(
            .list, "Your list is empty", "Hold any episode to put it here.", "See every episode"
          ) { every() }
        case .here:
          EmptyPage(
            .here, "Nothing is on this phone", "Download an episode, and it plays with no signal.",
            "See every episode"
          ) { every() }
        case .unheard, .year:
          EmptyPage(.seen, "You have heard them all", "New ones come by themselves.")
        }
      } else {
        list(all).grey(!desk.store.hasSignal)
      }
    }
  }
  private func list(_ all: [Episode]) -> some View {
    ForEach(all) { episode in StripView(desk: desk, episode: episode).padding(.bottom, 8) }
  }
  private func every() {
    Haptics.shared.play(.tick)
    withAnimation(Move.house(420)) { model.shelf = .unheard }
  }
}

/// One episode: its number, its name, how it stands, and one thing to do.
struct StripView: View {
  let desk: Desk
  let episode: Episode
  @State private var asks = false
  @State private var leaves: Leaves?
  @State private var jumps = 0
  @State private var spot = Spot()
  @Environment(\.dynamicTypeSize) private var size
  private struct Leaves: Equatable {
    let from: Double
    let at = Date()
  }

  private var download: Download? { desk.episodes.all[episode.number] }
  private var strip: Strip {
    Strip(episode, desk.library.listens[episode.number], download, hasSignal: desk.store.hasSignal)
  }
  private var isMine: Bool { desk.player.episode?.number == episode.number }
  private var plays: Bool { isMine && desk.player.wantsToPlay }

  private var colour: Color {
    if leaves != nil { return Tone.but }
    if download?.step == .failed { return Tone.apr }
    switch strip.look {
    case .here: return Tone.peri
    case .begun: return Tone.but
    case .heard: return Tone.pis
    case .coming: return Tone.aqua
    case .away: return [Tone.rose, Tone.lil, Tone.apr][abs(episode.number) % 3]
    }
  }
  private var isWater: Bool { strip.look == .coming || leaves != nil }

  var body: some View {
    let strip = strip
    HStack(spacing: 6) {
      Text("\(episode.number)").ui(15, .bold).monospacedDigit()
        .frame(minWidth: 42, alignment: .leading)
      VStack(alignment: .leading, spacing: 0) {
        Text(episode.title).font(Face.name(18)).lineLimit(size.isAccessibilitySize ? nil : 1)
        Text(asks ? "Remove it?" : leaves != nil ? "Letting it go" : strip.says)
          .ui(14, .medium, like: .footnote).foregroundStyle(Tone.soft)
          .lineLimit(size.isAccessibilitySize ? nil : 1).monospacedDigit()
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      end(strip)
    }
    .foregroundStyle(Tone.ink)
    .padding(.leading, 14).padding(.trailing, 8).padding(.vertical, 8)
    .padding(.bottom, isWater ? 20 : 0)
    .frame(minHeight: isWater ? 92 : 72)
    .background { ground(strip) }
    .clipShape(.rect(cornerRadius: 20))
    .shadow(color: Color(hex: 0x141432).opacity(0.12), radius: 3, y: 2)
    .contentShape(.rect(cornerRadius: 20))
    .onTapGesture { desk.openPlayer(episode) }
    .onLongPressGesture(minimumDuration: 0.43) { hold() }
    .spot(spot)
    .modifier(Jump(times: jumps))
    .animation(Move.house(450), value: isWater)
    .animation(Move.or(.easeInOut(duration: 0.3)), value: strip.look)
    .onChange(of: download?.step) { was, now in
      if was == .coming, now == .here { jumps += 1 }
    }
    .accessibilityElement(children: .contain)
    .accessibilityLabel("\(episode.number), \(episode.title), \(strip.says)")
    .accessibilityAction { desk.openPlayer(episode) }
    .accessibilityAction(named: "What to do with it") { hold() }
    .accessibilityIdentifier("episode-\(episode.number)")
  }

  @ViewBuilder private func ground(_ strip: Strip) -> some View {
    if isWater {
      colour.mix(with: Tone.sheet, by: 0.54)
      TideView(part: leaves == nil ? strip.come : 0, from: leaves?.from, colour: colour)
    } else {
      colour
      if strip.heard > 0, strip.look == .begun {
        GeometryReader { room in
          Tone.ink.opacity(0.13).frame(width: room.size.width * strip.heard)
        }
      }
    }
  }
  @ViewBuilder private func end(_ strip: Strip) -> some View {
    if asks {
      HStack(spacing: 6) {
        Button("Remove") { remove() }.buttonStyle(Pill(colour: Tone.red, ink: .white))
          .accessibilityIdentifier("remove-\(episode.number)")
        Button("Keep") {
          Haptics.shared.play(.tick)
          withAnimation(Move.house(350)) { asks = false }
        }
        .buttonStyle(Pill(colour: Tone.sheet, ink: Tone.ink))
      }
    } else if leaves != nil {
      Color.clear.frame(width: 44, height: 44)
    } else if download?.step == .failed {
      SmallKey("Try again") { get() }
    } else if strip.look == .coming {
      SignKey(.cross, "Stop") { stop() }
    } else if download?.step == .here {
      if strip.look == .heard {
        Glyph(.check, 22, weight: 2.4).frame(width: 30, height: 44)
      }
      SignKey(.bin, "Remove") {
        Haptics.shared.play(.tap)
        withAnimation(Move.house(350)) { asks = true }
      }
      playKey
    } else if plays {
      playKey
    } else if strip.look == .heard {
      Glyph(.check, 22, weight: 2.4).frame(width: 44, height: 44)
    } else {
      RoundKey(.download, "Download") { get() }.accessibilityIdentifier("get-\(episode.number)")
    }
  }
  private var playKey: some View {
    Button {
      if isMine { desk.player.toggle() } else { desk.play(episode) }
    } label: {
      Glyph(plays ? .pause : .play, 22).foregroundStyle(Tone.ink).frame(width: 44, height: 44)
        .waits(isMine && desk.player.waits, in: .circle)
    }
    .buttonStyle(Gives())
    .accessibilityLabel(plays ? "Pause" : "Play").accessibilityIdentifier("play-\(episode.number)")
  }
  private func get() {
    Haptics.shared.play(.tap)
    Sounds.shared.play(.drop)
    desk.episodes.get(episode.number)
  }
  private func remove() {
    Haptics.shared.play(.thud)
    Sounds.shared.play(.wave)
    asks = false
    runOut(1)
    desk.letGo(episode)
  }
  private func stop() {
    Haptics.shared.play(.tap)
    runOut(strip.come)
    desk.episodes.drop(episode.number)
  }
  /// The water runs out of the strip.
  private func runOut(_ from: Double) {
    guard !Motion.isStill, !Move.isLess else { return }
    leaves = Leaves(from: from)
    Task {
      try? await Task.sleep(for: .milliseconds(900))
      leaves = nil
    }
  }
  private func hold() {
    Haptics.shared.play(.thud)
    Sounds.shared.play(.paper)
    desk.held = .init(what: .episode(episode), from: spot.frame)
  }
}

struct Pill: ButtonStyle {
  let colour: Color
  let ink: Color
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.ui(15, .bold).foregroundStyle(ink).lineLimit(1).fixedSize()
      .padding(.horizontal, 15).frame(minHeight: 44).background(colour, in: .capsule)
      .scaleEffect(configuration.isPressed ? 0.93 : 1)
      .animation(.house(350), value: configuration.isPressed)
  }
}

/// It has all come: a small jump.
private struct Jump: ViewModifier {
  let times: Int
  func body(content: Content) -> some View {
    content.keyframeAnimator(initialValue: CGSize(width: 1, height: 1), trigger: times) {
      view, at in
      view.scaleEffect(x: at.width, y: at.height)
    } keyframes: { _ in
      KeyframeTrack(\.width) {
        CubicKeyframe(1.035, duration: 0.18)
        CubicKeyframe(0.995, duration: 0.16)
        CubicKeyframe(1, duration: 0.18)
      }
      KeyframeTrack(\.height) {
        CubicKeyframe(1.06, duration: 0.18)
        CubicKeyframe(0.97, duration: 0.16)
        CubicKeyframe(1, duration: 0.18)
      }
    }
  }
}

/// Water that fills a strip as far as the episode is here, with the boat at its shore.
struct TideView: View {
  let part: Double
  /// It runs out from here.
  var from: Double?
  let colour: Color
  @State private var tide = Tide()
  @Environment(\.isSeen) private var isSeen
  @Environment(\.accessibilityReduceMotion) private var still

  @MainActor private final class Tide {
    var at = -1.0
    var last: Date?
    func step(_ now: Date, to goal: Double, from: Double?, moves: Bool) -> Double {
      if at < 0 { at = from ?? goal }
      guard moves else {
        at = goal
        return 2
      }
      let dt = min(0.1, max(0, last.map { now.timeIntervalSince($0) } ?? 0))
      last = now
      at += (goal - at) * min(1, dt * (from == nil ? 2.2 : 4.5))
      return now.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1000)
    }
  }
  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 60, paused: still || Motion.isStill || !isSeen)) {
      clock in
      Canvas { pen, size in
        let time = tide.step(clock.date, to: part, from: from, moves: !still && !Motion.isStill)
        let shore = max(0.0, min(1, tide.at)) * (size.width - 44) + (tide.at > 0.002 ? 10 : 0)
        func edge(_ y: Double) -> Double {
          shore + sin(0.09 * y + 2.2 * time) * 5 + sin(0.17 * y - 1.6 * time) * 2
        }
        var water = Path()
        water.move(to: .zero)
        for y in stride(from: 0.0, through: size.height + 4, by: 4) {
          water.addLine(to: CGPoint(x: edge(y), y: y))
        }
        water.addLine(to: CGPoint(x: 0, y: size.height))
        water.closeSubpath()
        pen.fill(water, with: .color(colour))
        pen.stroke(water, with: .color(.white.opacity(0.35)), lineWidth: 1.2)
        let y = size.height - 16
        River.boat(
          in: pen,
          at: CGPoint(x: min(size.width - 20, max(21, edge(y) + 16)), y: y + sin(time * 1.7)),
          half: 15,
          lean: sin(time * 1.3) * 0.07)
      }
    }
    .accessibilityHidden(true)
  }
}
