import AVFoundation
import CoreHaptics
import UIKit

/// Short and quiet. The silent switch keeps them still, and what somebody listens to goes on.
final class Sounds {
  static let shared = Sounds()
  /// The switch in Settings.
  var isOn = true
  /// An episode plays: then only the haptics speak.
  var isQuiet = false

  private let engine = AVAudioEngine()
  private var players: [AVAudioPlayerNode] = []
  private var made: [Sound: AVAudioPCMBuffer] = [:]
  private var last: [Sound: Date] = [:]
  private var next = 0
  private var isReady = false
  private var rests: Task<Void, Never>?

  /// Makes all of them, away from the main thread. Once, when the first page is there.
  func prepare() async {
    guard !isReady, !Motion.isStill else { return }
    isReady = true
    guard let format = AVAudioFormat(standardFormatWithSampleRate: Recipe.rate, channels: 1) else {
      return
    }
    for (sound, samples) in await Self.recipes() {
      guard
        let buffer = AVAudioPCMBuffer(
          pcmFormat: format, frameCapacity: AVAudioFrameCount(samples.count)),
        let room = buffer.floatChannelData?[0]
      else { continue }
      buffer.frameLength = AVAudioFrameCount(samples.count)
      samples.withUnsafeBufferPointer { from in
        if let first = from.baseAddress { room.update(from: first, count: from.count) }
      }
      made[sound] = buffer
    }
    for _ in 0..<5 {
      let player = AVAudioPlayerNode()
      engine.attach(player)
      guard (try? engine.connectNode(player, to: engine.mainMixerNode, format: format)) != nil
      else { return }
      players.append(player)
    }
    engine.mainMixerNode.outputVolume = 0.5
  }
  @concurrent private nonisolated static func recipes() async -> [(Sound, [Float])] {
    Sound.allCases.map { ($0, Recipe($0).samples) }
  }

  func play(_ sound: Sound) {
    guard isOn, !isQuiet, let buffer = made[sound], !players.isEmpty else { return }
    let now = Date()
    if let was = last[sound], now.timeIntervalSince(was) < 0.05 { return }
    last[sound] = now
    if !engine.isRunning {
      try? AVAudioSession.sharedInstance().setCategory(.ambient, options: .mixWithOthers)
      guard (try? engine.start()) != nil else { return }
    }
    let player = players[next]
    next = (next + 1) % players.count
    player.scheduleBuffer(buffer, at: nil, options: .interrupts)
    try? player.playAudio()
    rests?.cancel()
    rests = Task {
      try? await Task.sleep(for: .seconds(2))
      if !Task.isCancelled { engine.pause() }
    }
  }
  /// Before an episode plays: the session is the player's then.
  func letGo() {
    rests?.cancel()
    engine.stop()
  }
}

final class Haptics {
  enum Feel { case tick, tap, thud, rise, success, warning, error }
  static let shared = Haptics()
  /// The switch in Settings.
  var isOn = true

  private let chosen = UISelectionFeedbackGenerator()
  private let light = UIImpactFeedbackGenerator(style: .light)
  private let soft = UIImpactFeedbackGenerator(style: .soft)
  private let told = UINotificationFeedbackGenerator()
  private var engine: CHHapticEngine?

  func play(_ feel: Feel) {
    guard isOn, !Motion.isStill else { return }
    switch feel {
    case .tick: chosen.selectionChanged()
    case .tap: light.impactOccurred(intensity: 0.6)
    case .thud:
      soft.impactOccurred(intensity: 0.9)
      Task {
        try? await Task.sleep(for: .milliseconds(60))
        soft.impactOccurred(intensity: 0.4)
      }
    case .rise: rise()
    case .success: told.notificationOccurred(.success)
    case .warning: told.notificationOccurred(.warning)
    case .error: told.notificationOccurred(.error)
    }
  }
  private func rise() {
    guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { return }
    do {
      if engine == nil {
        let made = try CHHapticEngine()
        made.playsHapticsOnly = true
        made.isAutoShutdownEnabled = true
        made.resetHandler = { Task { @MainActor in Haptics.shared.engine = nil } }
        engine = made
      }
      guard let engine else { return }
      try engine.start()
      let hum = CHHapticEvent(
        eventType: .hapticContinuous,
        parameters: [
          .init(parameterID: .hapticIntensity, value: 1),
          .init(parameterID: .hapticSharpness, value: 0.3),
        ], relativeTime: 0, duration: 0.35)
      let strong = CHHapticParameterCurve(
        parameterID: .hapticIntensityControl,
        controlPoints: [.init(relativeTime: 0, value: 0.2), .init(relativeTime: 0.35, value: 0.8)],
        relativeTime: 0)
      let sharp = CHHapticParameterCurve(
        parameterID: .hapticSharpnessControl,
        controlPoints: [.init(relativeTime: 0, value: 0), .init(relativeTime: 0.35, value: 0.3)],
        relativeTime: 0)
      let pattern = try CHHapticPattern(events: [hum], parameterCurves: [strong, sharp])
      try engine.makePlayer(with: pattern).start(atTime: CHHapticTimeImmediate)
    } catch { engine = nil }
  }
}
