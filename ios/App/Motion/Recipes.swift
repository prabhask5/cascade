import Foundation

/// Three things make every sound: paper, water and one small wooden instrument. Nothing is a file.
nonisolated enum Sound: CaseIterable, Sendable {
  case paper, slide, fold, drop, plop, wave, bar, twoBars, lowBars, threeBars
}

/// What a sound is made of, written into samples once.
nonisolated struct Recipe {
  static let rate = 44_100.0
  private(set) var samples: [Float] = []
  private var chance: UInt64 = 0x9E37_79B9_7F4A_7C15

  init(_ sound: Sound) {
    switch sound {
    case .paper: noise(0, 90, 2600, 5200, 0.8, 0.22)
    case .slide: noise(0, 220, 1500, 4200, 0.7, 0.16)
    case .fold:
      noise(0, 50, 3200, 2200, 2, 0.32)
      noise(130, 50, 3600, 2400, 2, 0.3)
      noise(300, 70, 2400, 5200, 1.2, 0.26)
    case .drop:
      tone(0, 420, 1150, 90, 0.2)
      tone(50, 900, 1700, 50, 0.07)
    case .plop:
      tone(0, 190, 620, 130, 0.3)
      noise(20, 160, 900, 2600, 0.8, 0.09)
    case .wave:
      noise(0, 750, 320, 1500, 0.6, 0.24, low: true)
      noise(200, 600, 2400, 900, 0.5, 0.07)
    case .bar: bar(0, 523)
    case .twoBars:
      bar(0, 523)
      bar(90, 784)
    case .lowBars:
      bar(0, 262, 0.24)
      bar(100, 233, 0.24)
    case .threeBars:
      bar(0, 523)
      bar(80, 659)
      bar(160, 784)
    }
  }

  private mutating func room(_ from: Double, _ length: Double) -> Range<Int> {
    let begin = Int(from / 1000 * Self.rate)
    let end = begin + Int(length / 1000 * Self.rate)
    if samples.count < end { samples += [Float](repeating: 0, count: end - samples.count) }
    return begin..<end
  }
  private mutating func random() -> Double {
    chance ^= chance << 13
    chance ^= chance >> 7
    chance ^= chance << 17
    return Double(chance >> 11) / Double(UInt64(1) << 53)
  }
  private mutating func bar(_ at: Double, _ pitch: Double, _ level: Double = 0.2) {
    tone(at, pitch, pitch * 0.995, 220, level)
    tone(at, pitch * 3.93, pitch * 3.9, 70, 0.07)
    noise(at, 12, 2600, 1800, 1, 0.1)
  }
  private mutating func tone(
    _ at: Double, _ from: Double, _ to: Double, _ length: Double, _ level: Double
  ) {
    let room = room(at, length)
    var phase = 0.0
    for (n, sample) in room.enumerated() {
      let t = Double(n) / Double(room.count)
      phase += 2 * .pi * from * pow(to / from, t) / Self.rate
      let rise = min(1, Double(n) / (0.006 * Self.rate))
      samples[sample] += Float(sin(phase) * level * rise * pow(0.001, t) * (1 - t))
    }
  }
  private mutating func noise(
    _ at: Double, _ length: Double, _ from: Double, _ to: Double, _ q: Double, _ level: Double,
    low: Bool = false
  ) {
    let room = room(at, length)
    var (x1, x2, y1, y2) = (0.0, 0.0, 0.0, 0.0)
    for (n, sample) in room.enumerated() {
      let t = Double(n) / Double(room.count)
      let w = 2 * Double.pi * from * pow(to / from, t) / Self.rate
      let alpha = sin(w) / (2 * q)
      let x = (random() * 2 - 1) * (0.6 + 0.4 * random())
      let (b0, b1, b2) =
        low ? ((1 - cos(w)) / 2, 1 - cos(w), (1 - cos(w)) / 2) : (alpha, 0, -alpha)
      let y = (b0 * x + b1 * x1 + b2 * x2 + 2 * cos(w) * y1 - (1 - alpha) * y2) / (1 + alpha)
      (x2, x1, y2, y1) = (x1, x, y1, y)
      let loud = t < 0.12 ? t / 0.12 : pow(0.001, (t - 0.12) / 0.88)
      samples[sample] += Float(y * level * loud)
    }
  }
}
