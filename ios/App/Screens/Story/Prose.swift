import Foundation

// A story's text. The server has cleaned it (apps/web/lib/server/clean.ts): what comes is a small part of HTML, and
// this makes blocks of it that are set in the phone's own letters. Nothing in it is ever run.

nonisolated indirect enum Block: Sendable, Equatable {
  case heading(Int, [Run])
  case paragraph([Run], Align)
  /// The first words of a page, larger.
  case lead([Run])
  case quote([Block])
  case list([[Block]], from: Int?)
  case code(String)
  case rule
  case picture(Shot, caption: [Run])
  case table([[Cell]], caption: [Run])
  case fold([Run], open: Bool, [Block])
  /// A box of its own: containment, facts.
  case box([Block])

  enum Align: Sendable { case natural, centre, trailing }
  struct Cell: Sendable, Equatable {
    var runs: [Run]
    var isHead: Bool
    var across = 1
  }
  struct Shot: Sendable, Equatable {
    /// Its name on the server.
    var hash: String
    var words: String
    var width: Double?
    var height: Double?
    var isFormula = false
  }
}

nonisolated struct Run: Sendable, Equatable {
  struct Look: OptionSet, Sendable {
    let rawValue: Int
    static let strong = Look(rawValue: 1)
    static let italic = Look(rawValue: 2)
    static let code = Look(rawValue: 4)
    static let under = Look(rawValue: 8)
    static let struck = Look(rawValue: 16)
    static let high = Look(rawValue: 32)
    static let low = Look(rawValue: 64)
    static let small = Look(rawValue: 128)
    static let marked = Look(rawValue: 256)
    static let redacted = Look(rawValue: 512)
  }
  var text: String
  var look: Look = []
  var link: URL?
  var formula: Block.Shot?
}

nonisolated struct Prose: Sendable, Equatable {
  let blocks: [Block]

  /// Every picture in it, in order, for the phone to fetch.
  var pictures: [String] {
    var all: [String] = []
    func look(_ runs: [Run]) { all += runs.compactMap { $0.formula?.hash } }
    func look(_ blocks: [Block]) {
      for block in blocks {
        switch block {
        case .heading(_, let runs), .paragraph(let runs, _), .lead(let runs): look(runs)
        case .quote(let inner), .box(let inner): look(inner)
        case .list(let items, _): items.forEach(look)
        case .picture(let shot, let caption):
          all.append(shot.hash)
          look(caption)
        case .table(let rows, let caption):
          rows.forEach { $0.forEach { look($0.runs) } }
          look(caption)
        case .fold(let name, _, let inner):
          look(name)
          look(inner)
        case .code, .rule: break
        }
      }
    }
    look(blocks)
    return all
  }

  init(html: String) {
    var reader = Reader(html)
    let root = reader.tree()
    blocks = Setter().blocks(root.children)
  }

  // MARK: The tree

  fileprivate final class Node {
    let tag: String
    let marks: [String: String]
    var text = ""
    var children: [Node] = []
    init(_ tag: String, _ marks: [String: String] = [:]) {
      self.tag = tag
      self.marks = marks
    }
    func has(_ name: String) -> Bool {
      marks["class"]?.split(separator: " ").contains { $0 == name } ?? false
    }
    var words: String { tag.isEmpty ? text : children.map(\.words).joined() }
  }

  private struct Reader {
    let all: [UInt8]
    var at = 0
    static let alone: Set<String> = ["br", "hr", "img"]
    init(_ text: String) { all = Array(text.utf8) }

    mutating func tree() -> Node {
      let root = Node("root")
      var open = [root]
      while at < all.count {
        if all[at] == 0x3C, let tag = tag() {
          if tag.ends {
            guard let index = open.lastIndex(where: { $0.tag == tag.name }), index > 0 else {
              continue
            }
            open.removeSubrange(index...)
          } else if !tag.name.isEmpty {
            // (a paragraph ends where the next one begins, and a row's cell, too)
            if ["p", "li", "td", "th", "tr", "dt", "dd"].contains(tag.name),
              open.last?.tag == tag.name, open.count > 1
            {
              open.removeLast()
            }
            let node = Node(tag.name, tag.marks)
            open[open.count - 1].children.append(node)
            // (nothing a person wrote is this deep)
            if !Self.alone.contains(tag.name), !tag.shuts, open.count < 200 { open.append(node) }
          }
        } else {
          let from = at
          at += 1
          while at < all.count, all[at] != 0x3C { at += 1 }
          let node = Node("")
          node.text = Self.unescaped(String(decoding: all[from..<at], as: UTF8.self))
          open[open.count - 1].children.append(node)
        }
      }
      return root
    }

    private struct Tag {
      var name = ""
      var marks: [String: String] = [:]
      var ends = false
      var shuts = false
    }
    /// Nil where the `<` is only a sign in the text.
    private mutating func tag() -> Tag? {
      var i = at + 1
      guard i < all.count else { return nil }
      if all[i] == 0x21 {
        let comment = i + 2 < all.count && all[i + 1] == 0x2D && all[i + 2] == 0x2D
        while i < all.count {
          if all[i] == 0x3E, !comment || (all[i - 1] == 0x2D && all[i - 2] == 0x2D) { break }
          i += 1
        }
        at = min(all.count, i + 1)
        return Tag()
      }
      var out = Tag()
      if all[i] == 0x2F {
        out.ends = true
        i += 1
      }
      func letter(_ c: UInt8) -> Bool {
        (0x61...0x7A).contains(c | 0x20) || (0x30...0x39).contains(c) || c == 0x2D
      }
      let begin = i
      while i < all.count, letter(all[i]) { i += 1 }
      guard i > begin, (0x61...0x7A).contains(all[begin] | 0x20) else { return nil }
      out.name = String(decoding: all[begin..<i], as: UTF8.self).lowercased()
      while i < all.count, all[i] != 0x3E {
        if all[i] == 0x2F {
          out.shuts = true
          i += 1
          continue
        }
        guard letter(all[i]) else {
          i += 1
          continue
        }
        let name = i
        while i < all.count, letter(all[i]) { i += 1 }
        let key = String(decoding: all[name..<i], as: UTF8.self).lowercased()
        var value = ""
        if i < all.count, all[i] == 0x3D {
          i += 1
          if i < all.count, all[i] == 0x22 || all[i] == 0x27 {
            let quote = all[i]
            i += 1
            let from = i
            while i < all.count, all[i] != quote { i += 1 }
            value = String(decoding: all[from..<min(i, all.count)], as: UTF8.self)
            i += 1
          } else {
            let from = i
            while i < all.count, all[i] != 0x3E, all[i] != 0x20 { i += 1 }
            value = String(decoding: all[from..<i], as: UTF8.self)
          }
        }
        out.marks[key] = Self.unescaped(value)
        out.shuts = false
      }
      at = min(all.count, i + 1)
      return out
    }

    static let named: [Substring: String] = [
      "amp": "&", "lt": "<", "gt": ">", "quot": "\"", "apos": "'", "nbsp": "\u{A0}",
      "mdash": "—", "ndash": "–", "hellip": "…", "lsquo": "‘", "rsquo": "’", "ldquo": "“",
      "rdquo": "”", "copy": "©", "reg": "®", "trade": "™", "deg": "°", "times": "×",
      "middot": "·", "bull": "•", "shy": "\u{AD}", "zwnj": "\u{200C}", "zwj": "\u{200D}",
      "thinsp": "\u{2009}", "ensp": "\u{2002}", "emsp": "\u{2003}", "euro": "€", "pound": "£",
      "sect": "§", "para": "¶", "minus": "−", "prime": "′", "Prime": "″", "laquo": "«",
      "raquo": "»",
    ]
    static func unescaped(_ text: String) -> String {
      guard text.contains("&") else { return text }
      var out = ""
      var rest = Substring(text)
      while let sign = rest.firstIndex(of: "&") {
        out += rest[..<sign]
        let after = rest.index(after: sign)
        guard let end = rest[after...].prefix(12).firstIndex(of: ";") else {
          out += "&"
          rest = rest[after...]
          continue
        }
        let word = rest[after..<end]
        var found = named[word]
        if word.hasPrefix("#") {
          let hex = word.dropFirst().first == "x" || word.dropFirst().first == "X"
          let code = UInt32(word.dropFirst(hex ? 2 : 1), radix: hex ? 16 : 10)
          found = code.flatMap(UnicodeScalar.init).map { String(Character($0)) }
        }
        out += found ?? "&\(word);"
        rest = rest[rest.index(after: end)...]
      }
      return out + rest
    }
  }

  // MARK: The blocks

  private struct Setter {
    static let inline: Set<String> = [
      "", "span", "br", "code", "b", "strong", "i", "em", "u", "s", "del", "ins", "sub", "sup",
      "small", "mark", "q", "cite", "abbr", "time", "a", "ruby", "rt", "rp",
    ]
    private func isInline(_ node: Node) -> Bool {
      if node.tag == "img" { return node.has("math") }
      return Self.inline.contains(node.tag) && node.children.allSatisfy(isInline)
    }

    func blocks(_ nodes: [Node]) -> [Block] {
      var out: [Block] = []
      var line: [Node] = []
      func endLine() {
        let runs = runs(line)
        line = []
        if !runs.isEmpty { out.append(.paragraph(runs, .natural)) }
      }
      for node in nodes {
        if isInline(node) {
          line.append(node)
          continue
        }
        endLine()
        out += block(node)
      }
      endLine()
      return out
    }

    private func block(_ node: Node) -> [Block] {
      switch node.tag {
      case "h1", "h2", "h3", "h4", "h5", "h6":
        let runs = runs(node.children)
        return runs.isEmpty ? [] : [.heading(Int(node.tag.suffix(1)) ?? 2, runs)]
      case "p":
        guard node.children.allSatisfy(isInline) else { return blocks(node.children) }
        let runs = runs(node.children)
        if runs.isEmpty { return [] }
        return [node.has("lead") ? .lead(runs) : .paragraph(runs, align(node))]
      case "blockquote": return wrap(blocks(node.children)) { .quote($0) }
      case "ul", "ol":
        let items = node.children.filter { $0.tag == "li" }.map { blocks($0.children) }
        let filled = items.filter { !$0.isEmpty }
        if filled.isEmpty { return [] }
        let from = node.tag == "ol" ? node.marks["start"].flatMap { Int($0) } ?? 1 : nil
        return [.list(filled, from: from)]
      case "dl":
        return node.children.flatMap { child -> [Block] in
          let inner = blocks(child.children)
          guard child.tag == "dt" else { return wrap(inner) { .list([$0], from: nil) } }
          return inner.map {
            guard case .paragraph(let runs, let align) = $0 else { return $0 }
            return .paragraph(runs.map { strong($0) }, align)
          }
        }
      case "pre":
        let text = node.words.trimmingCharacters(in: .newlines)
        return text.isEmpty ? [] : [.code(text)]
      case "hr": return [.rule]
      case "img": return shot(node).map { [.picture($0, caption: [])] } ?? []
      case "figure":
        let caption = node.children.first { $0.tag == "figcaption" }.map { runs($0.children) } ?? []
        let inner = blocks(node.children.filter { $0.tag != "figcaption" })
        // (the caption belongs to the last of its pictures)
        if let last = inner.lastIndex(where: { if case .picture = $0 { true } else { false } }),
          case .picture(let shot, _) = inner[last]
        {
          var out = inner
          out[last] = .picture(shot, caption: caption)
          return out
        }
        return inner + (caption.isEmpty ? [] : [.paragraph(caption, .natural)])
      case "table": return table(node)
      case "details":
        let name = node.children.first { $0.tag == "summary" }.map { runs($0.children) } ?? []
        let inner = blocks(node.children.filter { $0.tag != "summary" })
        if inner.isEmpty { return [] }
        return [
          .fold(
            name.isEmpty ? [Run(text: "More")] : name, open: node.marks["open"] != nil, inner)
        ]
      case "div":
        let inner = blocks(node.children)
        if node.has("containment") || node.has("facts") { return wrap(inner) { .box($0) } }
        let way = align(node)
        guard way != .natural else { return inner }
        return inner.map {
          if case .paragraph(let runs, .natural) = $0 { .paragraph(runs, way) } else { $0 }
        }
      default: return blocks(node.children)
      }
    }
    private func wrap(_ inner: [Block], _ make: ([Block]) -> Block) -> [Block] {
      inner.isEmpty ? [] : [make(inner)]
    }
    private func strong(_ run: Run) -> Run {
      var run = run
      run.look.insert(.strong)
      return run
    }
    private func align(_ node: Node) -> Block.Align {
      let style = node.marks["style"] ?? ""
      guard let at = style.range(of: "text-align") else { return .natural }
      let rest = style[at.upperBound...].prefix(12)
      return rest.contains("center") ? .centre : rest.contains("right") ? .trailing : .natural
    }
    private func shot(_ node: Node) -> Block.Shot? {
      guard let source = node.marks["src"], let hash = source.split(separator: "/").last,
        source.contains("/pictures/")
      else { return nil }
      return Block.Shot(
        hash: String(hash), words: node.marks["alt"] ?? "",
        width: node.marks["width"].flatMap(Double.init),
        height: node.marks["height"].flatMap(Double.init), isFormula: node.has("math"))
    }

    private func table(_ node: Node) -> [Block] {
      var rows: [[Block.Cell]] = []
      var caption: [Run] = []
      func look(_ node: Node) {
        for child in node.children {
          switch child.tag {
          case "caption": caption = runs(child.children)
          case "tr":
            let cells = child.children.filter { $0.tag == "td" || $0.tag == "th" }.map { cell in
              Block.Cell(
                runs: flat(cell), isHead: cell.tag == "th",
                across: max(1, min(20, cell.marks["colspan"].flatMap { Int($0) } ?? 1)))
            }
            if !cells.isEmpty { rows.append(cells) }
          case "thead", "tbody", "tfoot": look(child)
          default: break
          }
        }
      }
      look(node)
      // One cell of a page that was laid out with tables is no table.
      if rows.count == 1, rows[0].count == 1,
        let cell = find(node, { $0.tag == "td" || $0.tag == "th" })
      {
        return wrap(blocks(cell.children)) { .box($0) }
      }
      return rows.isEmpty ? [] : [.table(rows, caption: caption)]
    }
    private func find(_ node: Node, _ is: (Node) -> Bool) -> Node? {
      for child in node.children {
        if `is`(child) { return child }
        if let deeper = find(child, `is`) { return deeper }
      }
      return nil
    }
    /// A cell has words alone: each block in it on a line of its own.
    private func flat(_ node: Node) -> [Run] {
      if node.children.allSatisfy(isInline) { return runs(node.children) }
      var out: [Run] = []
      func add(_ runs: [Run]) {
        if !out.isEmpty, !runs.isEmpty { out.append(Run(text: "\n")) }
        out += runs
      }
      func look(_ blocks: [Block]) {
        for block in blocks {
          switch block {
          case .heading(_, let runs), .paragraph(let runs, _), .lead(let runs): add(runs)
          case .quote(let inner), .box(let inner), .fold(_, _, let inner): look(inner)
          case .list(let items, _): items.forEach(look)
          case .code(let text): add([Run(text: text, look: .code)])
          case .picture(let shot, let caption):
            add(caption.isEmpty ? [Run(text: shot.words)] : caption)
          case .table(let rows, _): rows.forEach { $0.forEach { add($0.runs) } }
          case .rule: break
          }
        }
      }
      look(blocks(node.children))
      return out
    }

    // MARK: Words

    /// White space as a browser has it: one space for many, none at the ends of a line.
    func runs(_ nodes: [Node]) -> [Run] {
      var out: [Run] = []
      for node in nodes { add(node, [], nil, to: &out) }
      var tidy: [Run] = []
      var spaced = true
      for run in out {
        if run.formula != nil {
          tidy.append(run)
          spaced = false
          continue
        }
        var text = ""
        for sign in run.text.unicodeScalars {
          if sign == "\n", run.text == "\n" {
            while text.last == " " { text.removeLast() }
            text.unicodeScalars.append(sign)
            spaced = true
          } else if sign == " " || sign == "\n" || sign == "\t" || sign == "\r" {
            if !spaced { text += " " }
            spaced = true
          } else {
            text.unicodeScalars.append(sign)
            spaced = false
          }
        }
        if text.isEmpty { continue }
        var run = run
        run.text = text
        if let last = tidy.last, last.look == run.look, last.link == run.link, last.formula == nil {
          tidy[tidy.count - 1].text += text
        } else {
          tidy.append(run)
        }
      }
      while let last = tidy.last, last.formula == nil {
        let trimmed = String(
          last.text.reversed().drop { $0 == " " || $0 == "\n" }.reversed())
        if trimmed.isEmpty {
          tidy.removeLast()
          continue
        }
        tidy[tidy.count - 1].text = trimmed
        break
      }
      return tidy
    }
    private func add(_ node: Node, _ look: Run.Look, _ link: URL?, to out: inout [Run]) {
      var look = look
      var link = link
      switch node.tag {
      case "": return out.append(Run(text: node.text, look: look, link: link))
      case "br": return out.append(Run(text: "\n", look: look, link: link))
      case "img":
        if let shot = shot(node) { out.append(Run(text: "", look: look, link: link, formula: shot)) }
        return
      case "b", "strong": look.insert(.strong)
      case "i", "em", "cite": look.insert(.italic)
      case "code": look.insert(.code)
      case "u", "ins": look.insert(.under)
      case "s", "del": look.insert(.struck)
      case "sup": look.insert(.high)
      case "sub": look.insert(.low)
      case "small", "rt": look.insert(.small)
      case "mark": look.insert(.marked)
      case "a": link = node.marks["href"].flatMap { URL(string: $0) }
      case "q":
        out.append(Run(text: "“", look: look, link: link))
        for child in node.children { add(child, look, link, to: &out) }
        return out.append(Run(text: "”", look: look, link: link))
      case "span":
        if node.has("redacted") { look.insert(.redacted) }
        if node.marks["style"]?.contains("line-through") == true { look.insert(.struck) }
      default: break
      }
      for child in node.children { add(child, look, link, to: &out) }
    }
  }
}
