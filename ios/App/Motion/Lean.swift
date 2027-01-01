import CoreMotion
import UIKit

/// How the iPhone is held, for the eye of a sea. It is read by the sea that draws, 30 times a second at most, and it
/// rests when none does, in Low Power Mode and with Reduce Motion.
@MainActor final class Lean {
  static let shared = Lean()
  private let phone = CMMotionManager()
  private var used = Date.distantPast
  private var rests: Task<Void, Never>?
  private var middle: Double?

  /// -1 to 1: to the sides, and towards or away. Nothing while it lies still somewhere.
  func now() -> (x: Double, y: Double) {
    guard !Motion.isStill, !Move.isLess, !ProcessInfo.processInfo.isLowPowerModeEnabled,
      phone.isDeviceMotionAvailable
    else {
      if phone.isDeviceMotionActive { phone.stopDeviceMotionUpdates() }
      return (0, 0)
    }
    used = Date()
    if !phone.isDeviceMotionActive {
      phone.deviceMotionUpdateInterval = 1 / 30
      phone.startDeviceMotionUpdates()
      waitForRest()
    }
    guard let down = phone.deviceMotion?.gravity else { return (0, 0) }
    // (everybody holds it at an angle of their own: that one is the middle, and follows slowly)
    let old = middle ?? down.z
    middle = old + (down.z - old) * 0.004
    return (clamp(down.x * 1.5, -1, 1), clamp((down.z - old) * 1.5, -1, 1))
  }
  private func waitForRest() {
    rests?.cancel()
    rests = Task {
      while !Task.isCancelled {
        try? await Task.sleep(for: .seconds(2))
        guard Date().timeIntervalSince(used) > 1.5 else { continue }
        phone.stopDeviceMotionUpdates()
        middle = nil
        return
      }
    }
  }
}
