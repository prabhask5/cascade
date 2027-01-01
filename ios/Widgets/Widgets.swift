import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@main
struct Widgets: WidgetBundle {
  init() { _ = Face.ready }
  var body: some Widget {
    GoOnWidget()
    RideWidget()
    PlayingWidget()
    ComingWidget()
    GoOnControl()
    RideControl()
  }
}

nonisolated struct Entry: TimelineEntry {
  let date: Date
  let outlook: Outlook
}
nonisolated struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry { Entry(date: Date(), outlook: Outlook()) }
  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    completion(Entry(date: Date(), outlook: Outlook.read()))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    completion(Timeline(entries: [Entry(date: Date(), outlook: Outlook.read())], policy: .never))
  }
}

extension Outlook.Begun {
  var colour: Color {
    switch kind {
    case "episode": Tone.but
    case "scp": Tone.rose
    case "tale", "group": Tone.lil
    case "feed": Tone.pis
    default: Tone.peri
    }
  }
  var link: URL { URL(string: "cascade://\(id)") ?? URL(fileURLWithPath: "/") }
}

/// What was begun last: an episode plays at a touch of its key, a story opens at its line.
struct GoOnWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "go-on", provider: Provider()) { entry in
      GoOnView(outlook: entry.outlook)
    }
    .configurationDisplayName("Go on")
    .description("What you began last, and how far it is.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    .contentMarginsDisabled()
  }
}
private struct GoOnView: View {
  let outlook: Outlook
  @Environment(\.widgetFamily) private var family
  var body: some View {
    let first = outlook.begun.first
    switch family {
    case .accessoryCircular:
      ZStack {
        AccessoryWidgetBackground()
        if let first {
          Circle().trim(from: 0, to: first.place).stroke(
            .white, style: .init(lineWidth: 4, lineCap: .round)
          )
          .rotationEffect(.degrees(-90)).padding(4)
        }
        SmallBoat(size: 26)
      }
      .widgetURL(first?.link ?? URL(string: "cascade://browse"))
      .containerBackground(.clear, for: .widget)
      .accessibilityLabel(first.map { "\($0.title), \($0.minutesLeft) minutes left" } ?? nothing)
    case .accessoryRectangular:
      VStack(alignment: .leading, spacing: 2) {
        Text(first?.title ?? nothing).font(.headline).lineLimit(1)
        if let first {
          StillRiver(place: first.place, boat: 8, line: 4, colour: .white.opacity(0.4)).frame(
            height: 22)
          Text("\(first.minutesLeft) min left").font(.caption)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .widgetURL(first?.link ?? URL(string: "cascade://browse"))
      .containerBackground(.clear, for: .widget)
    case .systemMedium:
      if outlook.begun.isEmpty { empty } else { wide }
    default:
      if let first { small(first) } else { empty }
    }
  }
  private var nothing: String { outlook.isLocked ? "Locked" : "Nothing begun yet" }
  private var empty: some View {
    VStack(alignment: .leading, spacing: 6) {
      Spacer()
      SmallBoat(size: 44)
      Text(nothing).font(Face.name(18)).foregroundStyle(Tone.ink)
    }
    .frame(maxWidth: .infinity, alignment: .leading).padding(16)
    .background(alignment: .bottom) { WidgetSea() }
    .widgetURL(URL(string: "cascade://browse"))
    .containerBackground(Tone.ground, for: .widget)
  }
  private func small(_ one: Outlook.Begun) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      Picture(one: one).frame(height: 62).clipped()
        .overlay(alignment: .bottomTrailing) {
          if one.isEpisode { PlayKey(isOn: outlook.isPlaying).padding(8).offset(y: 24) }
        }
        .zIndex(1)
      VStack(alignment: .leading, spacing: 0) {
        Text(one.title).font(Face.name(16)).lineLimit(2).foregroundStyle(Tone.ink)
        Spacer(minLength: 0)
        StillRiver(place: one.place, boat: 10, line: 6, colour: Tone.ink.opacity(0.2)).frame(
          height: 26)
        Text("\(one.minutesLeft) min left").font(.system(size: 12, weight: .semibold))
          .foregroundStyle(Tone.soft)
      }
      .padding(EdgeInsets(top: 10, leading: 14, bottom: 12, trailing: 14))
      .padding(.trailing, one.isEpisode ? 20 : 0)
      .frame(maxWidth: .infinity, alignment: .leading)
    }
    .widgetURL(one.link)
    .containerBackground(one.colour, for: .widget)
  }
  private var wide: some View {
    VStack(spacing: 6) {
      ForEach(outlook.begun.prefix(3)) { one in
        HStack(spacing: 10) {
          Link(destination: one.link) {
            HStack(spacing: 10) {
              Picture(one: one).frame(width: 36, height: 36).clipShape(.rect(cornerRadius: 10))
              Text(one.title).font(Face.name(15)).lineLimit(1).foregroundStyle(Tone.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
              StillRiver(place: one.place, boat: 9, line: 5, colour: Tone.ink.opacity(0.2))
                .frame(width: 66, height: 28)
              if !one.isEpisode {
                Text("\(one.minutesLeft) min").font(.system(size: 12, weight: .semibold))
                  .foregroundStyle(Tone.soft).fixedSize()
              }
            }
          }
          if one.isEpisode { PlayKey(isOn: outlook.isPlaying, size: 32) }
        }
        .padding(.horizontal, 8).frame(maxHeight: .infinity)
        .background(one.colour, in: .rect(cornerRadius: 14))
      }
    }
    .padding(10)
    .containerBackground(Tone.ground, for: .widget)
  }
  private struct Picture: View {
    let one: Outlook.Begun
    var body: some View {
      if let data = one.picture, let image = UIImage(data: data) {
        Color.clear.overlay { Image(uiImage: image).resizable().scaledToFill() }.clipped()
      } else {
        one.colour.overlay(alignment: .bottom) { WidgetSea() }
      }
    }
  }
}
private struct PlayKey: View {
  let isOn: Bool
  var size: CGFloat = 40
  var body: some View {
    Button(intent: GoOn()) {
      GlyphShape(sign: isOn ? .pause : .play, filled: true).fill(Color(hex: 0xF5E8B2))
        .frame(width: size * 0.5, height: size * 0.5)
        .frame(width: size, height: size).background(Color(hex: 0x25243F), in: .circle)
    }
    .buttonStyle(.plain).accessibilityLabel(isOn ? "Pause" : "Play")
  }
}
/// Two waters at the foot of a widget.
private struct WidgetSea: View {
  var body: some View {
    ZStack(alignment: .bottom) {
      WaveShape(length: 90, height: 8).fill(Tone.peri).frame(height: 40)
      WaveShape(length: 70, height: 7, moved: 30).fill(Color(hex: 0x7E9AE2)).frame(height: 24)
    }
  }
}

/// What is here for when there is no signal.
struct RideWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "ride", provider: Provider()) { entry in
      let it = entry.outlook
      VStack(alignment: .leading, spacing: 0) {
        Text("\(it.stories)").font(Face.name(40))
        Text(it.stories == 1 ? "story" : "stories").font(Face.name(18))
        Text("and \(it.episodes) \(it.episodes == 1 ? "episode is" : "episodes are") here")
          .font(.system(size: 13, weight: .semibold)).foregroundStyle(Tone.soft)
        Spacer(minLength: 0)
      }
      .foregroundStyle(Tone.ink).padding(16)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .background(alignment: .bottom) { WidgetSea() }
      .background(alignment: .bottomTrailing) {
        SmallBoat(size: 42).padding(.trailing, 22).padding(.bottom, 28)
      }
      .widgetURL(URL(string: "cascade://here"))
      .containerBackground(Tone.ground, for: .widget)
    }
    .configurationDisplayName("For the ride")
    .description("How much is here for when there is no signal.")
    .supportedFamilies([.systemSmall])
    .contentMarginsDisabled()
  }
}

struct PlayingWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: PlayingActivity.self) { context in
      PlayingFace(state: context.state).padding(16)
        .activityBackgroundTint(Color(hex: 0x17172A)).activitySystemActionForegroundColor(.white)
        .widgetURL(URL(string: "cascade://episode/\(context.attributes.number)"))
    } dynamicIsland: { context in
      let state = context.state
      return DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) { PlayingFace(state: state) }
      } compactLeading: {
        SmallBoat(size: 22)
      } compactTrailing: {
        StillRiver(place: state.place, boat: 6, line: 4, colour: Color(hex: 0xF5E8B2).opacity(0.7))
          .frame(width: 62, height: 26)
      } minimal: {
        ZStack {
          Circle().stroke(.white.opacity(0.22), lineWidth: 2.5)
          Circle().trim(from: 0, to: state.place).stroke(
            Color(hex: 0xF5E8B2), style: .init(lineWidth: 2.5, lineCap: .round)
          )
          .rotationEffect(.degrees(-90))
          SmallBoat(size: 12)
        }
      }
      .widgetURL(URL(string: "cascade://episode/\(context.attributes.number)"))
    }
  }
}
/// Name, part, river, times and three keys, as held open and as on the Lock Screen.
private struct PlayingFace: View {
  let state: PlayingActivity.ContentState
  var body: some View {
    VStack(spacing: 4) {
      HStack(spacing: 10) {
        SmallBoat(size: 30)
        VStack(alignment: .leading, spacing: 0) {
          Text(state.title).font(Face.name(16)).lineLimit(1)
          if let part = state.part {
            Text(part).font(.system(size: 13, weight: .medium)).opacity(0.75).lineLimit(1)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      StillRiver(
        River(
          parts: state.parts.isEmpty ? [1] : state.parts, place: state.place, swing: 7, line: 9,
          heard: 3,
          boat: 12, inset: 12, ink: .white)
      )
      .frame(height: 36)
      HStack {
        times.frame(width: 62, alignment: .leading)
        Spacer()
        key("gobackward.15", "Back 15 seconds", Skip(-15))
        Button(intent: GoOn()) {
          GlyphShape(sign: state.isPlaying ? .pause : .play, filled: true).fill(
            Color(hex: 0x25243F)
          )
          .frame(width: 20, height: 20).frame(width: 42, height: 42)
          .background(Color(hex: 0xF5E8B2), in: .circle)
        }
        .buttonStyle(.plain).accessibilityLabel(state.isPlaying ? "Pause" : "Play")
        key("goforward.30", "Forward 30 seconds", Skip(30))
        Spacer()
        left.frame(width: 62, alignment: .trailing)
      }
      .font(.system(size: 13, weight: .semibold)).monospacedDigit()
    }
    .foregroundStyle(.white)
  }
  private var begun: Date { state.at.addingTimeInterval(-state.second / max(0.5, state.speed)) }
  private var ends: Date {
    state.at.addingTimeInterval((state.duration - state.second) / max(0.5, state.speed))
  }
  @ViewBuilder private var times: some View {
    if state.isPlaying, state.speed == 1, ends > begun {
      Text(timerInterval: begun...ends, countsDown: false)
    } else {
      Text(Self.clock(state.second))
    }
  }
  @ViewBuilder private var left: some View {
    if state.isPlaying, state.speed == 1, ends > begun {
      Text(timerInterval: begun...ends, countsDown: true).multilineTextAlignment(.trailing)
    } else {
      Text("-" + Self.clock(state.duration - state.second))
    }
  }
  static func clock(_ seconds: Double) -> String {
    let all = max(0, Int(seconds))
    let rest = all % 60
    return "\(all / 60):\(rest < 10 ? "0" : "")\(rest)"
  }
  private func key(_ sign: String, _ name: String, _ intent: Skip) -> some View {
    Button(intent: intent) {
      Image(systemName: sign).font(.system(size: 20, weight: .medium)).frame(width: 44, height: 42)
    }
    .buttonStyle(.plain).accessibilityLabel(name)
  }
}

struct ComingWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: ComingActivity.self) { context in
      ComingFace(state: context.state).padding(16)
        .activityBackgroundTint(Color(hex: 0x17172A)).activitySystemActionForegroundColor(.white)
        .widgetURL(URL(string: "cascade://here"))
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) { ComingFace(state: context.state) }
      } compactLeading: {
        SmallBoat(size: 22)
      } compactTrailing: {
        Ring(part: context.state.part).frame(width: 20, height: 20)
      } minimal: {
        Ring(part: context.state.part)
      }
      .widgetURL(URL(string: "cascade://here"))
    }
  }
}
private struct Ring: View {
  let part: Double
  var body: some View {
    ZStack {
      Circle().stroke(.white.opacity(0.22), lineWidth: 3)
      Circle().trim(from: 0, to: part).stroke(
        Color(hex: 0xB9C8F1), style: .init(lineWidth: 3, lineCap: .round)
      )
      .rotationEffect(.degrees(-90))
    }
    .padding(1.5).accessibilityLabel("\(Int(part * 100)) percent")
  }
}
private struct ComingFace: View {
  let state: ComingActivity.ContentState
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(state.title).font(Face.name(16)).lineLimit(1)
      Text(
        state.isHere
          ? "On this phone"
          : "Coming to this phone, \(Int(state.part * 100))%"
            + (state.more > 0
              ? ". \(state.more == 1 ? "One more" : "\(state.more) more") after it" : "")
      )
      .font(.system(size: 13, weight: .medium)).opacity(0.75)
      GeometryReader { room in
        let shore = max(20, room.size.width * state.part)
        ZStack(alignment: .leading) {
          Capsule().fill(Color(hex: 0x2B5458))
          Capsule().fill(Color(hex: 0xB2DFDE)).frame(width: shore)
          SmallBoat(size: 26).offset(x: min(room.size.width - 30, shore - 14), y: -6)
        }
      }
      .frame(height: 30)
    }
    .foregroundStyle(.white)
  }
}

struct GoOnControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "control-go-on") {
      ControlWidgetButton(action: GoOn()) { Label("Go on", systemImage: "play.fill") }
    }
    .displayName("Go on").description("Plays or pauses what you began last.")
  }
}
struct RideControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "control-ride") {
      ControlWidgetButton(action: FetchForRide()) {
        Label("Fetch for a ride", systemImage: "arrow.down.circle")
      }
    }
    .displayName("Fetch for a ride").description("Brings new stories and episodes to this phone.")
  }
}
