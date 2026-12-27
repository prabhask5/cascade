import XCTest
final class Proof: XCTestCase {
  let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
  let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  func shot(_ n: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/shots/\(n).png")) }
  func dump(_ n: String, _ a: XCUIApplication) { try? a.debugDescription.write(toFile: "/tmp/shots/\(n).txt", atomically: true, encoding: .utf8) }
  func find(_ a: XCUIApplication, _ names: [String], wait: Double = 3) -> XCUIElement? {
    let p = NSPredicate(format: "label IN %@ OR identifier IN %@", names, names)
    let until = Date().addingTimeInterval(wait)
    repeat { for q in [a.buttons, a.cells, a.otherElements, a.staticTexts, a.menuItems] { let e = q.matching(p).firstMatch; if e.exists { return e } } ; usleep(300_000) } while Date() < until
    return nil
  }
  func hit(_ e: XCUIElement?) -> Bool { guard let e else { return false }; if e.isHittable { e.tap() } else { e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }; return true }
  func warm() { safari.launch(); sleep(15); safari.open(URL(string: "http://localhost:3105/demo")!); sleep(25); shot("warm"); safari.terminate() }
  func add(_ name: String, _ port: Int) -> Bool {
    safari.terminate(); safari.launch(); sleep(5)
    safari.open(URL(string: "http://localhost:\(port)/demo")!); sleep(12)
    for t in ["Continue", "Not Now"] { if let b = find(safari, [t], wait: 1), b.isHittable { b.tap(); sleep(1) } }
    shot("\(name)-1-safari")
    var share = find(safari, ["ShareButton", "Share", "Share…"], wait: 2)
    if share == nil { if hit(find(safari, ["MoreMenuButton", "More", "Page Menu", "PageFormatMenuButton"], wait: 2)) { sleep(2); shot("\(name)-2-more"); share = find(safari, ["ShareButton", "Share", "Share…"], wait: 3) } }
    guard hit(share) else { dump("\(name)-noshare", safari); shot("\(name)-noshare"); return false }
    sleep(6); shot("\(name)-3-share")
    var to = find(safari, ["Add to Home Screen"], wait: 2)
    if to == nil { _ = hit(find(safari, ["View More", "More", "Show More"], wait: 1)); sleep(2); to = find(safari, ["Add to Home Screen"], wait: 1) }
    for _ in 0..<4 where to == nil || !to!.isHittable { safari.swipeUp(); sleep(1); to = find(safari, ["Add to Home Screen"], wait: 1) }
    guard hit(to) else { dump("\(name)-noadd", safari); shot("\(name)-noadd"); return false }
    let ok = safari.buttons["Add"].firstMatch
    for _ in 0..<30 where !(ok.exists && ok.isEnabled) { sleep(1) }
    sleep(2); shot("\(name)-4-add")
    guard ok.exists && ok.isEnabled else { dump("\(name)-noconfirm", safari); return false }
    ok.tap(); sleep(6); return true
  }
  func open(_ name: String) {
    XCUIDevice.shared.press(.home); sleep(2)
    var icon = board.icons[name].firstMatch
    for _ in 0..<4 where !(icon.exists && icon.isHittable) { board.swipeLeft(); sleep(1); icon = board.icons[name].firstMatch }
    guard icon.exists else { dump("\(name)-noicon", board); shot("\(name)-noicon"); return }
    icon.tap(); sleep(2); shot("\(name)-5-first")
    let there = { ((try? String(contentsOfFile: "/tmp/shots/log.txt", encoding: .utf8)) ?? "").split(separator: "\n").contains { $0.contains("\"standalone\":true") && $0.contains("nav\":[") } }
    for _ in 0..<150 where !there() { sleep(1) }
    sleep(12); shot("\(name)-7-open")
    XCUIDevice.shared.press(.home); sleep(2)
  }
  func one(_ n: String, _ p: Int) { continueAfterFailure = true; for _ in 0..<3 { if add(n, p) { break } }; open(n) }
  func testIcon() {
    let n = try! String(contentsOfFile: "/tmp/icon.txt", encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
    continueAfterFailure = true; warm(); one(n, ["OldFixed": 3106, "NewIcon": 3107, "OldBefore": 3108][n]!)
  }
}
