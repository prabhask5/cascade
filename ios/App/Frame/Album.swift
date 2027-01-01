import Core
import ImageIO
import SwiftUI
import UIKit

/// The pictures of cards, texts and episodes, decoded away from the main thread at the size they are shown. Core has
/// their files and brings them.
@MainActor final class Album {
  private let files: Core.Pictures
  private let ready = NSCache<NSString, UIImage>()
  #if STEPS
    /// What the steps of the demo show in place of a server's pictures.
    var invented: ((Picture) -> UIImage?)?
  #endif

  init(_ files: Core.Pictures) {
    self.files = files
    ready.totalCostLimit = 48 * 1024 * 1024
  }
  private func key(_ picture: Picture, _ side: CGFloat) -> NSString {
    "\(picture.path) \(Int(side))" as NSString
  }

  /// At once, if it is decoded already: then nothing fades in.
  func now(_ picture: Picture, side: CGFloat) -> UIImage? {
    #if STEPS
      if let invented { return invented(picture) }
    #endif
    return ready.object(forKey: key(picture, side))
  }
  /// `side`: the longer side in points. Nil when it is not here and could not be had.
  func image(_ picture: Picture, side: CGFloat) async -> UIImage? {
    if let now = now(picture, side: side) { return now }
    #if STEPS
      if invented != nil { return nil }
    #endif
    guard let file = await files.file(picture), let image = await Self.decoded(file, Int(side * 3))
    else { return nil }
    let cost = Int(image.size.width * image.size.height * image.scale * image.scale * 4)
    ready.setObject(image, forKey: key(picture, side), cost: cost)
    return image
  }
  @concurrent nonisolated private static func decoded(_ file: URL, _ pixels: Int) async -> UIImage?
  {
    let how: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceThumbnailMaxPixelSize: pixels,
    ]
    guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, how as CFDictionary)
    else { return nil }
    return UIImage(cgImage: image, scale: 3, orientation: .up)
  }
}

extension EnvironmentValues {
  @Entry var pictures: Album?
  /// Whether anybody can see the page one is on: what moves by itself rests where not.
  @Entry var isSeen = true
  /// A message hangs from the island: what it would cut through fades under it.
  @Entry var isSpokenOver = false
}

/// The cut paper of a story, filling its room. Until it is there its ground is the colour of its kind.
struct ArtView: View {
  let picture: Picture
  let colour: Color
  /// What of a picture that is too high is cut off at its top, 0 to 1.
  var position: CGFloat = 0.45
  var side: CGFloat = 200
  @Environment(\.pictures) private var pictures
  @Environment(\.colorScheme) private var scheme
  @State private var image: UIImage?
  @State private var wasThere = false

  var body: some View {
    let shown = image ?? pictures?.now(picture, side: side)
    GeometryReader { room in
      ZStack {
        colour
        if let shown {
          let scale = max(
            room.size.width / max(1, shown.size.width), room.size.height / max(1, shown.size.height)
          )
          let high = shown.size.height * scale
          Image(uiImage: shown).resizable()
            .frame(width: shown.size.width * scale, height: high)
            .offset(y: (high - room.size.height) * (0.5 - position))
            .transition(.opacity)
            // (by night the same paper is seen in less light)
            .colorMultiply(scheme == .dark ? Color(red: 0.65, green: 0.60, blue: 0.68) : .white)
            .saturation(scheme == .dark ? 1.12 : 1)
        }
      }
      .frame(width: room.size.width, height: room.size.height)
      .clipped()
    }
    .accessibilityHidden(true)
    .task(id: picture) {
      image = nil
      guard let pictures, pictures.now(picture, side: side) == nil else { return }
      guard let got = await pictures.image(picture, side: side) else { return }
      withAnimation(Motion.isStill ? nil : .easeOut(duration: 0.36)) { image = got }
    }
  }

  /// The same picture is cut at the same place each time: by its name.
  static func position(_ name: String) -> CGFloat {
    let sum = name.utf8.reduce(UInt32(7)) { $0 &* 31 &+ UInt32($1) }
    return 0.35 + CGFloat(sum % 36) / 100
  }
}

extension Kind {
  var colour: Color {
    switch self {
    case .wiki: Tone.peri
    case .scp: Tone.rose
    case .tale, .group: Tone.lil
    case .feed: Tone.pis
    }
  }
  /// How much of it the page of a story has.
  var tint: Double {
    switch self {
    case .wiki, .feed: 0.26
    case .scp: 0.42
    case .tale, .group: 0.34
    }
  }
}
