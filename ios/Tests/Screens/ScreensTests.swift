import XCTest

/// A finger walks through the app, on invented contents.
final class ScreensTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  @MainActor private func open(_ step: String) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-demo", step]
    app.launch()
    return app
  }

  @MainActor func testAStoryIsOpenedSavedAndClosed() {
    let app = open("browse")
    let card = app.descendants(matching: .any)["card-f-keeper"].firstMatch
    XCTAssertTrue(card.waitForExistence(timeout: 20))
    card.tap()
    XCTAssertTrue(app.staticTexts["story-title"].waitForExistence(timeout: 5))
    app.buttons["bookmark"].tap()
    XCTAssertTrue(app.staticTexts["said"].waitForExistence(timeout: 3))
    app.buttons["back"].tap()
    XCTAssertTrue(app.staticTexts["story-title"].waitForNonExistence(timeout: 5))
    app.buttons["tab-saved"].tap()
    XCTAssertTrue(card.waitForExistence(timeout: 5))
  }

  @MainActor func testACardIsDoneWithAndComesBack() {
    let app = open("browse")
    let done = app.buttons["done-f-keeper"].firstMatch
    XCTAssertTrue(done.waitForExistence(timeout: 20))
    done.tap()
    let undo = app.buttons["said-key"]
    XCTAssertTrue(undo.waitForExistence(timeout: 4))
    // (Undo is there for six seconds, and a slow Mac needs some of them to find it)
    undo.tap()
    XCTAssertTrue(undo.waitForNonExistence(timeout: 4))
    XCTAssertTrue(done.waitForExistence(timeout: 5))
  }

  @MainActor func testACardIsPushedOffTheTable() {
    let app = open("browse")
    let card = app.descendants(matching: .any)["card-f-keeper"].firstMatch
    XCTAssertTrue(card.waitForExistence(timeout: 20))
    let from = card.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5))
    from.press(forDuration: 0.05, thenDragTo: from.withOffset(CGVector(dx: 190, dy: 4)))
    XCTAssertTrue(app.staticTexts["said"].waitForExistence(timeout: 4))
  }

  /// As it is installed, with no step: on a phone that was never connected it asks where its Cascade is.
  @MainActor func testItStartsByItself() {
    let app = XCUIApplication()
    app.launch()
    XCTAssertTrue(app.textFields["address"].waitForExistence(timeout: 30))
  }

  /// VoiceOver finds what is on top, and nothing of the page under it.
  @MainActor func testACoveredPageIsNotRead() {
    let app = open("browse")
    let tab = app.buttons["tab-browse"]
    XCTAssertTrue(tab.waitForExistence(timeout: 20))
    app.buttons["search"].tap()
    XCTAssertTrue(app.textFields["search-field"].waitForExistence(timeout: 5))
    XCTAssertTrue(tab.waitForNonExistence(timeout: 5))
    app.buttons["close-search"].tap()
    XCTAssertTrue(tab.waitForExistence(timeout: 5))
    app.descendants(matching: .any)["card-f-keeper"].firstMatch.tap()
    XCTAssertTrue(app.staticTexts["story-title"].waitForExistence(timeout: 5))
    XCTAssertTrue(tab.waitForNonExistence(timeout: 5))
    app.buttons["back"].tap()
    XCTAssertTrue(tab.waitForExistence(timeout: 5))
  }

  @MainActor func testAStorysTextIsThere() {
    let app = open("story")
    XCTAssertTrue(app.staticTexts["story-title"].waitForExistence(timeout: 20))
    XCTAssertTrue(app.staticTexts["Its colour"].waitForExistence(timeout: 10))
  }

  @MainActor func testTheThreeTabsSearchAndSettings() {
    let app = open("browse")
    XCTAssertTrue(app.buttons["tab-listen"].waitForExistence(timeout: 20))
    app.buttons["tab-listen"].tap()
    XCTAssertTrue(app.textFields["find-episode"].waitForExistence(timeout: 5))
    app.buttons["search"].tap()
    let field = app.textFields["search-field"]
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    field.tap()
    field.typeText("055")
    XCTAssertTrue(app.staticTexts["SCP-055"].waitForExistence(timeout: 8))
    app.buttons["close-search"].tap()
    app.buttons["tab-browse"].tap()
    app.buttons["settings"].firstMatch.tap()
    XCTAssertTrue(app.staticTexts["Settings"].waitForExistence(timeout: 5))
    app.buttons["row-Sources"].firstMatch.tap()
    XCTAssertTrue(app.buttons["add-feed"].waitForExistence(timeout: 5))
  }

  @MainActor func testWrongDigitsAreRefusedAndTheRightOnesOpen() {
    let app = open("locked")
    let one = app.buttons["digit-1"]
    XCTAssertTrue(one.waitForExistence(timeout: 20))
    for _ in 0..<6 { one.tap() }
    XCTAssertTrue(app.staticTexts["Not that one."].waitForExistence(timeout: 5))
    usleep(700_000)
    for digit in 1...6 { app.buttons["digit-\(digit)"].tap() }
    XCTAssertTrue(app.buttons["tab-browse"].waitForExistence(timeout: 6))
  }
}
