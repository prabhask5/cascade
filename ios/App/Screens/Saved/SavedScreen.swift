import Core
import SwiftUI

@MainActor @Observable final class SavedModel { var showsFinished = false }

/// What was saved, and what is finished.
struct SavedScreen: View {
  let desk: Desk
  let model: SavedModel
  private var library: Library { desk.library }

  var body: some View {
    ZStack(alignment: .top) {
      ScrollViewReader { to in
        ScrollView {
          VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
              PageTitle("Saved").id("top")
              RoundKey(.gear, "Settings") { desk.show(.list) }.offset(y: -6)
            }
            .padding(.top, 4)
            LazyVStack(alignment: .leading, spacing: 0, pinnedViews: .sectionHeaders) {
              Section {
                content
              } header: {
                Chips(
                  [
                    (false, "Saved \(library.savedCount)"),
                    (true, "Finished \(library.finishedCount)"),
                  ],
                  chosen: model.showsFinished
                ) { new in
                  Haptics.shared.play(.tick)
                  Sounds.shared.play(.drop)
                  withAnimation(Move.house(450)) { model.showsFinished = new }
                }
                .padding(.bottom, 14)
              }
            }
          }
          .padding(.horizontal, Measure.margin).padding(.bottom, Measure.foot)
        }
        .scrollIndicators(.hidden)
        .onScrollGeometryChange(for: CGFloat.self) {
          $0.contentOffset.y + $0.contentInsets.top
        } action: {
          _, y in
          desk.bar.scrolled(to: y)
        }
        .onChange(of: desk.bar.tops) {
          if desk.tab == .saved { withAnimation(Move.page) { to.scrollTo("top", anchor: .top) } }
        }
      }
      FootWaves()
    }
    .background(Tone.ground.ignoresSafeArea())
  }
  @ViewBuilder private var content: some View {
    let all = model.showsFinished ? library.finished : library.saved
    if desk.store.stage == .opening {
      BlankTable()
    } else if all.isEmpty {
      if model.showsFinished {
        EmptyPage(
          .finished, "Nothing is finished yet",
          "What you are done with lives here and nowhere else.")
      } else {
        EmptyPage(
          .saved, "Nothing is saved yet",
          "Touch the bookmark of a story, or hold its card in Browse. It stays here until you take it out, also when it is read."
        )
      }
    } else {
      Table(items: all, height: \.guessedHeight) { story in
        Card(story: story, desk: desk, ribbon: !model.showsFinished, read: story.isFinished)
          .transition(.scale(scale: 0.9).combined(with: .opacity))
      }
    }
    SmallPrint(
      model.showsFinished
        ? "Finished things live here and nowhere else. They never come back to Browse."
        : "What is saved is out of Browse. When it is read it is under Finished too."
    )
    .padding(.top, 14)
  }
}
