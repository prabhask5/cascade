import Core
import SwiftUI
import Wire

/// How much of each there is in Browse, where stories come from, and My list by numbers.
struct SourcesPage: View {
  let desk: Desk
  @State private var opened: String?
  @State private var turning: [String: Bool] = [:]
  @State private var going: Set<String> = []
  @State private var adds = false
  @State private var address = ""
  @State private var addWrong: String?
  @State private var numbers = ""
  @State private var numbersWrong: String?
  @FocusState private var writes: Bool

  private var store: Store { desk.store }
  var body: some View {
    SettingsPage("Sources") {
      Says("Wider means more of it in Browse. Drag an edge.")
      MixBar(store: store)
      ForEach(store.library.activeSources) { source in row(source) }
      if adds {
        PaperField("example.com", text: $address) {
        } after: {
          SmallKey("Add", waits: desk.presses.shows("add")) { add() }
        }
        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
        .submitLabel(.done).focused($writes).onSubmit { add() }
        .waits(desk.presses.shows("add"), in: .rect(cornerRadius: 28))
        .padding(.top, 6).accessibilityIdentifier("feed-address")
        if desk.presses.shows("add") { SmallPrint("Looking") } else { Wrong(addWrong) }
      } else {
        Key("Add a feed or a website", .glass, sign: .plus) {
          withAnimation(Move.house(400)) { adds = true }
          writes = true
        }
        .padding(.top, 6).accessibilityIdentifier("add-feed")
      }
      Heading("My list of episodes")
      PaperField("550, 513, 355", text: $numbers)
        .keyboardType(.numbersAndPunctuation).accessibilityIdentifier("numbers")
      Wrong(numbersWrong)
      Key("Put them on My list", waits: desk.presses.shows("numbers")) { list() }
    }
  }

  private func colour(_ source: Source) -> Color {
    switch source.kind {
    case .wikiUnusual, .wikiBest: Tone.peri
    case .scpPage: Tone.rose
    case .scpTale, .scpGroup: Tone.lil
    case .feed: Tone.pis
    }
  }
  private func row(_ source: Source) -> some View {
    let isOpen = opened == source.id
    let isGoing = going.contains(source.id)
    let isOn = turning[source.id] ?? source.isOn
    return VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 12) {
        Button {
          Haptics.shared.play(.tick)
          withAnimation(Move.house(450)) { opened = isOpen ? nil : source.id }
        } label: {
          VStack(alignment: .leading, spacing: 1) {
            Text(source.title).strikethrough(isGoing).font(Face.name(18))
            Text(
              source.kind == .feed
                ? Words.checked(source) : source.subtitle ?? Words.checked(source)
            )
            .ui(14, .regular).foregroundStyle(Tone.soft)
          }
          .multilineTextAlignment(.leading)
          .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(.rect)
        }
        .buttonStyle(.plain).accessibilityHint("Shows more")
        Button {
          turn(source)
        } label: {
          PaperSwitch(isOn: isOn, waits: desk.presses.shows("turn-\(source.id)")).frame(
            minHeight: 44)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(source.title).accessibilityAddTraits(.isToggle)
        .accessibilityValue(isOn ? "On" : "Off")
        .accessibilityIdentifier("turn-\(source.title)")
      }
      .padding(.horizontal, 16).padding(.vertical, 9)
      if isOpen {
        VStack(alignment: .leading, spacing: 10) {
          Text(details(source)).ui(14, .regular)
          HStack(spacing: 8) {
            Key("Check now", waits: desk.presses.shows("check-\(source.id)"), height: 44) {
              desk.ask("check-\(source.id)") {
                let now = try await store.check(source: source.id)
                desk.say(now.trouble == nil ? "Checked just now" : "It does not answer yet.")
              }
            }
            if source.kind == .feed {
              Key("Take it away", waits: isGoing, height: 44) { take(source) }
            }
          }
        }
        .padding(.horizontal, 16).padding(.bottom, 14).transition(.opacity)
      }
    }
    .foregroundStyle(Tone.ink)
    .background(colour(source), in: .rect(cornerRadius: 20))
    .shadow(color: Color(hex: 0x141432).opacity(0.1), radius: 3, y: 2)
    .padding(.bottom, 8)
    .transition(.scale(scale: 0.95).combined(with: .opacity))
  }
  private func details(_ source: Source) -> String {
    var out: [String] = []
    if let trouble = source.trouble { out.append(trouble.hasSuffix(".") ? trouble : trouble + ".") }
    if let at = source.checkedAt?.date { out.append("Checked \(Words.ago(at)).") }
    if let address = source.address { out.append(address) }
    return out.isEmpty ? "Checked by itself, every hour." : out.joined(separator: " ")
  }

  private func turn(_ source: Source) {
    let on = !(turning[source.id] ?? source.isOn)
    let started = desk.presses.press("turn-\(source.id)") {
      do { try await store.turn(source: source.id, on: on) } catch {
        Haptics.shared.play(.error)
        desk.say(Desk.why(error))
      }
      withAnimation(Move.house(400)) { turning[source.id] = nil }
    }
    guard started else { return }
    Haptics.shared.play(.tick)
    Sounds.shared.play(.drop)
    turning[source.id] = on
  }
  private func take(_ source: Source) {
    desk.ask(
      "Take away \(source.title)?", "No new stories come from it. What came stays.",
      verb: "Take it away"
    ) {
      going.insert(source.id)
      desk.question = nil
      do {
        try await store.remove(source: source.id)
        Haptics.shared.play(.success)
      } catch {
        Haptics.shared.play(.error)
        desk.say(Desk.why(error))
      }
      withAnimation(Move.house(450)) { _ = going.remove(source.id) }
    }
  }
  private func add() {
    let text = address.trimmingCharacters(in: .whitespacesAndNewlines)
    guard text.count > 2 else {
      addWrong = "Where is it? Such as example.com."
      return
    }
    addWrong = nil
    desk.presses.press("add") {
      do {
        let new = try await store.add(source: text)
        Haptics.shared.play(.success)
        desk.say("Added \(new.title)")
        address = ""
        withAnimation(Move.house(400)) { adds = false }
      } catch {
        Haptics.shared.play(.error)
        addWrong = Desk.why(error)
      }
    }
  }
  private func list() {
    let all = numbers.split { !$0.isNumber }.compactMap { Int($0) }.filter { $0 > 0 }
    guard !all.isEmpty else {
      numbersWrong = "Numbers, such as 550, 513."
      return
    }
    numbersWrong = nil
    desk.presses.press("numbers") {
      do {
        guard let server = store.server else { throw Trouble.signedOut }
        let done = try await server.putOnList(all)
        await store.look()
        Haptics.shared.play(.success)
        let not = done.unknown.map(String.init).joined(separator: ", ")
        desk.say(
          "\(done.added) \(done.added == 1 ? "is" : "are") on My list.",
          not.isEmpty ? nil : "\(not) \(done.unknown.count == 1 ? "is" : "are") not in the archive."
        )
        if done.unknown.isEmpty {
          numbers = ""
        } else {
          numbersWrong = "\(not) not in the archive."
        }
      } catch {
        Haptics.shared.play(.error)
        numbersWrong = Desk.why(error)
      }
    }
  }
}

/// Four papers side by side: wider means more of it. An edge is dragged.
struct MixBar: View {
  let store: Store
  @State private var now: Widths?
  @State private var begin: Widths?
  private var widths: Widths { now ?? store.library.settings.widths }
  private static let names: [(Widths.Group, String, Color)] = [
    (.wiki, "Wikipedia", Tone.peri), (.scp, "SCP", Tone.rose), (.tale, "Tales", Tone.lil),
    (.feed, "Feeds", Tone.pis),
  ]
  var body: some View {
    GeometryReader { room in
      let all = room.size.width - 12
      HStack(spacing: 4) {
        ForEach(Array(Self.names.enumerated()), id: \.offset) { at, one in
          let share = widths[one.0]
          sheet(one.1, share, one.2).frame(width: max(6, all * CGFloat(share) / 100))
            .overlay(alignment: .trailing) {
              if at < 3 { edge(at, all).offset(x: 24) }
            }
            .zIndex(at < 3 ? Double(4 - at) : 0)
        }
      }
    }
    .frame(height: 104).padding(.bottom, 16)
    .accessibilityElement(children: .contain)
  }
  private func sheet(_ name: String, _ share: Int, _ colour: Color) -> some View {
    RoundedRectangle(cornerRadius: 18).fill(colour)
      .overlay(alignment: .topLeading) {
        if share >= 13 {
          VStack(alignment: .leading) {
            Text(name).font(.system(size: 14, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
            Spacer()
            Text("\(share)%").font(.custom("Caprasimo-Regular", fixedSize: 23)).contentTransition(
              .numericText())
          }
          .foregroundStyle(Tone.ink).padding(12)
        } else if share >= 5 {
          // (a sliver has its name on its side)
          Text(name).font(.system(size: 12, weight: .bold)).foregroundStyle(Tone.ink).fixedSize()
            .rotationEffect(.degrees(90)).frame(maxWidth: .infinity, maxHeight: .infinity)
        }
      }
      .shadow(color: Color(hex: 0x141432).opacity(0.14), radius: 3, y: 2)
      .accessibilityElement().accessibilityLabel(name).accessibilityValue("\(share)%")
  }
  private func edge(_ at: Int, _ all: CGFloat) -> some View {
    Capsule().fill(Tone.ink.opacity(0.55)).frame(width: 5, height: 34)
      .frame(width: 44, height: 104).contentShape(.rect)
      .gesture(
        DragGesture(minimumDistance: 1)
          .onChanged { drag in
            let from = begin ?? widths
            if begin == nil { begin = from }
            let new = from.moving(edge: at, by: drag.translation.width / max(1, all) * 100)
            if new != widths { now = new }
          }
          .onEnded { _ in
            begin = nil
            if let now { store.set(.widths(now)) }
            now = nil
            Haptics.shared.play(.tap)
            Sounds.shared.play(.paper)
          }
      )
      .accessibilityElement().accessibilityLabel("Edge after \(Self.names[at].1)")
      .accessibilityAdjustableAction { way in
        store.set(.widths(widths.moving(edge: at, by: way == .increment ? 5 : -5)))
      }
      .accessibilityIdentifier("edge-\(at)")
  }
}

/// What is here for when there is no signal, and what the server holds.
struct HerePage: View {
  let desk: Desk
  @State private var bytes: Int64 = 0
  @State private var storage: Storage?
  private var store: Store { desk.store }
  var body: some View {
    let (stories, episodes) = store.ready
    let heard = store.heardHere.count
    SettingsPage("On this phone") {
      if desk.keeping == .full {
        RowGroup {
          SheetRow("This phone is full", "New stories need signal until there is room.")
        }
      }
      VStack(spacing: 10) {
        HStack {
          Text("For when there is no signal")
          Spacer()
          Text(Words.size(bytes + store.episodes.bytes)).monospacedDigit()
        }
        .ui(15, .bold)
        GeometryReader { room in
          let all = Double(max(1, bytes + store.episodes.bytes))
          HStack(spacing: 3) {
            Tone.peri.frame(width: max(8, (room.size.width - 3) * Double(bytes) / all))
            Tone.but
          }
          .overlay(alignment: .bottom) {
            WaveShape(length: 60, height: 7).fill(Tone.ink.opacity(0.07)).frame(height: 26)
          }
        }
        .frame(height: 64).clipShape(.rect(cornerRadius: 18))
        HStack {
          Text("\(Words.plural(stories, "story", "stories")), \(Words.size(bytes))")
          Spacer()
          Text("\(Words.plural(episodes, "episode")), \(Words.size(store.episodes.bytes))")
        }
        .ui(14, .regular).foregroundStyle(Tone.soft).monospacedDigit()
      }
      .foregroundStyle(Tone.ink).padding(16)
      .background(Tone.sheet, in: .rect(cornerRadius: 26)).padding(.bottom, 14)
      Key("Fetch now for a ride", .main, waits: desk.presses.shows("ride")) { desk.ride() }
        .accessibilityIdentifier("ride")
      if heard > 0 {
        Key("Clear \(heard) heard") {
          let gone = store.clearHeard()
          Haptics.shared.play(.thud)
          desk.undo("Cleared \(Words.plural(gone.count, "episode"))") {
            for number in gone { store.episodes.get(number) }
          }
        }
        .padding(.top, 8)
      }
      SmallPrint(
        "An episode goes a day after you have heard it, unless you keep it. New stories come by themselves, when iOS lets Cascade look."
      )
      Heading("On your server")
      RowGroup {
        Fact(
          "Episodes",
          storage.map {
            $0.episodes.isEmpty ? "None" : "\($0.episodes.count), \(Words.size($0.episodeBytes))"
          })
        Fact("Pictures", storage.map { Words.size($0.pictures) })
        Fact("The SCP library", storage.map { Words.size($0.library) })
      }
      Key("Clear its episodes", waits: desk.presses.shows("storage")) {
        desk.ask(
          "Clear its episodes?",
          "Your server fetches one again when you play it. What is here stays.",
          verb: "Clear them"
        ) {
          do {
            guard let server = store.server else { throw Trouble.signedOut }
            try await server.clearStorage()
            storage = try? await server.storage()
            Haptics.shared.play(.success)
            desk.say("Your server’s episodes are cleared.")
          } catch { desk.say(Desk.why(error)) }
        }
      }
      .disabled(storage == nil || storage?.episodes.isEmpty == true)
      SmallPrint("An episode goes two weeks after your server fetched it.")
    }
    .task(id: store.ready.stories) { bytes = await store.storyBytes() }
    .task(id: store.hasSignal) {
      // (asked again until it is known; with no signal nothing is)
      while storage == nil, store.hasSignal, !Task.isCancelled {
        storage = try? await store.server?.storage()
        if storage == nil { try? await Task.sleep(for: .seconds(5)) }
      }
    }
  }
}

/// What is taken out lies in a folder of its own for as long as it is being shared, and nowhere afterwards.
enum Exports {
  private static let folder = FileManager.default.temporaryDirectory.appending(path: "out")
  static func write(_ data: Data, as name: String) throws -> URL {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    let url = folder.appending(path: name)
    try data.write(to: url, options: [.atomic, .completeFileProtection])
    return url
  }
  static func clear() { try? FileManager.default.removeItem(at: folder) }
}

/// Feeds as OPML, and everything as one file, both ways.
struct FilesPage: View {
  let desk: Desk
  private enum What { case feeds, everything }
  @State private var chooses: What?
  @State private var isChoosing = false
  @State private var file: ShownFile?
  @State private var said: String?
  struct ShownFile: Identifiable {
    let url: URL
    var id: URL { url }
  }
  var body: some View {
    SettingsPage("Bring in and take out") {
      Says("Your feeds as OPML, and everything you did as one file.")
      Heading("Take out")
      RowGroup {
        SheetRow("Your feeds", "As OPML, for any reader") {
          SmallKey("Save", waits: desk.presses.shows("out-feeds")) { take(.feeds) }
        }
        SheetRow("Everything", "Stories, episodes, places and settings") {
          SmallKey("Save", waits: desk.presses.shows("out-all")) { take(.everything) }
        }
      }
      Heading("Bring in")
      RowGroup {
        SheetRow("Feeds", "An OPML file from another reader") {
          SmallKey("Choose", waits: desk.presses.shows("in-feeds")) { choose(.feeds) }
        }
        SheetRow("Everything", "A file you took out of here") {
          SmallKey("Choose", waits: desk.presses.shows("in-all")) { choose(.everything) }
        }
      }
      if let said { Text(said).ui(15, .semibold).foregroundStyle(Tone.ink).padding(.horizontal, 6) }
      SmallPrint("What is here stays: the later of the two is kept.")
    }
    .fileImporter(
      isPresented: $isChoosing,
      allowedContentTypes: chooses == .feeds
        ? [.xml, .plainText, .init(filenameExtension: "opml") ?? .xml] : [.json]
    ) { result in if case .success(let url) = result { bring(url) } }
    .sheet(item: $file, onDismiss: Exports.clear) {
      ShareSheet(url: $0.url).presentationDetents([.medium, .large])
    }
  }
  private func choose(_ what: What) {
    chooses = what
    isChoosing = true
  }
  private func take(_ what: What) {
    desk.ask(what == .feeds ? "out-feeds" : "out-all") {
      guard let server = desk.store.server else { throw Trouble.signedOut }
      let data = what == .feeds ? try await server.feeds() : try await server.everything()
      let day = Date().formatted(.iso8601.year().month().day())
      let url = try Exports.write(
        data, as: what == .feeds ? "cascade-feeds.opml" : "cascade-\(day).json")
      file = ShownFile(url: url)
    }
  }
  private func bring(_ url: URL) {
    let what = chooses ?? .feeds
    said = nil
    desk.ask(what == .feeds ? "in-feeds" : "in-all") {
      let isMine = url.startAccessingSecurityScopedResource()
      defer { if isMine { url.stopAccessingSecurityScopedResource() } }
      guard let server = desk.store.server else { throw Trouble.signedOut }
      guard let data = try? Data(contentsOf: url) else {
        said = "That file could not be read."
        return
      }
      if what == .feeds {
        let got = try await server.bring(feeds: String(decoding: data, as: UTF8.self))
        var text = "\(got.added) added, \(got.already) were here already."
        if !got.failed.isEmpty {
          text +=
            " Not added: "
            + got.failed.map { "\($0.address) (\($0.message))" }.joined(separator: ", ")
        }
        said = text
      } else {
        guard (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else {
          said = "That is not a file from here."
          return
        }
        let got = try await server.bring(everything: data)
        said =
          "\(Words.plural(got.items, "story", "stories")), \(Words.plural(got.listens, "episode")) and \(Words.plural(got.sources, "source")) came in."
      }
      Haptics.shared.play(.success)
      await desk.store.look()
    }
  }
}
struct ShareSheet: UIViewControllerRepresentable {
  let url: URL
  func makeUIViewController(context: Context) -> UIActivityViewController {
    UIActivityViewController(activityItems: [url], applicationActivities: nil)
  }
  func updateUIViewController(_ sheet: UIActivityViewController, context: Context) {}
}
