import Foundation
import Testing

@testable import Core

@Suite struct WrittenTests {
  private func kinds(_ text: Written) -> [String] {
    text.blocks.map {
      switch $0.what {
      case .heading(let n, _): "h\(n)"
      case .paragraph(_, let manner): "\(manner)"
      case .list: "list"
      case .terms: "terms"
      case .quote: "quote"
      case .code: "code"
      case .picture: "picture"
      case .table: "table"
      case .fold: "fold"
      case .box(let name, _): name
      case .rule: "rule"
      }
    }
  }

  @Test func aListIsNumberedByItsItems() throws {
    func marks(_ html: String) throws -> [String] {
      let all = Written(html: html).blocks.compactMap { block -> Block.List? in
        if case .list(let list) = block.what { list } else { nil }
      }
      let list = try #require(all.first)
      return list.items.indices.map { list.mark(at: $0) }
    }
    let three = "<li><p>a</p><p>b</p></li><li>c</li><li>d</li></ol>"
    #expect(try marks("<ol>" + three) == ["1.", "2.", "3."])
    #expect(try marks("<ol start=\"7\">" + three) == ["7.", "8.", "9."])
    #expect(try marks("<ol start=\"9223372036854775807\">" + three).count == 3)
    #expect(
      try marks("<ul>" + three.replacingOccurrences(of: "ol", with: "ul")) == ["•", "•", "•"])
  }
  @Test func everythingATextCanHave() throws {
    let text = Written(html: World.everything)
    #expect(
      kinds(text) == [
        "lead", "fold", "h2", "plain", "picture", "quote", "list", "table", "code", "plain", "rule",
      ])
    #expect(
      text.pictures == [
        "/api/v1/pictures/0123456789abcdef01234567", "/api/v1/pictures/abcdef012345678901234567",
      ])
    #expect(Picture(source: text.pictures[0]) == .inText("0123456789abcdef01234567"))
    #expect(text.places["a-Colour"] == text.blocks[2].id)

    guard case .fold(let title, let inside, false) = text.blocks[1].what,
      case .box("facts", let facts)? = inside.first?.what,
      case .table(let table)? = facts.first?.what
    else {
      Issue.record("no fold of facts")
      return
    }
    #expect(title.text == "Facts")
    #expect(table.columns == 2)
    #expect(table.rows[1].cells.map(\.isHead) == [true, false])

    guard case .paragraph(let line, _) = text.blocks[3].what else { return }
    #expect(
      line.text
        == "The water is salty and holds iron, which rusts in the air.1 The name was never changed."
    )
    #expect(line.runs.first { $0.text == "salty" }?.style == .bold)
    #expect(
      line.runs.first { $0.text == "rusts" }?.link
        == .away(URL(string: "https://example.com/rust")!))
    #expect(line.runs.first { $0.text == "1" }?.link == .footnote(1))
    #expect(line.runs.first { $0.text == "never" }?.style == .blackened)

    guard case .picture(let image) = text.blocks[4].what else { return }
    #expect(image.caption?.text == "The stream in summer")
    #expect(image.says == "Red ice")
    #expect(image.width == 640)
    guard case .list(let list) = text.blocks[6].what,
      case .list(let inner)? = list.items.last?.blocks.last?.what
    else { return }
    #expect(list.start == nil)
    #expect(inner.start == 3)
    guard case .table(let years) = text.blocks[7].what,
      case .paragraph(let metres, _)? = years.rows[1].cells[1].blocks.first?.what
    else { return }
    #expect(years.caption?.text == "By year")
    #expect(metres.side == .far)
    #expect(text.blocks[8].what == .code("depth = 400\n  salt = 2"))
    guard case .paragraph(let formula, _) = text.blocks[9].what else { return }
    #expect(
      formula.runs.map { $0.image != nil } == [false, false, true, false]
        || formula.runs.contains { $0.image?.isFormula == true })
    #expect(formula.text == "So x squared grows.")

    // The notes are not in the text, and neither is the heading over them.
    #expect(text.footnotes.map { $0.blocks.map(\.text) } == [["As iron does everywhere."]])
    #expect(!text.blocks.contains { $0.text.contains("Footnotes") })
  }

  @Test func gapsAreOnlyBetweenWords() {
    func line(_ html: String) -> String {
      Written(html: html).blocks.map(\.text).joined(separator: "|")
    }
    #expect(line("  <p> one  <b> two </b>\n three </p> ") == "one two three")
    #expect(line("one<br>two") == "one\ntwo")
    #expect(line("<p>a</p>\n\n<p> </p><p>b</p>") == "a|b")
    #expect(
      line("<p>a&nbsp;b &amp; c &lt;d&gt; &#8217;&#x41; &unknown; 1 < 2</p>")
        == "a\u{A0}b & c <d> \u{2019}A &unknown; 1 < 2")
    #expect(line("words <div>in a part</div> after") == "words|in a part|after")
    let linked = Written(html: "<p>see <a href=\"https://example.com/\">this</a> now</p>").blocks[0]
    guard case .paragraph(let inside, _) = linked.what else { return }
    #expect(inside.runs.map(\.text) == ["see ", "this", " now"])
  }

  /// A description or a comment of GitHub's: not cleaned by Cascade, and no Cascade in it.
  @Test func aCommentFromElsewhere() {
    let text = Written(
      html: """
        <h1>What</h1><ul class="contains-task-list"><li class="task-list-item"><input type="checkbox" checked> done</li>\
        <li class="task-list-item"><input type="checkbox"> not yet</li></ul>\
        <p>As said<sup><a href="#user-content-fn-1" id="user-content-fnref-1" data-footnote-ref>1</a></sup>, press <kbd>K</kbd>.\
         <img src="https://example.com/badge.svg" height="20" alt="passing"></p>\
        <div class="highlight"><pre><span>let</span> a = 1\n</pre></div><script>alert("no")</script><style>p{}</style>\
        <section data-footnotes class="footnotes"><h2 id="footnote-label" class="sr-only">Footnotes</h2><ol>\
        <li id="user-content-fn-1"><p>Here. <a href="#user-content-fnref-1" data-footnote-backref>↩</a></p></li></ol></section>\
        <p><a href="docs/a.md">a page</a> <a href="javascript:no()">no</a></p>
        """, base: URL(string: "https://example.com/repo/"))
    #expect(kinds(text) == ["h1", "list", "plain", "code", "plain"])
    guard case .list(let list) = text.blocks[1].what,
      case .paragraph(let line, _) = text.blocks[2].what,
      case .paragraph(let links, _) = text.blocks[4].what
    else { return }
    #expect(list.items.map(\.isDone) == [true, false])
    #expect(list.items.map { $0.blocks.map(\.text) } == [["done"], ["not yet"]])
    #expect(line.text == "As said1, press K. passing")
    #expect(line.runs.contains { $0.style == .code && $0.text == "K" })
    #expect(text.blocks[3].what == .code("let a = 1"))
    #expect(text.footnotes.map { $0.blocks.map(\.text) } == [["Here."]])
    #expect(
      links.runs.map(\.link) == [.away(URL(string: "https://example.com/repo/docs/a.md")!), nil])
  }

  @Test func wordsFromRightToLeft() {
    func line(_ html: String) -> Bool? {
      if case .paragraph(let line, _)? = Written(html: html).blocks.first?.what {
        line.isRightToLeft
      } else {
        nil
      }
    }
    #expect(line("<p>12 \u{5E9}\u{5DC}\u{5D5}\u{5DD} hello</p>") == true)
    #expect(line("<p>hello \u{5E9}\u{5DC}\u{5D5}\u{5DD}</p>") == false)
    #expect(line("<p dir=\"rtl\">hello</p>") == true)
  }

  @Test func nothingBreaksIt() {
    for html in [
      "", "<", "<p", "<p><b>open", "</p></b>", "<!-- never", "<a href=", "<a href='", "&", "&#;",
      "&#x110000;", "<script>", "<li>a<li>b", "<td>x", "<table></table>",
      "<table><tr></tr></table>",
      "<details></details>", "<img>", "<dl><dt>a</dl>", "<ol start=\"x\"><li>a</ol>",
      "<p>\u{0}</p>",
      "<a id=\"x\" href=\"#x\">1</a>",
      "<p><a href=\"#b\" id=\"a\">1</a></p><p id=\"b\"><a href=\"#a\">1</a> <a href=\"#a\">2</a></p>",
    ] {
      _ = Written(html: html)
    }
    #expect(Written(html: "<ul><li>a<li>b</ul>").blocks[0].text == "a\nb")
    // So deep that one call in another for each would end the app.
    let deep = String(repeating: "<div><b>", count: 50_000) + "in"
    #expect(Written(html: deep).blocks.first?.text == "in")
    let quotes = String(repeating: "<blockquote>", count: 5000) + "in"
    #expect(Written(html: quotes).blocks.first?.text == "in")
    var seed = UInt64(7)
    let bits = [
      "<p>", "</p>", "<li>", "<ul>", "</ul>", "<sup><a id=\"r\" href=\"#n\">1</a></sup>",
      "<div id=\"n\">", "<a href=\"#r\">1</a>", "</div>", "<table><tr><td>", "</table>", "words ",
      "<pre>", "</pre>", "<br>", "&amp;", "<",
    ]
    for _ in 0..<300 {
      var html = ""
      for _ in 0..<40 {
        seed = seed &* 6_364_136_223_846_793_005 &+ 1_442_695_040_888_963_407
        html += bits[Int((seed >> 33) % UInt64(bits.count))]
      }
      let text = Written(html: html)
      #expect(Set(text.blocks.map(\.id)).count == text.blocks.count)
    }
  }

  @Test func aLongTextIsQuick() {
    let html = String(repeating: World.everything, count: 120)
    let began = ContinuousClock.now
    let text = Written(html: html)
    #expect(text.blocks.count > 1000)
    #expect(ContinuousClock.now - began < .seconds(5))  // (not optimised here)
  }
}
