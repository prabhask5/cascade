import AppIntents
import Foundation

// What can be done from outside: a widget, a control, the Lock Screen, Siri. The app is started for it, unseen where
// that is enough. What each does is given by the app at its start; in a widget's own process it is never run.

@MainActor enum Deeds {
  static var goOn: @MainActor () async -> Void = {}
  static var by: @MainActor (Double) async -> Void = { _ in }
  static var ride: @MainActor () async -> Void = {}
  static var stopIn: @MainActor (Int) async -> Void = { _ in }
}

struct GoOn: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Go on with my episode"
  static let description = IntentDescription("Plays what you began last, or pauses it.")
  init() {}
  func perform() async throws -> some IntentResult {
    await Deeds.goOn()
    return .result()
  }
}
struct Skip: AudioPlaybackIntent {
  static let title: LocalizedStringResource = "Skip"
  static let isDiscoverable = false
  @Parameter(title: "Seconds") var seconds: Int
  init() { seconds = 30 }
  init(_ seconds: Int) { self.seconds = seconds }
  func perform() async throws -> some IntentResult {
    await Deeds.by(Double(seconds))
    return .result()
  }
}
struct FetchForRide: AppIntent {
  static let title: LocalizedStringResource = "Fetch for a ride"
  static let description = IntentDescription("Brings new stories and the next episodes of My list to this phone.")
  init() {}
  func perform() async throws -> some IntentResult {
    await Deeds.ride()
    return .result()
  }
}
struct StopByItself: AppIntent {
  static let title: LocalizedStringResource = "Stop by itself"
  static let description = IntentDescription("Stops the episode after so many minutes. Your place is kept.")
  @Parameter(title: "Minutes", default: 30, inclusiveRange: (1, 180)) var minutes: Int
  init() {}
  func perform() async throws -> some IntentResult {
    await Deeds.stopIn(minutes)
    return .result()
  }
}
