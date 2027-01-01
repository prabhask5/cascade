import Core
import CryptoKit
import Foundation
import ImageIO
import SwiftUI
import UIKit
import Wire

/// The pictures of cards, texts and episodes: asked for once, kept as files, and decoded away from the main thread at
/// the size they are shown.
@MainActor final class Pictures {
  /// Whom to ask. Nil while nothing is connected.
  var server: () -> Connection? = { nil }
  #if STEPS
    /// What the steps of the demo show in place of a server's pictures.
    var invented: ((Picture) -> UIImage?)?
  #endif

  private let folder: URL
  private let ready = NSCache<NSString, UIImage>()
  private var coming: [String: Task<UIImage?, Never>] = [:]

  init(in folder: URL) {
    self.folder = folder
    ready.totalCostLimit = 48 * 1024 * 1024
    var place = folder
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    // (the server makes them again at any time)
    var no = URLResourceValues()
    no.isExcludedFromBackup = true
    try? place.setResourceValues(no)
  }

  private static func name(_ picture: Picture) -> String {
    SHA256.hash(data: Data(picture.path.utf8)).prefix(16).map { String(format: "%02x", $0) }.joined()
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
    let key = key(picture, side)
    if let task = coming[key as String] { return await task.value }
    let file = folder.appending(path: Self.name(picture))
    let server = server()
    let pixels = Int(side * 3)
    let task = Task<UIImage?, Never> {
      if let image = await Self.decoded(file, pixels) { return image }
      guard let server, let data = try? await server.read(picture.path, etag: nil)?.body else {
        return nil
      }
      return await Self.kept(data, file, pixels)
    }
    coming[key as String] = task
    let image = await task.value
    coming[key as String] = nil
    if let image {
      let cost = Int(image.size.width * image.size.height * image.scale * image.scale * 4)
      ready.setObject(image, forKey: key, cost: cost)
    }
    return image
  }
  /// Brought for a time without signal, and not shown.
  func bring(_ picture: Picture) async -> Bool {
    let file = folder.appending(path: Self.name(picture))
    if FileManager.default.fileExists(atPath: file.path) { return true }
    guard let data = try? await server()?.read(picture.path, etag: nil)?.body else { return false }
    return await Self.write(data, file)
  }
  /// How much room they take.
  func size() async -> Int64 { await Self.size(of: folder) }
  func clear() {
    ready.removeAllObjects()
    try? FileManager.default.removeItem(at: folder)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
  }

  @concurrent nonisolated private static func size(of folder: URL) async -> Int64 {
    let files =
      (try? FileManager.default.contentsOfDirectory(
        at: folder, includingPropertiesForKeys: [.fileSizeKey])) ?? []
    return files.reduce(0) {
      $0 + Int64((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0)
    }
  }
  @concurrent nonisolated private static func write(_ data: Data, _ file: URL) async -> Bool {
    (try? data.write(to: file, options: .atomic)) != nil
  }
  @concurrent nonisolated private static func kept(_ data: Data, _ file: URL, _ pixels: Int) async
    -> UIImage?
  {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let image = small(source, pixels)
    else { return nil }
    // (a full disk: it is shown all the same)
    try? data.write(to: file, options: .atomic)
    return image
  }
  @concurrent nonisolated private static func decoded(_ file: URL, _ pixels: Int) async -> UIImage? {
    guard let source = CGImageSourceCreateWithURL(file as CFURL, nil) else { return nil }
    return small(source, pixels)
  }
  nonisolated private static func small(_ source: CGImageSource, _ pixels: Int) -> UIImage? {
    let how: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceThumbnailMaxPixelSize: pixels,
    ]
    return CGImageSourceCreateThumbnailAtIndex(source, 0, how as CFDictionary).map {
      UIImage(cgImage: $0, scale: 3, orientation: .up)
    }
  }
}

extension EnvironmentValues {
  @Entry var pictures: Pictures?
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
            room.size.width / max(1, shown.size.width), room.size.height / max(1, shown.size.height))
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
      // Asked for again up to seven times, a little later each time.
      for turn in 0..<8 {
        if let got = await pictures.image(picture, side: side) {
          return withAnimation(Motion.isStill ? nil : .easeOut(duration: 0.36)) { image = got }
        }
        try? await Task.sleep(for: .seconds(1 << min(turn, 6)))
        if Task.isCancelled { return }
      }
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
