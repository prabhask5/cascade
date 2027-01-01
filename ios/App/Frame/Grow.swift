import SwiftUI
import UIKit

/// A page that grows out of something and shrinks back into it: 0 is where it came from, 1 is the whole screen. The same
/// movement turns round at any moment, by a press or under a finger.
@MainActor @Observable final class Layer {
  fileprivate(set) var q: CGFloat = 0
  private(set) var isOpen = false
  /// From the moment it begins to open until it is folded away again.
  private(set) var isOut = false
  @ObservationIgnored private var turn = 0
  /// A page that was just put in has nothing to begin from until it was seen once at 0.
  @ObservationIgnored private var isThere = false
  @ObservationIgnored private let stays: Bool
  @ObservationIgnored private let move: @MainActor () -> Animation?
  @ObservationIgnored var closed: @MainActor () -> Void = {}
  /// It is about to go to its place: whoever knows where that is says so.
  @ObservationIgnored var leaves: @MainActor () -> Void = {}
  @ObservationIgnored private var isPulled = false
  /// `stays`: its page is there also while it is folded.
  init(stays: Bool = false, _ move: @escaping @MainActor () -> Animation?) {
    self.stays = stays
    self.move = move
  }

  func open() {
    guard isThere else {
      turn += 1
      (isOpen, isOut) = (true, true)
      return
    }
    go(true)
  }
  func close() {
    leaves()
    go(false)
  }
  /// Its page is on the screen, at 0. What was asked for meanwhile happens now.
  func appeared() {
    isThere = true
    guard isOpen, q == 0 else { return }
    let mine = turn
    Task {
      // (after the picture in which it is at 0)
      if mine == turn, isOpen { go(true) }
    }
  }
  func disappeared() { isThere = false }
  /// At once, for a step of the demo and for what a widget opens.
  func stand(_ open: Bool) {
    turn += 1
    isOpen = open
    isOut = open
    q = open ? 1 : 0
    if !open, !stays { isThere = false }
  }
  private func go(_ open: Bool) {
    turn += 1
    let mine = turn
    isOpen = open
    isPulled = false
    if open { isOut = true }
    guard let animation = move() else {
      q = open ? 1 : 0
      if !open { end() }
      return
    }
    withAnimation(animation) {
      q = open ? 1 : 0
    } completion: { [self] in
      if mine == turn, !open { end() }
    }
  }
  private func end() {
    isOut = false
    if !stays { isThere = false }
    closed()
  }
  /// Under a finger: how far it has pulled the page back, 0 to 1.
  func pulled(_ part: CGFloat) {
    if !isPulled {
      isPulled = true
      leaves()
    }
    q = 1 - min(1, max(0, part))
  }
  func letGo(_ away: Bool) { if away { close() } else { go(true) } }
}

nonisolated func during(_ q: CGFloat, _ from: CGFloat, _ to: CGFloat) -> CGFloat {
  min(1, max(0, (q - from) / (to - from)))
}
nonisolated func between(_ a: CGRect, _ b: CGRect, _ t: CGFloat) -> CGRect {
  CGRect(
    x: a.minX + (b.minX - a.minX) * t, y: a.minY + (b.minY - a.minY) * t,
    width: max(1, a.width + (b.width - a.width) * t),
    height: max(1, a.height + (b.height - a.height) * t))
}
/// A box with round corners somewhere in a page: all that is seen of it.
private nonisolated struct GrownBox: Shape {
  let box: CGRect
  let radius: CGFloat
  func path(in _: CGRect) -> Path {
    radius > 0 ? Path(roundedRect: box, cornerRadius: radius) : Path(box)
  }
}

/// A story between its card and the whole screen. The place it goes to may change on the way.
struct Grown: ViewModifier {
  let layer: Layer
  let place: Place
  let size: CGSize
  func body(content: Content) -> some View {
    content.modifier(
      Drawn(
        q: layer.q, box: place.box, radius: place.radius, melts: place.look == .key, size: size))
  }
  private struct Drawn: ViewModifier, Animatable {
    var q: CGFloat
    var box: CGRect
    var radius: CGFloat
    let melts: Bool
    let size: CGSize
    @Environment(\.accessibilityReduceMotion) private var still
    var animatableData: AnimatablePair<CGFloat, AnimatablePair<CGFloat, CGRect.AnimatableData>>
    {
      get { .init(q, .init(radius, box.animatableData)) }
      set {
        q = newValue.first
        radius = newValue.second.first
        box.animatableData = newValue.second.second
      }
    }
    func body(content: Content) -> some View {
      let t = still ? 1 : max(0, q)
      let now = between(box, CGRect(origin: .zero, size: size), t)
      let scale = now.width / max(1, size.width)
      let round = t >= 1 ? 0 : radius + (55 - radius) * t
      content
        .frame(width: size.width, height: size.height)
        .clipShape(
          GrownBox(
            box: CGRect(x: 0, y: 0, width: size.width, height: now.height / scale),
            radius: round / scale)
        )
        .background(alignment: .topLeading) {
          RoundedRectangle(cornerRadius: round / scale)
            .fill(.black.opacity(t < 1 ? 1 : 0))
            .frame(width: size.width, height: now.height / scale)
            .shadow(color: .black.opacity(0.22 * (1 - min(1, t))), radius: 12 / scale, y: 8 / scale)
        }
        .scaleEffect(scale, anchor: .topLeading)
        .offset(x: now.minX, y: now.minY)
        .opacity(still ? during(q, 0, 1) : melts ? during(q, 0, 0.14) : 1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .ignoresSafeArea()
    }
  }
}

/// The player between the small one and the whole screen: nothing of it is scaled, its window grows.
struct Unfolded: ViewModifier {
  let layer: Layer
  let box: CGRect
  let size: CGSize
  func body(content: Content) -> some View {
    content.modifier(Drawn(q: layer.q, box: box, size: size))
  }
  private struct Drawn: ViewModifier, Animatable {
    var q: CGFloat
    var box: CGRect
    let size: CGSize
    @Environment(\.accessibilityReduceMotion) private var still
    var animatableData: AnimatablePair<CGFloat, CGRect.AnimatableData> {
      get { .init(q, box.animatableData) }
      set {
        q = newValue.first
        box.animatableData = newValue.second
      }
    }
    func body(content: Content) -> some View {
      let t = still ? 1 : max(0, q)
      content
        .frame(width: size.width, height: size.height)
        .clipShape(
          GrownBox(
            box: between(box, CGRect(origin: .zero, size: size), t),
            radius: t >= 1 ? 0 : 31 + 24 * t)
        )
        // (the small one lies under it with the same name at the same place)
        .opacity(still ? during(q, 0, 1) : during(q, 0, 0.08))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .ignoresSafeArea()
    }
  }
}

/// Comes between two moments of the growth; `up`: from so far below.
struct Comes: ViewModifier {
  let layer: Layer
  let from: CGFloat
  let to: CGFloat
  var scale: CGFloat = 1
  var up: CGFloat = 0
  /// It goes as the page comes.
  var goes = false
  func body(content: Content) -> some View {
    content.modifier(Drawn(q: layer.q, from: from, to: to, scale: scale, up: up, goes: goes))
  }
  private struct Drawn: ViewModifier, Animatable {
    var q: CGFloat
    let from: CGFloat
    let to: CGFloat
    let scale: CGFloat
    let up: CGFloat
    let goes: Bool
    @Environment(\.accessibilityReduceMotion) private var still
    var animatableData: CGFloat {
      get { q }
      set { q = newValue }
    }
    func body(content: Content) -> some View {
      let t = still ? 1 : during(q, from, to)
      content.opacity(goes ? 1 - t : t).scaleEffect(scale + (1 - scale) * t)
        .offset(y: still ? 0 : up * (1 - min(1, q)))
    }
  }
}

/// The whole screen with round corners, from a page that leaves out the safe areas.
private nonisolated struct Screen: Shape {
  let round: CGFloat
  let edges: UIEdgeInsets
  @MainActor init(round: CGFloat) {
    self.round = round
    let scene = UIApplication.shared.connectedScenes.first { $0 is UIWindowScene } as? UIWindowScene
    edges = scene?.keyWindow?.safeAreaInsets ?? .zero
  }
  func path(in box: CGRect) -> Path {
    let whole = CGRect(
      x: box.minX, y: box.minY - edges.top, width: box.width,
      height: box.height + edges.top + edges.bottom)
    return round > 0 ? Path(roundedRect: whole, cornerRadius: round) : Path(whole)
  }
}

/// What lies under a page steps back and grows dim.
struct Under: ViewModifier {
  let layers: [Layer]
  let to: CGFloat
  func body(content: Content) -> some View {
    // (one page may still go while the next one comes)
    content.modifier(
      Back(a: layers.first?.q ?? 0, b: layers.count > 1 ? layers[1].q : 0, to: to))
  }
  private struct Back: ViewModifier, Animatable {
    var a: CGFloat
    var b: CGFloat
    let to: CGFloat
    @Environment(\.accessibilityReduceMotion) private var still
    var animatableData: AnimatablePair<CGFloat, CGFloat> {
      get { .init(a, b) }
      set { (a, b) = (newValue.first, newValue.second) }
    }
    func body(content: Content) -> some View {
      let t = min(1, max(0, a, b))
      content
        .overlay {
          Color(hex: 0x0A0A1C).opacity(0.55 * t).ignoresSafeArea().allowsHitTesting(false)
        }
        .clipShape(Screen(round: t > 0 && !still ? 55 : 0))
        .scaleEffect(still ? 1 : 1 - (1 - to) * t)
        .accessibilityHidden(t > 0.5)
    }
  }
}

/// The way back from the edge of the screen: the page follows the finger.
struct EdgeBack: UIGestureRecognizerRepresentable {
  let layer: Layer
  func makeUIGestureRecognizer(context: Context) -> UIScreenEdgePanGestureRecognizer {
    let pan = UIScreenEdgePanGestureRecognizer()
    pan.edges = .left
    return pan
  }
  func handleUIGestureRecognizerAction(_ pan: UIScreenEdgePanGestureRecognizer, context: Context) {
    let wide = max(1, pan.view?.bounds.width ?? 400)
    let part = pan.translation(in: pan.view).x / wide
    switch pan.state {
    case .began, .changed: layer.pulled(part * 0.8)
    case .ended:
      layer.letGo(part > 0.33 || pan.velocity(in: pan.view).x > 500)
      if !layer.isOpen {
        Haptics.shared.play(.tap)
        Sounds.shared.play(.slide)
      }
    case .cancelled, .failed: layer.letGo(false)
    default: break
    }
  }
}
