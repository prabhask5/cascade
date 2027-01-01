import Foundation

/// An episode that is on the iPhone, or on its way.
public struct Download: Hashable, Identifiable, Sendable {
  public enum Step: String, Hashable, Sendable {
    /// Asked for, and not begun.
    case wanted
    /// The server is getting it.
    case server
    /// On its way here.
    case coming
    case here
    case failed
  }
  public let number: Int
  public var step: Step
  /// 0 to 1: of the server's part, then of the iPhone's.
  public var part: Double
  public var size: Int64
  /// Why it failed.
  public var message: String?
  public var id: Int { number }

  public init(
    number: Int, step: Step, part: Double = 0, size: Int64 = 0, message: String? = nil
  ) {
    self.number = number
    self.step = step
    self.part = part
    self.size = size
    self.message = message
  }
  /// What it takes here.
  public var bytes: Int64 {
    step == .here ? size : step == .coming ? Int64(Double(size) * part) : 0
  }
}
