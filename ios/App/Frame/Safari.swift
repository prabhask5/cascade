import SafariServices
import SwiftUI

/// A page of the web, in Safari's own sheet.
struct SafariSheet: UIViewControllerRepresentable {
  let url: URL
  func makeUIViewController(context: Context) -> SFSafariViewController {
    SFSafariViewController(url: url)
  }
  func updateUIViewController(_ page: SFSafariViewController, context: Context) {}
}
