import Core
import Standards
import SwiftUI
import Wire

/// A page of Settings: its name at 112, and waves at its foot.
struct SettingsPage<Content: View>: View {
  let title: String
  @ViewBuilder let content: () -> Content
  init(_ title: String, @ViewBuilder content: @escaping () -> Content) {
    self.title = title
    self.content = content
  }
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        PageTitle(title)
        content()
      }
      .padding(.horizontal, Measure.margin).padding(.top, 8).padding(.bottom, 110)
    }
    .scrollIndicators(.hidden)
    .scrollDismissesKeyboard(.interactively)
    .background {
      ZStack {
        Tone.ground
        FootWaves(height: 112).opacity(0.62)
      }
      .ignoresSafeArea()
    }
    .navigationTitle("").navigationBarTitleDisplayMode(.inline)
    .toolbarVisibility(.visible, for: .navigationBar)
  }
}

/// Which page of Settings it is.
struct SettingsRoute: View {
  let desk: Desk
  let page: Desk.Setting
  var body: some View {
    switch page {
    case .list: SettingsList(desk: desk)
    case .sources: SourcesPage(desk: desk)
    case .here: HerePage(desk: desk)
    case .looks: LooksPage(desk: desk)
    case .lock: LockSettings(desk: desk)
    case .passcode: PasscodePage(desk: desk)
    case .devices: DevicesPage(desk: desk)
    case .tokens: TokensPage(desk: desk)
    case .connection: ConnectionPage(desk: desk)
    case .files: FilesPage(desk: desk)
    case .about: AboutPage(desk: desk)
    case .refused: RefusedPage(desk: desk)
    }
  }
}

private struct SettingsList: View {
  let desk: Desk
  @State private var bytes: Int64?
  @AppStorage("sound") private var sound = true
  @AppStorage("haptics") private var haptics = true
  @Environment(\.colorScheme) private var scheme
  private var store: Store { desk.store }

  var body: some View {
    SettingsPage("Settings") {
      if !store.notTaken.isEmpty {
        RowGroup {
          RowKey(
            "Not taken", "Your server refused \(Words.plural(store.notTaken.count, "change"))."
          ) {
            desk.show(.refused)
          }
        }
      }
      RowGroup {
        RowSwitch(
          "Night", "Follows your phone unless you change it.",
          isOn: desk.showsNight(scheme == .dark)
        ) {
          Haptics.shared.play(.rise)
          Sounds.shared.play(.wave)
          desk.turnNight(scheme == .dark)
        }
        .accessibilityIdentifier("night")
        RowKey("Sources", Words.sources(store.library.sources)) { desk.show(.sources) }
        RowKey("On this phone", here) { desk.show(.here) }
        RowKey("Looks", "The size of the text") { desk.show(.looks) }
      }
      RowGroup {
        RowSwitch(
          "Lock",
          desk.lock.isOn
            ? desk.lock.after.says : "Off. This phone asks for a passcode of its own.",
          isOn: desk.lock.isOn
        ) { desk.switchLock() }
        .accessibilityIdentifier("lock")
        if desk.lock.isOn {
          RowKey(
            "How it opens",
            desk.lock.usesFace ? "Face ID first, then the passcode" : "With its passcode"
          ) {
            desk.show(.lock)
          }
        }
        RowSwitch("Sound", "Paper and water, short and quiet", isOn: sound) {
          sound.toggle()
          Sounds.shared.isOn = sound
          Haptics.shared.play(.tick)
          Sounds.shared.play(.drop)
        }
        RowSwitch("Haptics", isOn: haptics) {
          haptics.toggle()
          Haptics.shared.isOn = haptics
          Haptics.shared.play(.tap)
        }
      }
      RowGroup {
        RowKey("Passcode", "The one of the web app, and its passkeys") { desk.show(.passcode) }
        RowKey(
          "Devices",
          store.length(of: "devices").map {
            $0 > 0 ? Words.plural($0, "browser") : "None but this one"
          } ?? "Who is signed in"
        ) {
          desk.show(.devices)
        }
        RowKey(
          "API tokens",
          store.length(of: "tokens").map { "\($0) in use" } ?? "For an app or a script"
        ) {
          desk.show(.tokens)
        }
        RowKey("Connection", "Your Supabase, and what goes over the wire") {
          desk.show(.connection)
        }
        RowKey("Bring in and take out", "Feeds as OPML, and everything as one file") {
          desk.show(.files)
        }
        RowKey("About", "Version \(Standards.version), API") { desk.show(.about) }
      }
    }
    .task { bytes = await store.storyBytes() }
  }
  private var here: String {
    let (stories, episodes) = store.ready
    let words =
      "\(Words.plural(stories, "story", "stories")) and \(Words.plural(episodes, "episode"))"
    return bytes.map { "\(words), \(Words.size($0 + store.episodes.bytes))" } ?? words
  }
}
extension Lock.After {
  var says: String {
    switch self {
    case .atOnce: "Asks each time you come back."
    case .minute: "Asks after a minute away."
    case .fiveMinutes: "Asks after five minutes away."
    case .hour: "Asks after an hour away."
    case .never: "Asks when the app is started."
    }
  }
  var name: String {
    switch self {
    case .atOnce: "At once"
    case .minute: "A minute"
    case .fiveMinutes: "Five minutes"
    case .hour: "An hour"
    case .never: "Never"
    }
  }
}

private struct LooksPage: View {
  let desk: Desk
  @Environment(\.dynamicTypeSize) private var type
  var body: some View {
    let settings = desk.library.settings
    SettingsPage("Looks") {
      Chips([(.system, "As the phone"), (.day, "Day"), (.night, "Night")], chosen: settings.theme) {
        new in
        Haptics.shared.play(.rise)
        Sounds.shared.play(.wave)
        desk.turn(to: new)
      }
      Heading("The size of the text")
      SizeRiver(store: desk.store).padding(16)
        .background(Tone.sheet, in: .rect(cornerRadius: 26)).padding(.bottom, 14)
      LineView(
        line: Line([
          Run(
            "At the edge of Taylor Glacier, in one of the driest valleys on Earth, a slow red stream runs out of the ice."
          )
        ]), letters: Letters(size: settings.textSize, type: type)
      )
      .padding(.horizontal, 8)
      .animation(Move.house(350), value: settings.textSize)
    }
  }
}

private struct LockSettings: View {
  let desk: Desk
  private var lock: Lock { desk.lock }
  @State private var asks = false
  var body: some View {
    SettingsPage("Lock") {
      Says("It is of this phone, and opens nothing else.")
      RowGroup {
        RowSwitch("Lock", isOn: lock.isOn) { desk.switchLock() }
        if lock.isOn {
          if lock.hasFace {
            RowSwitch(
              "Face ID", "Looks first, whenever it is locked. The passcode always works too.",
              isOn: lock.usesFace, waits: asks
            ) {
              asks = true
              let on = !lock.usesFace
              Task {
                let done = await lock.useFace(on, why: "Opens Cascade")
                asks = false
                if on, !done {
                  desk.say(
                    "Face ID was not allowed.", "It is in Settings of this iPhone, under Cascade.")
                }
              }
            }
          }
          RowKey("Change the passcode", "6 to 12 digits. It asks for the one you have first.") {
            desk.sheet = .changePasscode
          }
          Menu {
            Picker("Ask for it", selection: Binding(get: { lock.after }, set: { lock.ask($0) })) {
              ForEach(Lock.After.allCases, id: \.self) { Text($0.name).tag($0) }
            }
          } label: {
            SheetRow(
              "Ask for it",
              lock.after == .never ? "When the app is started" : "When you come back after"
            ) {
              Text(lock.after.name).ui(14, .bold).foregroundStyle(Tone.ink).padding(.horizontal, 14)
                .frame(minHeight: 40).background(Tone.ink.opacity(0.10), in: .capsule)
            }
          }
          .accessibilityLabel("Ask for it").accessibilityValue(lock.after.name)
        }
      }
      SmallPrint(
        "The lock keeps other eyes off this phone, with no signal too. It is not encryption.")
      SmallPrint(
        "Forgotten the passcode? Touch Forgotten? under the keys, and connect again with a token. What is here stays."
      )
    }
  }
}

/// What your server did not take.
private struct RefusedPage: View {
  let desk: Desk
  var body: some View {
    SettingsPage("Not taken") {
      let all = desk.store.notTaken
      if all.isEmpty {
        EmptyPage(.finished, "Nothing here any more", "Your server has taken everything.")
      } else {
        Says("Your server refused these. They are kept here until you decide.")
        ForEach(all) { one in
          VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
              Text(says(one.note)).ui(16.5, .semibold)
              Text(one.note.at.date.map { "\(one.why) Done \(Words.ago($0))." } ?? one.why).ui(
                14, .regular
              )
              .foregroundStyle(Tone.soft)
            }
            HStack(spacing: 8) {
              Key("Try again", .main, height: 44) {
                Haptics.shared.play(.tap)
                Task { await desk.store.decide(one, again: true) }
              }
              Key("Let it go", height: 44) {
                Haptics.shared.play(.tick)
                Task { await desk.store.decide(one, again: false) }
              }
            }
          }
          .foregroundStyle(Tone.ink).padding(16)
          .background(Tone.sheet, in: .rect(cornerRadius: 26)).padding(.bottom, 10)
        }
      }
    }
  }
  private func says(_ note: Note) -> String {
    let title = { (id: String) in desk.library.stories[id]?.title ?? "A story" }
    let episode = { (n: Int) in desk.library.episodes[n]?.title ?? "Episode \(n)" }
    return switch note.deed {
    case .open(let id): "\(title(id)): begun"
    case .place(let id, _): "\(title(id)): how far"
    case .done(let id): "\(title(id)): finished"
    case .keep(let id, let kept): "\(title(id)): \(kept ? "saved" : "out of Saved")"
    case .later(let id): "\(title(id)): saved"
    case .remove(let id): "\(title(id)): removed"
    case .undo(let id, _, _): "\(title(id)): put back"
    case .listen(let n, _, _, _, _): "\(episode(n)): how far"
    case .heard(let n, let heard): "\(episode(n)): \(heard ? "heard" : "not heard")"
    case .list(let n, let on, _): "\(episode(n)): \(on ? "on My list" : "off My list")"
    case .settings: "A setting"
    }
  }
}

private struct AboutPage: View {
  let desk: Desk
  @State private var page: StoryScreen.AwayLink?
  @State private var showsLetters = false
  var body: some View {
    SettingsPage("About") {
      VStack(spacing: 0) {
        SeaView(.calm).frame(height: 150)
        VStack(alignment: .leading, spacing: 4) {
          Text("Cascade").font(Face.name(24, .title2))
          Text("Good things to read and hear, all here before you go underground.").ui(15, .regular)
            .foregroundStyle(Tone.soft)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(20)
      }
      .foregroundStyle(Tone.ink).background(Tone.sheet).clipShape(.rect(cornerRadius: 28)).padding(
        .bottom, 14)
      RowGroup {
        Fact("This app", Standards.version)
        Fact("Your server", desk.store.about?.version ?? "Not known")
      }
      RowGroup {
        RowKey("The API", "What a program can ask of Cascade") {
          open(desk.store.account?.address.url("openapi.json"))
        }
        RowKey("The source", "Under the MIT licence") {
          open(URL(string: "https://github.com/prabhask5/cascade"))
        }
        RowKey("Licences", "The letters of this app") { showsLetters = true }
      }
      SmallPrint(
        "Wikipedia texts are CC BY-SA 4.0, SCP texts CC BY-SA 3.0; each names its author. Episodes are for your own listening."
      )
    }
    .sheet(item: $page) { SafariSheet(url: $0.url).ignoresSafeArea() }
    .sheet(isPresented: $showsLetters) {
      VStack(alignment: .leading, spacing: 14) {
        Text("The letters").font(Face.name(24, .title2))
        Text(
          "Caprasimo, by Phaedra Charles and Flavia Zimbardi, and Newsreader, by Production Type, are under the SIL Open Font License 1.1."
        )
        .ui(15, .regular)
        Spacer()
      }
      .foregroundStyle(Tone.ink).padding(24).frame(maxWidth: .infinity, alignment: .leading)
      .presentationDetents([.medium])
    }
    .task { _ = try? await desk.store.lookAtServer() }
  }
  private func open(_ url: URL?) { page = url.map { .init(url: $0) } }
}
