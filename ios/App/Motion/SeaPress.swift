import MetalKit
import SwiftUI

/// Draws a sea in space: sheets of paper one behind the other, each with its cut edge and the shadow of the one before
/// it, folded boats in the light, and the nearest water as glass. One for the app; while it draws it makes nothing of its own.
@MainActor final class SeaPress {
  /// Nil until it is made, and where there is no graphics chip for it.
  private(set) static var shared: SeaPress?
  nonisolated static let device = MTLCreateSystemDefaultDevice()
  private nonisolated static let samples = 4
  static let canDraw = device?.supportsTextureSampleCount(samples) ?? false
  private static var making: Task<Void, Never>?
  /// Made away from the main thread, at the first sea that somebody sees.
  static func make(_ then: @escaping @MainActor () -> Void) {
    guard shared == nil else { return then() }
    let work =
      making
      ?? Task {
        guard let tools = await Tools.made() else { return }
        shared = SeaPress(tools)
      }
    making = work
    Task {
      await work.value
      then()
    }
  }

  private nonisolated struct Tools: Sendable {
    let device: any MTLDevice
    let queue: any MTLCommandQueue
    let sheet, shape, mesh, front, frontMesh, frontShape, laid: any MTLRenderPipelineState

    @concurrent static func made() async -> Tools? {
      guard let device = SeaPress.device, let queue = device.makeCommandQueue(),
        let library = device.makeDefaultLibrary()
      else { return nil }
      func made(_ name: String, _ samples: Int) -> (any MTLRenderPipelineState)? {
        let how = MTLRenderPipelineDescriptor()
        how.vertexFunction = library.makeFunction(name: name + "_v")
        how.fragmentFunction = library.makeFunction(name: name + "_f")
        how.rasterSampleCount = samples
        guard let out = how.colorAttachments[0] else { return nil }
        out.pixelFormat = .bgra8Unorm
        // (colours are multiplied by their alpha)
        out.isBlendingEnabled = true
        out.sourceRGBBlendFactor = .one
        out.sourceAlphaBlendFactor = .one
        out.destinationRGBBlendFactor = .oneMinusSourceAlpha
        out.destinationAlphaBlendFactor = .oneMinusSourceAlpha
        return try? device.makeRenderPipelineState(descriptor: how)
      }
      let many = SeaPress.samples
      guard let sheet = made("sheet", many), let shape = made("shape", many),
        let mesh = made("mesh", many), let front = made("sheet", 1),
        let frontMesh = made("mesh", 1), let frontShape = made("shape", 1),
        let laid = made("laid", 1)
      else { return nil }
      return Tools(
        device: device, queue: queue, sheet: sheet, shape: shape, mesh: mesh, front: front,
        frontMesh: frontMesh, frontShape: frontShape, laid: laid)
    }
  }

  let device: any MTLDevice
  private let queue: any MTLCommandQueue
  private let sheet, shape, mesh, front, frontMesh, frontShape, laid: any MTLRenderPipelineState
  private init(_ tools: Tools) {
    (device, queue) = (tools.device, tools.queue)
    (sheet, shape, mesh) = (tools.sheet, tools.shape, tools.mesh)
    (front, frontMesh, frontShape) = (tools.front, tools.frontMesh, tools.frontShape)
    laid = tools.laid
  }

  // As in Sea.metal.
  private struct Look {
    var size: SIMD2<Float>
    var eye: SIMD4<Float>
    var zoom: Float
  }
  private struct SheetData {
    var box: SIMD4<Float>
    var z, row, front: Float
    var glass, ppx, time: Float
    var x0, xw: Float
    var colour, edge, shade, deep: SIMD4<Float>
  }
  private struct ShapeData {
    var box: SIMD4<Float>
    var z, rot, kind, r: Float
    var ppx, alpha, soft, pad: Float
    var colour, edge, shade: SIMD4<Float>
  }
  private struct MeshData {
    var at, tint: SIMD4<Float>
    var flat: SIMD2<Float>
    var lit, amb: Float
  }

  /// The pictures a view draws into before its front sheet. Made anew when its size changes.
  final class Room {
    fileprivate var many: (any MTLTexture)?
    fileprivate var under: (any MTLTexture)?
    fileprivate var heights = [Float](repeating: 0, count: Sea.n * 8)
    fileprivate var corners: [Float] = []
    fileprivate var folded: [PaperFold.Corner] = []
    fileprivate let first = MTLRenderPassDescriptor()
    init() {
      corners.reserveCapacity(1024)
      folded.reserveCapacity(30)
    }
    fileprivate func fit(_ device: any MTLDevice, _ width: Int, _ height: Int) {
      guard under?.width != width || under?.height != height else { return }
      let how = MTLTextureDescriptor.texture2DDescriptor(
        pixelFormat: .bgra8Unorm, width: width, height: height, mipmapped: false)
      how.usage = [.renderTarget, .shaderRead]
      how.storageMode = .private
      under = device.makeTexture(descriptor: how)
      how.textureType = .type2DMultisample
      how.sampleCount = SeaPress.samples
      how.usage = .renderTarget
      how.storageMode = .memoryless
      many = device.makeTexture(descriptor: how)
    }
  }

  private static func rgb(_ hex: UInt32, _ alpha: Float = 1) -> SIMD4<Float> {
    SIMD4(
      Float((hex >> 16) & 255) / 255, Float((hex >> 8) & 255) / 255, Float(hex & 255) / 255, alpha)
  }
  private static let none: [(Float, Float)] = []
  /// Close together, so that no step is seen. Both halves of the boat lay one, so each is half as dark.
  private static let boatShadow: [(Float, Float)] = [
    (8, 0.018), (6.6, 0.020), (5.2, 0.023), (3.8, 0.026), (2.4, 0.03), (1.2, 0.034),
  ]
  private static let cutShadow: [(Float, Float)] = [(5, 0.07), (2.5, 0.09)]
  private static func mixed(_ a: SIMD4<Float>, _ b: SIMD4<Float>, _ t: Float) -> SIMD4<Float> {
    a + (b - a) * t
  }

  func draw(
    _ sea: Sea, _ parts: SeaParts, in view: MTKView, _ room: Room, night: Bool, lamp: Double,
    looks: Double = 0, film: Film? = nil
  ) {
    let pixels = view.drawableSize
    let scale = Float(pixels.width / max(1, sea.w))
    room.fit(device, Int(pixels.width), Int(pixels.height))
    guard let under = room.under, let many = room.many, let commands = queue.makeCommandBuffer()
    else { return }
    let look = parts.look(night)
    for i in sea.waters.indices {
      for j in 0..<Sea.n { room.heights[i * Sea.n + j] = Float(sea.height(i, j)) }
    }
    var eye = Look(
      size: SIMD2(Float(sea.w), Float(sea.h)),
      eye: SIMD4(Float(sea.tilt.0 * 46), Float(sea.tilt.1 * 30), 760, 0),
      zoom: Float(film?.zoom ?? 1))
    let count = sea.waters.count
    let behind = parts.hasGlass ? count - 1 : count
    func z(_ i: Int) -> Float { -150 + Float(i) * 210 / Float(max(1, count - 1)) }
    let shade = night ? SIMD4<Float>(0.03, 0.03, 0.09, 1) : SIMD4<Float>(0.145, 0.14, 0.25, 1)
    let sail = Self.rgb(night ? 0xFBFBFD : 0xD3C4EC)
    let light = night ? SIMD4<Float>(0.86, 0.86, 1, 1) : SIMD4<Float>(1, 1, 1, 1)

    let first = room.first
    first.colorAttachments[0].texture = many
    first.colorAttachments[0].resolveTexture = under
    first.colorAttachments[0].loadAction = .clear
    first.colorAttachments[0].storeAction = .multisampleResolve
    let sky = Self.rgb(look.sky)
    first.colorAttachments[0].clearColor =
      parts.isClear
      ? MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
      : MTLClearColor(red: Double(sky.x), green: Double(sky.y), blue: Double(sky.z), alpha: 1)
    guard let pen = commands.makeRenderCommandEncoder(descriptor: first) else { return }

    func disc(
      _ pen: any MTLRenderCommandEncoder, _ state: any MTLRenderPipelineState, x: Double, y: Double,
      z: Float,
      r: Double, kind: Float, _ colour: SIMD4<Float>, edge: SIMD4<Float> = SIMD4(1, 1, 1, 1),
      alpha: Float = 1,
      soft: Float = 0
    ) {
      let m = Float(r) * (kind == 1 ? 1.7 : 1.25) + soft * 1.5 + 6
      var data = ShapeData(
        box: SIMD4(Float(x) - m, Float(y) - m, Float(x) + m, Float(y) + m), z: z, rot: 0,
        kind: kind,
        r: Float(r), ppx: scale, alpha: alpha, soft: soft, pad: 0, colour: colour, edge: edge,
        shade: soft > 0 ? colour : shade)
      pen.setRenderPipelineState(state)
      pen.setVertexBytes(&eye, length: MemoryLayout<Look>.stride, index: 0)
      pen.setVertexBytes(&data, length: MemoryLayout<ShapeData>.stride, index: 1)
      pen.setFragmentBytes(&data, length: MemoryLayout<ShapeData>.stride, index: 1)
      pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
    }
    func paper(
      _ pen: any MTLRenderCommandEncoder, _ state: any MTLRenderPipelineState, x: Double, y: Double,
      z: Float,
      lit: Float, shadows: [(Float, Float)], _ u: Float
    ) {
      let length = room.corners.count * MemoryLayout<Float>.stride
      // (4 KB is what a pen takes along: a boat is 720 bytes, the rain 3.7 KB)
      guard length > 0, length <= 4096 else { return }
      pen.setRenderPipelineState(state)
      pen.setVertexBytes(room.corners, length: length, index: 0)
      pen.setVertexBytes(&eye, length: MemoryLayout<Look>.stride, index: 1)
      func lay(_ data: MeshData) {
        var data = data
        pen.setVertexBytes(&data, length: MemoryLayout<MeshData>.stride, index: 2)
        pen.setFragmentBytes(&data, length: MemoryLayout<MeshData>.stride, index: 2)
        pen.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: room.corners.count / 6)
      }
      for (up, a) in shadows {
        let k = up * u
        lay(
          MeshData(
            at: SIMD4(Float(x) + k * 0.5, Float(y) + k, z, 0), tint: SIMD4(0.145, 0.14, 0.25, a),
            flat: SIMD2(1, z - 10), lit: 1, amb: 1))
      }
      lay(
        MeshData(
          at: SIMD4(Float(x), Float(y), z, 0), tint: .zero, flat: .zero, lit: lit,
          amb: night ? 0.74 : 0.78))
    }
    func boats(_ pen: any MTLRenderCommandEncoder, _ state: any MTLRenderPipelineState, on i: Int) {
      for boat in sea.boats where boat.on == i && !boat.hidden && !boat.y.isNaN {
        PaperFold.corners(
          into: &room.folded, fold: 1, s: boat.size, w: 2 * boat.size, h: 2 * boat.size,
          turn: boat.angle, pitch: 0.16 - sea.tilt.1 * 0.1,
          yaw: boat.yaw + sin(sea.t * 0.7 + boat.x * 0.01) * 0.1 + sea.tilt.0 * 0.35)
        room.lay(sail: sail, hull: Self.rgb(0xF1B4C0))
        let u = Float(boat.size / 34)
        paper(
          pen, state, x: boat.x, y: boat.y, z: boat.near.map { Float($0) } ?? z(i) + 16, lit: 1,
          shadows: boat.bare ? Self.none : Self.boatShadow, u)
      }
    }
    func add(_ x: Double, _ y: Double, _ c: SIMD4<Float>) {
      room.corners.append(Float(x))
      room.corners.append(Float(y))
      room.corners.append(0)
      room.corners.append(c.x)
      room.corners.append(c.y)
      room.corners.append(c.z)
    }
    func cuts(_ pen: any MTLRenderCommandEncoder, _ state: any MTLRenderPipelineState, after i: Int)
    {
      parts.cuts(sea.t, night, sea.w, sea.h) { cut in
        guard cut.after == i else { return }
        room.corners.removeAll(keepingCapacity: true)
        let (c, s) = (cos(cut.turn) * cut.scale, sin(cut.turn) * cut.scale)
        for sheet in cut.sheets {
          let colour = Self.rgb(sheet.colour)
          for k in 1..<max(1, sheet.points.count - 1) {
            for q in 0..<3 {
              let p = sheet.points[q == 0 ? 0 : k + q - 1]
              let y = p.y + p.sways * cut.sway
              add(p.x * c - y * s, p.x * s + y * c, colour)
            }
          }
        }
        paper(
          pen, state, x: cut.x, y: cut.y, z: z(max(0, i)) + 6, lit: 0, shadows: Self.cutShadow, 1)
      }
      room.corners.removeAll(keepingCapacity: true)
      let white =
        parts.scene == .storm
        ? Self.rgb(night ? 0x5D67A0 : 0x7D87C4) : Self.rgb(night ? 0xC9C3F2 : 0xFBFBFD)
      parts.slips(sea.t, sea.w, sea.h, after: i) { x, y, slip in
        add(x + slip.a.0, y + slip.a.1, white)
        add(x + slip.b.0, y + slip.b.1, white)
        add(x + slip.c.0, y + slip.c.1, white)
        add(x + slip.a.0, y + slip.a.1, white)
        add(x + slip.c.0, y + slip.c.1, white)
        add(x + slip.d.0, y + slip.d.1, white)
      }
      guard !room.corners.isEmpty else { return }
      paper(
        pen, state, x: 0, y: 0, z: parts.scene == .storm ? 40 : -60, lit: 0, shadows: Self.none, 1)
      guard i == 2 else { return }
      parts.drops(sea.t, sea.h) { x, y, r in
        disc(
          pen, shape, x: x, y: y, z: -50, r: r, kind: 0,
          night ? SIMD4(0.8, 0.8, 0.98, 1) : SIMD4(1, 1, 1, 1))
      }
    }
    func water(_ pen: any MTLRenderCommandEncoder, _ state: any MTLRenderPipelineState, _ i: Int) {
      let isGlass = parts.hasGlass && i == count - 1
      let colour = Self.rgb(look.waters[min(parts.colours[i], look.waters.count - 1)])
      var top: Float = -1000
      for j in 0..<Sea.n { top = max(top, room.heights[i * Sea.n + j]) }
      var data = SheetData(
        box: SIMD4(Float(-sea.w * 0.35), -260, Float(sea.w * 1.35), top + 8), z: z(i),
        row: Float(i),
        front: i < count - 1 ? Float(i + 1) : -1, glass: isGlass ? 1 : 0, ppx: scale,
        time: Float(sea.t),
        x0: Float(-sea.w * 0.35), xw: Float(sea.w * 1.7), colour: colour,
        edge: Self.mixed(colour, light, night ? 0.5 : 0.8), shade: shade, deep: Self.rgb(look.deep))
      var size = SIMD2(Float(pixels.width), Float(pixels.height))
      pen.setRenderPipelineState(state)
      pen.setVertexBytes(&eye, length: MemoryLayout<Look>.stride, index: 0)
      pen.setVertexBytes(&data, length: MemoryLayout<SheetData>.stride, index: 1)
      pen.setFragmentBytes(&data, length: MemoryLayout<SheetData>.stride, index: 1)
      pen.setFragmentBytes(&size, length: MemoryLayout<SIMD2<Float>>.stride, index: 2)
      pen.setFragmentBytes(
        room.heights, length: Sea.n * count * MemoryLayout<Float>.stride, index: 3)
      pen.setFragmentTexture(isGlass ? under : nil, index: 1)
      pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
    }

    if let sun = parts.sun {
      for (soft, a) in [(Float(16), Float(0.05)), (8, 0.07)] {
        disc(
          pen, shape, x: sun.x + 3, y: sun.y + 4, z: -258, r: sun.z + 1, kind: 0, shade, alpha: a,
          soft: soft)
      }
      disc(pen, shape, x: sun.x, y: sun.y, z: -250, r: sun.z, kind: 0, Self.rgb(look.sun))
    }
    for cloud in parts.clouds {
      let wide = sea.w + cloud.r * 4
      let x = (cloud.x + sea.t * cloud.speed).truncatingRemainder(dividingBy: wide) - cloud.r * 2
      disc(
        pen, shape, x: x + 2, y: cloud.y + 4, z: -232, r: cloud.r, kind: 1, shade, alpha: 0.1,
        soft: 7)
      disc(
        pen, shape, x: x, y: cloud.y, z: -225, r: cloud.r, kind: 1,
        night ? SIMD4(0.32, 0.32, 0.5, 1) : SIMD4(0.985, 0.985, 0.995, 1),
        edge: night ? SIMD4(0.6, 0.6, 0.8, 1) : SIMD4(1, 1, 1, 1))
    }
    if film?.isOverPage != true { cuts(pen, mesh, after: -1) }
    func glow(_ at: (Double, Double), _ on: Double) {
      guard on > 0.01 else { return }
      for k in 0..<3 {
        disc(
          pen, shape, x: at.0, y: at.1, z: -120, r: 14 + Double(k) * 16 + sin(sea.t * 3) * 1.5,
          kind: 0,
          Self.rgb(0xF5E8B2), alpha: Float(0.16 * on), soft: Float(16 + k * 10))
      }
    }
    if let at = parts.lampAt { glow(at, parts.lampShines.map { $0(sea.t) } ?? lamp) }
    for i in 0..<behind {
      water(pen, sheet, i)
      boats(pen, mesh, on: i)
      cuts(pen, mesh, after: i)
      if i == 2, looks > 0, let boat = sea.boats.last {
        glow((boat.x + sin(sea.t * 2.6) * 70, boat.y + 14), looks * 1.5)
      }
    }
    pen.endEncoding()

    guard let last = view.currentRenderPassDescriptor, let drawable = view.currentDrawable else {
      return commands.commit()
    }
    last.colorAttachments[0].loadAction = .clear
    last.colorAttachments[0].clearColor = MTLClearColor(red: 0, green: 0, blue: 0, alpha: 0)
    guard let pen = commands.makeRenderCommandEncoder(descriptor: last) else {
      return commands.commit()
    }
    pen.setRenderPipelineState(laid)
    pen.setFragmentTexture(under, index: 1)
    pen.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4)
    if parts.hasGlass {
      water(pen, front, count - 1)
      boats(pen, frontMesh, on: count - 1)
      cuts(pen, frontMesh, after: count - 1)
      film?.bubbles { x, y, r, on in
        disc(
          pen, frontShape, x: x, y: y, z: 70, r: r, kind: 2, SIMD4(0.75, 0.82, 1, 1),
          edge: SIMD4(0.8, 0.86, 1, 1), alpha: Float(0.5 * on))
      }
    }
    pen.endEncoding()
    commands.present(drawable)
    commands.commit()
  }
}

/// A sea in the page. It rests when it is not seen, and is drawn once where nothing may move.
struct SeaLayer: UIViewRepresentable {
  let scene: SeaScene
  let model: SeaModel?
  let isNight: Bool
  let rests: Bool
  let isAway: Bool

  func makeCoordinator() -> Hand { Hand() }
  func makeUIView(context: Context) -> MTKView {
    let view = MTKView(frame: .zero, device: SeaPress.device)
    view.colorPixelFormat = .bgra8Unorm
    view.isOpaque = false
    view.backgroundColor = .clear
    view.framebufferOnly = true
    view.isUserInteractionEnabled = false
    view.preferredFramesPerSecond = 120
    view.delegate = context.coordinator
    return view
  }
  func updateUIView(_ view: MTKView, context: Context) {
    let hand = context.coordinator
    (hand.scene, hand.model, hand.isNight, hand.rests) = (scene, model, isNight, rests)
    view.enableSetNeedsDisplay = rests
    view.isPaused = rests || isAway
    guard !isAway else { return }
    if rests { view.setNeedsDisplay() }
    // (a sea that stands still asks once more when it can be drawn)
    if SeaPress.shared == nil {
      SeaPress.make { [weak view] in
        if let view, view.enableSetNeedsDisplay { view.setNeedsDisplay() }
      }
    }
  }

  @MainActor final class Hand: NSObject, MTKViewDelegate {
    var scene = SeaScene.calm
    var model: SeaModel?
    var isNight = false
    var rests = false
    private let state = SeaState()
    private let room = SeaPress.Room()
    private var looks = 0.0
    func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {
      if rests { view.setNeedsDisplay() }
    }
    func draw(in view: MTKView) {
      guard view.window != nil, view.bounds.width > 1, let press = SeaPress.shared else { return }
      state.step(scene, view.bounds.size, Date(), model, moves: !rests)
      guard let sea = state.sea else { return }
      let goal = model?.isLooking == true ? 1.0 : 0
      looks += (goal - looks) * (rests ? 1 : 0.06)
      press.draw(
        sea, state.parts, in: view, room, night: isNight, lamp: model?.lamp ?? 0, looks: looks)
    }
  }
}

extension SeaPress.Room {
  /// The folded boat as triangles, the farthest first: place and colour of each corner.
  fileprivate func lay(sail: SIMD4<Float>, hull: SIMD4<Float>) {
    corners.removeAll(keepingCapacity: true)
    var laid: UInt32 = 0
    func depth(_ k: Int) -> Double {
      folded[3 * k].at.z + folded[3 * k + 1].at.z + folded[3 * k + 2].at.z
    }
    for _ in 0..<folded.count / 3 {
      var next = -1
      for k in 0..<folded.count / 3 where laid & (1 << k) == 0 {
        if next < 0 || depth(k) < depth(next) { next = k }
      }
      laid |= 1 << next
      for k in 3 * next..<3 * next + 3 {
        let corner = folded[k]
        let c = corner.sail ? sail : hull
        corners.append(Float(corner.at.x))
        corners.append(Float(corner.at.y))
        corners.append(Float(corner.at.z))
        corners.append(c.x)
        corners.append(c.y)
        corners.append(c.z)
      }
    }
  }
}

/// Something cut out of paper that stands on a sheet, or before all of them.
nonisolated struct Cut {
  struct Point: Sendable {
    let x, y: Double
    /// How much of the sway it takes: a wing's end more than its root.
    let sways: Double
    init(_ x: Double, _ y: Double, _ sways: Double = 0) {
      (self.x, self.y, self.sways) = (x, y, sways)
    }
  }
  struct Sheet: Sendable {
    let colour: UInt32
    let points: [Point]
    init(_ colour: UInt32, _ points: [Point]) { (self.colour, self.points) = (colour, points) }
  }
  let sheets: [Sheet]
  let x, y, scale: Double
  /// The sheet it stands on; -1: behind the first.
  let after: Int
  var turn = 0.0
  var sway = 0.0

  private static func island(_ colour: UInt32) -> [Sheet] {
    [
      Sheet(
        colour,
        [
          Point(-60, -20), Point(-44, 16), Point(-22, 26), Point(4, 28), Point(30, 20),
          Point(48, 9), Point(60, -20),
        ])
    ]
  }
  static let sand = island(0xF5E8B2), sandNight = island(0x5E5232)
  static let rose = island(0xF1C4CC), roseNight = island(0x663E50)
  static let lilac = island(0xD3C4EC), lilacNight = island(0x4B3F70)
  static let green = island(0xC8E1BF), greenNight = island(0x3A5744)

  private static func tower(_ wall: UInt32, _ red: UInt32) -> [Sheet] {
    func part(_ colour: UInt32, _ low: Double, _ high: Double, _ wide: Double, _ narrow: Double)
      -> Sheet
    {
      Sheet(
        colour, [Point(-wide, low), Point(wide, low), Point(narrow, high), Point(-narrow, high)])
    }
    return [
      part(wall, -30, 46, 9, 6), part(red, 6, 19, 8.3, 7.4), part(red, 29, 39, 7, 6.3),
      part(0x5E79C4, 46, 50, 9, 9), part(0xF5E8B2, 50, 59, 5, 5),
      Sheet(0x5E79C4, [Point(-8, 59), Point(8, 59), Point(0, 68)]),
    ]
  }
  static let lighthouse = tower(0xD6CDEE, 0xE58C86)
  static let lighthouseNight = tower(0xC9C3E6, 0xA56376)
  static let gull = [
    Sheet(0xFBFBFD, [Point(0, 0), Point(-9, 5, 1), Point(-17, 1, 1.7), Point(-9, 2, 1)]),
    Sheet(0xD9DBEA, [Point(0, 0), Point(9, 5, 1), Point(17, 1, 1.7), Point(9, 2, 1)]),
    Sheet(0xFBFBFD, [Point(-4, 0), Point(4, 1), Point(7, -1), Point(0, -3)]),
  ]
  static let flag = [
    Sheet(0x8F7FB8, [Point(-1.6, -6), Point(1.6, -6), Point(1.6, 44), Point(-1.6, 44)]),
    Sheet(0xFBFBFD, [Point(1.6, 44), Point(22, 41, 1), Point(22, 24, 1), Point(1.6, 20)]),
    Sheet(
      0xE3E3F0,
      [Point(22, 41, 1), Point(38, 45, -1), Point(30, 33, -1), Point(38, 25, -1), Point(22, 24, 1)]),
  ]
  static let palm = [
    Sheet(0x8F7FB8, [Point(-2, 0), Point(2, 0), Point(6, 30), Point(3, 31)]),
    Sheet(0x8FBF86, [Point(4, 31), Point(-14, 36), Point(-22, 27), Point(-8, 31)]),
    Sheet(0x8FBF86, [Point(4, 31), Point(20, 38), Point(28, 28), Point(14, 32)]),
    Sheet(0xC8E1BF, [Point(4, 31), Point(2, 46), Point(12, 42)]),
  ]
  static let bolt = [
    Sheet(0xF5E8B2, [Point(6, 34), Point(-10, 2), Point(1, 2)]),
    Sheet(0xE2CF86, [Point(-4, 8), Point(8, 8), Point(-8, -34)]),
  ]
  static let fish = [
    Sheet(
      0xF3B68C,
      [Point(-14, 0), Point(-4, 7), Point(8, 5), Point(15, 0), Point(8, -5), Point(-4, -6)]),
    Sheet(0xE58C86, [Point(-12, 0), Point(-24, 7), Point(-21, 0), Point(-24, -7)]),
    Sheet(0xE58C86, [Point(-2, 6), Point(4, 11), Point(7, 5)]),
  ]
}
