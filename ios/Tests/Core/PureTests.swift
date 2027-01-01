import Foundation
import Testing
import Wire

@testable import Core

@Suite struct PureTests {
  private let episode = Episode(
    number: 7, title: "Seven", aired: "2009-05-22",
    acts: [Act(title: "a", minutes: 10), Act(title: "b", minutes: 30)], minutes: 40)

  @Test func partsAreStretchedToTheFile() {
    let parts = Playing.parts(of: episode, duration: 2000)
    #expect(parts.map(\.from) == [0, 500])
    #expect(parts.last?.to == 2000)
    #expect(Playing.part(at: 499, in: parts)?.title == "a")
    #expect(Playing.part(at: 500, in: parts)?.title == "b")
    #expect(Playing.parts(of: Episode(number: 1, title: ""), duration: 100).isEmpty)
    #expect(Playing.speed(after: 0.8) == 1)
    #expect(Playing.speed(after: 1.3) == 1)
    #expect(Playing.Sleep.end(500).isOver(now: Date(), second: 500))
  }

  @Test func whichPlaceIsMeant() {
    let listen = Listen(number: 7, second: 100, furthest: 400, device: "iPad")
    #expect(Playing.asks(listen, device: "iPhone") == .init(here: 100, there: 400))
    #expect(Playing.asks(listen, device: "iPad") == nil)
    #expect(Playing.start(Listen(number: 7, second: 100, heard: true)) == 0)
  }

  @Test func howAStripLooks() {
    func strip(_ listen: Listen?, _ download: Download?, _ signal: Bool = true) -> Strip {
      Strip(episode, listen, download, hasSignal: signal)
    }
    #expect(strip(nil, nil).says == "Not on this phone")
    #expect(strip(nil, Download(number: 7, step: .here)).says == "40 min, on this phone")
    #expect(strip(nil, Download(number: 7, step: .wanted), false).says == "Waiting for signal")
    #expect(strip(nil, Download(number: 7, step: .coming, part: 0.644)).says == "Coming, 64%")
    let begun = Listen(number: 7, second: 1320, duration: 2400)
    #expect(strip(begun, nil).says == "18 min left, not on this phone")
    #expect(strip(begun, nil).look == .begun)
    #expect(strip(begun, nil).heard == 0.55)
    #expect(strip(Listen(number: 7, second: 10), nil).look == .away)
    #expect(strip(Listen(number: 7, heard: true), nil).says == "Heard")
  }

  @Test func whenAStoryIsBegun() {
    let began = Date(timeIntervalSince1970: 0)
    func after(_ seconds: Double) -> Date { began.addingTimeInterval(seconds) }
    let story = Story(id: "a", kind: .wiki, title: "A", label: "")
    var reading = Reading(story, now: began)
    #expect(reading.at(0.03, now: after(1)).isNothing)
    #expect(reading.at(0.05, now: after(2)) == .init(begins: true, place: 0.05))
    #expect(reading.at(0.06, now: after(2.5)).isNothing)
    #expect(reading.at(0.06, now: after(2.6), isLeaving: true) == .init(begins: false, place: 0.06))
    #expect(reading.at(0.02, now: after(9), isLeaving: true).isNothing)
    var still = Reading(story, now: began)
    #expect(still.at(0, now: after(25)) == .init(begins: true, place: nil))
    #expect(Reading.place(offset: 50, content: 800, screen: 780) == 0)
    #expect(Reading.place(offset: 500, content: 1800, screen: 800) == 0.5)
  }

  @Test func numbersAndTimesInWords() {
    #expect(Words.clock(1390) == "23:10")
    #expect(Words.clock(3725) == "1:02:05")
    #expect(Words.number(1_234_567) == "1,234,567")
    #expect(Words.size(194_400_000) == "194 MB")
    #expect(Words.size(1_250_000_000) == "1.2 GB")
    #expect(Words.count(3) == "Three")
    #expect(Words.count(12) == "12")
    #expect(Words.tooMany(28) == "Too many tries. Again in 28 seconds.")
    #expect(Words.wait(150) == "2:30 minutes")
    #expect(Words.short("A title that is very long indeed, really") == "A title that is very lon…")
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "UTC")!
    let now = Moment("2026-12-31T12:00:00Z").date!
    func ago(_ text: String) -> String { Words.ago(Moment(text).date!, now: now, in: calendar) }
    #expect(ago("2026-12-31T11:59:30Z") == "just now")
    #expect(ago("2026-12-31T11:40:00Z") == "20 minutes ago")
    #expect(ago("2026-12-31T09:00:00Z") == "3 hours ago")
    #expect(ago("2026-12-30T23:00:00Z") == "yesterday")
    #expect(ago("2026-12-03T09:00:00Z") == "3 December")
    #expect(ago("2025-12-03T09:00:00Z") == "3 December 2025")
  }

  @Test func shelvesAndYears() {
    let library = Library(
      stories: [],
      episodes: [
        episode, Episode(number: 8, title: "Eight", aired: "2010-01-01", summary: "About tides"),
        Episode(number: 80, title: "Eighty", aired: nil),
      ],
      listens: [
        Listen(number: 8, heard: true, onList: true, listOrder: 1),
        Listen(number: 7, onList: true, listOrder: 2),
      ])
    #expect(library.years.map(\.name) == ["2010", "2009", "No date"])
    #expect(library.episodes(on: .unheard, here: []).map(\.number) == [80, 7])
    #expect(library.next(after: 8)?.number == 7)
    #expect(library.next(after: 7) == nil)
    #expect(library.placeOnList(7)?.at == 2)
    #expect(library.episodes(matching: "8").map(\.number) == [8, 80])
    #expect(library.episodes(matching: "tide").map(\.number) == [8])
  }

  @Test func tenThousandStoriesAreQuick() {
    var stories: [Story] = []
    for n in 0..<10_000 {
      stories.append(
        Story(
          id: "s\(n)", kind: .wiki, title: "A story about the number \(n)", label: "Wikipedia",
          state: n < 40 ? .table : .finished, dealt: Double(n)))
    }
    var library = Library(stories: stories)
    let clock = ContinuousClock()
    let act = clock.measure {
      for n in 0..<100 { library.did(Note(at: Moment(ms: Double(n)), .place("s\(n)", 0.5))) }
    }
    let browse = clock.measure { _ = library.browse() }
    let find = clock.measure { _ = Finder(library: library).find("number 9999") }
    print("[times] 100 notes \(act), browse \(browse), search \(find)")
    #expect(act < .milliseconds(300))
    #expect(browse < .milliseconds(50))
    #expect(find < .seconds(2))
  }

  /// What a newer server sends besides, or does not any more, is no reason to show nothing.
  @Test func rowsOfAnotherVersion() throws {
    let body = """
      {"seq": 9, "more": false, "later": 1, "items": [
        {"id": "a", "kind": "wiki", "title": "A", "state": "table", "new": {"x": 1}},
        {"id": "b", "kind": "poem", "title": "B", "state": "table"}], "settings": {"theme": "dusk", "text_size": 21}}
      """
    let page = try #require(Page(Data(body.utf8)))
    #expect(page.stories.map(\.id) == ["a"])
    #expect(page.rows["items"]?.count == 2)
    #expect(page.settings?.theme == .system)
    #expect(page.settings?.textSize == 21)
    #expect(Page(Data("<html>".utf8)) == nil)
  }
}
