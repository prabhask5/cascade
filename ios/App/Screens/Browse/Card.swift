import Core
import SwiftUI

/// A story on the table: a picture of cut paper, what it is, its name, a few words and how long it takes.
struct Card: View {
  let story: Story
  let desk: Desk
  /// It hangs out of a saved one, in Saved.
  var ribbon = false
  /// It was read: it says so in place of its ring.
  var read = false
  @State private var spot = Spot()
  @State private var pushed = CGSize.zero
  @State private var heldBelow = false
  @State private var lit = false
  @State private var lift = InTheAir()
  @State private var presses = false
  @Environment(\.dynamicTypeSize) private var size

  private var air: InTheAir {
    InTheAir(
      x: pushed.width, y: pushed.height + lift.y, scale: (presses ? 0.97 : 1) * lift.scale,
      turn: (heldBelow ? -1 : 1) * pushed.width / 16 + lift.turn,
      lean: pushed.width / 9 + lift.lean,
      tip: lift.tip)
  }
  var body: some View {
    front
      .modifier(air)
      .background {
        if abs(pushed.width) > 2 {
          Text("Remove").ui(15, .bold).foregroundStyle(Tone.ink)
            .padding(.horizontal, 18).frame(height: 44).glassy(in: .capsule)
            .opacity(min(1, abs(pushed.width) / 60))
        }
      }
      .modifier(
        Pushes(
          pushed: $pushed, heldBelow: $heldBelow, height: { spot.frame.height },
          width: { spot.frame.width }, isOn: !read && story.state != .finished
        ) { x, speed in
          desk.remove(
            story, pushed: Push(x: x, speed: speed, turn: (heldBelow ? -1 : 1) * x / 16))
          // (what flies on is a copy, which begins where the finger let go)
          pushed = .zero
        }
      )
      .modifier(Lies(spot: spot, id: story.id, desk: desk))
      .spot(spot)
      .onChange(of: pictureHeight, initial: true) { spot.look = .card(picture: pictureHeight) }
      .onChange(of: desk.changed.contains(story.id), initial: true) { _, changed in
        if changed { light() }
      }
  }

  private var front: some View {
    CardFace(story: story)
      .overlay { if lit { Light() } }
      .clipShape(.rect(cornerRadius: 20))
      .overlay(alignment: .topLeading) {
        if ribbon { Ribbon().frame(width: 18, height: 44).padding(.leading, 14).offset(y: -2) }
      }
      .compositingGroup()
      .shadow(color: Color(hex: 0x141432).opacity(0.14), radius: 11, y: 8)
      .shadow(color: Color(hex: 0x141432).opacity(0.10), radius: 1.5, y: 2)
      .contentShape(.rect(cornerRadius: 20))
      .onTapGesture { desk.open(story.id, from: spot.frame) }
      .onLongPressGesture(minimumDuration: 0.43) {
        hold()
      } onPressingChanged: { down in
        withAnimation(down ? .easeOut(duration: 0.1) : Move.house(350)) { presses = down }
      }
      .overlay(alignment: .topTrailing) { corner }
      .accessibilityElement(children: .contain)
      .accessibilityLabel(
        "\(story.label). \(story.title). \(story.blurb) \(story.minutes) minutes"
      )
      .accessibilityAddTraits(.isButton)
      .accessibilityAction { desk.open(story.id, from: spot.frame) }
      .accessibilityAction(named: "What to do with it") { hold() }
      .accessibilityIdentifier("card-\(story.id)")
  }
  private var pictureHeight: CGFloat { CardFace.pictureHeight(story) }
  @ViewBuilder private var corner: some View {
    if read {
      HStack(spacing: 5) {
        Glyph(.check, 14, weight: 2.6)
        Text("Read").ui(13, .bold, like: .footnote)
      }
      .foregroundStyle(Tone.ink).padding(.horizontal, 10).frame(minHeight: 28)
      .background(Tone.pis, in: .capsule).padding(8)
    } else if story.state != .removed {
      Button {
        desk.finish(story, from: spot.frame)
      } label: {
        Glyph(.check, 17, weight: 2.3).dynamicTypeSize(...DynamicTypeSize.xLarge)
          .foregroundStyle(Tone.ink).frame(width: 32, height: 32).glassy(Tone.glass, in: .circle)
          .padding(7).contentShape(.rect)
      }
      .buttonStyle(Gives())
      .accessibilityLabel("Done with \(story.title)")
      .accessibilityIdentifier("done-\(story.id)")
    }
  }
  private func hold() {
    Haptics.shared.play(.thud)
    Sounds.shared.play(.paper)
    desk.held = .init(what: .story(story), from: spot.frame)
  }
  /// It was changed on another device: a light goes over it, once.
  private func light() {
    guard !Motion.isStill else { return }
    Haptics.shared.play(.tick)
    guard !Move.isLess else { return }
    lit = true
    Task {
      // (lifted as by a hand from the other side, and laid down)
      withAnimation(.easeInOut(duration: 0.385)) {
        lift = InTheAir(y: -9, scale: 1.03, lean: -7, tip: 9)
      }
      try? await Task.sleep(for: .milliseconds(385))
      withAnimation(.easeInOut(duration: 0.385)) { lift = InTheAir(y: 2, tip: -2) }
      try? await Task.sleep(for: .milliseconds(385))
      withAnimation(.easeOut(duration: 0.33)) { lift = InTheAir() }
      try? await Task.sleep(for: .milliseconds(630))
      lit = false
    }
  }
}

/// The sheet of a card, with nothing to press on it.
struct CardFace: View {
  let story: Story
  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      ArtView(
        picture: .card(story.art), colour: story.kind.colour, position: ArtView.position(story.art)
      )
      .frame(height: Self.pictureHeight(story))
      CardWords(story: story)
    }
    .background(Tone.sheet)
    .clipShape(.rect(cornerRadius: 20))
  }
  static func pictureHeight(_ story: Story) -> CGFloat {
    let sum = story.id.utf8.reduce(UInt32(7)) { $0 &* 31 &+ UInt32($1) }
    return story.blurb.isEmpty ? 120 + CGFloat(sum % 27) : 86 + CGFloat(sum % 41)
  }
}
/// What is written on it.
struct CardWords: View {
  let story: Story
  @Environment(\.dynamicTypeSize) private var size
  var body: some View {
    let side: HorizontalAlignment = story.title.isRightToLeft ? .trailing : .leading
    VStack(alignment: side, spacing: 0) {
      Text(story.label).ui(13, .semibold, like: .footnote).foregroundStyle(Tone.soft)
        .lineLimit(size.isAccessibilitySize ? nil : 1)
      Text(story.title).font(Face.name(19)).foregroundStyle(Tone.ink).lineSpacing(-1)
      if !story.blurb.isEmpty {
        Text(story.blurb).font(Face.read(15, .subheadline)).foregroundStyle(Tone.ink)
          .lineSpacing(1).padding(.top, 5)
      }
      Text("\(story.minutes) min").ui(13, .medium, like: .footnote).foregroundStyle(Tone.soft)
        .padding(.top, 5)
    }
    .multilineTextAlignment(story.title.isRightToLeft ? .trailing : .leading)
    .fixedSize(horizontal: false, vertical: true)
    .frame(maxWidth: .infinity, alignment: Alignment(horizontal: side, vertical: .center))
    .padding(EdgeInsets(top: 10, leading: 13, bottom: 15, trailing: 13))
  }
}

/// A band of light that runs over a card.
struct Light: View {
  @State private var at = -1.2
  var body: some View {
    GeometryReader { room in
      LinearGradient(
        colors: [.clear, .white.opacity(0.55), .clear], startPoint: .leading, endPoint: .trailing
      )
      .frame(width: room.size.width * 0.7, height: room.size.height * 1.6)
      .rotationEffect(.degrees(20))
      .offset(x: room.size.width * at, y: -room.size.height * 0.3)
      .onAppear { withAnimation(.easeInOut(duration: 1.3)) { at = 1.3 } }
    }
    .allowsHitTesting(false)
  }
}

/// It hangs out of what is saved.
struct Ribbon: View {
  var body: some View {
    Canvas { pen, size in
      let (w, h) = (size.width, size.height)
      func shape(_ from: CGFloat) -> Path {
        var path = Path()
        path.addLines([
          CGPoint(x: from, y: 0), CGPoint(x: w, y: 0), CGPoint(x: w, y: h),
          CGPoint(x: w / 2, y: h * 0.82),
        ])
        if from == 0 { path.addLine(to: CGPoint(x: 0, y: h)) }
        path.closeSubpath()
        return path
      }
      pen.fill(shape(0), with: .color(Color(hex: 0xE58C86)))
      pen.fill(shape(w / 2), with: .color(Color(hex: 0xCF6F70).opacity(0.5)))
    }
    .shadow(color: .black.opacity(0.28), radius: 1.5, y: 2)
    .accessibilityHidden(true)
  }
}

/// A card is pushed off the table to either side, and keeps the speed of the hand.
private struct Pushes: ViewModifier {
  @Binding var pushed: CGSize
  @Binding var heldBelow: Bool
  let height: () -> CGFloat
  let width: () -> CGFloat
  let isOn: Bool
  let off: @MainActor (_ x: CGFloat, _ speed: CGFloat) -> Void
  @State private var isFar = false

  func body(content: Content) -> some View {
    content.gesture(
      SidewaysPan(
        isOn: isOn,
        moves: { x, at in
          if pushed == .zero { heldBelow = at.y > height() / 2 }
          pushed = CGSize(width: x, height: -abs(x) * 0.05)
          let far = abs(x) > width() * 0.35
          if far != isFar {
            isFar = far
            Haptics.shared.play(.tick)
            if far { Sounds.shared.play(.paper) }
          }
        },
        ends: { x, speed in
          isFar = false
          let flicked = abs(speed) > 550 && abs(x) > 24 && speed.sign == x.sign
          guard abs(x) > width() * 0.35 || flicked else {
            return withAnimation(Move.or(.spring(response: 0.351, dampingFraction: 0.475))) {
              pushed = .zero
            }
          }
          off(x, speed.sign == x.sign ? speed : x < 0 ? -1 : 1)
        }))
  }
}

/// A pan to the side alone: a list under it goes on scrolling up and down.
struct SidewaysPan: UIGestureRecognizerRepresentable {
  let isOn: Bool
  let moves: @MainActor (CGFloat, CGPoint) -> Void
  let ends: @MainActor (CGFloat, CGFloat) -> Void

  final class Coordinator: NSObject, UIGestureRecognizerDelegate {
    func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
      guard let pan = recognizer as? UIPanGestureRecognizer, let view = pan.view else {
        return false
      }
      let speed = pan.velocity(in: view)
      // (the edge of the screen is the way back's)
      return abs(speed.x) > abs(speed.y) * 1.4 && pan.location(in: view.window).x > 24
    }
  }
  func makeCoordinator(converter: CoordinateSpaceConverter) -> Coordinator { Coordinator() }
  func makeUIGestureRecognizer(context: Context) -> UIPanGestureRecognizer {
    let pan = UIPanGestureRecognizer()
    pan.maximumNumberOfTouches = 1
    pan.delegate = context.coordinator
    return pan
  }
  func updateUIGestureRecognizer(_ pan: UIPanGestureRecognizer, context: Context) {
    pan.isEnabled = isOn
  }
  func handleUIGestureRecognizerAction(_ pan: UIPanGestureRecognizer, context: Context) {
    let x = pan.translation(in: pan.view).x
    switch pan.state {
    case .began, .changed: moves(x, context.converter.localLocation)
    case .ended: ends(x, pan.velocity(in: pan.view).x)
    case .cancelled, .failed: ends(0, 0)
    default: break
    }
  }
}

extension String {
  /// As its first letter with a direction says.
  var isRightToLeft: Bool {
    for one in unicodeScalars.prefix(60) {
      switch one.value {
      case 0x590...0x8FF, 0xFB1D...0xFDFF, 0xFE70...0xFEFE: return true
      default: if one.properties.isAlphabetic { return false }
      }
    }
    return false
  }
}

/// Two columns of cards of different heights; the next goes under the shorter one and stays in its column. One column
/// at the largest text.
struct Table<Item: Identifiable, Content: View>: View where Item.ID == String {
  let items: [Item]
  /// About how high one is, in points: only which column is shorter follows from it.
  let height: (Item) -> CGFloat
  @ViewBuilder let content: (Item) -> Content
  @State private var columns = Columns()
  @Environment(\.dynamicTypeSize) private var size

  @MainActor final class Columns {
    private var side: [String: Int] = [:]
    func split(_ items: [Item], _ height: (Item) -> CGFloat) -> [[Item]] {
      var high: [CGFloat] = [0, 0]
      var out: [[Item]] = [[], []]
      var now: [String: Int] = [:]
      for item in items {
        let shorter = high[0] <= high[1] ? 0 : 1
        // (one that has its place keeps it, unless a column would be left far behind)
        var at = side[item.id] ?? shorter
        if high[at] - high[1 - at] > 700 { at = shorter }
        now[item.id] = at
        high[at] += height(item) + 12
        out[at].append(item)
      }
      side = now
      return out
    }
  }
  var body: some View {
    if size.isAccessibilitySize {
      LazyVStack(spacing: 12) { ForEach(items) { content($0) } }
    } else {
      let both = columns.split(items, height)
      HStack(alignment: .top, spacing: 12) {
        ForEach(0..<2, id: \.self) { at in
          LazyVStack(spacing: 12) { ForEach(both[at]) { content($0) } }
        }
      }
    }
  }
}

extension Story {
  /// A guess for the columns: picture, lines of its name and of its few words.
  var guessedHeight: CGFloat {
    let lines = (Double(title.count) / 15).rounded(.up)
    let more = blurb.isEmpty ? 0 : (Double(blurb.count) / 24).rounded(.up)
    return (blurb.isEmpty ? 133 : 106) + 66 + lines * 22 + more * 20
  }
}
