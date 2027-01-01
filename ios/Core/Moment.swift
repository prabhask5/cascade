import Foundation

/// A time as the server wrote it, and as it is compared. What the server counts finer than a thousandth of a second
/// stays in `raw`, because it is sent back as it came.
public struct Moment: Hashable, Comparable, Sendable {
  public let raw: String
  /// Thousandths of a second since 1970; before everything for `-infinity`.
  public let ms: Double

  public static let never = Moment("-infinity")

  public init(_ raw: String) {
    self.raw = raw
    ms = Self.parse(raw) ?? -.infinity
  }
  public init(_ date: Date) {
    self.init(ms: (date.timeIntervalSince1970 * 1000).rounded(.down))
  }
  public init(ms: Double) {
    self.ms = ms
    raw = Self.text(ms)
  }

  /// Nil for one that never was.
  public var date: Date? { ms.isFinite ? Date(timeIntervalSince1970: ms / 1000) : nil }

  public static func < (a: Moment, b: Moment) -> Bool { a.ms < b.ms }
  /// The same moment, however it was written.
  public static func == (a: Moment, b: Moment) -> Bool { a.ms == b.ms }
  public func hash(into hasher: inout Hasher) { hasher.combine(ms) }

  // By hand: a library of ten thousand stories is read at every start, and a formatter takes a second for that.
  private static func parse(_ text: String) -> Double? {
    let all = Array(text.utf8)
    guard all.count >= 10 else { return nil }
    func number(_ from: Int, _ count: Int) -> Int? {
      guard from + count <= all.count else { return nil }
      var out = 0
      for byte in all[from..<(from + count)] {
        guard byte >= 48, byte <= 57 else { return nil }
        out = out * 10 + Int(byte - 48)
      }
      return out
    }
    guard let year = number(0, 4), all[4] == 45, let month = number(5, 2), all[7] == 45,
      let day = number(8, 2), (1...12).contains(month), (1...31).contains(day)
    else { return nil }
    var ms = Double(days(year, month, day)) * 86_400_000
    guard all.count > 10 else { return ms }
    guard all[10] == 84 || all[10] == 32, let hour = number(11, 2), let minute = number(14, 2)
    else { return nil }
    ms += Double(hour * 3600 + minute * 60) * 1000
    var at = 16
    if at < all.count, all[at] == 58 {
      guard let second = number(17, 2) else { return nil }
      ms += Double(second) * 1000
      at = 19
      if at < all.count, all[at] == 46 {
        at += 1
        var worth = 100.0
        while at < all.count, all[at] >= 48, all[at] <= 57 {
          if worth >= 1 { ms += Double(all[at] - 48) * worth }
          worth /= 10
          at += 1
        }
      }
    }
    guard at < all.count, all[at] == 43 || all[at] == 45 else { return ms }
    let back: Double = all[at] == 43 ? -1 : 1
    guard let hours = number(at + 1, 2) else { return nil }
    let colon = at + 3 < all.count && all[at + 3] == 58
    let minutes = number(at + (colon ? 4 : 3), 2) ?? 0
    return ms + back * Double(hours * 60 + minutes) * 60_000
  }

  /// Days since 1970 of a day in the calendar.
  private static func days(_ year: Int, _ month: Int, _ day: Int) -> Int {
    let y = month <= 2 ? year - 1 : year
    let era = (y >= 0 ? y : y - 399) / 400
    let ofEra = y - era * 400
    let ofYear = (153 * (month + (month > 2 ? -3 : 9)) + 2) / 5 + day - 1
    return era * 146_097 + ofEra * 365 + ofEra / 4 - ofEra / 100 + ofYear - 719_468
  }

  private static func text(_ ms: Double) -> String {
    guard ms.isFinite else { return "-infinity" }
    let whole = Int64(ms)
    let day = Int((Double(whole) / 86_400_000).rounded(.down))
    let left = Int(whole - Int64(day) * 86_400_000)
    let z = day + 719_468
    let era = (z >= 0 ? z : z - 146_096) / 146_097
    let doe = z - era * 146_097
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    let mp = (5 * doy + 2) / 153
    let month = mp + (mp < 10 ? 3 : -9)
    let year = yoe + era * 400 + (month <= 2 ? 1 : 0)
    func two(_ n: Int) -> String { n < 10 ? "0\(n)" : "\(n)" }
    let (s, thousandths) = (left / 1000, left % 1000)
    let rest = String(1000 + thousandths).dropFirst()
    return "\(String(10_000 + year).dropFirst())-\(two(month))-\(two(doy - (153 * mp + 2) / 5 + 1))"
      + "T\(two(s / 3600)):\(two(s / 60 % 60)):\(two(s % 60)).\(rest)Z"
  }
}

extension Moment: Codable {
  public init(from decoder: any Decoder) throws {
    self.init(try decoder.singleValueContainer().decode(String.self))
  }
  public func encode(to encoder: any Encoder) throws {
    var one = encoder.singleValueContainer()
    try one.encode(raw)
  }
}
