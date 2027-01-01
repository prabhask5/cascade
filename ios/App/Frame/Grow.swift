import SwiftUI
import UIKit

/// A page that grows out of something and shrinks back into it: 0 is where it came from, 1 is the whole screen. The same
/// movement turns round at any moment, by a press or under a finger.
@MainActor @Observable final class Layer {
  fileprivate(set) var q: CGFloat = 0
  private(set) var isOpen = false
  @ObservationIgnored private var turn = 0
  @ObservationIgnored private let move: @MainActor () -> Animation?
  @ObservationIgnored var closed: @MainActor () -> Void = {}
  init(_ move: @escaping @MainActor () -> Animation?) { self.move = move }

  func open() { go(true) }
  func close() { go(false) }
  /// At once, for a step of the demo and for what a widget opens.
  func stand(_ open: Bool) {
    turn += 1
    isOpen = open
    q = open ? 1 : 0
  }
  private func go(_ open: Bool) {
    turn += 1
    let mine = turn
    isOpen = open
    guard let animation = move() else {
      q = open ? 1 : 0
      if !open { closed() }
      return
    }
    withAnimation(animation) {
      q = open ? 1 : 0
    } completion: { [self] in
      if mine == turn, !open { closed() }
    }
  }
  /// Under a finger: how far it has pulled the page back, 0 to 1.
  func pulled(_ part: CGFloat) { q = 1 - min(1, max(0, part)) }
  func letGo(_ away: Bool) { go(!away) }
}

/// Draws a page at its place between a box and the whole screen.
struct Grown: ViewModifier, Animatable {
  var q: CGFloat
  /// Nil: from below the screen.
  let from: CGRect?
  let radius: CGFloat
  var animatableData: CGFloat {
    get { q }
    set { q = newValue }
  }
  func body(content: Content) -> some View {
    GeometryReader { room in
      let full = CGSize(
        width: room.size.width + room.safeAreaInsets.leading + room.safeAreaInsets.trailing,
        height: room.size.height + room.safeAreaInsets.top + room.safeAreaInsets.bottom)
      let begin = from ?? CGRect(x: 0, y: full.height + 20, width: full.width, height: 200)
      let t = max(0, q)
      let box = CGRect(
        x: begin.minX * (1 - t), y: begin.minY * (1 - t),
        width: begin.width + (full.width - begin.width) * t,
        height: max(1, begin.height + (full.height - begin.height) * t))
      content
        .frame(width: full.width, height: full.height)
        .scaleEffect(box.width / max(1, full.width), anchor: .topLeading)
        .mask(alignment: .topLeading) {
          RoundedRectangle(cornerRadius: t >= 1 ? 0 : radius + (55 - radius) * min(1, t))
            .frame(width: box.width, height: box.height)
        }
        .shadow(color: .black.opacity(t < 1 ? 0.22 : 0), radius: 18, y: 8)
        .offset(x: box.minX, y: box.minY)
        .ignoresSafeArea()
    }
    .ignoresSafeArea()
  }
}

/// Comes between two moments of the growth.
struct Comes: ViewModifier, Animatable {
  var q: CGFloat
  let from: CGFloat
  let to: CGFloat
  var scale: CGFloat = 1
  var animatableData: CGFloat {
    get { q }
    set { q = newValue }
  }
  func body(content: Content) -> some View {
    let t = min(1, max(0, (q - from) / (to - from)))
    content.opacity(t).scaleEffect(scale + (1 - scale) * t)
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
  let layer: Layer
  let to: CGFloat
  func body(content: Content) -> some View { content.modifier(Back(q: layer.q, to: to)) }
  private struct Back: ViewModifier, Animatable {
    var q: CGFloat
    let to: CGFloat
    var animatableData: CGFloat {
      get { q }
      set { q = newValue }
    }
    func body(content: Content) -> some View {
      let t = min(1, max(0, q))
      content
        .overlay {
          Color(hex: 0x0A0A1C).opacity(0.55 * t).ignoresSafeArea().allowsHitTesting(false)
        }
        .clipShape(Screen(round: t > 0 ? 55 : 0))
        .scaleEffect(1 - (1 - to) * t)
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
