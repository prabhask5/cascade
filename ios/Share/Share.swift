import Core
import Standards
import SwiftUI
import UIKit
import Wire

/// "Save to Cascade": a page of the SCP library or of Wikipedia that the server knows is fetched and saved; any other
/// site is offered as a source.
final class Share: UIViewController {
  private let model = SharedLink()

  override func viewDidLoad() {
    super.viewDidLoad()
    _ = Face.ready
    view.backgroundColor = .clear
    let page = UIHostingController(
      rootView: SharePage(model: model) { [weak self] in
        self?.extensionContext?.completeRequest(returningItems: nil)
      })
    page.view.backgroundColor = .clear
    addChild(page)
    page.view.frame = view.bounds
    page.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.addSubview(page.view)
    page.didMove(toParent: self)
    Task { await read() }
  }

  private func read() async {
    for item in (extensionContext?.inputItems ?? []).compactMap({ $0 as? NSExtensionItem }) {
      for one in item.attachments ?? [] where one.canLoadObject(ofClass: URL.self) {
        if let link = await loaded(one), link.scheme == "https" || link.scheme == "http" {
          return await model.look(for: link)
        }
      }
    }
    // (some apps hand over a link as words)
    for item in (extensionContext?.inputItems ?? []).compactMap({ $0 as? NSExtensionItem }) {
      let words = item.attributedContentText?.string ?? ""
      if let link = words.split(whereSeparator: \.isWhitespace).lazy.compactMap({
        $0.hasPrefix("http") ? URL(string: String($0)) : nil
      }).first {
        return await model.look(for: link)
      }
    }
    model.isNoLink()
  }
  private func loaded(_ from: NSItemProvider) async -> URL? {
    await withCheckedContinuation { goesOn in
      _ = from.loadObject(ofClass: URL.self) { it, _ in goesOn.resume(returning: it) }
    }
  }
}

nonisolated private struct Fetched: Decodable { let item: JSON }
nonisolated private struct Answer: Decodable {
  struct One: Decodable {
    let status: String
    let message: String?
  }
  let results: [One]
}

@MainActor @Observable final class SharedLink {
  enum State: Equatable {
    case looks
    /// A page of the library.
    case page(Entry)
    /// Any other site.
    case site(String)
    case saved(String)
    /// What is wrong, and why.
    case no(String, String)
  }
  private(set) var state = State.looks
  private(set) var isWorking = false
  /// What came of a press that did not work out.
  private(set) var wrong: String?
  private let server: Server?
  private var link: URL?

  init() {
    guard let account = Account.kept(in: Standards.shared) else {
      server = nil
      state = .no("Connect Cascade first", "Open it once, and tell it where your Cascade is.")
      return
    }
    server = Server(
      Connection(address: account.address, token: account.token, transport: Wire.Network()))
  }

  func isNoLink() {
    if server != nil {
      state = .no("There is no link in it", "Cascade saves pages with an address.")
    }
  }
  func look(for link: URL) async {
    self.link = link
    guard let server, let host = link.host() else { return }
    let isLibrary = ["wikipedia.org", "wikidot.com", "scpwiki.com", "scp-wiki.net"]
      .contains { host == $0 || host.hasSuffix("." + $0) }
    guard isLibrary else {
      state = .site(host.hasPrefix("www.") ? String(host.dropFirst(4)) : host)
      return
    }
    let name = Self.name(of: link)
    do throws(Trouble) {
      let all = try await server.catalogue(words: name.replacing("_", with: " "))
      let found =
        all.first { URL(string: $0.url).map(Self.name) == name }
        // (a page of the library is called by its number: "scp-173" is SCP-173)
        ?? all.first { $0.title.lowercased() == name }
      if let found {
        state = .page(found)
      } else {
        state = .no("Cascade doesn’t know this page", "It is not in your server’s library.")
      }
    } catch {
      state = .no("Nothing was saved", Self.why(error))
    }
  }
  private static func name(of link: URL) -> String {
    (link.path(percentEncoded: false).split(separator: "/").last.map(String.init) ?? "")
      .lowercased()
  }

  /// True when it is done.
  func save() async -> Bool {
    guard !isWorking, let server else { return false }
    isWorking = true
    wrong = nil
    defer { isWorking = false }
    do throws(Trouble) {
      switch state {
      case .page(let entry):
        let got = try await server.connection.act(
          "POST", "catalogue/fetch", sending: ["key": .text(entry.key)] as JSON, as: Fetched.self)
        guard let id = got.item["id"]?.text else { throw Trouble.notUnderstood }
        let note = Note(at: Moment(Date()), .keep(id, true))
        let answer = try await server.connection.act(
          "POST", "notes", sending: ["notes": .list([.object(note.row)])] as JSON, as: Answer.self)
        if let no = answer.results.first, no.status == "refused" {
          wrong = no.message ?? "Your server refused it."
          return false
        }
        state = .saved("Saved")
      case .site:
        let new = try await server.add(source: link?.absoluteString ?? "")
        state = .saved("Added \(new.title)")
      default: return false
      }
      return true
    } catch {
      wrong = Self.why(error)
      return false
    }
  }
  private static func why(_ error: Trouble) -> String {
    switch error {
    case .noSignal: "No signal. Try again when there is."
    case .signedOut: "The token was stopped. Open Cascade to change it."
    case .unanswered: "No answer came. It may be in Cascade all the same."
    case .refused(let no) where !no.message.isEmpty: no.message
    default: "Your server can’t be reached."
    }
  }
}

struct SharePage: View {
  let model: SharedLink
  let done: () -> Void
  @State private var isSlow = false

  var body: some View {
    VStack {
      Spacer(minLength: 40)
      VStack(spacing: 0) {
        sea.frame(height: 112).accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 4) {
          Text(title).font(Face.name(24, .title2)).foregroundStyle(Tone.ink)
            .accessibilityAddTraits(.isHeader).accessibilityIdentifier("shared-title")
          Text(about).ui(15, .regular).foregroundStyle(Tone.soft)
          if let wrong = model.wrong {
            Text(wrong).ui(14, .medium).foregroundStyle(Tone.wrong).padding(.top, 4)
          }
          keys.padding(.top, 14)
        }
        .fixedSize(horizontal: false, vertical: true)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
      }
      .background(Tone.sheet)
      .clipShape(.rect(cornerRadius: 38))
      .padding(.horizontal, 10).padding(.bottom, 10)
    }
    .task {
      // (what is quick is not said to take time)
      try? await Task.sleep(for: .milliseconds(120))
      isSlow = true
    }
    .onChange(of: model.wrong) {
      if let wrong = model.wrong { AccessibilityNotification.Announcement(wrong).post() }
    }
  }
  private var title: String {
    switch model.state {
    case .looks: isSlow ? "Looking for it" : " "
    case .page(let entry): entry.title
    case .site(let host): host
    case .saved(let words): words
    case .no(let words, _): words
    }
  }
  private var about: String {
    switch model.state {
    case .looks: isSlow ? "Your server is asked." : " "
    case .page(let entry):
      [says(entry), entry.minutes.map { "\($0) min" }].compactMap(\.self).joined(separator: ", ")
    case .site: "A source: what is new on it comes to Browse."
    case .saved: "It is in Cascade."
    case .no(_, let why): why
    }
  }
  private func says(_ entry: Entry) -> String {
    return [Finder.name(entry.kind) + (entry.author.map { " by \($0)" } ?? ""), entry.grade]
      .compactMap(\.self)
      .joined(separator: ", ")
  }
  @ViewBuilder private var keys: some View {
    switch model.state {
    case .page: pair("Save it")
    case .site: pair("Add it")
    case .no: key("Close", isMain: false, action: done)
    case .looks: key("Not now", isMain: false, action: done)
    case .saved: EmptyView()
    }
  }
  private func pair(_ verb: String) -> some View {
    HStack(spacing: 10) {
      key("Not now", isMain: false, action: done).disabled(model.isWorking)
      key(model.isWorking ? "Saving" : verb, isMain: true) {
        Task {
          guard await model.save() else {
            UINotificationFeedbackGenerator().notificationOccurred(.error)
            return
          }
          UINotificationFeedbackGenerator().notificationOccurred(.success)
          try? await Task.sleep(for: .milliseconds(700))
          done()
        }
      }
      .disabled(model.isWorking).accessibilityIdentifier("save-shared")
    }
  }
  private func key(_ name: String, isMain: Bool, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(name).ui(16.5, .bold).foregroundStyle(isMain ? Tone.onDeep : Tone.ink)
        .frame(maxWidth: .infinity, minHeight: 50)
        .background(isMain ? Tone.deep : Tone.line, in: .capsule)
    }
    .buttonStyle(.plain)
  }
  /// A small sea that stands still: the sheet is there for a moment alone.
  private var sea: some View {
    ZStack(alignment: .bottom) {
      Tone.ground
      WaveShape(length: 190, height: 9).fill(Tone.peri.opacity(0.6)).frame(height: 62)
      SmallBoat(size: 38).offset(x: -40, y: -42)
      WaveShape(length: 160, height: 9, moved: 60).fill(Tone.peri).frame(height: 44)
      WaveShape(length: 150, height: 8, moved: 20).fill(Tone.sea).frame(height: 22)
    }
  }
}
