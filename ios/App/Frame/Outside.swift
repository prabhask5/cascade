import ActivityKit
import AppIntents
import Core
import Standards
import SwiftUI
import UIKit
import WidgetKit

/// What is seen of Cascade where the app is not: widgets, the Dynamic Island, the Lock Screen, Siri.
@MainActor enum Outside {
  private static var last: Outlook?
  private static var playing: Activity<PlayingActivity>?
  private static var coming: [Int: Activity<ComingActivity>] = [:]
  private static var pause: Task<Void, Never>?
  private static var lastTold: PlayingActivity.ContentState?

  /// Writes what the widgets show, and reloads them only where it is something else.
  static func write(_ store: Store, _ player: Player, isLocked: Bool, _ album: Album) {
    let library = store.library
    var new = Outlook()
    new.isLocked = isLocked
    new.isPlaying = player.isPlaying
    (new.stories, new.episodes) = store.ready
    let carry = library.carryOn
    if !isLocked {
      if let episode = carry.episode {
        let listen = library.listens[episode.number] ?? Listen(number: episode.number)
        new.begun.append(
          .init(
            id: "episode/\(episode.number)", title: episode.title,
            place: (listen.part(of: episode) * 100).rounded() / 100,
            minutesLeft: listen.minutesLeft(of: episode), kind: "episode",
            picture: small(album.now(.episode(episode.number), side: 430))))
      }
      for story in carry.stories.prefix(3) {
        new.begun.append(
          .init(
            id: "story/\(story.id)", title: story.title, place: (story.place * 100).rounded() / 100,
            minutesLeft: story.minutesLeft, kind: story.kind.rawValue,
            picture: small(album.now(.card(story.art), side: 200))))
      }
    }
    if new != last {
      last = new
      Standards.shared.set(new, for: Outlook.key)
      WidgetCenter.shared.reloadAllTimelines()
    }
    tell(player, isLocked: isLocked)
  }
  private static func small(_ image: UIImage?) -> Data? {
    guard let image else { return nil }
    let size = CGSize(width: 110, height: 110 * image.size.height / max(1, image.size.width))
    return image.preparingThumbnail(of: size)?.jpegData(compressionQuality: 0.6)
  }

  // MARK: The Live Activities

  static func tell(_ player: Player, isLocked: Bool) {
    guard !Motion.isStill, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    guard let episode = player.episode, player.isPlaying || playing != nil else { return end() }
    if let now = playing, now.attributes.number != episode.number { end() }
    let state = PlayingActivity.ContentState(
      title: isLocked ? "Cascade" : episode.title,
      part: isLocked ? nil : Playing.part(at: player.second, in: player.parts)?.title,
      second: player.second, duration: player.duration, isPlaying: player.isPlaying, at: Date(),
      speed: player.speed, parts: player.parts.map(\.minutes))
    if let was = lastTold, playing != nil, was.isPlaying == state.isPlaying, was.part == state.part,
      abs(
        was.second + (was.isPlaying ? state.at.timeIntervalSince(was.at) * was.speed : 0)
          - state.second) < 4
    {
      return
    }
    lastTold = state
    let content = ActivityContent(
      state: state, staleDate: player.isPlaying ? Date().addingTimeInterval(8 * 3600) : nil)
    if let playing {
      Task { await playing.update(content) }
    } else {
      playing = try? Activity.request(
        attributes: PlayingActivity(number: episode.number), content: content)
    }
    pause?.cancel()
    guard !player.isPlaying else { return }
    // (four minutes after a pause it goes)
    pause = Task {
      try? await Task.sleep(for: .seconds(240))
      if !Task.isCancelled { end() }
    }
  }
  private static func end() {
    guard let was = playing else { return }
    playing = nil
    lastTold = nil
    Task { await was.end(nil, dismissalPolicy: .immediate) }
  }
  /// What was left over when the app was ended.
  static func tidy() {
    Task {
      for one in Activity<PlayingActivity>.activities {
        await one.end(nil, dismissalPolicy: .immediate)
      }
      for one in Activity<ComingActivity>.activities {
        await one.end(nil, dismissalPolicy: .immediate)
      }
    }
  }
  static func tell(_ episodes: Episodes, _ library: Library) {
    guard !Motion.isStill, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    let all = episodes.all.values.filter { $0.step == .coming }.sorted { $0.number < $1.number }
    for (number, one) in coming where !all.contains(where: { $0.number == number }) {
      coming[number] = nil
      let isHere = episodes.all[number]?.step == .here
      let title = library.episodes[number]?.title ?? "Episode \(number)"
      Task {
        await one.end(
          .init(
            state: .init(title: title, part: isHere ? 1 : 0, more: 0, isHere: isHere),
            staleDate: nil),
          dismissalPolicy: isHere ? .after(.now + 4) : .immediate)
      }
    }
    // (one of them is shown, and how many more there are)
    guard let first = all.first else { return }
    let state = ComingActivity.ContentState(
      title: library.episodes[first.number]?.title ?? "Episode \(first.number)",
      part: (first.part * 50).rounded() / 50, more: all.count - 1, isHere: false)
    if let there = coming[first.number] {
      if there.content.state != state {
        Task { await there.update(.init(state: state, staleDate: nil)) }
      }
    } else if coming.isEmpty {
      coming[first.number] = try? Activity.request(
        attributes: ComingActivity(number: first.number),
        content: .init(state: state, staleDate: nil))
    }
  }

  /// What the keys outside do.
  static func join() {
    Deeds.goOn = {
      await Live.shared.start()
      Live.shared.goOn()
    }
    Deeds.by = { seconds in
      await Live.shared.start()
      Live.shared.desk.player.by(seconds)
    }
    Deeds.ride = {
      await Live.shared.start()
      _ = await Live.shared.store.fetchForRide()
      Live.shared.tellWidgets()
    }
    Deeds.stopIn = { minutes in
      await Live.shared.start()
      Live.shared.desk.player.sleep = .at(Date().addingTimeInterval(Double(minutes) * 60))
    }
  }
}

struct Phrases: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: GoOn(),
      phrases: ["Go on with my episode in \(.applicationName)", "Pause \(.applicationName)"],
      shortTitle: "Go on", systemImageName: "play.fill")
    AppShortcut(
      intent: FetchForRide(), phrases: ["Fetch for a ride with \(.applicationName)"],
      shortTitle: "Fetch for a ride", systemImageName: "arrow.down.circle")
    AppShortcut(
      intent: StopByItself(), phrases: ["Stop \(.applicationName) by itself"],
      shortTitle: "Stop by itself",
      systemImageName: "moon")
  }
}
