import SwiftUI

/// The lock of this phone: a sea with the sun, and a boat that goes further with each digit. Face ID looks over the whole
/// of it first; the keys rise out of the water when they are asked for. One picture, never two.
struct LockPage: View {
  let lock: Lock
  /// The film has just ended here, or the app has come back.
  let opened: @MainActor () -> Void
  /// The film still plays over it: nobody is looked at before it ends.
  var waits = false
  /// Nil where there is no other way in.
  var forgotten: (@MainActor () -> Void)?
  @State private var sea = SeaModel()
  @State private var code = ""
  @State private var said = ""
  @State private var shaken = 0
  @State private var checks = false
  @State private var keysAreUp = false
  @State private var goes = false
  @State private var blocked = false
  @Environment(\.scenePhase) private var phase

  var body: some View {
    ZStack(alignment: .top) {
      SeaView(.lock, model: sea).ignoresSafeArea()
      GeometryReader { room in
        let top = room.size.height * 0.474
        VStack(spacing: 0) {
          Dots(filled: code.count, of: lock.digits, shaken: shaken, checks: checks)
          Text(said.isEmpty ? " " : said).ui(15, .semibold).foregroundStyle(.white)
            .frame(minHeight: 44).accessibilityIdentifier("lock-said")
          Keypad(special: lock.usesFace && lock.hasFace ? .face : .none, rests: lock.rests != nil) {
            type($0)
          } other: {
            Task { await look() }
          } delete: {
            if !checks {
              _ = code.popLast()
              sea.digits(code.count)
            }
          }
          .typesDigits {
            type($0)
          } delete: {
            if !checks { _ = code.popLast() }
          }
          if let forgotten {
            Button("Forgotten?") { forgotten() }
              .buttonStyle(Gives()).ui(15, .semibold).foregroundStyle(.white.opacity(0.9))
              .frame(minWidth: 120, minHeight: 44).padding(.top, 6)
              .accessibilityIdentifier("forgotten")
          }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, top)
        .offset(y: keysAreUp ? 0 : room.size.height * 0.62)
      }
      .ignoresSafeArea()
    }
    // (the sea is a layer of its own that comes a moment later: nothing is ever seen where it is not yet)
    .background { Tone.sky.padding(-120).ignoresSafeArea() }
    .opacity(goes ? 0 : 1).scaleEffect(goes ? 1.06 : 1)
    .accessibilityElement(children: .contain).accessibilityLabel("Locked")
    .task(id: lock.rests) { await count() }
    .task(id: waits) { if !waits { await begin() } }
    .onChange(of: phase) { _, now in
      if now == .active { lock.reread() }
      if now == .active, !waits, !keysAreUp, lock.face == .no { Task { await begin() } }
    }
    .onChange(of: lock.face) { _, now in
      switch now {
      case .knew: right()
      case .failed:
        sea.looking(false)
        // (iOS has said already that it did not know the face; whoever put it away wants the keys)
        keys()
      default: break
      }
    }
  }

  private func begin() async {
    lock.reread()
    guard lock.usesFace, lock.hasFace else { return keys() }
    guard phase == .active else { return }
    await look()
  }
  private func look() async {
    said = ""
    code = ""
    Haptics.shared.play(.tick)
    Sounds.shared.play(.drop)
    sea.looking(true)
    await lock.look("Opens Cascade")
  }
  private func keys() {
    guard !keysAreUp else { return }
    withAnimation(Move.house(600)) { keysAreUp = true }
  }
  private func type(_ digit: Int) {
    guard !checks, !blocked, lock.rests == nil, code.count < lock.digits else { return }
    said = ""
    code.append(String(digit))
    sea.digits(code.count)
    guard code.count == lock.digits else { return }
    checks = true
    Task {
      let began = ContinuousClock.now
      let answer = await lock.enter(code)
      if !Motion.isStill {
        try? await Task.sleep(until: began + .milliseconds(420), clock: .continuous)
      }
      checks = false
      switch answer {
      case .right: right()
      case .wrong:
        wrong(
          lock.isUnread ? "This phone gives no answer. Try again in a moment." : "Not that one.")
      case .rests: wrong("")
      }
    }
  }
  private func wrong(_ text: String) {
    Haptics.shared.play(.error)
    Sounds.shared.play(.lowBars)
    said = text
    AccessibilityNotification.Announcement(text).post()
    shaken += 1
    sea.wrong()
    blocked = true
    Task {
      try? await Task.sleep(for: .milliseconds(420))
      code = ""
      blocked = false
    }
  }
  private func right() {
    Haptics.shared.play(.success)
    Sounds.shared.play(.threeBars)
    sea.right()
    blocked = true
    Task {
      if !Move.isLess, !Motion.isStill { try? await Task.sleep(for: .milliseconds(620)) }
      withAnimation(Move.or(.easeIn(duration: 0.36))) {
        goes = true
      } completion: {
        opened()
      }
    }
  }
  private func count() async {
    while let until = lock.rests {
      said = "Too many tries. Again in \(Lock.spoken(until.timeIntervalSinceNow))."
      try? await Task.sleep(for: .seconds(1))
      if Task.isCancelled { return }
      if until <= Date() { break }
    }
    if said.hasPrefix("Too many") { said = "" }
  }
  #if STEPS
    init(
      lock: Lock, pretend code: String, said: String = "",
      opened: @escaping @MainActor () -> Void = {}
    ) {
      self.lock = lock
      self.opened = opened
      _code = State(initialValue: code)
      _said = State(initialValue: said)
      _keysAreUp = State(initialValue: true)
      let sea = SeaModel()
      sea.digits(code.count)
      _sea = State(initialValue: sea)
    }
  #endif
  init(
    lock: Lock, opened: @escaping @MainActor () -> Void, waits: Bool = false,
    forgotten: (@MainActor () -> Void)? = nil
  ) {
    self.lock = lock
    self.opened = opened
    self.waits = waits
    self.forgotten = forgotten
  }
}

/// Among the open apps, and in every picture the system takes: a boat, and nothing that was read.
struct Cover: View {
  var body: some View {
    SeaView(.lock).ignoresSafeArea().background { Tone.sky.ignoresSafeArea() }
      .accessibilityLabel("Cascade")
  }
}

/// A passcode for this phone is chosen: twice. Or the one there is asked for first.
struct ChoosePasscode: View {
  let desk: Desk
  /// Nil: it is only asked for, before the lock is switched off.
  let changes: Bool
  let done: @MainActor (Bool) -> Void
  private enum Step { case old, new, again }
  @State private var step: Step
  @State private var code = ""
  @State private var first = ""
  @State private var long = 6
  @State private var said = ""
  @State private var shaken = 0
  @State private var checks = false
  @State private var sea = SeaModel()

  init(desk: Desk, changes: Bool, done: @escaping @MainActor (Bool) -> Void) {
    self.desk = desk
    self.changes = changes
    self.done = done
    _step = State(initialValue: desk.lock.isOn ? .old : .new)
  }
  private var title: String {
    switch step {
    case .old: "The one you have now"
    case .new: "A passcode for this phone. Six digits, or more"
    case .again: "Once more"
    }
  }
  private var of: Int { step == .old ? desk.lock.digits : step == .again ? first.count : long }

  var body: some View {
    ZStack(alignment: .top) {
      SeaView(.lock, model: sea).ignoresSafeArea()
      VStack(spacing: 0) {
        HStack {
          RoundKey(.back, "Back") { done(false) }
          Spacer()
        }
        .padding(.horizontal, Measure.margin)
        Spacer(minLength: 20)
        Text(title).font(Face.name(24, .title2)).dynamicTypeSize(...DynamicTypeSize.accessibility1)
          .foregroundStyle(.white)
          .multilineTextAlignment(.center).padding(.horizontal, 30)
          .accessibilityAddTraits(.isHeader)
        Dots(filled: code.count, of: of, shaken: shaken, checks: checks).padding(.top, 22)
        Text(said.isEmpty ? " " : said).ui(15, .semibold).foregroundStyle(.white).frame(
          minHeight: 44
        )
        .accessibilityIdentifier("choose-said")
        Keypad(special: step == .new && long < Lock.longest ? .word("Longer") : .none) {
          type($0)
        } other: {
          long += 2
        } delete: {
          if !checks {
            _ = code.popLast()
            sea.digits(min(6, code.count))
          }
        }
        .typesDigits {
          type($0)
        } delete: {
          if !checks { _ = code.popLast() }
        }
      }
      .padding(.bottom, 24)
    }
  }
  private func type(_ digit: Int) {
    guard !checks, code.count < of else { return }
    said = ""
    code.append(String(digit))
    sea.digits(min(6, code.count))
    guard code.count == of else { return }
    checks = true
    Task {
      switch step {
      case .old:
        switch await desk.lock.enter(code) {
        case .right:
          if changes { next(.new) } else { done(true) }
        case .wrong: wrong("Not that one.")
        case .rests: wrong(Lock.spokenRest(desk.lock.rests))
        }
      case .new:
        try? await Task.sleep(for: .milliseconds(200))
        first = code
        next(.again)
      case .again:
        if code == first {
          if await desk.lock.choose(code) {
            Haptics.shared.play(.success)
            Sounds.shared.play(.threeBars)
            done(true)
          } else {
            wrong("This phone could not keep it.")
          }
        } else {
          wrong("That was another one. From the start.")
          first = ""
          step = .new
        }
      }
      checks = false
    }
  }
  private func next(_ new: Step) {
    Haptics.shared.play(.tick)
    step = new
    code = ""
    sea.digits(0)
  }
  private func wrong(_ text: String) {
    Haptics.shared.play(.error)
    Sounds.shared.play(.lowBars)
    said = text
    AccessibilityNotification.Announcement(text).post()
    shaken += 1
    sea.wrong()
    code = ""
  }
}
extension Lock {
  static func spokenRest(_ until: Date?) -> String {
    "Too many tries. Again in \(spoken(until?.timeIntervalSinceNow ?? 30))."
  }
}

/// After the passcode: Face ID, or not now.
struct OfferFace: View {
  let desk: Desk
  let done: @MainActor () -> Void
  @State private var asks = false
  var body: some View {
    ZStack(alignment: .top) {
      SeaView(.lock).ignoresSafeArea()
      VStack(spacing: 0) {
        Text("Open it with your face?").font(Face.name(34, .largeTitle)).multilineTextAlignment(
          .center
        )
        .accessibilityAddTraits(.isHeader)
        Text("Face ID then looks first, whenever Cascade is locked. The passcode always works too.")
          .ui(15, .regular).foregroundStyle(Tone.soft).multilineTextAlignment(.center)
          .padding(.top, 8).padding(.bottom, 26)
        Key("Use Face ID", .main, sign: .face, waits: asks) {
          asks = true
          Task {
            let used = await desk.lock.useFace(true, why: "Opens Cascade")
            asks = false
            desk.say(
              "The lock is on.", used ? "Face ID looks first." : "It asks for your passcode.")
            done()
          }
        }
        Key("Not now") {
          desk.say("The lock is on.", "It asks for your passcode.")
          done()
        }
        .padding(.top, 10)
        Text("It is in Settings, under Lock, at any time.").ui(14, .regular).foregroundStyle(
          Tone.soft
        )
        .multilineTextAlignment(.center).padding(.top, 14).padding(.bottom, 8)
      }
      .foregroundStyle(Tone.ink)
      .fixedSize(horizontal: false, vertical: true)
      .padding(EdgeInsets(top: 24, leading: 14, bottom: 10, trailing: 14))
      .wordGlass(in: .rect(cornerRadius: 38))
      .padding(.horizontal, Measure.margin).frame(maxHeight: .infinity)
    }
  }
}
