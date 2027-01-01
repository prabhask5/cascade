import Core
import Standards
import SwiftUI
import UIKit
import Wire

/// Whether everything between this phone and the owner's Supabase is well, and what goes over the wire.
struct ConnectionPage: View {
  let desk: Desk
  @State var traffic: Traffic?
  @State var place: Core.Place?
  @State var checks: Checks?
  @State private var shown = 0
  @State private var failed = false
  @State private var shaken = 0
  @State private var sql: String?
  @State private var said: String?
  @State private var bytes: Int64 = 0
  @State private var clock = Date()
  private var store: Store { desk.store }
  private var tape: Tape.Now { store.tape.now }

  var body: some View {
    let _ = clock
    SettingsPage("Connection") {
      Says(sentence)
      Shores(
        here: tape.usual, there: traffic?.supabase.recent.last.map { Int($0.ms) },
        serverAnswers: store.hasSignal && !failed, supabaseAnswers: traffic?.supabase.answers
      )
      .frame(height: 150).clipShape(.rect(cornerRadius: 28)).padding(.bottom, 10)
      dials
      speed
      Heading("The tape")
      lines
      Heading("On this phone")
      RowGroup {
        Fact("Stories", Words.number(store.library.stories.count))
        Fact("Texts", Words.number(store.library.texts.count))
        Fact("Episodes", "\(store.episodes.here.count)")
        Fact("Refused by your server", "\(store.notTaken.count)")
        Fact("Room it takes", Words.size(bytes + store.episodes.bytes))
      }
      Heading("Address and token")
      RowGroup {
        Fact("Address", store.account?.address.name ?? "None")
        Fact("Token", store.account.map { String($0.token.prefix(7)) + "…" } ?? "None")
      }
      Key("Change them") { withAnimation(Move.house(450)) { desk.before = .connect } }
      SmallPrint("What is on the phone stays.")
      Heading("Your Supabase")
      facts
      test
      if let trouble = lastTrouble {
        Heading("What went wrong")
        RowGroup { ForEach(trouble, id: \.self) { SheetRow($0, nil) } }
      }
      Key("Copy a report", sign: .copy) {
        UIPasteboard.general.string = report
        Haptics.shared.play(.success)
        desk.say("The report is copied.")
      }
      .padding(.top, 8)
      SmallPrint("There are no keys in the report.")
    }
    .task {
      if place == nil { place = try? await store.server?.place() }
      bytes = await store.storyBytes()
    }
    .task {
      // Every two seconds, for as long as somebody looks.
      while !Task.isCancelled {
        if let server = store.server, store.hasSignal {
          do {
            traffic = try await server.traffic()
            failed = false
          } catch { failed = true }
        }
        clock = Date()
        if Motion.isStill { return }
        try? await Task.sleep(for: .seconds(2))
      }
    }
  }

  private var sentence: String {
    let refused = store.notTaken.count
    if store.reach.state == .noSignal {
      return "No signal. What you do is kept here, and sent when there is."
    }
    if store.isSignedOut { return "The token was stopped. What is here can be read." }
    if failed || store.reach.state == .notAnswering {
      return "Your server does not answer. What you do is kept."
    }
    guard let traffic else { return "Having a look." }
    if !traffic.supabase.answers { return "Your Supabase does not answer. What you do is kept." }
    if place?.resetPasscodeIsSet == true {
      return "RESET_PASSCODE is still set on your server. Take it away."
    }
    if traffic.tables.areOld { return "The tables are older than this Cascade. Update them below." }
    if refused > 0 { return "Your server refused \(Words.plural(refused, "change"))." }
    if !store.isLive { return "Live updates are not heard. Cascade asks by itself instead." }
    return "All is well. This is what goes between this phone and your Supabase."
  }

  private var dials: some View {
    let supabase = traffic?.supabase
    let usual = supabase.flatMap { one -> String? in
      guard one.answers, let last = one.recent.last else { return nil }
      return "in \(Int(last.ms)) ms, usually"
    }
    return Grid(horizontalSpacing: 10, verticalSpacing: 10) {
      GridRow {
        dial(
          "Database", supabase.map { $0.answers ? "Answers" : "No answer" } ?? "Not known",
          usual ?? " ",
          supabase?.answers,
          Tone.peri)
        dial(
          "Live updates", store.isLive ? "Listening" : "Not heard",
          store.isLive
            ? "\(tape.heard) heard\(tape.heardAt.map { ", " + Words.ago($0) } ?? "")"
            : "it asks by itself",
          store.isLive, Tone.lil)
      }
      GridRow {
        dial(
          "To send", store.waiting == 0 ? "Nothing" : "\(store.waiting) waiting",
          store.waiting == 0
            ? "\(store.sent) sent\(store.sentAt.map { ", " + Words.ago($0) } ?? "")"
            : "kept on this phone",
          store.waiting == 0, Tone.but)
        dial(
          "Devices", traffic?.devices.map { "\($0.signedIn) in all" } ?? "Not known",
          "signed in to it",
          traffic?.devices != nil, Tone.pis)
      }
    }
    .padding(.bottom, 10)
  }
  private func dial(
    _ name: String, _ value: String, _ about: String, _ well: Bool?, _ colour: Color
  ) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 7) {
        Circle().fill(well == nil ? Tone.soft : well == true ? Tone.fine : Tone.warn).frame(
          width: 8, height: 8)
        Text(name)
      }
      .ui(13, .medium, like: .footnote).foregroundStyle(Tone.soft)
      Text(value).font(Face.name(20)).foregroundStyle(Tone.ink).lineLimit(1).minimumScaleFactor(0.7)
        .contentTransition(.numericText())
      Text(about).ui(13, .medium, like: .footnote).foregroundStyle(Tone.soft).lineLimit(2)
    }
    .padding(.horizontal, 14).padding(.vertical, 12)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background(colour, in: .rect(cornerRadius: 20))
    .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    .accessibilityElement(children: .combine)
  }
  @ViewBuilder private var speed: some View {
    let times = Array(tape.times.suffix(24))
    let most = max(1, times.max() ?? 1)
    Heading("How long it takes")
    HStack(alignment: .bottom, spacing: 3) {
      ForEach(0..<24, id: \.self) { at in
        let index = at - (24 - times.count)
        let time = index >= 0 ? times[index] : 0
        UnevenRoundedRectangle(topLeadingRadius: 4, topTrailingRadius: 4)
          .fill(time > 1000 ? Tone.warn : Tone.deep)
          .frame(height: index >= 0 ? max(3, 72 * CGFloat(time) / CGFloat(most)) : 1)
      }
    }
    .frame(height: 74, alignment: .bottom)
    .overlay(alignment: .bottom) { Tone.line.frame(height: 2).offset(y: 2) }
    .animation(Move.house(450), value: times)
    .accessibilityElement().accessibilityLabel("How long the last answers took")
    .accessibilityValue(
      times.isEmpty ? "None yet" : "From \(times.min() ?? 0) to \(most) milliseconds")
    SmallPrint(
      times.isEmpty
        ? "Nothing was asked yet."
        : "From \(times.min() ?? 0) to \(most) ms, the last \(times.count).")
    HStack(alignment: .top) {
      sum("Requests", Words.number(tape.requests))
      sum("Failed", "\(tape.failed)")
      sum("Sent", Self.short(tape.sent))
      sum("Received", Self.short(tape.received))
    }
  }
  private func sum(_ name: String, _ value: String) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(value).font(Face.name(19)).foregroundStyle(Tone.ink).lineLimit(1).minimumScaleFactor(0.6)
      Text(name).ui(13, .medium, like: .footnote).foregroundStyle(Tone.soft)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityElement(children: .combine)
  }
  static func short(_ bytes: Int64) -> String {
    bytes < 1_000_000 ? "\(bytes / 1000) KB" : String(format: "%.1f MB", Double(bytes) / 1_000_000)
  }
  private var lines: some View {
    VStack(alignment: .leading, spacing: 0) {
      if tape.lines.isEmpty { Text("Nothing yet.") }
      ForEach(tape.lines.suffix(12).reversed()) { line in
        HStack(spacing: 8) {
          Text(
            line.at.formatted(
              .dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits).second(.twoDigits)))
          Text(line.method)
          Text(line.what).frame(maxWidth: .infinity, alignment: .leading)
          Text(
            [line.status.map(String.init), line.milliseconds.map { "\($0) ms" }].compactMap(\.self)
              .joined(separator: " "))
        }
        .foregroundStyle(line.isWell ? Tone.ink : Tone.wrong).lineLimit(1)
        .accessibilityElement(children: .combine)
      }
    }
    .font(.system(size: 12.5, design: .monospaced)).lineSpacing(6)
    .foregroundStyle(Tone.ink)
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(.horizontal, 12).padding(.vertical, 10)
    .background(Tone.peri, in: .rect(cornerRadius: 20))
  }

  private var facts: some View {
    let drift = traffic.map { abs($0.now / 1000 - clock.timeIntervalSince1970) }
    return RowGroup {
      Fact("Where it is", place.map { URL(string: $0.supabaseURL)?.host() ?? $0.supabaseURL })
      Fact(
        "From your server",
        traffic?.supabase.recent.last.map { "Answers in \(Int($0.ms)) ms" }
          ?? (traffic == nil ? nil : "No answer"))
      Fact(
        "Its tables",
        traffic.map { t in
          t.tables.version.map {
            t.tables.areOld ? "Version \($0) of \(t.tables.latest)" : "Version \($0), the newest"
          } ?? "Not known"
        })
      Fact(
        "Kept up to date", place.map { $0.hasDatabaseURL ? "By itself, in Postgres" : "By hand" })
      Fact(
        "The key to its keys",
        place.map { $0.secretFrom == "env" ? "APP_SECRET" : "A file in /data" })
      Fact(
        "This phone’s clock",
        drift.map { $0 < 30 ? "As your server’s" : "\(Int($0)) s from your server’s" })
      Fact(
        "Your server",
        traffic.map { t in
          "Version \(store.about?.version ?? place?.version ?? "?"), up since \(Words.ago(Date(timeIntervalSince1970: t.since / 1000)))"
        })
      Fact(
        "Your feeds",
        traffic.map { t in
          t.jobs.first { $0.name == "feeds" }.map {
            $0.at > 0
              ? "Asked \(Words.ago(Date(timeIntervalSince1970: $0.at / 1000)))" : "Not asked yet"
          } ?? "Not asked yet"
        })
    }
  }
  @ViewBuilder private var test: some View {
    if let checks {
      RowGroup {
        ForEach(Array(checks.checks.prefix(shown))) { check in
          SheetRow(check.ok ? check.label : check.message, check.ok ? nil : check.hint) {
            Glyph(check.ok ? .check : .cross, 20, weight: 2.6)
              .foregroundStyle(check.ok ? Tone.fine : Tone.wrong)
          }
        }
      }
      .shakes(shaken)
    }
    if let said {
      Text(said).ui(15, .semibold).foregroundStyle(Tone.ink).padding(.horizontal, 6).padding(
        .bottom, 10)
    }
    Key("Test it", .main, waits: desk.presses.shows("test")) { tryIt() }.accessibilityIdentifier(
      "test-it")
    Key("Update the tables", waits: desk.presses.shows("tables")) { update() }.padding(.top, 8)
    if let sql {
      VStack(alignment: .leading, spacing: 10) {
        Text(
          "Your server has no way in to do it by itself. Run this in Supabase’s SQL editor, then come back."
        )
        .ui(14.5, .regular)
        ScrollView {
          Text(sql).font(.system(size: 12, design: .monospaced)).textSelection(.enabled).frame(
            maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxHeight: 180)
        HStack(spacing: 8) {
          Key("Copy it", height: 44) {
            UIPasteboard.general.string = sql
            Haptics.shared.play(.tick)
            desk.say("The SQL is copied.")
          }
          Key("I have run it", .main, height: 44) {
            self.sql = nil
            tryIt()
          }
        }
      }
      .foregroundStyle(Tone.ink).padding(16)
      .background(Tone.sheet, in: .rect(cornerRadius: 26)).padding(.top, 10)
    }
  }
  private func tryIt() {
    desk.presses.press("test") {
      (checks, shown, said) = (nil, 0, nil)
      do {
        guard let server = store.server else { throw Trouble.signedOut }
        let got = try await server.test()
        checks = got
        for at in 1...max(1, got.checks.count) {
          withAnimation(Move.house(350)) { shown = at }
          try? await Task.sleep(for: .milliseconds(180))
        }
        said = got.ok ? "All of it works." : nil
        Haptics.shared.play(got.ok ? .success : .error)
        if !got.ok { shaken += 1 }
      } catch {
        said = "Nothing answered"
        Haptics.shared.play(.error)
      }
    }
  }
  private func update() {
    desk.presses.press("tables") {
      await desk.withPasscode { code in
        guard let server = store.server else { throw Trouble.signedOut }
        let done = try await server.updateTables(passcode: code)
        if done.isByHand, !done.ok {
          sql = try await server.sql(passcode: code)
        } else {
          said = done.applied.isEmpty ? "The tables were up to date already." : done.message
        }
      }
    }
  }

  private var lastTrouble: [String]? {
    var all = tape.lines.filter { !$0.isWell }.suffix(4).reversed().map {
      "\($0.at.formatted(date: .omitted, time: .standard)), \($0.what): \($0.status.map { "It answered \($0)" } ?? "Nothing answered")"
    }
    if let trouble = traffic?.supabase.trouble { all.append("Supabase: \(trouble.message)") }
    return all.isEmpty ? nil : Array(all)
  }
  /// For whoever helps: no address and no key.
  private var report: String {
    let t = traffic
    var all = [
      "Cascade: \(Standards.version), server \(store.about?.version ?? "not known")",
      "When: \(Date().formatted(.iso8601))",
      "Device: iPhone, iOS \(UIDevice.current.systemVersion)",
      "Tables: \(t?.tables.version.map(String.init) ?? "not known") of \(t.map { String($0.tables.latest) } ?? "?")",
      "Supabase: \(t.map { $0.supabase.answers ? "answers" : "does not answer" } ?? "not known")",
      "Live updates: \(store.isLive ? "on" : "off"), \(tape.heard) heard",
      "Requests: \(tape.requests), \(tape.failed) failed, \(Self.short(tape.sent)) sent, \(Self.short(tape.received)) received",
      "Waiting: \(store.waiting), \(store.sent) sent, \(store.notTaken.count) refused",
    ]
    if let t {
      all.append(
        "Server: up since \(Date(timeIntervalSince1970: t.since / 1000).formatted(.iso8601)), \(t.listening) listening, \(t.supabase.requests) requests to Supabase, \(t.supabase.failed) failed"
      )
      for job in t.jobs {
        all.append(
          "Job \(job.name): \(job.at > 0 ? Date(timeIntervalSince1970: job.at / 1000).formatted(.iso8601) : "never"), \(job.ok ? "well" : "failed")"
        )
      }
    }
    if let last = tape.lines.last(where: { !$0.isWell }) {
      all.append("Last trouble: \(last.what), \(last.status.map(String.init) ?? "no answer")")
    }
    return all.joined(separator: "\n")
  }
}

/// The way of one boat over its strait and back. An answer changes how fast it goes, and never where it is.
nonisolated struct Crossing {
  /// 0 to 1: over, a turn, back, a turn.
  private(set) var at: Double
  private var last: Double?
  init(at: Double) { self.at = at }
  /// Forty times the real answer, between 0.9 and 6 seconds.
  static func round(_ answer: Int?) -> Double { min(6, max(0.9, Double(answer ?? 60) * 40 / 1000)) }
  mutating func step(to time: Double, answer: Int?) {
    let dt = min(0.1, max(0, time - (last ?? time)))
    last = time
    at = (at + dt / Self.round(answer)).truncatingRemainder(dividingBy: 1)
  }
  /// How far over it is, 0 to 1.
  var over: Double {
    at < 0.42 ? eio(at / 0.42) : at < 0.52 ? 1 : at < 0.94 ? 1 - eio((at - 0.52) / 0.42) : 0
  }
  /// Which way it looks: 1 there, -1 back, and through 0 as it turns.
  var looks: Double {
    at < 0.42
      ? 1 : at < 0.52 ? cos(.pi * seg(at, 0.42, 0.52)) : -cos(.pi * seg(at, 0.94, 1))
  }
}

/// This phone, the server and Supabase as three shores, and a boat for each question. It takes as long as the answer.
private struct Shores: View {
  let here: Int?
  let there: Int?
  let serverAnswers: Bool
  let supabaseAnswers: Bool?
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.colorScheme) private var scheme
  @State private var boats = Boats()
  @MainActor private final class Boats { var all = [Crossing(at: 0.1), Crossing(at: 0.4)] }
  var body: some View {
    ZStack(alignment: .top) {
      TimelineView(.animation(minimumInterval: 1 / 60, paused: still || Motion.isStill)) { clock in
        Canvas { pen, size in
          draw(pen, size, still || Motion.isStill ? 1.2 : clock.date.timeIntervalSinceReferenceDate)
        }
      }
      HStack {
        Text(serverAnswers ? here.map { "\($0) ms" } ?? " " : "No answer").frame(
          maxWidth: .infinity)
        Text(supabaseAnswers == false ? "No answer" : there.map { "\($0) ms" } ?? " ").frame(
          maxWidth: .infinity)
      }
      .ui(13, .bold, like: .footnote).monospacedDigit().padding(.horizontal, 60).padding(.top, 16)
      HStack {
        Text("Phone").frame(width: 90)
        Spacer()
        Text("Server")
        Spacer()
        Text("Supabase").frame(width: 90)
      }
      .ui(13, .bold, like: .footnote).frame(maxHeight: .infinity, alignment: .bottom).padding(
        .bottom, 10
      )
      .foregroundStyle(.white)
    }
    .foregroundStyle(Tone.ink)
    .dynamicTypeSize(...DynamicTypeSize.xLarge)
    .accessibilityElement(children: .combine)
  }
  private func draw(_ pen: GraphicsContext, _ size: CGSize, _ time: Double) {
    let night = scheme == .dark
    let look = SeaParts().look(night)
    pen.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Color(hex: look.sky)))
    let w = size.width
    let level = { (x: Double) in size.height * 0.62 + sin(x / 60 * .pi + time * 1.4) * 3 }
    for (x, s, day, dark) in [
      (0.125, 0.62, 0xC8E1BF, 0x3A5744), (0.5, 0.74, 0xF5E8B2, 0x5E5232),
      (0.875, 0.68, 0xD3C4EC, 0x4B3F70),
    ] as [(Double, Double, UInt32, UInt32)] {
      SeaParts.island(pen, CGPoint(x: w * x, y: size.height * 0.6), s, night, day, dark)
    }
    for (strait, answer, well) in [
      (0, here, serverAnswers), (1, there, supabaseAnswers != false && serverAnswers),
    ] {
      let begin = (strait == 0 ? 0.24 : 0.61) * w
      let end = (strait == 0 ? 0.39 : 0.76) * w
      // (one that gets no answer lies still where it is)
      if well { boats.all[strait].step(to: time, answer: answer) }
      let way = boats.all[strait]
      let x = begin + (end - begin) * way.over
      var boat = pen
      boat.translateBy(x: x, y: level(x) - 4)
      boat.scaleBy(x: abs(way.looks) < 0.05 ? 0.05 : way.looks, y: 1)
      River.boat(in: boat, at: .zero, half: 13, lean: sin(time * 1.7 + Double(strait)) * 0.08)
    }
    var water = Path()
    water.move(to: CGPoint(x: 0, y: size.height))
    for x in stride(from: 0.0, through: w + 5, by: 5) {
      water.addLine(to: CGPoint(x: x, y: level(x)))
    }
    water.addLine(to: CGPoint(x: w, y: size.height))
    pen.fill(water, with: .color(Color(hex: night ? 0x35477D : 0x5E79C4).opacity(0.94)))
    pen.stroke(water, with: .color(.white.opacity(0.5)), lineWidth: 1.4)
  }
}
