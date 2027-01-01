import Foundation

/// Numbers, times and lists, as they are said.
public enum Words {
  /// 23:10, or 1:02:05.
  public static func clock(_ seconds: Double) -> String {
    let s = seconds.isFinite ? max(0, Int(seconds)) : 0
    let (h, m, r) = (s / 3600, s % 3600 / 60, two(s % 60))
    return h > 0 ? "\(h):\(two(m)):\(r)" : "\(m):\(r)"
  }
  private static func two(_ n: Int) -> String { n < 10 ? "0\(n)" : "\(n)" }

  public static func size(_ bytes: Int64) -> String {
    bytes >= 1_000_000_000
      ? "\(Double(bytes / 100_000_000) / 10) GB" : "\((bytes + 500_000) / 1_000_000) MB"
  }
  /// "1,240"
  public static func number(_ n: Int) -> String {
    var out = ""
    for (at, digit) in String(abs(n)).reversed().enumerated() {
      if at > 0, at % 3 == 0 { out.append(",") }
      out.append(digit)
    }
    return (n < 0 ? "-" : "") + String(out.reversed())
  }
  public static func plural(_ n: Int, _ one: String, _ many: String? = nil) -> String {
    "\(number(n)) \(n == 1 ? one : many ?? one + "s")"
  }
  /// "No", "Three", "12".
  public static func count(_ n: Int) -> String {
    let words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"]
    return words.indices.contains(n) ? words[n] : number(n)
  }

  /// How long to wait: to the second for as long as somebody would stay for it.
  public static func wait(_ seconds: Double) -> String {
    let s = max(1, Int(seconds.rounded(.up)))
    if s < 60 { return s == 1 ? "a second" : "\(s) seconds" }
    return "\(s / 60):\(two(s % 60)) minutes"
  }
  public static func tooMany(_ seconds: Double) -> String {
    "Too many tries. Again in \(wait(seconds))."
  }

  private static let months = [
    "January", "February", "March", "April", "May", "June", "July", "August", "September",
    "October", "November", "December",
  ]
  /// "20 minutes ago", and before today the day.
  public static func ago(_ at: Date, now: Date = Date(), in calendar: Calendar = .current) -> String
  {
    let minutes = Int((now.timeIntervalSince(at) / 60).rounded(.down))
    if minutes < 1 { return "just now" }
    if minutes < 60 { return minutes == 1 ? "a minute ago" : "\(minutes) minutes ago" }
    if calendar.isDate(at, inSameDayAs: now) {
      return minutes < 120 ? "an hour ago" : "\(minutes / 60) hours ago"
    }
    return day(at, now: now, in: calendar)
  }
  /// "yesterday", "3 December", "3 December 2025".
  public static func day(_ at: Date, now: Date = Date(), in calendar: Calendar = .current) -> String
  {
    if calendar.isDate(at, inSameDayAs: now) { return "today" }
    if let before = calendar.date(byAdding: .day, value: -1, to: now),
      calendar.isDate(at, inSameDayAs: before)
    {
      return "yesterday"
    }
    let of = calendar.dateComponents([.year, .month, .day], from: at)
    let text = "\(of.day ?? 1) \(months[(of.month ?? 1) - 1])"
    return of.year == calendar.component(.year, from: now) ? text : "\(text) \(of.year ?? 0)"
  }
  /// "Dec 12", for a row of the search.
  static func shortDay(_ at: Date, now: Date, in calendar: Calendar) -> String {
    let of = calendar.dateComponents([.year, .month, .day], from: at)
    let text = "\(months[(of.month ?? 1) - 1].prefix(3)) \(of.day ?? 1)"
    return of.year == calendar.component(.year, from: now) ? text : "\(text), \(of.year ?? 0)"
  }

  /// "Checked 12 min ago", for a source.
  public static func checked(_ source: Source, now: Date = Date()) -> String {
    if source.trouble != nil { return "Not answering. What came is still here." }
    guard let at = source.checkedAt?.date else { return "Not checked yet" }
    let minutes = Int(now.timeIntervalSince(at) / 60)
    if minutes < 1 { return "Checked just now" }
    if minutes < 60 { return "Checked \(minutes) min ago" }
    if minutes < 48 * 60 { return "Checked \(minutes / 60) h ago" }
    return "Checked \(minutes / 1440) days ago"
  }
  /// "Wikipedia, SCP, tales and 2 feeds": what is switched on.
  public static func sources(_ all: [Source]) -> String {
    let on = all.filter { $0.isOn && !$0.isRemoved }
    let feeds = on.count { $0.kind == .feed }
    var words: [String] = []
    if on.contains(where: { $0.kind == .wikiBest || $0.kind == .wikiUnusual }) {
      words.append("Wikipedia")
    }
    if on.contains(where: { $0.kind == .scpPage }) { words.append("SCP") }
    if on.contains(where: { $0.kind == .scpTale || $0.kind == .scpGroup }) { words.append("tales") }
    if feeds > 0 { words.append(plural(feeds, "feed")) }
    guard let last = words.last else { return "Nothing is switched on" }
    let text = words.count > 1 ? words.dropLast().joined(separator: ", ") + " and " + last : last
    return text.prefix(1).uppercased() + text.dropFirst()
  }
  /// A title, for a message.
  public static func short(_ title: String) -> String {
    guard title.count > 26 else { return title }
    var cut = String(title.prefix(24))
    while cut.last?.isWhitespace == true { cut.removeLast() }
    return cut + "…"
  }
}

/// A text as it is compared in a search: in small letters, and with straight quotation marks, because an iPhone types
/// curly ones and titles have both.
struct Folded: Sendable {
  let bytes: [UInt8]
  var isEmpty: Bool { bytes.isEmpty }
  var text: String { String(decoding: bytes, as: UTF8.self) }

  init(_ text: String) {
    var text = text
    var isPlain = true
    var out = text.withUTF8 { all in
      [UInt8](unsafeUninitializedCapacity: all.count) { to, count in
        for (n, byte) in all.enumerated() {
          if byte >= 0x80 { isPlain = false }
          to[n] = byte >= 65 && byte <= 90 ? byte + 32 : byte
        }
        count = all.count
      }
    }
    if !isPlain {
      var plain = ""
      for one in text.lowercased().unicodeScalars {
        switch one.value {
        case 0x2018, 0x2019, 0x02BC: plain += "'"
        case 0x201C, 0x201D: plain += "\""
        default: plain.unicodeScalars.append(one)
        }
      }
      out = Array(plain.utf8)
    }
    bytes = out
  }

  func contains(_ other: Folded) -> Bool {
    let (all, some) = (bytes, other.bytes)
    guard let first = some.first, all.count >= some.count else { return some.isEmpty }
    return all.withUnsafeBufferPointer { all in
      some.withUnsafeBufferPointer { some in
        var at = 0
        let last = all.count - some.count
        while at <= last {
          if all[at] == first {
            var n = 1
            while n < some.count, all[at + n] == some[n] { n += 1 }
            if n == some.count { return true }
          }
          at += 1
        }
        return false
      }
    }
  }
}
