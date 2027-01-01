import AVFoundation
import Core
import MediaPlayer
import UIKit
import Wire

/// The player: one for as long as the app is open. It knows nothing of the screen. The place is kept every five seconds
/// and each time it stops, and what plays goes on behind other apps and on the Lock Screen.
@MainActor @Observable final class Player {
  private(set) var episode: Episode?
  /// Sound is heard.
  private(set) var isPlaying = false
  /// Play was pressed. Between that and sound it waits.
  private(set) var wantsToPlay = false
  private(set) var waits = false
  /// Play was pressed for this one before any of it was to be had.
  private(set) var wished: Int?
  private(set) var second = 0.0
  private(set) var duration = 0.0
  private(set) var parts: [Playing.Part] = []
  var sleep: Playing.Sleep?
  /// Heard further on another device: which one is meant?
  private(set) var ask: Playing.Ask?
  private(set) var trouble: String?
  private(set) var speed = 1.0
  /// 0 to 1, of the sound itself. Read by what moves with it, and not watched.
  @ObservationIgnored private(set) var loudness = 0.0

  /// What the player asks of the rest of the app.
  struct Hooks {
    /// The file on this iPhone.
    var file: @MainActor (Int) -> URL? = { _ in nil }
    /// Where it is to be had with signal.
    var away: @MainActor (Int) -> AVURLAsset? = { _ in nil }
    var hasSignal: @MainActor () -> Bool = { true }
    var listen: @MainActor (Int) -> Listen? = { _ in nil }
    /// `base`: the row it took its place from. Answers the one to go on from.
    var keeps:
      @MainActor (_ number: Int, _ second: Double, _ duration: Double, _ base: Moment) -> Moment =
        { _, _, _, base in base }
    /// Whether nothing of what is heard may be read outside the app.
    var isPrivate: @MainActor () -> Bool = { false }
    var heard: @MainActor (Int) -> Void = { _ in }
    /// Has the server get it, and brings it here.
    var fetch: @MainActor (Int) -> Void = { _ in }
    /// Its picture for the Lock Screen.
    var picture: @MainActor (Int) async -> UIImage? = { _ in nil }
    /// Said where the player is not seen.
    var says: @MainActor (String) -> Void = { _ in }
    /// The widgets and the Live Activity are told.
    var told: @MainActor () -> Void = {}
  }
  @ObservationIgnored var hooks = Hooks()
  /// What this iPhone is called in the row of an episode.
  @ObservationIgnored var device = ""

  @ObservationIgnored private let sound = AVPlayer()
  @ObservationIgnored private let meter = Meter()
  @ObservationIgnored private var clock: Any?
  @ObservationIgnored private var watches: [NSKeyValueObservation] = []
  @ObservationIgnored private var kept = Date.distantPast
  @ObservationIgnored private var isSeeking = false
  @ObservationIgnored private var hasControls = false
  @ObservationIgnored private var waiting: Task<Void, Never>?
  @ObservationIgnored private var art: MPMediaItemArtwork?
  @ObservationIgnored private var wasCut = false
  /// When the system stopped it by itself, which is told a moment before or after the reason.
  @ObservationIgnored private var fellSilent: Date?
  /// The `at` of the row its place is from.
  @ObservationIgnored private var tookAt = Moment.never
  /// Whether what is in it ever gave a sound.
  @ObservationIgnored private var hasSounded = false

  init() {
    sound.allowsExternalPlayback = false
    sound.automaticallyWaitsToMinimizeStalling = true
  }

  // MARK: What is in it

  /// Puts an episode in the player, at the place it was left.
  func load(_ new: Episode) {
    if episode?.number == new.number {
      // (its parts may have come meanwhile)
      episode = new
      parts = Playing.parts(of: new, duration: duration)
      if sound.currentItem != nil { return }
    } else {
      keep()
      sound.pause()
      wantsToPlay = false
      isPlaying = false
      sleep = nil
      wished = nil
    }
    let listen = hooks.listen(new.number)
    episode = new
    duration = listen?.duration ?? Double(new.minutes ?? 0) * 60
    second = Playing.start(listen)
    tookAt = listen?.at ?? .never
    other = nil
    parts = Playing.parts(of: new, duration: duration)
    ask = Playing.asks(listen, device: device)
    trouble = nil
    sound.replaceCurrentItem(with: nil)
    watches = []
    art = nil
    // (one that is not here is asked for when it is played, and not because the app was opened)
    if hooks.file(new.number) != nil { take() }
    describe()
    hooks.told()
  }

  /// The row of another device's that came while this one played: it is asked which place is meant, and until then
  /// neither takes the other's.
  @ObservationIgnored private var other: (at: Moment, since: Double)?

  /// Another device was somewhere else. While nothing plays here, its place is the one.
  func looksAgain() {
    guard let episode, let listen = hooks.listen(episode.number), listen.at != tookAt,
      listen.at != other?.at
    else { return }
    guard listen.device != device || listen.heard else {
      tookAt = listen.at
      return
    }
    if wantsToPlay || isPlaying || other != nil {
      // (a place close by is no question)
      guard abs(listen.second - second) > 15, !listen.heard else {
        (tookAt, other) = (listen.at, nil)
        return
      }
      other = (listen.at, other?.since ?? second)
      ask = .init(here: second, there: listen.second)
      return
    }
    tookAt = listen.at
    second = Playing.start(listen)
    ask = Playing.asks(listen, device: device)
    seekSound(to: second)
    tell()
  }
  /// The place of this one is meant: it was chosen, or a minute was heard from it since the other was known.
  private func isMeant() {
    guard let was = other else { return }
    (tookAt, other, ask) = (was.at, nil, nil)
  }

  /// The file, or its address. False when neither is to be had.
  @discardableResult private func take() -> Bool {
    guard let number = episode?.number else { return false }
    let file = hooks.file(number)
    guard
      let asset = file.map({ AVURLAsset(url: $0) })
        ?? (hooks.hasSignal() ? hooks.away(number) : nil)
    else { return false }
    hasSounded = false
    let item = AVPlayerItem(asset: asset)
    item.audioTimePitchAlgorithm = .timeDomain
    if file != nil { meter.listen(to: item) }
    watches = [
      item.observe(\.status) { [weak self] item, _ in
        let (status, length) = (item.status, item.duration.seconds)
        Task { @MainActor in self?.became(status, length) }
      },
      sound.observe(\.timeControlStatus) { [weak self] player, _ in
        let status = player.timeControlStatus
        Task { @MainActor in self?.now(status) }
      },
    ]
    NotificationCenter.default.removeObserver(self)
    for (name, what) in [
      (AVPlayerItem.didPlayToEndTimeNotification, #selector(ended)),
      (AVPlayerItem.failedToPlayToEndTimeNotification, #selector(broke)),
    ] { NotificationCenter.default.addObserver(self, selector: what, name: name, object: item) }
    for (name, what) in [
      (AVAudioSession.didBecomeInactiveNotification, #selector(cut)),
      (AVAudioSession.resumptionRecommendationNotification, #selector(resumes)),
    ] { NotificationCenter.default.addObserver(self, selector: what, name: name, object: nil) }
    sound.replaceCurrentItem(with: item)
    sound.defaultRate = Float(speed)
    if second > 0 { seekSound(to: second) }
    if clock == nil {
      clock = sound.addPeriodicTimeObserver(
        forInterval: CMTime(value: 1, timescale: 4), queue: .main
      ) { [weak self] time in MainActor.assumeIsolated { self?.tick(time.seconds) } }
    }
    return true
  }

  // MARK: Played and stopped

  func play(_ new: Episode? = nil) {
    if let new { load(new) }
    guard let episode else { return }
    looksAgain()
    // (a time that has passed meanwhile would stop it at once)
    if let sleep, sleep.isOver(now: Date(), second: second) { self.sleep = nil }
    wantsToPlay = true
    trouble = nil
    if sound.currentItem == nil || sound.currentItem?.status == .failed, !take() {
      guard hooks.hasSignal() else {
        wantsToPlay = false
        fails("It is not on this phone, and there is no signal.")
        return
      }
      return wish(episode)
    }
    controls()
    let session = AVAudioSession.sharedInstance()
    Sounds.shared.letGo()
    do {
      try session.setCategory(.playback, mode: .spokenAudio, policy: .longFormAudio)
      try session.setActive(true)
    } catch {
      try? session.setCategory(.playback, mode: .spokenAudio)
      try? session.setActive(true)
    }
    sound.defaultRate = Float(speed)
    sound.play()
    sayIfItWaits()
    tell()
    hooks.told()
  }
  func pause() {
    wantsToPlay = false
    wished = nil
    (wasCut, fellSilent) = (false, nil)
    sound.pause()
    waits = false
  }
  func toggle() {
    if wantsToPlay {
      Haptics.shared.play(.tap)
      pause()
      Sounds.shared.play(.lowBars)
    } else {
      Haptics.shared.play(.tap)
      Sounds.shared.play(.bar)
      play()
    }
  }
  /// The server has to get it first. It plays as soon as it comes, if it is still wished for.
  private func wish(_ episode: Episode) {
    wished = episode.number
    wantsToPlay = true
    waits = true
    fails("The server is getting it. It plays as soon as it comes.")
    hooks.fetch(episode.number)
  }
  /// Some of it can be had now.
  func came(_ number: Int) {
    guard wished == number, episode?.number == number else { return }
    wished = nil
    play()
  }
  /// It could not be had.
  func failed(_ number: Int, _ why: String) {
    guard wished == number else { return }
    wished = nil
    wantsToPlay = false
    waits = false
    fails(why)
  }
  private func fails(_ why: String) {
    trouble = why
    hooks.says(why)
  }
  /// What the downloads say of the one that is wished for.
  func hears(_ all: [Int: Download]) {
    guard let wished, let one = all[wished], one.step == .failed else { return }
    failed(wished, one.message ?? "It could not be had.")
  }
  /// The file is gone from this iPhone: what plays goes on from the server.
  func dropped(_ number: Int) {
    guard episode?.number == number, !isPlaying else { return }
    sound.replaceCurrentItem(with: nil)
  }

  func seek(to at: Double) {
    let to = max(0, duration > 0 ? min(at, duration - 0.5) : at)
    second = to
    isMeant()
    ask = nil
    seekSound(to: to)
    keep(now: true)
    tell()
  }
  func by(_ seconds: Double) { seek(to: second + seconds) }
  private func seekSound(to at: Double) {
    guard sound.currentItem != nil else { return }
    isSeeking = true
    sound.seek(
      to: CMTime(seconds: at, preferredTimescale: 600), toleranceBefore: .zero,
      toleranceAfter: CMTime(value: 1, timescale: 4)
    ) { [weak self] _ in Task { @MainActor in self?.isSeeking = false } }
  }
  func setSpeed(_ new: Double) {
    guard new != speed else { return }
    speed = new
    sound.defaultRate = Float(new)
    if sound.rate > 0 { sound.rate = Float(new) }
    tell()
  }
  func close() {
    keep()
    pause()
    sound.replaceCurrentItem(with: nil)
    episode = nil
    second = 0
    duration = 0
    parts = []
    sleep = nil
    ask = nil
    trouble = nil
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    hooks.told()
  }

  // MARK: What the sound says

  private func became(_ status: AVPlayerItem.Status, _ length: Double) {
    switch status {
    case .readyToPlay:
      guard length.isFinite, length > 0 else { return }
      duration = length
      if let episode { parts = Playing.parts(of: episode, duration: length) }
      describe()
    case .failed: if wantsToPlay { stopped() }
    default: break
    }
  }
  private func now(_ status: AVPlayer.TimeControlStatus) {
    let was = isPlaying
    isPlaying = status == .playing
    Sounds.shared.isQuiet = isPlaying
    switch status {
    case .playing:
      hasSounded = true
      waiting?.cancel()
      waits = false
      trouble = nil
    case .paused:
      // (iOS stopped it: a call, or the headphones were pulled out)
      if wantsToPlay, wished == nil, !isSeeking, was {
        wantsToPlay = false
        fellSilent = Date()
      }
      if was { keep(now: true) }
      loudness = 0
    default: sayIfItWaits()
    }
    if was != isPlaying {
      tell()
      hooks.told()
    }
  }
  private func sayIfItWaits() {
    waiting?.cancel()
    waiting = Task {
      try? await Task.sleep(for: .milliseconds(120))
      if !Task.isCancelled, wantsToPlay, !isPlaying { waits = true }
    }
  }
  private func tick(_ time: Double) {
    guard episode != nil, !isSeeking, time.isFinite, sound.currentItem != nil else { return }
    let was = Playing.part(at: second, in: parts)?.id
    second = time
    loudness += (meter.level - loudness) * 0.8
    if isPlaying, let now = Playing.part(at: time, in: parts)?.id, let was, now == was + 1 {
      Haptics.shared.play(.tick)
    }
    if let sleep, isPlaying, sleep.isOver(now: Date(), second: time) {
      self.sleep = nil
      pause()
    }
    if isPlaying, let other, abs(time - other.since) > 60 { isMeant() }
    if isPlaying, Date().timeIntervalSince(kept) > Playing.keepsEvery { keep() }
  }
  // (told on whatever thread the sound was on)
  @objc nonisolated private func ended() { Task { @MainActor in isOver() } }
  private func isOver() {
    guard let episode else { return }
    wantsToPlay = false
    isPlaying = false
    sleep = nil
    hooks.heard(episode.number)
    // (nothing came after it: Play begins it again)
    if self.episode?.number == episode.number {
      second = 0
      seekSound(to: 0)
    }
    tell()
    hooks.told()
  }
  @objc nonisolated private func broke() { Task { @MainActor in stopped() } }
  private func stopped() {
    guard let episode else { return }
    let number = episode.number
    // (an address that never gave a sound: the server does not have it yet)
    if hooks.file(number) == nil, hooks.hasSignal(), !hasSounded, wished == nil {
      sound.replaceCurrentItem(with: nil)
      return wish(episode)
    }
    wantsToPlay = false
    isPlaying = false
    waits = false
    fails(
      hooks.file(number) != nil
        ? "The sound stopped. Press play to go on."
        : hooks.hasSignal()
          ? "It could not be played. Try again with signal."
          : "It is not on this phone, and there is no signal.")
    sound.replaceCurrentItem(with: nil)
    Haptics.shared.play(.error)
    tell()
    hooks.told()
  }
  /// A call, or another app that plays.
  @objc nonisolated private func cut() {
    Task { @MainActor in
      let justNow = fellSilent.map { Date().timeIntervalSince($0) < 3 } ?? false
      wasCut = isPlaying || wantsToPlay || justNow
    }
  }
  /// It is over, and iOS says that going on is right.
  @objc nonisolated private func resumes() {
    Task { @MainActor in
      if wasCut { play() }
      wasCut = false
    }
  }
  private func keep(now: Bool = false) {
    guard let episode, second >= 1 || now, sound.currentItem != nil || now else { return }
    kept = Date()
    tookAt = hooks.keeps(episode.number, second, duration, tookAt)
  }
  /// The app goes out of sight.
  func keepPlace() { if isPlaying { keep(now: true) } }

  // MARK: The Lock Screen

  private func controls() {
    guard !hasControls else { return }
    hasControls = true
    let all = MPRemoteCommandCenter.shared()
    func on(_ command: MPRemoteCommand, _ run: @escaping @MainActor (MPRemoteCommandEvent) -> Void)
    {
      command.isEnabled = true
      command.addTarget { event in
        MainActor.assumeIsolated { run(event) }
        return .success
      }
    }
    on(all.playCommand) { [weak self] _ in self?.play() }
    on(all.pauseCommand) { [weak self] _ in self?.pause() }
    on(all.togglePlayPauseCommand) { [weak self] _ in
      guard let self else { return }
      if wantsToPlay { pause() } else { play() }
    }
    all.skipBackwardCommand.preferredIntervals = [15]
    all.skipForwardCommand.preferredIntervals = [30]
    on(all.skipBackwardCommand) { [weak self] _ in self?.by(-15) }
    on(all.skipForwardCommand) { [weak self] _ in self?.by(30) }
    on(all.changePlaybackPositionCommand) { [weak self] event in
      if let event = event as? MPChangePlaybackPositionCommandEvent {
        self?.seek(to: event.positionTime)
      }
    }
    all.nextTrackCommand.isEnabled = false
    all.previousTrackCommand.isEnabled = false
  }
  private func describe() {
    guard let number = episode?.number else { return }
    tell()
    guard art == nil else { return }
    Task {
      guard let image = await hooks.picture(number), episode?.number == number else { return }
      art = Self.artwork(image)
      tell()
    }
  }
  /// (the system asks for it on a queue of its own)
  nonisolated private static func artwork(_ image: UIImage) -> MPMediaItemArtwork {
    MPMediaItemArtwork(boundsSize: image.size) { _ in image }
  }
  /// The lock was switched: titles come or go.
  func tellsAgain() { tell() }
  private func tell() {
    guard let episode, hasControls else { return }
    let isPrivate = hooks.isPrivate()
    var info: [String: Any] = [
      MPMediaItemPropertyTitle: isPrivate ? "Cascade" : episode.title,
      MPMediaItemPropertyArtist: isPrivate
        ? "" : "This American Life, episode \(episode.number)",
      MPMediaItemPropertyPlaybackDuration: duration,
      MPNowPlayingInfoPropertyElapsedPlaybackTime: second,
      MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? speed : 0,
      MPNowPlayingInfoPropertyDefaultPlaybackRate: speed,
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
    ]
    if let art, !isPrivate { info[MPMediaItemPropertyArtwork] = art }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }

  #if STEPS
    /// For a test: so far it was heard.
    func hears(upTo second: Double) {
      (isPlaying, wantsToPlay) = (true, true)
      self.second = second
      if let other, abs(second - other.since) > 60 { isMeant() }
      keep(now: true)
    }
    func falls() { (isPlaying, wantsToPlay) = (false, false) }
    /// As a step of the demo shows it, with no sound behind it.
    func pretend(
      _ episode: Episode, second: Double, plays: Bool, waits: Bool = false, trouble: String? = nil,
      ask: Playing.Ask? = nil, sleep: Playing.Sleep? = nil, speed: Double = 1.2
    ) {
      self.episode = episode
      duration = Double(episode.minutes ?? 53) * 60
      self.second = second
      parts = Playing.parts(of: episode, duration: duration)
      isPlaying = plays
      wantsToPlay = plays || waits
      self.waits = waits
      self.trouble = trouble
      self.ask = ask
      self.sleep = sleep
      self.speed = speed
      loudness = 0.5
    }
  #endif
}

/// How loud the sound is, taken from it while it passes: 0 to 1. Only of a file, which is what iOS lets one hear.
nonisolated final class Meter: @unchecked Sendable {
  // (written on the thread of the sound and read on the main one; a torn value would be a wave a little higher)
  private let value = UnsafeMutablePointer<Float>.allocate(capacity: 1)
  init() { value.initialize(to: 0) }
  deinit { value.deallocate() }
  var level: Double { Double(value.pointee) }

  /// (written outside of any actor: the system calls these on the thread of the sound, and a closure of the main
  /// actor's ends the app there)
  private static func calls(_ value: UnsafeMutablePointer<Float>) -> MTAudioProcessingTapCallbacks {
    MTAudioProcessingTapCallbacks(
      version: kMTAudioProcessingTapCallbacksVersion_0,
      clientInfo: UnsafeMutableRawPointer(value),
      init: { _, info, storage in storage.pointee = info }, finalize: nil, prepare: nil,
      unprepare: nil,
      process: { tap, frames, _, buffers, out, flags in
        guard MTAudioProcessingTapGetSourceAudio(tap, frames, buffers, flags, nil, out) == noErr
        else { return }
        let level = MTAudioProcessingTapGetStorage(tap).assumingMemoryBound(to: Float.self)
        var sum: Float = 0
        var count = 0
        for buffer in UnsafeMutableAudioBufferListPointer(buffers) {
          guard let data = buffer.mData?.assumingMemoryBound(to: Float.self) else { continue }
          let all = Int(buffer.mDataByteSize) / MemoryLayout<Float>.size
          for at in stride(from: 0, to: all, by: 8) { sum += data[at] * data[at] }
          count += all / 8
        }
        let loud = count > 0 ? min(1, (sum / Float(count)).squareRoot() * 5) : 0
        level.pointee += (loud - level.pointee) * 0.3
      })
  }

  func listen(to item: AVPlayerItem) {
    let asset = item.asset
    let value = value
    Task { @MainActor in
      guard let track = try? await asset.loadTracks(withMediaType: .audio).first else { return }
      var calls = Self.calls(value)
      var tap: MTAudioProcessingTap?
      guard
        MTAudioProcessingTapCreate(
          kCFAllocatorDefault, &calls, kMTAudioProcessingTapCreationFlag_PostEffects, &tap)
          == noErr,
        let tap
      else { return }
      let input = AVMutableAudioMixInputParameters(track: track)
      input.audioTapProcessor = tap
      let mix = AVMutableAudioMix()
      mix.inputParameters = [input]
      item.audioMix = mix
    }
  }
}
