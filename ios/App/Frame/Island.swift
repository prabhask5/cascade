import SwiftUI

/// What arrives comes out of the Dynamic Island. One at a time; what wants an answer stays until it has one or is put
/// away, and while there is no signal a small sign says so.
@MainActor @Observable final class Island {
  enum SmallSea { case lost, calm, coming, fleet, storm }
  struct Word: Identifiable {
    let key: String
    let text: String
    let about: String?
    let sea: SmallSea
    let verb: String?
    /// False: it came to nothing. The word stays.
    let run: (@MainActor () async -> Bool)?
    var id: String { key }
    init(
      _ key: String, _ text: String, _ about: String? = nil, sea: SmallSea, verb: String? = nil,
      run: (@MainActor () async -> Bool)? = nil
    ) {
      self.key = key
      self.text = text
      self.about = about
      self.sea = sea
      self.verb = verb
      self.run = run
    }
  }
  private(set) var word: Word?
  private(set) var waits = false
  private(set) var shaken = 0
  /// How many changes wait while there is no signal. Nil when there is one.
  var waiting: Int?

  @ObservationIgnored private var line: [Word] = []
  @ObservationIgnored private var timer: Task<Void, Never>?
  @ObservationIgnored private var asks = false

  func say(_ new: Word) {
    line.removeAll { $0.key == new.key }
    guard let word, word.key != new.key else { return show(new) }
    if asks || (word.run != nil && new.run == nil) { return line.append(new) }
    if word.run != nil { line.insert(word, at: 0) }
    show(new)
  }
  func take(back key: String) {
    line.removeAll { $0.key == key }
    if word?.key == key, !asks { next() }
  }
  func press() {
    guard let now = word, let run = now.run, !asks else { return }
    asks = true
    Task {
      let sign = Task {
        try? await Task.sleep(for: .milliseconds(120))
        if !Task.isCancelled { waits = true }
      }
      let fine = await run()
      sign.cancel()
      waits = false
      asks = false
      if fine {
        if word?.key == now.key { next() }
      } else {
        shaken += 1
        Haptics.shared.play(.error)
      }
    }
  }
  /// Pushed back up.
  func putAway() { if !asks { next() } }

  private func show(_ new: Word) {
    timer?.cancel()
    word = new
    guard new.run == nil, !Motion.isStill else { return }
    timer = Task {
      try? await Task.sleep(for: .milliseconds(new.key == "signal" ? 3600 : 4000))
      if !Task.isCancelled { next() }
    }
  }
  private func next() {
    timer?.cancel()
    word = nil
    guard !line.isEmpty else { return }
    timer = Task {
      // (it shuts before it opens with the next)
      try? await Task.sleep(for: .milliseconds(480))
      if !Task.isCancelled, word == nil, !line.isEmpty { show(line.removeFirst()) }
    }
  }
}

struct IslandView: View {
  let island: Island
  /// The top of the safe area: under 55 the iPhone has no island.
  let top: CGFloat
  private enum Form: Equatable { case shut, sign, open }
  private var form: Form {
    if island.word != nil { return .open }
    return island.waiting == nil ? .shut : .sign
  }
  private var has: Bool { top >= 55 }

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: form == .open ? 42 : 19)
    ZStack {
      switch form {
      case .open: if let word = island.word { opened(word).id(word.key).transition(.blurReplace) }
      case .sign: sign.transition(.blurReplace)
      case .shut: EmptyView()
      }
    }
    .foregroundStyle(.white)
    .frame(maxWidth: form == .open ? 378 : form == .sign ? 318 : 124)
    .frame(minHeight: form == .open ? 84 : 37)
    .fixedSize(horizontal: false, vertical: true)
    .background {
      // (black where the camera is, and glass below it)
      if form == .open {
        Color.clear.glassEffect(.regular.tint(.black.opacity(0.66)), in: shape)
        LinearGradient(
          stops: [
            .init(color: .black, location: 0), .init(color: .black, location: has ? 0.38 : 0.1),
            .init(color: .black.opacity(0.35), location: 1),
          ], startPoint: .top, endPoint: .bottom
        ).clipShape(shape)
      } else {
        shape.fill(.black)
      }
    }
    .clipShape(shape)
    .contentShape(shape)
    .gesture(
      DragGesture(minimumDistance: 8).onEnded {
        if $0.translation.height < -8 { island.putAway() }
      }
    )
    .allowsHitTesting(form == .open)
    .padding(.horizontal, 12)
    .padding(.top, has ? 13 : top + 4)
    .opacity(form == .shut ? 0 : 1)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    .ignoresSafeArea()
    .animation(Move.house(520), value: form)
    .animation(Move.house(520), value: island.word?.key)
    .onChange(of: island.word?.key) {
      guard let word = island.word else { return }
      AccessibilityNotification.Announcement([word.text, word.about ?? ""].joined(separator: " "))
        .post()
    }
  }
  private func opened(_ word: Island.Word) -> some View {
    HStack(spacing: 10) {
      SmallSeaView(sea: word.sea).frame(width: 52, height: 52).clipShape(.rect(cornerRadius: 18))
      VStack(alignment: .leading, spacing: 0) {
        Text(word.text).ui(14.5, .semibold).accessibilityIdentifier("arrived")
        if let about = word.about {
          Text(about).ui(12.8, .regular).foregroundStyle(Color(hex: 0xC9C9DD))
        }
      }
      .fixedSize(horizontal: false, vertical: true)
      .frame(maxWidth: .infinity, alignment: .leading)
      if let verb = word.verb {
        Button {
          island.press()
        } label: {
          Text(verb).ui(14.5, .bold).lineLimit(1).fixedSize()
            .padding(.horizontal, 13).frame(minHeight: 38)
            .waits(island.waits)
            .background(.white.opacity(0.2), in: .capsule)
            .frame(minHeight: 44)
        }
        .buttonStyle(Gives())
        .shakes(island.shaken)
        .accessibilityIdentifier("arrived-key")
      }
    }
    .padding(EdgeInsets(top: has ? 18 : 10, leading: 15, bottom: 10, trailing: 13))
    .dynamicTypeSize(...DynamicTypeSize.accessibility1)
  }
  private var sign: some View {
    HStack(spacing: 6) {
      // (its words stand on both sides of the camera)
      Circle().fill(Color(hex: 0x8A93C9)).frame(width: 8, height: 8)
      Text("No signal")
      Spacer(minLength: 0)
      if let waiting = island.waiting, waiting > 0 {
        Text("\(waiting) waiting").contentTransition(.numericText())
      }
    }
    .ui(13.5, .semibold)
    .padding(.horizontal, 15)
    .dynamicTypeSize(...DynamicTypeSize.large)
    .accessibilityElement(children: .combine)
    .accessibilityIdentifier("signal")
  }
}

/// A sea of a thumb's size beside a word: two waters and the boat, as the weather is.
struct SmallSeaView: View {
  let sea: Island.SmallSea
  @Environment(\.accessibilityReduceMotion) private var still
  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 30, paused: still || Motion.isStill)) { clock in
      Canvas { pen, size in
        let time = Motion.isStill ? 3 : clock.date.timeIntervalSinceReferenceDate
        draw(pen, size, time)
      }
    }
    .accessibilityHidden(true)
  }
  private func draw(_ pen: GraphicsContext, _ size: CGSize, _ time: Double) {
    let storm = sea == .storm
    pen.fill(
      Path(CGRect(origin: .zero, size: size)), with: .color(Color(hex: storm ? 0x191A33 : 0x202140))
    )
    if !storm {
      pen.fill(
        Path(ellipseIn: CGRect(x: size.width * 0.62, y: size.height * 0.12, width: 11, height: 11)),
        with: .color(Color(hex: 0xD8CC9A)))
    }
    let colours: [UInt32] =
      storm ? [0x4A4569, 0x344672, 0x213058] : [0x746883, 0x495A83, 0x35477D]
    let high = storm ? 4.2 : sea == .lost ? 1.2 : 2.2
    func level(_ i: Int, _ x: Double) -> Double {
      size.height * (0.52 + Double(i) * 0.16)
        + sin(x / 26 * 2 * .pi + time * (1.1 + Double(i) * 0.5) * (i == 1 ? -1 : 1)) * high
    }
    for i in 0..<3 {
      if i == 1 {
        let boats = sea == .fleet ? [0.22, 0.52, 0.80] : [0.48]
        for at in boats {
          let x = size.width * at
          let lean = atan2(level(1, x + 5) - level(1, x - 5), 10) * 0.8
          River.boat(
            in: pen, at: CGPoint(x: x, y: level(1, x) - 2), half: sea == .fleet ? 7 : 11, lean: lean
          )
        }
      }
      var water = Path()
      water.move(to: CGPoint(x: 0, y: size.height))
      for x in stride(from: 0, through: size.width + 3, by: 3) {
        water.addLine(to: CGPoint(x: x, y: level(i, x)))
      }
      water.addLine(to: CGPoint(x: size.width, y: size.height))
      pen.fill(water, with: .color(Color(hex: colours[i])))
    }
  }
}

extension View {
  /// Shakes its head: −11, 9, −7, 4, 0 in 420.
  func shakes(_ times: Int) -> some View {
    keyframeAnimator(initialValue: CGFloat(0), trigger: times) { view, x in
      view.offset(x: x)
    } keyframes: { _ in
      KeyframeTrack {
        CubicKeyframe(-11, duration: 0.084)
        CubicKeyframe(9, duration: 0.084)
        CubicKeyframe(-7, duration: 0.084)
        CubicKeyframe(4, duration: 0.084)
        CubicKeyframe(0, duration: 0.084)
      }
    }
  }
}
