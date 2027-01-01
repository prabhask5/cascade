import MetalKit
import SwiftUI

/// Draws a sea in space: sheets of paper one behind the other, each with its cut edge and the shadow of the one before
/// it, folded boats in the light, and the nearest water as glass. One for the app; nothing is allocated while it draws.
@MainActor final class SeaPress {
  static let shared = SeaPress()
  let device: any MTLDevice
  private let queue: any MTLCommandQueue
  private let sheet: any MTLRenderPipelineState
  private let shape: any MTLRenderPipelineState
  private let mesh: any MTLRenderPipelineState
  private let front: any MTLRenderPipelineState
  private let frontMesh: any MTLRenderPipelineState
  private let frontShape: any MTLRenderPipelineState
  private let laid: any MTLRenderPipelineState
  private static let samples = 4

  private init?() {
    guard let device = MTLCreateSystemDefaultDevice(),
      device.supportsTextureSampleCount(Self.samples),
      let queue = device.makeCommandQueue(), let library = device.makeDefaultLibrary()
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
    guard let sheet = made("sheet", Self.samples), let shape = made("shape", Self.samples),
      let mesh = made("mesh", Self.samples), let front = made("sheet", 1),
      let frontMesh = made("mesh", 1), let frontShape = made("shape", 1), let laid = made("laid", 1)
    else { return nil }
    self.device = device
    self.queue = queue
    self.sheet = sheet
    self.shape = shape
    self.mesh = mesh
    self.front = front
    self.frontMesh = frontMesh
    self.frontShape = frontShape
    self.laid = laid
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
  private static func mixed(_ a: SIMD4<Float>, _ b: SIMD4<Float>, _ t: Float) -> SIMD4<Float> {
    a + (b - a) * t
  }

  func draw(
    _ sea: Sea, _ parts: SeaParts, in view: MTKView, _ room: Room, night: Bool, lamp: Double,
    looks: Double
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
      eye: SIMD4(Float(sea.tilt.0 * 46), Float(sea.tilt.1 * 30), 760, 0), zoom: 1)
    let count = sea.waters.count
    let behind = parts.hasGlass ? count - 1 : count
    func z(_ i: Int) -> Float { -150 + Float(i) * 210 / Float(max(1, count - 1)) }
    let shade = night ? SIMD4<Float>(0.03, 0.03, 0.09, 1) : SIMD4<Float>(0.145, 0.14, 0.25, 1)
    let light = night ? SIMD4<Float>(0.86, 0.86, 1, 1) : SIMD4<Float>(1, 1, 1, 1)

    let first = MTLRenderPassDescriptor()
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
      lit: Float, shadows: [(Float, Float)]
    ) {
      let length = room.corners.count * MemoryLayout<Float>.stride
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
      for (k, a) in shadows {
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
        PaperFold.boat(
          into: &room.corners, half: boat.size, turn: boat.angle,
          pitch: 0.16 - sea.tilt.1 * 0.1,
          yaw: boat.yaw + sin(sea.t * 0.7 + boat.x * 0.01) * 0.1 + sea.tilt.0 * 0.35,
          sail: Self.rgb(night ? 0xFBFBFD : 0xD3C4EC), hull: Self.rgb(0xF1B4C0))
        let u = Float(boat.size / 34)
        paper(
          pen, state, x: boat.x, y: boat.y, z: z(i) + 16, lit: 1,
          shadows: [(8 * u, 0.05), (5 * u, 0.07), (2.5 * u, 0.08)])
      }
    }
    func cuts(_ pen: any MTLRenderCommandEncoder, _ state: any MTLRenderPipelineState, after i: Int)
    {
      for cut in parts.cuts(sea.t, night, sea.w, sea.h) where cut.after == i {
        room.corners.removeAll(keepingCapacity: true)
        for sheet in cut.sheets {
          let c = Self.rgb(sheet.colour)
          for k in 1..<max(1, sheet.points.count - 1) {
            for p in [sheet.points[0], sheet.points[k], sheet.points[k + 1]] {
              room.corners.append(contentsOf: [
                Float(p.0 * cut.scale), Float(p.1 * cut.scale), 0, c.x, c.y, c.z,
              ])
            }
          }
        }
        paper(
          pen, state, x: cut.x, y: cut.y, z: z(max(0, i)) + 6, lit: 0,
          shadows: [(5, 0.07), (2.5, 0.09)])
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
    cuts(pen, mesh, after: -1)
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
    let view = MTKView(frame: .zero, device: SeaPress.shared?.device)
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
    if rests { view.setNeedsDisplay() }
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

nonisolated extension PaperFold {
  /// The folded boat as triangles, the farthest first: place and colour of each corner.
  static func boat(
    into out: inout [Float], half: Double, turn: Double, pitch: Double, yaw: Double,
    sail: SIMD4<Float>,
    hull: SIMD4<Float>
  ) {
    let all = corners(
      fold: 1, s: half, w: 2 * half, h: 2 * half, turn: turn, pitch: pitch, yaw: yaw)
    let order = (0..<all.count / 3).sorted {
      all[$0 * 3].at.z + all[$0 * 3 + 1].at.z + all[$0 * 3 + 2].at.z
        < all[$1 * 3].at.z + all[$1 * 3 + 1].at.z + all[$1 * 3 + 2].at.z
    }
    out.removeAll(keepingCapacity: true)
    for triangle in order {
      for corner in all[triangle * 3..<triangle * 3 + 3] {
        let c = corner.sail ? sail : hull
        out.append(Float(corner.at.x))
        out.append(Float(corner.at.y))
        out.append(Float(corner.at.z))
        out.append(c.x)
        out.append(c.y)
        out.append(c.z)
      }
    }
  }
}

/// Something cut out of paper that stands on a sheet, or before all of them.
nonisolated struct Cut {
  struct Sheet {
    let colour: UInt32
    let points: [(Double, Double)]
  }
  let sheets: [Sheet]
  let x, y, scale: Double
  /// The sheet it stands on; -1: behind the first.
  let after: Int

  static func island(_ colour: UInt32) -> [Sheet] {
    [
      Sheet(
        colour: colour,
        points: [(-60, -20), (-44, 16), (-22, 26), (4, 28), (30, 20), (48, 9), (60, -20)])
    ]
  }
  static func lighthouse(_ night: Bool) -> [Sheet] {
    let red: UInt32 = night ? 0xA56376 : 0xE58C86
    return [
      Sheet(colour: night ? 0xC9C3E6 : 0xD6CDEE, points: [(-9, -30), (9, -30), (6, 46), (-6, 46)]),
      Sheet(colour: red, points: [(-8.3, 6), (8.3, 6), (7.4, 19), (-7.4, 19)]),
      Sheet(colour: red, points: [(-7, 29), (7, 29), (6.3, 39), (-6.3, 39)]),
      Sheet(colour: 0x5E79C4, points: [(-9, 46), (9, 46), (9, 50), (-9, 50)]),
      Sheet(colour: 0xF5E8B2, points: [(-5, 50), (5, 50), (5, 59), (-5, 59)]),
      Sheet(colour: 0x5E79C4, points: [(-8, 59), (8, 59), (0, 68)]),
    ]
  }
  static func gull(_ t: Double) -> [Sheet] {
    let a = sin(t) * 5
    return [
      Sheet(colour: 0xFBFBFD, points: [(0, 0), (-9, 5 + a), (-17, 1 + a * 1.7), (-9, 2 + a)]),
      Sheet(colour: 0xD9DBEA, points: [(0, 0), (9, 5 + a), (17, 1 + a * 1.7), (9, 2 + a)]),
      Sheet(colour: 0xFBFBFD, points: [(-4, 0), (4, 1), (7, -1), (0, -3)]),
    ]
  }
  static func flag(_ t: Double) -> [Sheet] {
    let a = sin(t * 2.7) * 2.5
    return [
      Sheet(colour: 0x8F7FB8, points: [(-1.6, -6), (1.6, -6), (1.6, 44), (-1.6, 44)]),
      Sheet(colour: 0xFBFBFD, points: [(1.6, 44), (22, 41 + a), (22, 24 + a), (1.6, 20)]),
      Sheet(
        colour: 0xE3E3F0,
        points: [(22, 41 + a), (38, 45 - a), (30, 33 - a), (38, 25 - a), (22, 24 + a)]),
    ]
  }
  static let palm: [Sheet] = [
    Sheet(colour: 0x8F7FB8, points: [(-2, 0), (2, 0), (6, 30), (3, 31)]),
    Sheet(colour: 0x8FBF86, points: [(4, 31), (-14, 36), (-22, 27), (-8, 31)]),
    Sheet(colour: 0x8FBF86, points: [(4, 31), (20, 38), (28, 28), (14, 32)]),
    Sheet(colour: 0xC8E1BF, points: [(4, 31), (2, 46), (12, 42)]),
  ]
  static let bolt: [Sheet] = [
    Sheet(colour: 0xF5E8B2, points: [(6, 34), (-10, 2), (1, 2)]),
    Sheet(colour: 0xE2CF86, points: [(-4, 8), (8, 8), (-8, -34)]),
  ]
  static func fish(turned a: Double) -> [Sheet] {
    func turned(_ all: [(Double, Double)]) -> [(Double, Double)] {
      all.map { ($0.0 * cos(a) - $0.1 * sin(a), $0.0 * sin(a) + $0.1 * cos(a)) }
    }
    return [
      Sheet(
        colour: 0xF3B68C, points: turned([(-14, 0), (-4, 7), (8, 5), (15, 0), (8, -5), (-4, -6)])),
      Sheet(colour: 0xE58C86, points: turned([(-12, 0), (-24, 7), (-21, 0), (-24, -7)])),
    ]
  }
}
