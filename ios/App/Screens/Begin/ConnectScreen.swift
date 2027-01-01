import Core
import SwiftUI
import UIKit
import Wire

/// The address of a Cascade and a token. The lighthouse is the server: its lamp goes on when the address is right.
struct ConnectScreen: View {
  let desk: Desk
  /// It was connected before: what is here stays.
  let isAgain: Bool
  @State private var address = ""
  @State private var token = ""
  @State private var addressWrong: String?
  @State private var tokenWrong: String?
  @State private var found: (address: Address, about: About)?
  @State private var looks = false
  @State private var tries = false
  @State private var goes = false
  @State private var sea = SeaModel()
  @State private var founding: Founded?
  @FocusState private var writes: Field?
  private enum Field { case address, token }

  var body: some View {
    ZStack(alignment: .bottom) {
      SeaView(.connect, model: sea).ignoresSafeArea()
        .onTapGesture { writes = nil }
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          HStack {
            Text("Cascade").font(Face.name(34, .largeTitle)).accessibilityAddTraits(.isHeader)
            Spacer()
            if isAgain {
              RoundKey(.cross, "Close") {
                withAnimation(Move.house(450)) { (desk.before, desk.isForgotten) = (nil, false) }
              }
            }
          }
          .padding(.bottom, 14)
          label("Address")
          PaperField("cascade.example.com", text: $address) {
          } after: {
            if found != nil, addressWrong == nil {
              Glyph(.check, 22, weight: 2.6).foregroundStyle(Tone.fine).frame(width: 44, height: 44)
                .accessibilityLabel("It is there")
            } else if address.isEmpty {
              SmallKey("Paste") {
                paste {
                  address = $0
                  look()
                }
              }
            }
          }
          .keyboardType(.URL).textContentType(.URL).textInputAutocapitalization(.never)
          .autocorrectionDisabled().submitLabel(.next).focused($writes, equals: .address)
          .onSubmit { look() }
          .waits(looks, in: .rect(cornerRadius: 28), blocks: false)
          .accessibilityIdentifier("address")
          Wrong(addressWrong)
          label("Token")
          PaperField("cr_…", text: $token) {
          } after: {
            if token.isEmpty {
              SmallKey("Paste") {
                paste {
                  token = $0
                  connect()
                }
              }
            }
          }
          .textInputAutocapitalization(.never).autocorrectionDisabled().submitLabel(.go)
          .focused($writes, equals: .token).onSubmit { connect() }
          .waits(tries, in: .rect(cornerRadius: 28), blocks: false)
          .accessibilityIdentifier("token")
          Wrong(tokenWrong)
          Key("Connect", .main, waits: tries) { connect() }
            .disabled(address.isEmpty || token.isEmpty).accessibilityIdentifier("connect")
          SmallPrint("You make the token in Cascade on the web: Settings, API tokens.").padding(
            .top, 4)
        }
        .foregroundStyle(Tone.ink)
        .padding(EdgeInsets(top: 20, leading: 18, bottom: 12, trailing: 18))
        .wordGlass(in: .rect(cornerRadius: 38))
        .padding(.horizontal, Measure.margin)
        .padding(.top, 300).padding(.bottom, 24)
        .offset(y: goes ? 520 : 0)
      }
      .scrollBounceBehavior(.basedOnSize).scrollIndicators(.hidden)
      .defaultScrollAnchor(.bottom)
    }
    .onAppear {
      // (on a locked phone nobody is told where its Cascade is)
      if isAgain, !desk.lock.isLocked, let account = desk.store.account {
        address = account.address.name
        look()
      }
    }
    .onChange(of: writes) { was, _ in if was == .address, !address.isEmpty { look() } }
    .onChange(of: address) {
      addressWrong = nil
      if found != nil {
        found = nil
        sea.lamp(false)
      }
    }
    .onChange(of: token) { tokenWrong = nil }
    .fullScreenCover(item: $founding) { new in
      FoundingScreen(desk: desk, address: new.address) { founding = nil }
    }
  }
  private func label(_ text: String) -> some View {
    Text(text).ui(14, .semibold).padding(.leading, 20).padding(.bottom, 6).accessibilityHidden(true)
  }
  private func paste(_ take: (String) -> Void) {
    Haptics.shared.play(.tap)
    if let text = UIPasteboard.general.string {
      take(text.trimmingCharacters(in: .whitespacesAndNewlines))
    }
  }

  private func look() {
    guard !looks, !address.isEmpty, found == nil else { return }
    let asked = address
    Task {
      _ = await find(asked)
    }
  }
  private func find(_ asked: String) async -> Bool {
    let sign = Task {
      try? await Task.sleep(for: .milliseconds(120))
      if !Task.isCancelled { looks = true }
    }
    defer {
      sign.cancel()
      looks = false
    }
    do throws(Store.NotConnected) {
      let there = try await desk.store.find(asked)
      guard asked == address else { return false }
      found = there
      addressWrong = nil
      sea.lamp(true)
      Haptics.shared.play(.success)
      Sounds.shared.play(.twoBars)
      return true
    } catch {
      guard asked == address else { return false }
      if case .server(.notSetUp) = error, !desk.lock.isLocked,
        let there = try? Address(typed: asked)
      {
        founding = Founded(address: there)
        return false
      }
      addressWrong = Self.why(error)
      Haptics.shared.play(.error)
      Sounds.shared.play(.lowBars)
      return false
    }
  }
  private func connect(leaving: Bool = false) {
    guard !tries else { return }
    guard !address.isEmpty else {
      tokenWrong = "First, where your Cascade is."
      return
    }
    guard !token.isEmpty else { return look() }
    let given = token
    tries = true
    Task {
      defer { tries = false }
      if found == nil {
        while looks { try? await Task.sleep(for: .milliseconds(50)) }
        if found == nil {
          guard await find(address) else { return }
        }
      }
      do throws(Store.NotConnected) {
        try await desk.store.connect(
          address, token: given, leaving: leaving, onlyThis: desk.lock.isLocked)
        writes = nil
        Haptics.shared.play(.success)
        Sounds.shared.play(.threeBars)
        sea.right()
        withAnimation(Move.or(.easeIn(duration: 0.56))) { goes = true }
        try? await Task.sleep(for: .milliseconds(Move.isLess ? 0 : 900))
        desk.connected()
      } catch {
        Haptics.shared.play(.error)
        Sounds.shared.play(.lowBars)
        switch error {
        case .address, .server: addressWrong = Self.why(error)
        case .another(let waiting): change(waiting)
        case .notThisOne: addressWrong = Self.why(error)
        default: tokenWrong = Self.why(error)
        }
      }
    }
  }
  private func change(_ waiting: Int) {
    writes = nil
    let what =
      waiting == 1 ? "One thing was" : "\(Words.count(waiting)) things were"
    desk.ask(
      "Change to this Cascade?",
      "It is another one. \(what) not sent to the one before, and would be lost.",
      verb: "Change to it"
    ) {
      desk.question = nil
      connect(leaving: true)
    }
  }
  static func why(_ error: Store.NotConnected) -> String {
    switch error {
    case .address: "That is no address. It looks like cascade.example.com."
    case .server(.another), .server(.nothing): "There is no Cascade at this address."
    case .server(.gate), .trouble(.gate):
      "Something in front of Cascade answered. It has to let /api through."
    case .server(.tooNew): "This Cascade is newer than the app. Update the app."
    case .server(.notSetUp): "Nobody has set this Cascade up yet."
    case .server(.trouble(.noSignal)), .trouble(.noSignal): "There is no signal."
    case .trouble(.notKept): "This phone could not put away what is on it. Make some room first."
    case .server(.trouble), .trouble: "Your server can’t be reached."
    case .another: "This is another Cascade."
    case .notThisOne: "This is another Cascade than the one on this phone."
    case .notAToken, .unknownToken: "Your server does not know this token."
    }
  }
}
/// What the page of a new Cascade is opened for.
private struct Founded: Identifiable {
  let address: Address
  var id: URL { address.origin }
}

/// The first copy: a boat goes down one fall for each step of the work.
struct FirstTime: View {
  let desk: Desk
  let done: @MainActor () -> Void
  @State private var sea = SeaModel()
  @State private var isReady = false
  @State private var goes = false
  private var step: Int {
    if isReady { return 2 }
    if case .filling(let got, _) = desk.store.stage, got > 0 { return 1 }
    return desk.store.stage == .ready ? 2 : 0
  }
  private var says: String {
    switch step {
    case 0: "Opening what is here"
    case 1: "Fetching the new things"
    default: "Ready"
    }
  }
  var body: some View {
    ZStack(alignment: .topLeading) {
      SeaView(.falls, model: sea).ignoresSafeArea()
      VStack(alignment: .leading, spacing: 4) {
        Text("Cascade").font(Face.name(54, .largeTitle)).accessibilityAddTraits(.isHeader)
        Text(says).ui(18, .semibold).contentTransition(.opacity).accessibilityIdentifier(
          "first-step")
        if case .filling(let got, let total) = desk.store.stage, got > 0 {
          Text("\(Words.number(got)) of \(Words.number(total))").ui(15, .medium).monospacedDigit()
            .foregroundStyle(Tone.soft)
        }
        if !desk.store.hasSignal {
          Text("It goes on by itself when there is signal.").ui(15, .regular)
        }
      }
      .foregroundStyle(Tone.ink)
      .padding(.horizontal, 24).padding(.top, 40)
      if step == 1, desk.library.onTable > 0 {
        // (what is there can be used already)
        Key("Go in, the rest comes by itself", .glass) { leave() }
          .padding(.horizontal, 24).padding(.bottom, 30)
          .frame(maxHeight: .infinity, alignment: .bottom).transition(.opacity)
      }
    }
    .offset(y: goes ? 1000 : 0)
    .onChange(of: step, initial: true) { _, now in
      withAnimation(Move.house(450)) { sea.step(now) }
    }
    .onChange(of: desk.store.stage, initial: true) { _, now in
      guard now == .ready, !isReady else { return }
      isReady = true
      Haptics.shared.play(.success)
      Task {
        try? await Task.sleep(for: .milliseconds(Move.isLess ? 300 : 1400))
        leave()
      }
    }
  }
  private func leave() {
    guard !goes else { return }
    withAnimation(Move.or(.spring(response: 0.751, dampingFraction: 0.956))) {
      goes = true
    } completion: {
      done()
    }
  }
}
