import Core
import SwiftUI
import UIKit
import Wire

/// A list only the server has: blank rows until it is there, as many as last time, and why where it does not come.
@MainActor @Observable final class ServerList<One: Identifiable & Sendable> where One.ID == String {
  private(set) var all: [One]?
  private(set) var failed = false
  /// Those that are being taken away.
  var going: Set<String> = []
  let name: String
  init(_ name: String) { self.name = name }

  func look(_ store: Store, _ ask: @MainActor (Server) async throws -> [One]) async {
    guard let server = store.server, store.hasSignal else {
      failed = all == nil
      return
    }
    do {
      let got = try await ask(server)
      withAnimation(Move.or(.easeOut(duration: 0.2))) { all = got }
      failed = false
      store.keep(length: got.count, of: name)
    } catch { failed = all == nil }
  }
  func gone(_ id: String) {
    withAnimation(Move.house(450)) {
      all?.removeAll { $0.id == id }
      going.remove(id)
    }
  }
  #if STEPS
    func pretend(_ new: [One], going: Set<String> = []) {
      all = new
      self.going = going
    }
  #endif
}
private struct BlankRows: View {
  let count: Int
  let failed: Bool
  var body: some View {
    if failed {
      SmallPrint("Your server knows them, and it can’t be reached just now.")
    } else {
      RowGroup {
        ForEach(0..<max(1, count), id: \.self) { _ in
          VStack(alignment: .leading, spacing: 8) {
            Blank(width: 130)
            Blank(width: 210, height: 11)
          }
          .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading).padding(.horizontal, 16)
        }
      }
      .accessibilityElement().accessibilityLabel("On the way")
    }
  }
}

/// The passcode of the web app, and its passkeys.
struct PasscodePage: View {
  let desk: Desk
  @State var list = ServerList<Passkey>("passkeys")
  @State private var page: StoryScreen.AwayLink?
  private var store: Store { desk.store }
  var body: some View {
    SettingsPage("Passcode") {
      Says("It opens Cascade on the web, on every device. This phone’s lock has one of its own.")
      RowGroup {
        RowKey("Change it", "6 to 12 digits. It asks for the one you have first.") {
          desk.changing = true
        }
      }
      Heading("Passkeys")
      if let all = list.all {
        if all.isEmpty { SmallPrint("There are none.") }
        RowGroup {
          ForEach(all) { key in
            let going = list.going.contains(key.id)
            SheetRow(key.name, says(key), struck: going) {
              SmallKey("Remove", waits: going) { remove(key) }
            }
          }
        }
      } else {
        Key("Show them", .plain, waits: desk.presses.shows("passkeys")) {
          desk.presses.press("passkeys") {
            await desk.withPasscode { code in
              guard let server = store.server else { throw Trouble.signedOut }
              let all = try await server.passkeys(passcode: code)
              await list.look(store) { _ in all }
            }
          }
        }
        SmallPrint("Which there are is told for the web app’s passcode alone.")
      }
      Key("Add a passkey in Safari", .glass, sign: .plus) {
        if let address = store.account?.address.origin {
          page = .init(url: address.appending(path: "settings"))
        }
      }
      SmallPrint(
        "A passkey belongs to the web address, so it is made there. The passcode always works too.")
      SmallPrint("Forgotten your passcode? Start the container once with RESET_PASSCODE=1.")
    }
    .sheet(item: $page) { SafariSheet(url: $0.url).ignoresSafeArea() }
  }
  private func says(_ key: Passkey) -> String {
    let made = key.createdAt.date.map { "Added \(Words.day($0))" } ?? "Added"
    let used = key.usedAt?.date.map { "used \(Words.day($0))" } ?? "not used yet"
    let other = store.account.map { $0.address.origin.host() != key.host } ?? false
    return "\(made), \(used)\(other ? ", for \(key.host)" : "")"
  }
  private func remove(_ key: Passkey) {
    desk.ask(
      "Remove this passkey?", "It no longer opens Cascade. Your passcode does.", verb: "Remove it"
    ) {
      desk.question = nil
      let done = await desk.withPasscode { code in
        guard let server = store.server else { throw Trouble.signedOut }
        list.going.insert(key.id)
        defer { list.going.remove(key.id) }
        try await server.remove(passkey: key.id, passcode: code)
      }
      if done {
        list.gone(key.id)
        desk.say("The passkey is removed.")
      }
    }
  }
}

/// The new passcode of the web app is chosen on the sheet of keys: first the one there is, then the new one twice.
struct ChangeWebPasscode: View {
  let desk: Desk
  let done: @MainActor () -> Void
  private enum Step { case new, again }
  @State private var step = Step.new
  @State private var code = ""
  @State private var first = ""
  @State private var long = 6
  @State private var said = ""
  @State private var shaken = 0
  @State private var sea = SeaModel()
  private var of: Int { step == .again ? first.count : long }
  var body: some View {
    ZStack {
      SeaView(.ask, model: sea).ignoresSafeArea()
      VStack(spacing: 0) {
        HStack {
          RoundKey(.back, "Back") { done() }
          Spacer()
        }
        .padding(.horizontal, Measure.margin)
        Spacer()
        Text("Your Cascade’s passcode").font(Face.name(24, .title2)).accessibilityAddTraits(
          .isHeader)
        Text(step == .new ? "A new one. Six digits, or more" : "Once more").ui(15, .regular)
          .padding(.top, 4)
        Dots(filled: code.count, of: of, shaken: shaken).padding(.top, 22)
        Text(said.isEmpty ? " " : said).ui(15, .semibold).multilineTextAlignment(.center)
          .frame(minHeight: 44).padding(.horizontal, 24)
        Keypad(special: step == .new && long < 12 ? .word("Longer") : .none) {
          type($0)
        } other: {
          long += 2
        } delete: {
          _ = code.popLast()
        }
        .typesDigits {
          type($0)
        } delete: {
          _ = code.popLast()
        }
      }
      .foregroundStyle(.white).padding(.bottom, 24)
      FromBelow(desk: desk)
    }
  }
  private func type(_ digit: Int) {
    guard code.count < of else { return }
    said = ""
    code.append(String(digit))
    sea.digits(min(6, code.count))
    guard code.count == of else { return }
    if step == .new {
      (first, code, step) = (code, "", .again)
      return sea.digits(0)
    }
    guard code == first else {
      Haptics.shared.play(.error)
      Sounds.shared.play(.lowBars)
      (said, first, code, step) = ("That was another one. From the start.", "", "", .new)
      shaken += 1
      return sea.wrong()
    }
    let new = code
    guard desk.store.about?.takesPasscode ?? true else {
      (said, code) = ("Your Cascade has to be updated for this. The web app can do it now.", "")
      return
    }
    Task {
      let changed = await desk.withPasscode { old in
        guard let server = desk.store.server else { throw Trouble.signedOut }
        try await server.change(passcode: old, to: new)
      }
      if changed {
        _ = try? await desk.store.lookAtServer()
        desk.say("The passcode is changed.", "Every device asks for the new one.")
        done()
      } else {
        code = ""
      }
    }
  }
}

/// Browsers that are signed in, and this phone.
struct DevicesPage: View {
  let desk: Desk
  @State var list = ServerList<Device>("devices")
  private var store: Store { desk.store }
  var body: some View {
    SettingsPage("Devices") {
      if let all = list.all {
        RowGroup {
          SheetRow("This iPhone", "Here now, with a token") {
            Text("This one").ui(14, .bold).foregroundStyle(Tone.soft)
          }
          ForEach(all) { device in
            let going = list.going.contains(device.id)
            SheetRow(
              device.name,
              device.seenAt.date.map { "Last seen \(Words.ago($0))" } ?? "Not seen yet",
              struck: going
            ) { SmallKey("Sign out", waits: going) { signOut(device) } }
          }
        }
      } else {
        BlankRows(count: (store.length(of: "devices") ?? 1) + 1, failed: list.failed)
      }
      Key("Sign out everywhere") {
        desk.ask(
          "Sign out everywhere?",
          "Every browser is signed out. This phone stays: tokens go on working.",
          verb: "Sign out"
        ) {
          desk.question = nil
          let done = await desk.withPasscode(
            "Your server can’t be reached. Nothing was signed out."
          ) { code in
            guard let server = store.server else { throw Trouble.signedOut }
            try await server.signOutEverywhere(passcode: code)
          }
          if done {
            desk.say("Signed out everywhere.")
            await look()
          }
        }
      }
      .accessibilityIdentifier("sign-out-everywhere")
      Key("Disconnect this phone") { disconnect() }.padding(.top, 8)
        .accessibilityIdentifier("disconnect")
      SmallPrint("Tokens go on working. Stop them under API tokens.")
    }
    .task(id: store.hasSignal) { await look() }
  }
  private func look() async { await list.look(store) { try await $0.devices() } }
  private func signOut(_ device: Device) {
    desk.ask("Sign out \(device.name)?", "It asks for the passcode again.", verb: "Sign out") {
      desk.question = nil
      let done = await desk.withPasscode("Your server can’t be reached. Nothing was signed out.") {
        code in
        guard let server = store.server else { throw Trouble.signedOut }
        list.going.insert(device.id)
        defer { list.going.remove(device.id) }
        try await server.signOut(device: device.id, passcode: code)
      }
      if done {
        list.gone(device.id)
        desk.say("Signed out.")
      }
    }
  }
  private func disconnect() {
    let waiting = store.waiting
    let lost =
      waiting == 0
      ? ""
      : waiting == 1
        ? " One thing has not been sent yet, and would be lost."
        : " \(Words.count(waiting)) things have not been sent yet, and would be lost."
    desk.ask(
      "Disconnect this phone?", "Your stories are taken off it. They stay in your Supabase.\(lost)",
      verb: "Disconnect"
    ) {
      desk.question = nil
      guard store.hasSignal, !store.isSignedOut else { return forget() }
      let done = await desk.withPasscode("Your server can’t be reached. Nothing was signed out.") {
        code in
        try await store.disconnect(passcode: code)
      }
      // (also where its file could not be emptied: that was said, and nothing is shown of it)
      if done || store.account == nil { desk.left() }
    }
  }
  /// The server cannot be told: its token is only forgotten here.
  private func forget() {
    desk.ask(
      store.isSignedOut ? "Take it all off this phone?" : "Forget it here only?",
      store.isSignedOut
        ? "Its token was stopped already."
        : "There is no signal, so its token is not stopped. Stop it later in the web app, under API tokens.",
      verb: "Disconnect"
    ) {
      let isEmpty = await store.forgetHere()
      desk.left()
      if !isEmpty {
        desk.say("This phone could not be emptied.", "Take Cascade off it to be sure.")
      }
    }
  }
}

/// What programs come in with.
struct TokensPage: View {
  let desk: Desk
  @State var list = ServerList<Core.Token>("tokens")
  @State private var name = ""
  @State var made: Core.Token?
  private var store: Store { desk.store }
  var body: some View {
    SettingsPage("API tokens") {
      Says(
        "For an app, a Shortcut or a script. Whoever has one can read and change everything here.")
      if let made, let token = made.token {
        VStack(alignment: .leading, spacing: 0) {
          Text("For \(made.name)").ui(16.5, .bold)
          Text("The token is shown only now.").ui(14, .regular).foregroundStyle(Tone.soft).padding(
            .bottom, 12)
          copied("Address", store.account?.address.name ?? "")
          copied("Token", token)
        }
        .onAppear { desk.showsSecret = true }
        .onDisappear { desk.showsSecret = false }
        .foregroundStyle(Tone.ink).padding(16)
        .background(Tone.sheet, in: .rect(cornerRadius: 26)).padding(.bottom, 14)
        .transition(.scale(scale: 0.95).combined(with: .opacity))
      }
      if let all = list.all {
        RowGroup {
          ForEach(all) { token in
            let going = list.going.contains(token.id)
            let used = token.usedAt?.date.map { "used \(Words.day($0))" } ?? "never used"
            SheetRow(
              token.name, "\(token.hint)…, \(used)\(token.isMine ? ". This phone" : "")",
              struck: going
            ) {
              SmallKey("Stop it", waits: going) { stop(token) }
            }
          }
        }
      } else {
        BlankRows(count: store.length(of: "tokens") ?? 2, failed: list.failed)
      }
      Text("What is the new one for?").ui(14, .semibold).foregroundStyle(Tone.ink)
        .padding(.leading, 20).padding(.top, 16).padding(.bottom, 6)
      PaperField("Shortcut", text: $name).submitLabel(.done).accessibilityIdentifier("token-name")
      Key("Make a token", .main, waits: desk.presses.shows("make")) { make() }
        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty).padding(.top, 8)
    }
    .task(id: store.hasSignal) {
      #if STEPS
        if made == nil { made = desk.madeToken }
      #endif
      await look()
    }
  }
  private func look() async { await list.look(store) { try await $0.tokens() } }
  private func copied(_ what: String, _ text: String) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(what).ui(14, .semibold).padding(.leading, 20)
      HStack {
        Text(text).ui(16.5, .medium).lineLimit(1).truncationMode(.middle).textSelection(.enabled)
          .frame(maxWidth: .infinity, alignment: .leading)
        CopyKey(text: text, name: "Copy \(what.lowercased())", isSecret: what == "Token")
      }
      .padding(.leading, 20).padding(.trailing, 7).frame(minHeight: 56)
      .background(Tone.ground, in: .capsule)
    }
    .padding(.bottom, 10)
  }
  private func make() {
    let what = name.trimmingCharacters(in: .whitespaces)
    desk.presses.press("make") {
      let done = await desk.withPasscode("Your server can’t be reached. No token was made.") {
        code in
        guard let server = store.server else { throw Trouble.signedOut }
        made = try await server.makeToken(what, passcode: code)
      }
      if done { name = "" }
      await look()
    }
  }
  private func stop(_ token: Core.Token) {
    desk.ask(
      "Stop “\(token.name)”?",
      token.isMine
        ? "It is this phone’s own. It is signed out at once, and asks for another."
        : "Whatever uses it is shut out at once.", verb: "Stop it"
    ) {
      desk.question = nil
      let done = await desk.withPasscode("Your server can’t be reached. It goes on.") { code in
        guard let server = store.server else { throw Trouble.signedOut }
        list.going.insert(token.id)
        defer { list.going.remove(token.id) }
        try await server.stop(token: token.id, passcode: code)
      }
      if done {
        list.gone(token.id)
        desk.say("It is stopped.")
      }
    }
  }
}

/// Copies what stands beside it: its mark is a check for 1.6 seconds.
struct CopyKey: View {
  let text: String
  let name: String
  /// It stays on this phone, and for ten minutes.
  var isSecret = false
  @State private var done = false
  var body: some View {
    Button {
      if isSecret {
        UIPasteboard.general.setItems(
          [["public.utf8-plain-text": text]],
          options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(600)])
      } else {
        UIPasteboard.general.string = text
      }
      Haptics.shared.play(.tick)
      done = true
      Task {
        try? await Task.sleep(for: .milliseconds(1600))
        done = false
      }
    } label: {
      Glyph(done ? .check : .copy, 20).foregroundStyle(Tone.ink).frame(width: 44, height: 44)
        .contentTransition(.opacity)
    }
    .buttonStyle(Gives())
    .accessibilityLabel(done ? "Copied" : name)
  }
}
