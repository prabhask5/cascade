# What moves in Cascade

Everything is drawn from the time alone, in the board's numbers. It rests where `\.isSeen` is false and while the app is away, and with Reduce Motion or `-still` it stands still.

## Seas: `SeaView`, `SeaModel`

```swift
@State private var sea = SeaModel()
SeaView(.lock, model: sea).ignoresSafeArea()
```

| Scene                                                                                         | Where                                                           |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `.lock`, `.connect`, `.ask`                                                                   | Lock and setup, connecting, the sheet for the web passcode      |
| `.falls`                                                                                      | The first copy: three pools, white water over their edges       |
| `.player`                                                                                     | The player, by the colours of dawn                              |
| `.pull`                                                                                       | Browse, pulled down                                             |
| `.saved`, `.finished`, `.seen`, `.list`, `.here`, `.sources`, `.archive`, `.nothing`, `.calm` | The empty pages                                                 |
| `.passing`                                                                                    | A strip with a boat that goes by: something is being looked for |
| `.storm`                                                                                      | Rain and lightning: something was refused                       |
| `.film`                                                                                       | The opening alone; `Film` moves it                              |

What a page tells its sea:

|                                   |                                                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `digits(2)`, `wrong()`, `right()` | The boat goes further with each digit, is thrown back, sails off                                                 |
| `looking(true)`                   | Face ID looks: a light goes along the water                                                                      |
| `lamp(true)`                      | The lighthouse is lit: the address is right                                                                      |
| `step(1)`                         | The boat goes down a fall, 0 to 2                                                                                |
| `loudness`                        | The height of the waves, 0 to 1. It draws no page anew. How the phone is held every sea reads by itself (`Lean`) |
| `leaves()`, `returns()`           | The boat of a pull                                                                                               |

`SeaPress` draws them with `Sea.metal`; one for the app, made beside the main thread (`SeaPress.make {}`). Where there is no graphics chip (`canDraw`), `SeaState.draw` draws the same flat. Glass over a sea has real water to bend, so a sea lies under it and never beside it.

## The opening: `OpeningView`

```swift
OpeningView(
  land: { desk.land }, waits: store.stage == .opening, isLocked: { lock.isLocked },
  tells: { cue in … }
) { opening = false }
```

2.6 seconds over the whole screen, on every cold start and never on coming back; a tap skips it. From 1.4 s on the page is seen behind the water, so it has to be there: until `waits` is false the film stays under water, and the water goes on. `land` is asked until the boat leaps, in points on the screen; nil: the middle of the bar. `tells` says when the bar rises and the cards are dealt (2100) and when the boat is down (2440); a tap says both at once. With the lock on the film ends under water. Sounds and haptics follow the film's own time. `Film.step(ms:_:_:)` and `Film.boat` give any moment to a test.

## Places, and what is in the air: `Places`, `Flights`

A card says where it lies with `.spot(spot)` and is known by its story with `Lies`. Nothing is measured while one scrolls: the place is asked when something needs it (`desk.places.find`). A card whose page is open or that flies keeps its room and is not seen (`isOut`).

`Flights` has what is in the air: a card that folds into a boat (`FoldView`, 1.5 seconds, its sheet is a picture of the card itself), one pushed off the table (`Push`), one on its way to Saved (`ToSaved`). Each is drawn from its own time (`Turning`); Undo turns the boat round where it is, or brings it back from where it sailed to. `Entrance` is how a card comes in: dealt, or back from its side.

## Sounds and haptics: `Sounds.shared`, `Haptics.shared`

`play(.fold)`, `play(.tick)`. Both are off by their switch in Settings (`isOn`). Sounds are made once (`prepare()`), from paper, water and one wooden instrument (`Recipe`); they keep to the silent switch, lie over what plays, and are quiet while an episode does (`isQuiet`). `letGo()` before an episode plays.

## Elsewhere

The waves at the foot (`FootWaves`) are in `Frame/Foot.swift`: three pictures that Core Animation slides. The river with the boat is `River` in `Shared`, `LiveRiver` where it runs. The icon's layers are `Icon.icon`.

## Looking at it without a Mac

Nothing in `Sea.swift` needs an iPhone, so a test can ask for the water, the boat and the fold at any moment. What one frame gives to the pens is at most 4 KB each (`setVertexBytes`): the rain is the largest, at 3.7 KB.
