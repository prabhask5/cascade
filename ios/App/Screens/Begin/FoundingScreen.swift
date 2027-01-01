import Core
import SwiftUI
import UIKit
import UniformTypeIdentifiers
import Wire

/// A Cascade that nobody has set up is set up from this phone: where it keeps everything, a passcode, and what is liked.
/// The phone then makes its own token with the passcode that was just chosen.
@MainActor @Observable final class FoundingModel {
  enum Page: Equatable { case new, starting, supabase, passcode, likes, filling }
  var page = Page.new
  var keys = Founding.Keys()
  var looks: [Founding.Field: Founding.Look] = [:]
  var state: Founding.State?
  var checks: [Check] = []
  var steps: [Founding.Step] = []
  var sql: String?
  var wrong: String?
  var works = false
  var likes = Founding.Likes()
  var feeds = ""
  var filling: Founding.Filling?
  @ObservationIgnored var guest: Founding.Guest?
  /// The server has its passcode: from here on it is typed, not chosen.
  private(set) var hasChosen = false
  /// The app's own token, when it was made and connecting with it failed.
  @ObservationIgnored private var made: String?
  let address: Address
  let founding: Founding
  init(_ address: Address) {
    self.address = address
    founding = Founding(address, transport: Network())
  }

  func look() async {
    do {
      let now = try await founding.state()
      state = now
      if let url = now.supabaseURL, keys.supabaseURL.isEmpty { keys.supabaseURL = url }
      if page == .starting { page = .new }
    } catch {
      page = .starting
    }
  }
  func begin() {
    switch state?.stage {
    case .passcode: page = .passcode
    default: page = .supabase
    }
  }
  func check(_ field: Founding.Field) async {
    let text =
      switch field {
      case .supabaseURL: keys.supabaseURL
      case .anonKey: keys.anonKey
      case .serviceRoleKey: keys.serviceRoleKey
      }
    guard !text.isEmpty else {
      looks[field] = nil
      return
    }
    looks[field] = try? await founding.look(at: field, of: keys)
  }
  /// Connects, and makes the tables.
  func connect() async {
    guard !works else { return }
    works = true
    wrong = nil
    sql = nil
    defer { works = false }
    do {
      let got = try await founding.connect(keys)
      withAnimation(Move.house(350)) { checks = got.checks }
      state = got.state
      guard got.ok else {
        wrong = got.checks.first { !$0.ok }.map { $0.hint ?? $0.message }
        return
      }
      for try await word in founding.makeTables() {
        switch word {
        case .steps(let all): steps = all
        case .ended(let tables):
          if tables.ok {
            Haptics.shared.play(.success)
            page = .passcode
            return
          }
          if tables.isByHand { sql = try await founding.sql() } else { wrong = tables.message }
        }
      }
    } catch { wrong = Self.why(error) }
    if wrong != nil { Haptics.shared.play(.error) }
  }
  func haveRunIt() async {
    guard !works else { return }
    works = true
    defer { works = false }
    do {
      let now = try await founding.state()
      state = now
      if now.stage == .passcode {
        page = .passcode
      } else {
        wrong = "The tables are not there yet."
      }
    } catch { wrong = Self.why(error) }
  }
  /// The passcode is chosen; the phone signs in once with it, for what comes next.
  func choose(_ passcode: String) async -> String? {
    do {
      if !hasChosen {
        do { try await founding.choose(passcode: passcode) } catch .unanswered {
          // (it may have been taken: then signing in with it goes)
        }
        hasChosen = true
      }
      guest = try await founding.signIn(passcode: passcode, device: "iPhone app")
      page = .likes
      return nil
    } catch { return Self.why(error) }
  }
  func fill(_ desk: Desk) async {
    guard !works, guest != nil || made != nil else { return }
    works = true
    wrong = nil
    defer { works = false }
    likes.feeds = feeds.split(whereSeparator: \.isNewline).map {
      $0.trimmingCharacters(in: .whitespaces)
    }
    .filter { $0.count > 2 }
    do {
      if made == nil, let guest {
        filling = try await founding.start(likes, as: guest)
        made = try await founding.token(named: "iPhone app", as: guest)
        self.guest = nil
      }
      guard let made else { return }
      try await desk.store.connect(
        address.name, token: made, onlyThis: desk.lock.isLocked)
      page = .filling
    } catch let error as Store.NotConnected {
      wrong = ConnectScreen.why(error)
    } catch { wrong = Self.why(error) }
  }
  #if STEPS
    func pretend(_ page: Page) {
      self.page = page
      let body =
        #"{"stage":"connect","unreadable":false,"from_env":{"supabase_url":false,"anon_key":false,"service_role_key":false,"database_url":false},"supabase_url":null,"passcode_reset":false}"#
      state = try? JSONDecoder().decode(Founding.State.self, from: Data(body.utf8))
    }
  #endif
  static func why(_ error: any Error) -> String {
    switch error as? Trouble {
    case .noSignal: "There is no signal."
    case .refused(let no) where !no.message.isEmpty: no.message
    case .wait(_, let no) where !no.message.isEmpty: no.message
    default: "Your server can’t be reached."
    }
  }
}

struct FoundingScreen: View {
  let desk: Desk
  @State var model: FoundingModel
  let done: @MainActor () -> Void
  init(desk: Desk, address: Address, done: @escaping @MainActor () -> Void) {
    self.desk = desk
    _model = State(initialValue: FoundingModel(address))
    self.done = done
  }
  #if STEPS
    init(desk: Desk, model: FoundingModel, done: @escaping @MainActor () -> Void) {
      self.desk = desk
      _model = State(initialValue: model)
      self.done = done
    }
  #endif
  var body: some View {
    Group {
      switch model.page {
      case .new, .starting: begin
      case .supabase: SupabasePage(model: model, close: done)
      case .passcode: FirstPasscode(model: model, close: done)
      case .likes: LikesPage(desk: desk, model: model)
      case .filling:
        SettingTable(desk: desk, model: model) {
          done()
          desk.connected()
        }
      }
    }
    .foregroundStyle(Tone.ink)
    .transition(.opacity).animation(Move.or(.easeInOut(duration: 0.3)), value: model.page)
    .task { if model.state == nil { await model.look() } }
  }
  private var begin: some View {
    let starting = model.page == .starting
    return ZStack(alignment: .bottom) {
      SeaView(.connect).ignoresSafeArea()
      VStack(alignment: .leading, spacing: 6) {
        Text(starting ? "Looking for your server" : "Nobody lives here yet").font(
          Face.name(28, .title)
        )
        .accessibilityAddTraits(.isHeader)
        Text(
          starting
            ? "It is still starting. It is tried again by itself."
            : "This Cascade is new. Three pages, and it is yours."
        )
        .ui(15, .regular).foregroundStyle(Tone.soft)
        if !starting {
          Key("Set it up", .main, waits: model.state == nil) { model.begin() }.padding(.top, 10)
            .accessibilityIdentifier("set-it-up")
        }
        Key("Not now") { done() }.padding(.top, 2)
      }
      .fixedSize(horizontal: false, vertical: true)
      .padding(22).wordGlass(in: .rect(cornerRadius: 38)).padding(.horizontal, Measure.margin)
      .padding(.bottom, 20)
    }
    .task(id: starting) {
      while starting, !Task.isCancelled {
        try? await Task.sleep(for: .seconds(2))
        await model.look()
      }
    }
  }
}

private struct FoundingPage<Content: View>: View {
  let number: Int
  let title: String
  @ViewBuilder let content: () -> Content
  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        HStack {
          Text("Setting up Cascade")
          Spacer()
          Text("\(number) of 3").foregroundStyle(Tone.soft)
        }
        .ui(15, .bold).padding(.horizontal, 4).padding(.bottom, 10)
        HStack(spacing: 6) {
          ForEach(1...3, id: \.self) { at in
            Capsule().fill(at <= number ? Tone.deep : Tone.ink.opacity(0.14)).frame(height: 5)
          }
        }
        .padding(.bottom, 18).accessibilityHidden(true)
        Text(title).font(Face.name(34, .largeTitle)).accessibilityAddTraits(.isHeader)
          .padding(.horizontal, 4).padding(.bottom, 8)
        content()
      }
      .padding(.horizontal, Measure.margin).padding(.top, 10).padding(.bottom, 40)
    }
    .scrollDismissesKeyboard(.interactively).scrollIndicators(.hidden)
    .background(Tone.ground.ignoresSafeArea())
  }
}

private struct SupabasePage: View {
  let model: FoundingModel
  let close: @MainActor () -> Void
  @State private var showsDatabase = false
  @FocusState private var writes: Founding.Field?
  var body: some View {
    @Bindable var model = model
    FoundingPage(number: 1, title: "Where does your table stand?") {
      Says("Cascade keeps everything in your own Supabase.")
      if model.state?.unreadable == true {
        Text(
          "The saved settings can’t be read with this APP_SECRET. Put the old one back, or connect again to start over."
        )
        .ui(14, .medium).foregroundStyle(Tone.wrong).padding(.horizontal, 4).padding(.bottom, 14)
      }
      let env = model.state?.fromEnv
      field(
        "Supabase address", "https://database.example.com", $model.keys.supabaseURL, .supabaseURL,
        env?.supabaseURL ?? false)
      field(
        "Publishable key (anon)", "sb_publishable_…", $model.keys.anonKey, .anonKey,
        env?.anonKey ?? false)
      field(
        "Secret key (service role)", "sb_secret_…", $model.keys.serviceRoleKey, .serviceRoleKey,
        env?.serviceRoleKey ?? false)
      Button {
        withAnimation(Move.house(400)) { showsDatabase.toggle() }
      } label: {
        HStack(spacing: 6) {
          Glyph(.next, 14, weight: 3).rotationEffect(.degrees(showsDatabase ? 90 : 0))
          Text("The tables can’t be made with the keys alone?").ui(15, .bold)
        }
        .frame(minHeight: 44)
      }
      .buttonStyle(.plain)
      if showsDatabase {
        SmallPrint(
          "Then give it the Postgres connection string of your Supabase. Without it you run the SQL by hand."
        )
        PaperField("postgres://…", text: $model.keys.databaseURL)
          .textInputAutocapitalization(.never).autocorrectionDisabled().padding(.bottom, 14)
      }
      RowGroup {
        ForEach(Array(all.enumerated()), id: \.offset) { _, one in
          HStack(spacing: 12) {
            Glyph(.check, 15, weight: 3).opacity(one.1 ? 1 : 0).frame(width: 24, height: 24)
              .background(one.1 ? Tone.pis : Tone.ink.opacity(0.12), in: .circle)
            Text(one.0).ui(15, .semibold).frame(maxWidth: .infinity, alignment: .leading)
          }
          .padding(.horizontal, 16).padding(.vertical, 9).accessibilityElement(children: .combine)
          .accessibilityValue(one.1 ? "Yes" : "Not yet")
        }
      }
      if let sql = model.sql {
        VStack(alignment: .leading, spacing: 10) {
          Text(
            "Copy the SQL. Paste it into the SQL editor of your Supabase, and run it. Come back here."
          )
          .ui(14.5, .regular)
          Key("Copy the SQL", sign: .copy) {
            UIPasteboard.general.string = sql
            Haptics.shared.play(.success)
          }
        }
        .padding(16).background(Tone.sheet, in: .rect(cornerRadius: 26)).padding(.bottom, 12)
      }
      Wrong(model.wrong)
      Key(model.sql == nil ? "Connect" : "I have run it", .main, waits: model.works) {
        writes = nil
        Task { if model.sql == nil { await model.connect() } else { await model.haveRunIt() } }
      }
      Key("Not now") { close() }.padding(.top, 8)
    }
    .onChange(of: writes) { was, _ in if let was { Task { await model.check(was) } } }
  }
  private var all: [(String, Bool)] {
    let ok = { (id: String) in model.checks.first { $0.id == id }?.ok ?? false }
    let live = model.checks.first { $0.id == "live" }
    return [
      ("Reached it", ok("url") || ok("auth")),
      ("Both keys work", ok("rest") && ok("service")),
      (
        live?.ok == false
          ? "No live updates. Cascade asks by itself instead" : "Live updates are on",
        live?.ok ?? false
      ),
      (
        "Tables are ready",
        !model.steps.isEmpty
          && model.steps.allSatisfy { $0.status == .done || $0.status == .skipped }
      ),
    ]
  }
  private func field(
    _ name: String, _ hint: String, _ text: Binding<String>, _ field: Founding.Field, _ isSet: Bool
  ) -> some View {
    let look = model.looks[field]
    return VStack(alignment: .leading, spacing: 0) {
      Text(name).ui(14, .semibold).padding(.leading, 20).padding(.bottom, 6)
      if isSet {
        Text("Set by the server").ui(16.5, .medium).foregroundStyle(Tone.soft).padding(
          .horizontal, 20
        )
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .background(Tone.sheet.opacity(0.7), in: .capsule).padding(.bottom, 24)
      } else {
        PaperField(hint, text: text) {
        } after: {
          if look?.ok == true {
            Glyph(.check, 22, weight: 2.6).foregroundStyle(Tone.fine).frame(width: 44, height: 44)
          } else if text.wrappedValue.isEmpty {
            SmallKey("Paste") {
              if let got = UIPasteboard.general.string {
                text.wrappedValue = got.trimmingCharacters(in: .whitespacesAndNewlines)
                Task { await model.check(field) }
              }
            }
          }
        }
        .textInputAutocapitalization(.never).autocorrectionDisabled()
        .keyboardType(field == .supabaseURL ? .URL : .asciiCapable)
        .focused($writes, equals: field)
        .accessibilityIdentifier(field.rawValue)
        Wrong(look?.ok == false ? look?.message : nil)
      }
    }
  }
}

/// The passcode of the web app, chosen for the first time.
private struct FirstPasscode: View {
  let model: FoundingModel
  let close: @MainActor () -> Void
  @State private var code = ""
  @State private var first: String?
  @State private var long = 6
  @State private var said = ""
  @State private var shaken = 0
  @State private var works = false
  @State private var sea = SeaModel()
  private var of: Int { first?.count ?? long }
  var body: some View {
    ZStack {
      SeaView(.lock, model: sea).ignoresSafeArea()
      VStack(spacing: 0) {
        HStack {
          RoundKey(.cross, "Close") { if !works { close() } }
          Spacer()
        }
        .padding(.horizontal, Measure.margin)
        Spacer()
        Text("A passcode for the web app").font(Face.name(28, .title)).accessibilityAddTraits(
          .isHeader)
        Text(
          model.hasChosen
            ? "It is set. Type it, to go on"
            : first == nil ? "It opens Cascade in every browser. Six digits, or more" : "Once more"
        )
        .ui(15, .regular)
        .multilineTextAlignment(.center).padding(.top, 4).padding(.horizontal, 30)
        Dots(filled: code.count, of: of, shaken: shaken, checks: works).padding(.top, 22)
        Text(said.isEmpty ? " " : said).ui(15, .semibold).multilineTextAlignment(.center)
          .frame(minHeight: 44).padding(.horizontal, 24)
        Keypad(special: first == nil && long < 12 ? .word("Longer") : .none) {
          type($0)
        } other: {
          long += 2
        } delete: {
          if !works { _ = code.popLast() }
        }
      }
      .foregroundStyle(.white).padding(.bottom, 24)
    }
  }
  private func type(_ digit: Int) {
    guard !works, code.count < of else { return }
    said = ""
    code.append(String(digit))
    sea.digits(min(6, code.count))
    guard code.count == of else { return }
    if model.hasChosen { return send() }
    guard let first else {
      (self.first, code) = (code, "")
      return sea.digits(0)
    }
    guard first == code else { return wrong("That was another one. From the start.") }
    send()
  }
  private func send() {
    works = true
    let new = code
    Task {
      let why = await model.choose(new)
      works = false
      if let why { wrong(why) } else { Haptics.shared.play(.success) }
    }
  }
  private func wrong(_ text: String) {
    Haptics.shared.play(.error)
    Sounds.shared.play(.lowBars)
    (said, first, code) = (text, nil, "")
    shaken += 1
    sea.wrong()
  }
}

private struct LikesPage: View {
  let desk: Desk
  let model: FoundingModel
  @State private var chooses = false
  @State private var opmlName: String?
  var body: some View {
    @Bindable var model = model
    FoundingPage(number: 3, title: "What do you like?") {
      Says("All of it is optional, and can change later.")
      like("Wikipedia", "The interesting part", Tone.peri, $model.likes.wiki)
      like("SCP pages", "The whole library", Tone.rose, $model.likes.scp)
      like("SCP tales", "Stories, by their authors", Tone.lil, $model.likes.tales)
      like("This American Life", "Every episode since 1995", Tone.but, $model.likes.episodes)
      Text("Your own feeds, one on each line").ui(14, .semibold).padding(.leading, 20).padding(
        .top, 14
      )
      .padding(.bottom, 6)
      TextField("example.com", text: $model.feeds, axis: .vertical).lineLimit(1...6)
        .ui(16.5, .medium).tint(Tone.deep)
        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
        .padding(.horizontal, 20).padding(.vertical, 17)
        .background(Tone.sheet.opacity(0.7), in: .rect(cornerRadius: 28))
      Key(opmlName.map { "Takes \($0)" } ?? "Or an OPML file") { chooses = true }
        .padding(.top, 8).padding(.bottom, 14)
      VStack(alignment: .leading, spacing: 4) {
        Text("Two things to do on your server").ui(15, .bold)
        Text(
          "Switch off sign-ups in Supabase: GOTRUE_DISABLE_SIGNUP=true. Back up the /data folder."
        )
        .ui(14.5, .regular).foregroundStyle(Tone.soft)
      }
      .padding(16).frame(maxWidth: .infinity, alignment: .leading)
      .background(Tone.sheet, in: .rect(cornerRadius: 26)).padding(.bottom, 8)
      Wrong(model.wrong)
      Key("Fill my table", .main, waits: model.works) { Task { await model.fill(desk) } }
        .accessibilityIdentifier("fill")
    }
    .fileImporter(
      isPresented: $chooses, allowedContentTypes: [.xml, UTType(filenameExtension: "opml") ?? .xml]
    ) { result in
      guard case .success(let url) = result else { return }
      let mine = url.startAccessingSecurityScopedResource()
      defer { if mine { url.stopAccessingSecurityScopedResource() } }
      model.likes.opml = try? String(contentsOf: url, encoding: .utf8)
      opmlName = model.likes.opml == nil ? nil : url.lastPathComponent
    }
  }
  private func like(_ name: String, _ about: String, _ colour: Color, _ on: Binding<Bool>)
    -> some View
  {
    Button {
      Haptics.shared.play(.tick)
      on.wrappedValue.toggle()
    } label: {
      HStack(spacing: 12) {
        VStack(alignment: .leading, spacing: 1) {
          Text(name).font(Face.name(18))
          Text(about).ui(14, .regular).foregroundStyle(Tone.soft)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        PaperSwitch(isOn: on.wrappedValue)
      }
      .padding(.horizontal, 16).padding(.vertical, 9).frame(minHeight: 64)
      .background(colour, in: .rect(cornerRadius: 20))
    }
    .buttonStyle(.plain).padding(.bottom, 8)
    .accessibilityAddTraits(.isToggle).accessibilityValue(on.wrappedValue ? "On" : "Off")
  }
}

/// The table is set sheet by sheet.
private struct SettingTable: View {
  let desk: Desk
  let model: FoundingModel
  let done: @MainActor () -> Void
  var body: some View {
    let now = model.filling
    VStack(alignment: .leading, spacing: 0) {
      Text("Setting your table").font(Face.name(36, .largeTitle)).accessibilityAddTraits(.isHeader)
      Text(
        now?.done == true ? "The rest goes on by itself." : "About a minute, the first time only."
      )
      .ui(15, .regular).foregroundStyle(Tone.soft).padding(.bottom, 20)
      SeaView(.passing).frame(height: 44).padding(.horizontal, -24)
      ForEach(now?.steps ?? []) { step in
        HStack(spacing: 12) {
          VStack(alignment: .leading, spacing: 1) {
            Text(name(step)).font(Face.name(18))
            Text(says(step)).ui(14, .regular).foregroundStyle(Tone.soft).contentTransition(
              .numericText())
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          if step.state == .done { Glyph(.check, 24, weight: 2.6) }
        }
        .padding(.horizontal, 18).padding(.vertical, 12).frame(minHeight: 72)
        .waits(step.state == .working, in: .rect(cornerRadius: 20))
        .background(colour(step), in: .rect(cornerRadius: 20)).padding(.bottom, 8)
        .transition(.move(edge: .bottom).combined(with: .opacity))
      }
      Spacer()
      Key("Go in", .main) { done() }
        .disabled(!(now?.done ?? false) && (now?.ready ?? 0) < 6).accessibilityIdentifier("go-in")
    }
    .padding(24)
    .background(Tone.ground.ignoresSafeArea())
    .animation(Move.house(500), value: now)
    .task {
      while !Task.isCancelled, model.filling?.done != true {
        try? await Task.sleep(for: .seconds(1))
        if let connection = desk.store.server?.connection,
          let new = try? await Founding.filling(connection)
        {
          model.filling = new
        }
      }
    }
  }
  private func name(_ step: Founding.Filling.Step) -> String {
    let done = step.state == .done
    return switch step.id {
    case "wiki": done ? "Wikipedia indexed" : "Indexing Wikipedia"
    case "scp": done ? "SCP pages indexed" : "Indexing SCP pages"
    case "tale": done ? "SCP tales indexed" : "Indexing SCP tales"
    default: done ? "Episodes listed" : "Listing the episodes"
    }
  }
  private func says(_ step: Founding.Filling.Step) -> String {
    if step.state == .failed { return step.message ?? "No answer. It is tried again by itself." }
    return step.count > 0 ? "\(Words.number(step.count)) so far" : "Waits for its turn"
  }
  private func colour(_ step: Founding.Filling.Step) -> Color {
    ["wiki": Tone.peri, "scp": Tone.rose, "tale": Tone.lil][step.id] ?? Tone.but
  }
}
