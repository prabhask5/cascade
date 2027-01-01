import Foundation
import Testing
import Wire

@testable import Core

@Suite struct RulesTests {
  /// What the web app's own rules made of the same notes (rules.txt writes them).
  @Test func theRulesAreTheWebAppsRules() throws {
    let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
      .appendingPathComponent("rules.cases")
    let runs = try String(contentsOf: file, encoding: .utf8).split(separator: "\n")
    #expect(runs.count == 60)
    var steps = 0
    for run in runs {
      var story = Story(id: "a", kind: .wiki, title: "A", label: "")
      var listen = Listen(number: 904)
      for step in try #require(JSON(parsing: Data(run.utf8))?.list) {
        let note = try #require(step["note"]?.object.flatMap(Note.init(row:)))
        story = story.after(note)
        listen = listen.after(note)
        let says = try #require(step["story"]?.list)
        #expect(story.state.rawValue == says[0].text, "\(run)")
        #expect(story.kept == says[1].bool)
        #expect(story.place == says[2].number)
        #expect(story.at == Moment(says[3].text ?? ""))
        #expect(story.finishedAt == says[4].text.map { Moment($0) })
        let heard = try #require(step["listen"]?.list)
        #expect(listen.second == heard[0].number)
        #expect(listen.furthest == heard[1].number)
        #expect(listen.duration == heard[2].number)
        #expect(listen.heard == heard[3].bool)
        #expect(listen.heardAt == heard[4].text.map { Moment($0) })
        #expect(listen.onList == heard[5].bool)
        #expect(listen.listOrder == heard[6].int.map(Int.init))
        #expect(listen.at == Moment(heard[7].text ?? ""))
        #expect(listen.device == heard[8].text)
        steps += 1
      }
    }
    #expect(steps == 840)
  }

  @Test func aNoteComesBackAsItWasSent() throws {
    let at = Moment("2026-12-31T10:00:00.123Z")
    var widths = Widths(wiki: 40, scp: 20, tale: 20, feed: 20)
    widths = widths.moving(edge: 0, by: -4)
    let deeds: [Deed] = [
      .open("a"), .place("a", 0.25), .done("a"), .keep("a", true), .remove("a"),
      .undo("a", .later, kept: true), .undo("a", .table, kept: nil), .later("a"),
      .listen(550, second: 61.5, duration: 2760, device: "iPhone", base: .never),
      .listen(550, second: 3, duration: nil, device: nil, base: nil), .heard(550, false),
      .list(550, true, order: 3), .list(550, false, order: nil),
      .settings([.theme(.night), .textSize(21), .speed(1.2), .widths(widths), .webLockAfter(nil)]),
    ]
    for deed in deeds {
      let note = Note(at: at, deed)
      let back = try #require(JSON(parsing: JSON.object(note.row).data)?.object)
      if case .settings = deed {
        #expect(Settings().after(try #require(Note(row: back))) == Settings().after(note))
      } else {
        #expect(Note(row: back) == note)
      }
    }
    #expect(widths == Widths(wiki: 36, scp: 24, tale: 20, feed: 20))
    #expect(widths.moving(edge: 0, by: -100).wiki == 0)
    #expect(widths.moving(edge: 3, by: 5) == widths)
  }

  @Test func whatWasSaidManyTimesIsSentOnce() {
    func note(_ n: Int, _ deed: Deed) -> Note { Note(id: "\(n)", at: Moment(ms: Double(n)), deed) }
    func heard(_ second: Double, _ base: Double) -> Deed {
      .listen(1, second: second, duration: 99, device: "x", base: Moment(ms: base))
    }
    let sent = Note.squeezed([
      note(1, heard(5, 0)), note(2, .place("a", 0.1)), note(3, heard(10, 1)),
      note(4, .place("b", 0.5)), note(5, .place("a", 0.3)), note(6, heard(4, 3)),
      note(7, .heard(1, true)), note(8, heard(9, 7)),
    ])
    #expect(sent.map(\.stands) == [["1", "3"], ["2", "5"], ["4"], ["6"], ["7"], ["8"]])
    // It goes on from where the first of them did, which is what the server knows.
    #expect(sent[0].note.deed == heard(10, 0))
    #expect(sent[0].note.id == "3")
    #expect(sent[1].note.deed == .place("a", 0.3))
  }

  @Test func aMomentIsReadAsItWasWritten() {
    let fine = Moment("2026-12-31T19:17:02.123456+00:00")
    #expect(fine == Moment("2026-12-31T19:17:02.123Z"))
    #expect(fine.raw.hasSuffix("456+00:00"))
    #expect(Moment("2026-12-31T21:17:02+02:00") == Moment("2026-12-31T19:17:02Z"))
    #expect(Moment(ms: Moment("2024-02-29T23:59:59.999Z").ms).raw == "2024-02-29T23:59:59.999Z")
    #expect(Moment.never < Moment("1900-01-01"))
    #expect(Moment.never.date == nil)
    #expect(Moment("2026-12-31T19:17:02Z").date == Date(timeIntervalSince1970: 1_798_744_622))
  }
}
