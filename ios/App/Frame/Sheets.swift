import Core
import SwiftUI
import Wire

/// What comes from below, on glass: a question, the web app's passcode, when it stops by itself, the size of the text.
struct FromBelow: View {
  let desk: Desk
  private var isOpen: Bool { desk.question != nil || desk.proof != nil || small != nil }
  private var small: Desk.Sheet? {
    desk.sheet == .sleep || desk.sheet == .textSize ? desk.sheet : nil
  }
  var body: some View {
    ZStack(alignment: .bottom) {
      if isOpen {
        Color(hex: 0x0A0A1C).opacity(0.34).ignoresSafeArea()
          .onTapGesture { away() }
          .accessibilityHidden(true).transition(.opacity)
      }
      if let question = desk.question {
        QuestionSheet(question: question) {
          // (its own deed may have asked the next one)
          if desk.question?.id == question.id { desk.question = nil }
        }.id(question.id).transition(rise)
      }
      if let proof = desk.proof {
        ProofSheet(desk: desk, proof: proof, store: desk.store).id(proof.id).transition(rise)
      }
      switch small {
      case .sleep: SleepSheet(desk: desk).transition(rise)
      case .textSize:
        GlassFromBelow {
          desk.sheet = nil
        } content: {
          SizeRiver(store: desk.store).padding(
            EdgeInsets(top: 20, leading: 20, bottom: 26, trailing: 20))
        }
        .transition(rise)
      default: EmptyView()
      }
    }
    .animation(Move.house(500), value: desk.question?.id)
    .animation(Move.house(500), value: desk.proof?.id)
    .animation(Move.house(500), value: small)
  }
  private var rise: AnyTransition { .move(edge: .bottom).combined(with: .offset(y: 60)) }
  private func away() {
    // (what was sent is done whether one looks or not: its sheet stays until the answer is there)
    guard !desk.proofRuns else { return }
    desk.question = nil
    desk.proof?.done(false)
    desk.sheet = nil
  }
}

/// The plate itself: 8 from three sides. Pulled down it is a no.
struct GlassFromBelow<Content: View>: View {
  var away: @MainActor () -> Void
  @ViewBuilder let content: () -> Content
  @State private var pulled: CGFloat = 0
  @Environment(\.accessibilityReduceTransparency) private var solid

  var body: some View {
    let shape = UnevenRoundedRectangle(
      topLeadingRadius: 40, bottomLeadingRadius: 50, bottomTrailingRadius: 50, topTrailingRadius: 40
    )
    VStack(spacing: 0) {
      Capsule().fill(Tone.ink.opacity(0.28)).frame(width: 36, height: 5).padding(.top, 8)
        .accessibilityHidden(true)
      content()
    }
    .frame(maxWidth: .infinity)
    .foregroundStyle(Tone.ink)
    .background {
      if solid {
        shape.fill(Tone.sheet)
      } else {
        Color.clear.glassEffect(.regular.tint(Tone.sheet.opacity(0.58)), in: shape)
      }
    }
    .contentShape(shape)
    .offset(y: max(0, pulled))
    .gesture(
      DragGesture()
        .onChanged { pulled = $0.translation.height }
        .onEnded { drag in
          if drag.translation.height > 90 || drag.velocity.height > 900 { away() }
          withAnimation(Move.house(400)) { pulled = 0 }
        }
    )
    .padding(8)
    .ignoresSafeArea(.container, edges: .bottom)
    .accessibilityElement(children: .contain)
    .accessibilityAddTraits(.isModal)
    .accessibilityAction(.escape) { away() }
  }
}

private struct QuestionSheet: View {
  let question: Question
  let stay: @MainActor () -> Void
  @State private var runs = false
  @State private var waits = false
  @Environment(\.dynamicTypeSize) private var size
  var body: some View {
    GlassFromBelow {
      if !runs { stay() }
    } content: {
      VStack(alignment: .leading, spacing: 0) {
        Text(question.title).font(Face.name(24, .title2)).accessibilityAddTraits(.isHeader)
          .padding(.horizontal, 10).padding(.top, 14).padding(.bottom, 8)
        Text(question.line).ui(15, .regular).foregroundStyle(Tone.soft)
          .padding(.horizontal, 10).padding(.bottom, 16)
        let layout =
          size.isAccessibilitySize
          ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
        layout {
          Key(question.verb, .red, waits: waits) { go() }.accessibilityIdentifier("yes")
          Key("Stay") { if !runs { stay() } }.accessibilityIdentifier("stay")
        }
      }
      .fixedSize(horizontal: false, vertical: true)
      .padding(EdgeInsets(top: 0, leading: 14, bottom: 22, trailing: 14))
    }
  }
  private func go() {
    guard !runs else { return }
    runs = true
    Haptics.shared.play(.tap)
    Task {
      let sign = Task {
        try? await Task.sleep(for: .milliseconds(120))
        if !Task.isCancelled { waits = true }
      }
      await question.run()
      sign.cancel()
      stay()
    }
  }
}

/// The web app's passcode: typed each time, sent once, kept nowhere. A small sea of its own, so that it is never taken
/// for the lock of this phone.
private struct ProofSheet: View {
  let desk: Desk
  let proof: Proof
  let store: Store
  @State private var code = ""
  @State private var said = ""
  @State private var shaken = 0
  @State private var asks = false
  @State private var waits = false
  @State private var rests: Date?
  @State private var sea = SeaModel()
  private var length: Int { store.about?.passcode?.length ?? 6 }

  var body: some View {
    GlassFromBelow {
      if !asks { proof.done(false) }
    } content: {
      VStack(spacing: 0) {
        Text("Your Cascade’s passcode").font(Face.name(24, .title2)).padding(.top, 16)
          .accessibilityAddTraits(.isHeader)
        Text("The web app’s. Asked each time, never kept.").ui(14, .regular).opacity(0.85).padding(
          .top, 2)
        Dots(filled: code.count, of: length, shaken: shaken, checks: waits).padding(.top, 20)
        Text(said.isEmpty ? " " : said).ui(15, .semibold).frame(minHeight: 30)
          .accessibilityIdentifier("proof-said")
        Keypad(special: .word("Cancel"), low: true, rests: rests != nil) {
          type($0)
        } other: {
          if !asks { proof.done(false) }
        } delete: {
          if !asks {
            _ = code.popLast()
            sea.digits(code.count)
          }
        }
        .typesDigits {
          type($0)
        } delete: {
          if !asks { _ = code.popLast() }
        }
      }
      .foregroundStyle(.white)
      .padding(.bottom, 24)
      .frame(maxWidth: .infinity)
    }
    .background(alignment: .bottom) {
      SeaView(.ask, model: sea)
        .clipShape(
          UnevenRoundedRectangle(
            topLeadingRadius: 40, bottomLeadingRadius: 50, bottomTrailingRadius: 50,
            topTrailingRadius: 40)
        )
        .padding(8).ignoresSafeArea()
    }
    .task {
      if !store.hasSignal { said = "Only your server knows it. It needs signal." }
      // (how many dots: it may have been changed in the web app)
      _ = try? await store.lookAtServer()
    }
    .task(id: rests) {
      while let until = rests, until > Date() {
        said = Words.tooMany(until.timeIntervalSinceNow)
        try? await Task.sleep(for: .seconds(1))
        if Task.isCancelled { return }
      }
      if rests != nil { (rests, said) = (nil, "") }
    }
  }
  private func type(_ digit: Int) {
    guard !asks, rests == nil, code.count < length else { return }
    guard store.hasSignal else {
      said = "Only your server knows it. It needs signal."
      return
    }
    said = ""
    code.append(String(digit))
    sea.digits(code.count)
    if code.count == length { send() }
  }
  private func send() {
    guard desk.proof?.id == proof.id, !desk.proofRuns else { return }
    asks = true
    desk.proofRuns = true
    Task {
      let sign = Task {
        try? await Task.sleep(for: .milliseconds(120))
        if !Task.isCancelled { waits = true }
      }
      var why: NotProven?
      do { try await proof.work(code) } catch {
        why = error as? NotProven ?? .trouble(error as? Trouble ?? .notUnderstood)
      }
      sign.cancel()
      waits = false
      asks = false
      desk.proofRuns = false
      switch why {
      case nil:
        Haptics.shared.play(.success)
        Sounds.shared.play(.threeBars)
        proof.done(true)
      case .wrong: wrong("Not that one.")
      case .wait(let seconds):
        wrong("")
        rests = Date().addingTimeInterval(seconds)
      case .oldServer: wrong("Your Cascade has to be updated for this.")
      case .unanswered: wrong("No answer came. Look at the list: it may have been done.")
      case .trouble(.signedOut): proof.done(false)
      case .trouble(.notKept):
        wrong("Signed out, but this phone could not be emptied. Take Cascade off it.")
      case .trouble(.refused(let no)) where !no.message.isEmpty: wrong(no.message)
      case .trouble: wrong(proof.failed)
      }
    }
  }
  private func wrong(_ text: String) {
    Haptics.shared.play(.error)
    Sounds.shared.play(.lowBars)
    AccessibilityNotification.Announcement(text).post()
    said = text
    shaken += 1
    sea.wrong()
    Task {
      try? await Task.sleep(for: .milliseconds(420))
      if !asks { code = "" }
    }
  }
}

/// When it stops by itself.
private struct SleepSheet: View {
  let desk: Desk
  private var player: Player { desk.player }
  var body: some View {
    GlassFromBelow {
      desk.sheet = nil
    } content: {
      VStack(alignment: .leading, spacing: 8) {
        Text(player.sleep == nil ? "Stop by itself" : "Stops by itself").font(
          Face.name(24, .title2)
        )
        .accessibilityAddTraits(.isHeader).padding(.horizontal, 10).padding(.top, 14)
        .padding(.bottom, 4)
        if let sleep = player.sleep {
          row("Do not stop", says(sleep), Tone.sheet) { player.sleep = nil }
        }
        ForEach([15, 30, 45], id: \.self) { minutes in
          row(
            "In \(minutes) minutes", "Your place is kept",
            [15: Tone.peri, 30: Tone.lil][minutes] ?? Tone.rose
          ) {
            player.sleep = .at(Date().addingTimeInterval(Double(minutes) * 60))
          }
        }
        let part = Playing.part(at: player.second, in: player.parts)
        row(
          part == nil ? "At the end" : "At the end of this part", part?.title ?? "Of the episode",
          Tone.but
        ) { player.sleep = .end(part?.to ?? max(0, player.duration - 1)) }
      }
      .padding(EdgeInsets(top: 0, leading: 14, bottom: 22, trailing: 14))
      // (five rows have to fit on the screen)
      .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }
  }
  private func says(_ sleep: Playing.Sleep) -> String {
    switch sleep {
    case .at(let date):
      "It would in \(max(1, Int((date.timeIntervalSinceNow / 60).rounded(.up)))) min"
    case .end: "It would at the end of this part"
    }
  }
  private func row(
    _ name: String, _ about: String, _ colour: Color, action: @escaping @MainActor () -> Void
  )
    -> some View
  {
    Button {
      Haptics.shared.play(.tick)
      Sounds.shared.play(.drop)
      action()
      desk.sheet = nil
    } label: {
      VStack(alignment: .leading, spacing: 0) {
        Text(name).ui(17, .bold)
        Text(about).ui(14, .regular).foregroundStyle(Tone.soft).lineLimit(2)
      }
      .foregroundStyle(Tone.ink).multilineTextAlignment(.leading)
      .padding(.horizontal, 18).padding(.vertical, 8)
      .frame(maxWidth: .infinity, minHeight: 62, alignment: .leading)
      .background(colour, in: .rect(cornerRadius: 22))
    }
    .buttonStyle(Gives(to: 0.97))
  }
}

/// The size of the text as a small river: the boat is pulled along it, 15 to 27 in steps of two.
struct SizeRiver: View {
  let store: Store
  @State private var size: Int?
  private static let sizes = [15, 17, 19, 21, 23, 25, 27]
  private var now: Int { size ?? store.library.settings.textSize }
  var body: some View {
    VStack(spacing: 6) {
      HStack(spacing: 12) {
        step("A", 14, -2, "Smaller")
        GeometryReader { room in
          let place = Double(now - 15) / 12
          StillRiver(place: place, boat: 14, line: 9, colour: Tone.peri)
            .contentShape(.rect)
            .gesture(
              DragGesture(minimumDistance: 0)
                .onChanged { drag in
                  let part = min(1, max(0, (drag.location.x - 15) / max(1, room.size.width - 30)))
                  let new = Self.sizes[Int((part * 6).rounded())]
                  if new != now { Haptics.shared.play(.tick) }
                  size = new
                }
                .onEnded { _ in keep() })
        }
        .frame(height: 44)
        step("A", 24, 2, "Larger")
      }
      Text("\(now) points").ui(14, .medium).foregroundStyle(Tone.soft).monospacedDigit()
        .contentTransition(.numericText())
    }
    .foregroundStyle(Tone.ink)
    .accessibilityElement(children: .contain)
  }
  private func keep() {
    guard let size else { return }
    if size != store.library.settings.textSize { store.set(.textSize(size)) }
    self.size = nil
    Sounds.shared.play(.drop)
  }
  private func step(_ text: String, _ points: CGFloat, _ by: Int, _ name: String) -> some View {
    let new = now + by
    return Button {
      Haptics.shared.play(.tick)
      size = new
      keep()
    } label: {
      Text(text).font(.system(size: points, weight: .bold)).frame(width: 44, height: 44)
    }
    .buttonStyle(Gives()).disabled(!(15...27).contains(new))
    .opacity((15...27).contains(new) ? 1 : 0.35)
    .accessibilityLabel(name)
  }
}

/// What can be done with a card or a strip that is held: it grows out of it.
struct HeldMenu: View {
  let desk: Desk
  let held: Desk.Held
  @State private var isOpen = false
  @State private var isClosing = false
  @State private var measured: CGFloat = 0
  @Environment(\.dynamicTypeSize) private var size

  private struct Item: Identifiable {
    let name: String
    let about: String
    let sign: Sign
    let run: @MainActor () -> Void
    var id: String { name }
  }
  var body: some View {
    GeometryReader { room in
      let high = measured > 0 ? measured : CGFloat(items.count) * 54 + 16
      let wide: CGFloat = size.isAccessibilitySize ? room.size.width - 32 : 252
      let under = held.from.maxY + 14 + high < room.size.height - 30
      let y =
        under
        ? held.from.maxY + 14
        : max(60, min(held.from.minY - 14 - high, room.size.height - high - 30))
      let x = min(room.size.width - wide - 16, max(16, held.from.midX - wide / 2))
      ZStack(alignment: .topLeading) {
        Color(hex: 0x0A0A1C).opacity(isOpen ? 0.34 : 0)
          .contentShape(.rect).onTapGesture { close() }
          .accessibilityLabel("Close").accessibilityAddTraits(.isButton)
        lifted
          .frame(width: held.from.width)
          .scaleEffect(isOpen ? 1.04 : 1).rotationEffect(.degrees(isOpen ? -1 : 0))
          .offset(x: held.from.minX, y: held.from.minY)
          .allowsHitTesting(false).accessibilityHidden(true)
        VStack(spacing: 2) {
          ForEach(items) { item in
            Button {
              // (the card is laid down first: what comes then begins with it)
              close { item.run() }
            } label: {
              HStack(spacing: 13) {
                Glyph(item.sign)
                VStack(alignment: .leading, spacing: 0) {
                  Text(item.name).ui(16, .semibold)
                  Text(item.about).ui(13, .regular, like: .footnote).foregroundStyle(Tone.soft)
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
              }
              .padding(.horizontal, 12).padding(.vertical, 7).frame(minHeight: 50)
              .contentShape(.rect(cornerRadius: 22))
            }
            .buttonStyle(Darkens())
            .clipShape(.rect(cornerRadius: 22))
            .accessibilityIdentifier("menu-\(item.name)")
          }
        }
        .foregroundStyle(Tone.ink).dynamicTypeSize(...DynamicTypeSize.accessibility2)
        .padding(8).frame(width: wide)
        .onGeometryChange(for: CGFloat.self) {
          $0.size.height
        } action: {
          measured = $0
        }
        .wordGlass(in: .rect(cornerRadius: 30))
        .scaleEffect(
          x: isOpen ? 1 : 0.12, y: isOpen ? 1 : 0.06,
          anchor: .init(x: 0.5, y: under ? 0 : 1)
        )
        .opacity(isOpen ? 1 : 0)
        .offset(x: x, y: y)
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape) { close() }
      }
    }
    .ignoresSafeArea()
    .onAppear { withAnimation(Move.house(480)) { isOpen = true } }
  }
  private func close(then run: @escaping @MainActor () -> Void = {}) {
    guard !isClosing else { return }
    isClosing = true
    withAnimation(Move.or(.easeIn(duration: 0.18))) {
      isOpen = false
    } completion: {
      if desk.held?.id == held.id { desk.held = nil }
      run()
    }
  }
  @ViewBuilder private var lifted: some View {
    switch held.what {
    case .story(let story):
      if held.from.height < 130 {
        RoundedRectangle(cornerRadius: 22).fill(story.kind.colour).frame(height: held.from.height)
          .overlay(alignment: .leading) {
            Text(story.title).font(Face.name(18)).foregroundStyle(Tone.ink).lineLimit(2).padding(16)
          }
      } else {
        Card(story: story, desk: desk, read: story.isFinished)
      }
    case .episode(let episode): StripView(desk: desk, episode: episode)
    }
  }

  private var items: [Item] {
    switch held.what {
    case .story(let held):
      let story = desk.library.stories[held.id] ?? held
      let save = Item(name: "Save it", about: "Stays until you take it out", sign: .bookmark) {
        desk.keep(story, true)
      }
      let take = Item(
        name: "Take it out of Saved",
        about: story.isFinished ? "Stays under Finished" : "Goes back to Browse",
        sign: .bookmark
      ) { desk.keep(story, false) }
      let back = Item(name: "Put it back", about: "On the table again, on top", sign: .undo) {
        desk.putBack(story)
      }
      let done = Item(
        name: "Done with it",
        about: story.isSaved ? "Goes to Finished, and stays here" : "Goes to Finished",
        sign: .check
      ) { desk.finish(story, from: self.held.from) }
      let remove = Item(
        name: story.isSaved ? "Remove it" : "Remove from Browse",
        about: "Only search finds it after this",
        sign: .bin
      ) { desk.remove(story) }
      if story.isFinished { return [back, story.isSaved ? take : save] }
      if story.state == .removed { return [back, save] }
      return [story.isSaved ? take : save, done, remove]
    case .episode(let episode): return items(of: episode)
    }
  }
  private func items(of episode: Episode) -> [Item] {
    let number = episode.number
    let listen = desk.library.listens[number]
    var out: [Item] = []
    switch desk.episodes.all[number]?.step {
    case .here:
      if desk.episodes.pinned.contains(number) {
        out.append(
          Item(name: "Let it go when heard", about: "A day after it", sign: .pin) {
            desk.episodes.pin(number, false)
            desk.say("Goes a day after it is heard")
          })
      } else {
        out.append(
          Item(name: "Keep on this phone", about: "Also after it is heard", sign: .pin) {
            desk.episodes.pin(number, true)
            desk.say("Kept on this phone")
          })
      }
      out.append(
        Item(name: "Remove from this phone", about: "Your place is kept", sign: .bin) {
          desk.letGo(episode)
        })
    case .wanted, .server, .coming:
      out.append(
        Item(name: "Stop the download", about: "What came of it is let go", sign: .cross) {
          desk.episodes.drop(number)
        })
    case .failed, nil:
      out.append(
        Item(name: "Download", about: "For listening with no signal", sign: .download) {
          desk.episodes.get(number)
        })
    }
    if listen?.heard == true {
      out.append(
        Item(name: "Not heard after all", about: "From the beginning again", sign: .undo) {
          desk.store.heard(number, false)
        })
    } else {
      out.append(
        Item(name: "Heard it", about: "Marks it, on every device", sign: .check) {
          desk.store.heard(number)
        })
    }
    if listen?.onList == true {
      out.append(
        Item(name: "Take off My list", about: "It stays in the archive", sign: .list) {
          desk.store.list(number, false)
        })
    } else {
      out.append(
        Item(name: "Put on My list", about: "At the end of it", sign: .list) {
          desk.store.list(number, true)
        })
    }
    return out
  }
}
