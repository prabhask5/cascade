import Core
import SwiftUI

/// What was begun, the latest first: the episode, and up to twelve stories, pushed sideways.
struct CarryOnRow: View {
  let desk: Desk
  let carry: Library.CarryOn
  @State private var at: String?
  @Environment(\.isSeen) private var isSeen

  private var isOne: Bool { carry.stories.count + (carry.episode == nil ? 0 : 1) == 1 }
  var body: some View {
    ScrollView(.horizontal) {
      LazyHStack(spacing: 10) {
        if let episode = carry.episode {
          CarryEpisode(desk: desk, episode: episode).modifier(Wide(isOne: isOne)).id("episode")
        }
        ForEach(carry.stories) { story in
          CarryStory(
            desk: desk, story: story,
            isFirst: carry.episode == nil && story.id == carry.stories.first?.id
          )
          .modifier(Wide(isOne: isOne)).id(story.id)
        }
      }
      .scrollTargetLayout()
    }
    .scrollPosition(id: $at)
    .scrollTargetBehavior(.viewAligned)
    .scrollIndicators(.hidden)
    .contentMargins(.horizontal, Measure.margin, for: .scrollContent)
    .scrollClipDisabled()
    .padding(.horizontal, -Measure.margin)
    .fixedSize(horizontal: false, vertical: true)
    .padding(.bottom, 18)
    .onChange(of: carry.episode?.number.description ?? carry.stories.first?.id) {
      // (under a page it goes at once: that page looks for its place here)
      withAnimation(isSeen ? Move.house(450) : nil) {
        at = carry.episode == nil ? carry.stories.first?.id : "episode"
      }
    }
  }
  private struct Wide: ViewModifier {
    let isOne: Bool
    func body(content: Content) -> some View {
      content.containerRelativeFrame(.horizontal) { width, _ in isOne ? width : min(322, width) }
    }
  }
}

private struct CarrySheet<Content: View>: View {
  let colour: Color
  @ViewBuilder let content: () -> Content
  var body: some View {
    HStack(spacing: 13) { content() }
      .padding(.leading, 14).padding(.trailing, 12).padding(.vertical, 8)
      .frame(minHeight: 88)
      .background(colour, in: .rect(cornerRadius: 22))
      .shadow(color: Color(hex: 0x141432).opacity(0.14), radius: 9, y: 7)
      .contentShape(.rect(cornerRadius: 22))
  }
}

private struct CarryEpisode: View {
  let desk: Desk
  let episode: Episode
  @State private var spot = Spot()
  @State private var mark = Spot()
  private var isMine: Bool { desk.player.episode?.number == episode.number }
  private var plays: Bool { isMine && desk.player.wantsToPlay }

  var body: some View {
    let listen = desk.library.listens[episode.number] ?? Listen(number: episode.number)
    CarrySheet(colour: Tone.but) {
      Button {
        if isMine { desk.player.toggle() } else { desk.play(episode) }
      } label: {
        Glyph(plays ? .pause : .play, 24).foregroundStyle(Tone.but)
          .frame(width: 54, height: 54)
          .waits(isMine && desk.player.waits, in: .circle)
          .background(Tone.ink, in: .circle)
      }
      .buttonStyle(Gives())
      .accessibilityLabel(plays ? "Pause" : "Play")
      VStack(alignment: .leading, spacing: 0) {
        Text(episode.title).font(Face.name(18)).lineLimit(1).foregroundStyle(Tone.ink)
        HStack(spacing: 8) {
          Group {
            if plays, desk.curtain == .up {
              LiveRiver(player: desk.player, swing: 7, line: 8, heard: 2.8, boat: 13)
            } else {
              let still = StillRiver(
                place: isMine && desk.player.duration > 0
                  ? desk.player.second / desk.player.duration : listen.part(of: episode),
                isBare: desk.curtain != .up && !desk.lock.isLocked)
              still.onAppear { desk.landing = (mark, still.river) }
                .onChange(of: still.river.place) { desk.landing = (mark, still.river) }
            }
          }
          .frame(width: 132, height: 36).spot(mark).padding(.leading, -4).padding(.vertical, -4)
          Text("\(listen.minutesLeft(of: episode)) min left").ui(13, .semibold, like: .footnote)
            .foregroundStyle(Tone.soft).lineLimit(1)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .onTapGesture { desk.openPlayer(episode) }
    .spot(spot)
    .accessibilityElement(children: .contain)
    .accessibilityLabel("\(episode.title), \(listen.minutesLeft(of: episode)) minutes left")
    .accessibilityAction { desk.openPlayer(episode) }
    .accessibilityIdentifier("carry-episode")
    .modifier(GivesWay(times: desk.landed))
  }
}

private struct CarryStory: View {
  let desk: Desk
  let story: Story
  let isFirst: Bool
  @State private var spot = Spot()
  @State private var mark = Spot()
  var body: some View {
    CarryFace(
      story: story, mark: mark, isBare: isFirst && desk.curtain != .up && !desk.lock.isLocked
    ) { hold() }
    .onTapGesture { desk.open(story.id, from: spot.frame) }
    .onLongPressGesture(minimumDuration: 0.43) { hold() }
    .modifier(Lies(spot: spot, id: story.id, desk: desk))
    .spot(spot)
    .accessibilityElement(children: .contain)
    .accessibilityLabel("\(story.title), \(story.minutesLeft) minutes left")
    .accessibilityAction { desk.open(story.id, from: spot.frame) }
    .accessibilityIdentifier("carry-\(story.id)")
    .modifier(GivesWay(times: isFirst ? desk.landed : 0))
    .onAppear {
      spot.look = .strip
      lands()
    }
    .onChange(of: isFirst) { lands() }
  }
  private func lands() {
    if isFirst { desk.landing = (mark, CarryFace.river(story)) }
  }
  private func hold() {
    Haptics.shared.play(.thud)
    Sounds.shared.play(.paper)
    desk.held = .init(what: .story(story), from: spot.frame)
  }
}

/// A begun story as it lies there.
struct CarryFace: View {
  let story: Story
  var mark: Spot?
  var isBare = false
  var hold: @MainActor () -> Void = {}
  static func river(_ story: Story, isBare: Bool = false) -> River {
    StillRiver(place: story.place, isBare: isBare).river
  }
  var body: some View {
    CarrySheet(colour: story.kind.colour) {
      Glyph(.next, 24, weight: 2.2).foregroundStyle(Tone.ink)
        .frame(width: 54, height: 54).background(Tone.sheet, in: .circle)
      VStack(alignment: .leading, spacing: 0) {
        Text(story.title).font(Face.name(18)).lineLimit(1).foregroundStyle(Tone.ink)
        HStack(spacing: 8) {
          StillRiver(Self.river(story, isBare: isBare))
            .frame(width: 110, height: 36)
            .background { if let mark { Color.clear.spot(mark) } }
            .padding(.leading, -4).padding(.vertical, -4)
          Text("\(story.minutesLeft) min left").ui(13, .semibold, like: .footnote)
            .foregroundStyle(Tone.soft).lineLimit(1)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      Button(action: hold) {
        Glyph(.dots).foregroundStyle(Tone.ink).frame(width: 44, height: 44)
      }
      .buttonStyle(Gives())
      .accessibilityLabel("What to do with it")
    }
  }
}
