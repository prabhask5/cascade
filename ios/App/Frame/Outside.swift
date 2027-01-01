import ActivityKit
import AppIntents
import Core
import CoreSpotlight
import Standards
import SwiftUI
import UIKit
import WidgetKit

/// What is seen of Cascade where the app is not: widgets, the Dynamic Island, the Lock Screen, Siri.
@MainActor enum Outside {
  private static var last: Outlook?
  /// What is shown, by the system's name for it, and of which episode.
  private static var playing: (id: String, number: Int)?
  private static var coming: [Int: (id: String, state: ComingActivity.ContentState)] = [:]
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
  // MARK: Spotlight

  private static var found: [String: Int] = [:]
  private static var hasCleared = false
  /// Titles of what is on the phone, and the few words under them; never a text. Nothing of it while the lock is on.
  static func index(_ library: Library, isLocked: Bool, _ album: Album) {
    guard CSSearchableIndex.isIndexingAvailable() else { return }
    let index = CSSearchableIndex.default()
    if !hasCleared {
      // (what another day left: which that was is not kept)
      hasCleared = true
      index.deleteAllSearchableItems()
    }
    var new: [String: Int] = [:]
    var items: [CSSearchableItem] = []
    if !isLocked {
      for story in library.stories.values
      where library.texts.contains(story.id) && story.state != .removed {
        let mark = [story.title, story.blurb, story.label].hashValue
        new[story.id] = mark
        guard found[story.id] != mark else { continue }
        let about = CSSearchableItemAttributeSet(contentType: .text)
        about.title = story.title
        about.contentDescription = [story.label, story.blurb].filter { !$0.isEmpty }
          .joined(separator: ". ")
        about.thumbnailData = small(album.now(.card(story.art), side: 200))
        items.append(
          CSSearchableItem(
            uniqueIdentifier: story.id, domainIdentifier: "stories", attributeSet: about))
      }
    }
    let gone = found.keys.filter { new[$0] == nil }
    found = new
    if !gone.isEmpty { index.deleteSearchableItems(withIdentifiers: Array(gone)) }
    if !items.isEmpty { index.indexSearchableItems(items) }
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
    if let now = playing, now.number != episode.number { end() }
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
      Task { await update(PlayingActivity.self, playing.id, content) }
    } else if let new = try? Activity.request(
      attributes: PlayingActivity(number: episode.number), content: content)
    {
      playing = (new.id, episode.number)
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
    Task { await end(PlayingActivity.self, was.id, nil, .immediate) }
  }
  /// What was left over when the app was ended.
  static func tidy() {
    Task {
      await end(PlayingActivity.self, nil, nil, .immediate)
      await end(ComingActivity.self, nil, nil, .immediate)
    }
  }
  static func tell(_ episodes: Episodes, _ library: Library, isLocked: Bool) {
    guard !Motion.isStill, ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    let all = episodes.all.values.filter { $0.step == .coming }.sorted { $0.number < $1.number }
    for (number, one) in coming where !all.contains(where: { $0.number == number }) {
      coming[number] = nil
      let isHere = episodes.all[number]?.step == .here
      let title = isLocked ? "An episode" : library.episodes[number]?.title ?? "Episode \(number)"
      let last = ActivityContent(
        state: ComingActivity.ContentState(
          title: title, part: isHere ? 1 : 0, more: 0, isHere: isHere),
        staleDate: nil)
      Task {
        await end(ComingActivity.self, one.id, last, isHere ? .after(.now + 4) : .immediate)
      }
    }
    // (one of them is shown, and how many more there are)
    guard let first = all.first else { return }
    let state = ComingActivity.ContentState(
      title: isLocked
        ? "An episode" : library.episodes[first.number]?.title ?? "Episode \(first.number)",
      part: (first.part * 50).rounded() / 50, more: all.count - 1, isHere: false)
    let content = ActivityContent(state: state, staleDate: nil)
    if let there = coming[first.number] {
      guard there.state != state else { return }
      coming[first.number]?.state = state
      Task { await update(ComingActivity.self, there.id, content) }
    } else if coming.isEmpty,
      let new = try? Activity.request(
        attributes: ComingActivity(number: first.number), content: content)
    {
      coming[first.number] = (new.id, state)
    }
  }

  // (an activity is found anew each time: it may not be handed from one thread to another)
  nonisolated private static func update<Kind: ActivityAttributes>(
    _ kind: Kind.Type, _ id: String, _ content: ActivityContent<Kind.ContentState>
  ) async where Kind.ContentState: Sendable {
    for one in Activity<Kind>.activities where one.id == id { await one.update(content) }
  }
  nonisolated private static func end<Kind: ActivityAttributes>(
    _ kind: Kind.Type, _ id: String?, _ content: ActivityContent<Kind.ContentState>?,
    _ policy: ActivityUIDismissalPolicy
  ) async where Kind.ContentState: Sendable {
    for one in Activity<Kind>.activities where id == nil || one.id == id {
      await one.end(content, dismissalPolicy: policy)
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
