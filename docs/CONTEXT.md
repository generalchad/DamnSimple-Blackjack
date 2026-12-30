# CONTEXT

This guide follows a round from the betting panel to settlement and reload.
For a specific change, start with the [file map](TASKS.md#file-map). See
[engineering rules](ENGINEERING.md), [debugging recipes](TOOLS.md) and
[release status](ROADMAP.md#4-where-we-are) for the rest.

## 1. What this is

**Damn Simple Casino**, a browser game built with TypeScript, Babylon.js, and
Babylon GUI. The player walks a 3D casino floor and sits down at Blackjack,
Baccarat or a slot machine. Solo play keeps funds and the current round in
`localStorage` with no server, account, or network dependency. The repository and
the saved games keep the name Blackjack, which the game had first. An optional self-hosted multiplayer service (`server/` and
`src/multiplayer/`, `ROADMAP.md` M11) lets a site operator offer open
multi-seat tables alongside untouched offline solo play.

- **Goals:** a readable 3D table, a responsive 2D interface, correct and
  testable house rules, persistent funds and round, installable web/desktop/mobile
  delivery (PWA first, native wrappers ready), optional self-hosted open tables
  with zero solo regressions, a clean boundary around general-purpose "Damn
  Simple" table/card modules for the games still to come (`ROADMAP.md` M13–M21),
  and a codebase a contributor can change without holding the animation flow in
  their head.
- **Non-goals (for now):** real-money play, mandatory accounts, centrally
  hosted matchmaking, or a second rendering backend.

The npm project is nested one level below the Git root, alongside the optional
`server/` package:

```
DamnSimple-Blackjack/                  Git root: readme.md, docs/, AGENTS.md
├── DamnSimple-Blackjack/              client npm root: package.json, tsconfig.json
│   └── src/                           browser application and shared MP core
└── server/                            optional multiplayer Node 24 service
```

All npm commands run in the nested folder.

## 2. Current status

[CI](../.github/workflows/ci.yml) runs on pull requests and pushes to main.
The [feature index](ROADMAP.md#7-feature-index) distinguishes implemented
features from release blockers. The [manual checks](TASKS.md#v-awaiting-manual-check)
record exactly what passed on software WebGL, what failed and what still
needs a real device. A passing mid-hand reload does not cover a reload
while a card is moving.

## 3. Architecture

```mermaid
flowchart TD
    Boot["Game · index.ts"] -->|loads its file| Floor["CasinoFloorScene"]
    Floor -->|Sit Down| Boot
    Boot -->|loads its file| Scene["GameScene"]
    Boot --> Hud["HudHost and Settings"]
    Hud -->|keys and scale| UI["GameUI and panels"]
    Scene --> UI
    Scene --> Table["TableEnvironment and DeckVisual"]
    Scene --> Controller["GameController"]
    Scene --> Debug["DebugManager"]
    UI -->|actions| Game["BlackjackGame"]
    Debug --> Game
    Controller -->|registers sink and callbacks| Game
    Controller --> Visual["CardVisualizer"]
    Controller -->|refreshes| UI
    Game --> Actions["GameActions and actions/"]
    Game --> Rules["Pure rules"]
    Actions --> Rules
    Actions --> Cards["HandManager and Deck"]
    Actions --> Funds["PlayerFunds"]
    Actions --> Store["GameStorage"]
    Funds --> Store
    Store --> KV["KeyValueStorage"]
```

Arrows show who constructs or calls whom. While a card moves, the model
waits for the interface supplied by the controller. [Section 6](#6-animation-flow)
traces that return path. The model and rules run in Node without any scene.

### Layer responsibilities

- **`src/index.ts`** — `Game`, the browser bootstrap. Loads the
  Blackjack file, creates the engine, the one Babylon `Scene` and the `HudHost`,
  loads quality and UI-scale settings,
  builds the `GameScene` for the solo or online table, holds the player's
  `FloorConnection` and any active `OnlineClient` and `OnlineTableSession`, saves and applies changes made in
  Settings, and owns the render loop.
- **`src/scenes/`** — the 3D tables. `GameScene` puts one table in the shared
  scene: the solo or online session, visuals, UI, debug manager, and controller.
  Everything a table draws hangs from one node, its `stationRoot`, and every
  position is measured from there. Moving the root moves the whole table, camera
  and lamp included, so code that needs a world position, such as a seat badge
  or a camera distance, must go through the root.
- **`src/scenes/floor/`** — draws the casino floor for `CasinoFloorScene`, where every
  visit starts, and for the map editor. `FloorModel` puts the whole
  still floor together, and draws only the rooms or the stations again when the map
  changes. Painting textures is the slow part, so a `TextureShelf` keeps each one
  under a name that says everything about the picture. `RoomShells` draws the
  rooms and `NookShells` the nooks in them, both with the materials and lamps of
  `RoomFittings`. `RoomPictures` paints their wallpaper and ceilings, `OutdoorShells` the
  sky, hedges, fences and the outsides of buildings, `NeonSigns` the signs
  over the doorways, `NeonLights` neon words and chasing bulbs, and `StationShells` a still model of every table and cabinet,
  joined by material so that each kind draws in a few calls. `SignDesigns` holds the shape,
  letters, colours and bulbs of each room's sign, and `SignPicture` paints it with the cut-outs
  of `SignEmblems` and the words of `SignLettering`. Colours, sizes and
  places come from `src/casino/floor/`, in metres. `FloorKit` makes every
  mesh and material and removes them all. The Blackjack tables use `TableModel`, the
  table players sit at.
  `FloorPeople` draws the player's own figure and the other visitors on the same floor, also while the player
  sits. `VisitorWalk` walks each visitor smoothly to the place that the server told of last.
  `WalkControls` turns keys, the mouse, taps and drags into calls on `FloorWalker`, which holds
  where the player stands and looks. `MouseLook` turns the player's head with the mouse on the floor and at the cue
  and darts tables. The browser hands the mouse over only after a click or a walking key. Until then the head follows the free
  cursor, and it does so for good in a browser that refuses, or where a caught mouse reports nothing. It frees the mouse
  for dialogs and seats, and takes it back after them. `FloorTap` works out what a tap landed on from
  the floor plan alone, so no floor mesh is ever picked. `BehindView` keeps the camera that shows the
  player from behind out of the walls. Where there is no room for it, the player sees with their own eyes. With reduced motion, a tap
  moves the player there at once.
  Each floor has its own `LevelView`. The camera and HUD stay while the elevator
  swaps views behind closed doors. `CarPanel` knows where the car's buttons are, and
  `ElevatorCall` walks the player up to one and presses it, also when they chose the floor in the dialog. A failed draw disposes the unfinished view,
  so the same doors can reopen and offer another try. With reduced motion
  the doors switch between closed and open in one step.
  The floor stays in place while the player sits at a table. Sitting down asks `Game`
  for the game's code, then for a real `StationScene` where the still model stands, hides the model, and moves
  the floor's camera into the table's view with `CameraGlide` before the table's own
  camera takes over. Standing up does the same backwards. The floor map skips the walk:
  it stands the player at a station, or seats them there. At a table it leaves first,
  and only between hands (`isBetweenHands`). A `?game=` link in the address does the
  same once, but a solo hand under way or a seat at an open table comes first. The
  floor's meshes are on `FLOOR_LAYER`, so the floor's lights and the table's never
  add up. `SeatMemory`
  keeps the seat in the tab's `sessionStorage`, so that a player who reloads is back
  at the table, and within the reconnect grace online.
- **`src/scenes/components/`** — `CardVisualizer` coordinates
  `CardMeshFactory`, `CardTextureCache`, `CardLayout` and `CardAnimator` for
  solo play. Clearing the table keeps card materials and textures loaded; a
  quality change or leaving the table disposes them. Online, `MultiSeatModel`
  and `SeatArcLayout` place cards at fixed numbered spots. `MultiSeatCardVisualizer` deals to those spots and lets
  viewers inspect a neighbour's split hands. `OnlineGameController` passes
  the assigned seat to `TableEnvironment`. `SeatCamera` is the view from above that
  seat, with room for the action buttons. A private assignment
  can arrive after a public snapshot, so it updates the camera and tap targets
  without replaying the deal. `OnlineEventPacer` spaces the dealer's flip and
  draws so they play before settlement.
  Other components include `TableModel` and `TableEnvironment` (1960s Vegas half-moon
  felt, padded leather armrest, dealer edge, chip rack and discard holder,
  casino carpet, hanging lamp, camera, and the skirt and pedestals that only
  someone walking the casino floor will see),
  `DeckVisual` (the deck, a stack as tall as the shoe is full),
  `BetVisualizer` (each solo hand's stake, winnings and insurance as chip stacks),
  and `GameController` (the solo mediator between model callbacks and visuals/UI).
  `BetVisualizer` reads the model every frame and redraws a hand's chips only
  when its bets change. `BetLayout` alone decides where chips sit, from the
  hand anchors `CardVisualizer` reports, so another seat needs only another
  anchor source. `ChipMeshes` makes the chips of every table.
  A table with several betting spots uses `FeltBets`. It draws the chips on each spot,
  marks the chosen one, and turns taps and long presses on the felt into bets.
  `FeltZoneLayout` is its math: which spot a point is on, which one is next to it, and
  how the chips fit inside. `FeltFraming` works out the camera that fits such a felt above
  the buttons, `FeltView` makes it, and `FeltPrint` paints what is printed on the felt.
  Baccarat and Craps use them all. `FeltBets` also shows other players' chips, smaller and at
  the edge of a spot, and `FeltSeats` paints who is at an online table.
  `HandGrip` lets a player take hold of something on a table, shake it and throw it, and
  `DiceVisual` draws dice from the shape in `DieShape`. Neither knows about Craps.
  `FeltLegend.buildFeltLegend` derives the printed felt wording from
  `RulesConfig`, and `FeltTexture` / `ChipTrayTexture` paint the felt and rack.
  In Solo, `TableStatusDisplay` renders the curved, table-integrated status ribbon
  between the payout legend and the insurance band (backed by pure
  `TableStatusArc` and `TableStatusModel`), drawing beneath cards and chips
  with tone-driven 2D felt-surface effects and 3D pop-out bursts on wins.
  `CarpetTexture`, `WalnutTexture` and `DiscardTrayTexture` paint the floor,
  the wood and the discard holder; `CarpetLayout` gives each carpet motif its
  own cell so none overlap. `TableGeometry` cuts the felt's outline and
  sweeps the armrest's cross-section round the arc.
  `DeckStack.deckStackHeight` is the one place the deck's height is computed,
  so a deal starts where the top of the deck is drawn. `CardBackTexture`
  paints the back that the cards and the deck share.
- **`src/ui/`** — Babylon GUI. `HudHost` owns the one screen-sized texture,
  which `GuiRoot` makes and scales, and each `BaseUI` adds a layer to it. It
  outlives every table, opens `SettingsUI` over whichever is there, and passes
  keys to the top one.
  `GameUI` composes `StatusUI`, `NavigationUI`, `BettingUI`, `ActionColumnUI`,
  and (online) `SeatHudUI` over a mode-agnostic `TableSession`.
  `factories/DialogFactory.ts` holds `DynamicDialog`, `CustomPromptDialog`, and
  `ConfirmDialog`; `factories/RecoveryDialog.ts` holds the HTML recovery-code
  dialogs.
  `Theme.ts` is the one palette for panels, dialogs, and table surfaces, on the
  canvas and in the page; `ThemeFonts.ts` loads the bundled display font before
  the first scene, and those of the signs before the casino floor. `Motifs.ts` holds canvas-only Googie shapes shared by
  textures and `factories/GoogieOrnaments.ts`. `factories/ThemedControls.ts`
  builds Babylon GUI panels, buttons, and rows from it, and
  `factories/DialogStyles.ts` is the stylesheet for the HTML dialogs.
  `factories/StationSign.ts` builds the sign at each station of the casino floor, and
  `GameRules` holds how each game is played. `FloorMapMenu` is the casino's floor map,
  which lists every station. It and the rules are HTML dialogs on `ModalDialog`, which
  holds the keyboard until it closes.
  The Concierge opens `Cashier` over the floor. Its services load on demand and
  share the games' rules and the recovery dialogs in Settings. A solo refill reads
  the saved balance again before writing, since another tab may have changed it.
  The button that opens the map is on the floor and at every table.
  `TopBarLayout` keeps that button and the settings button large enough to tap on a
  phone, and clear of the message sign.
- **`server/`** — a separate Node 24 package at the Git root (`node:http`,
  `ws`, `better-sqlite3`, `Dockerfile`). `HttpServer` serves guest cookie
  sessions, hashed recovery codes, and rate-limited chip resets. Valid cookies
  renew even when new guest creation reaches its per-IP or server-wide limit.
  See [RateLimiter](../server/src/http/RateLimiter.ts) for the sliding windows.
  A player on the casino floor has one WebSocket for the floor and for whichever
  table they sit at. `FloorLobby` spreads players over rooms and brings anyone with a
  seat back to the room of their table. `LobbyActor` is one room: it gathers what
  everyone does and sends it to all in one message a few times a second. Others see
  a number made up for the visit and a look worked out from the guest id, never the id.
  A table on the floor is one server table, named by its room and station, and the lobby
  sends how many players sit there. When a table is full, the server offers another.
  A page that says hello without the floor is seated at any Blackjack table, also
  when the floor is full.
  `WsServer` and
  `TableActor` serialize per-table play with atomic save-before-ack SQLite
  transactions via `TablePersistence` and `GuestRepository`. None of these know a
  game's rules: `OnlineGames` lists the games, and each saved table names its own. A
  table saved before that names none and is Blackjack. `scripts/backup-db.ts`
  runs online WAL backups, and `scripts/load-test.ts` plays Blackjack or
  Craps bots against the real service to measure it. At startup the registry numbers new tables above
  both saved tables and retained ledger entries. Retiring an empty table
  removes its snapshot, but its bets still identify it in the ledger. The Concierge's
  chips and the older chip reset both refill a balance, and either one starts the wait for
  both. The Concierge counts live bets as the player's, so it also works during a hand. A chip reset
  is a ledger entry too, so a guest's balance is their starting chips plus their
  entries. Resets from before `MP47` were not recorded, so older guests may not add up.
  Solo play never needs the service, and a site without one makes no requests. After each merge, CI publishes
  the page and the service as one image, which [HOSTING](HOSTING.md) installs.
- **`src/core/`** — the reusable "Damn Simple" core: `Money.ts`
  (integer cents, payout odds and splits), `storage/KeyValueStorage.ts`,
  `storage/CasinoWalletStorage.ts`, and a barrel, `src/core/index.ts`, that
  re-exports the game-agnostic modules from `src/game/` and `src/utils/`.
  `RuleOptions` is how a game lists the rules that players can change, with named
  versions. `SharedBets` names what games have in common when every seat bets on the
  same cards or dice (`SharedBetEngine`), and takes the stakes for them. In `dice/`,
  `Dice` rolls and `DiceMotion` tumbles a die onto a face that was already decided.
  `Toss` turns where a hand was, and when, into a throw or nothing.
  `src/core/__tests__/CoreBoundary.test.ts`
  follows every import from the barrel and fails if one reaches Blackjack code.
- **`src/scenes/seats/`** — players who sit at a table on the casino floor, for Blackjack
  (`BlackjackSeats`) and tables with rounded ends (`RoundEndedSeats`, which Baccarat uses).
  `SeatedCompany` draws the stools and everybody on them, and `SeatHands` moves a player's right
  hand for what they do. `TableEyes` moves the table's camera between the player's own eyes and
  the view from above, which `ViewChoice` remembers in `dsCasino_tableView`, and `Glance`
  lets them look round. `Sight` works out, without Babylon, where to look so that everything
  that matters is between the panels. A table that is not on the casino floor has no seats, only
  the view from above.
- **`src/scenes/figures/`** — the figures that stand for players, on the floor and at the tables.
  A game sketches where the hips, feet, hands and head go. `buildFigure` works out every bone from that, and
  `Mannequins` draws any number of figures with one call for each shape. A sketch has no weight: it says what
  somebody wants. `LivingBody` goes between the two for everybody, and gives them their weight: `Footwork`
  keeps a foot on the floor where it is until the body needs a step, and `Springs` move the hips, the torso and
  the loose hands. A hand that holds something stays exactly where the sketch has it. `Momentum`, in
  `src/casino/floor/`, is how players gather speed and brake. `KeyWalk` walks a player about at a
  table, and `BodyTrail` shows what somebody else does a little late, so that it moves smoothly.
- **`src/scenes/figures/characters/`** — the people that figures can be. `Characters` lists them: a head, a body,
  hair, clothes and a height each. Their models are lofted from rings and their pictures are painted, both by code.
  `BoneFrames` places a character's bones from the `BodyFrame` that `buildFigure` returns, and
  `CharacterBodies` draws one skinned mesh for each person. Hands are the mannequin's, in the character's skin.
  For the player's own eyes the head and the chest shrink to a point in the waist.
- **`src/casino/cast/`** — who is which character. The player's choice is saved, and the floor's connection
  tells it to the others. The server passes it on with the seat that somebody has, so that a table shows the same
  person as the floor.
- **`src/casino/floor/`** — the casino floor as plain data and math.
  `casino-map.json` holds the rooms, doorways, stations and each room's look, in
  metres and degrees. `CasinoFloor` is the floor built from it, and the only module
  that loads the file. `CasinoBuilding` joins the maps by station id, so the
  map menu, links, saved seats and server all use the same addresses. Maps
  travel with the floor bundle for offline play. Until a floor gets games,
  it uses a copy of `landing.json`. `CasinoMap` checks the file and turns an older version into
  the current one. A broken file stops the floor from opening, with an error that
  names the room or station. A room is a list of corners, and a side can bend out
  or in, so two corners make a round room. A room with a hedge or fence instead of
  walls is outdoors. A room can have a ceiling height of its own, and a doorway can be a tall
  archway. A nook is a part of a room with a look of its own, set apart by its carpet, and
  if wanted by low dividers and a lower ceiling (`Q169`). `dressing` in the file is the part a season may
  replace. `StationKinds` is the catalogue of what can stand on the floor: each
  kind's name, size and model. `FloorOutline` tells what is inside a room and
  `FloorPath` follows its sides. Curves are true arcs, so players slide along them
  smoothly, and only drawing splits them into flat pieces. `FloorLayout` cuts the
  doorways out of the walls and places the stations. `MapChecker` goes
  further than reading the file: it lists everything wrong with a map, such as a
  table nobody can reach, with its place, and tells what must be fixed from what is
  only worth a look. The tests of the game and of the server run it on the real map.
  `SpaceChecker` tells where things stand too close for a floor that feels roomy (`Q175`).
  It is apart from `MapChecker`, because today's floors were laid out before that rule.
  `FloorDirectory` lists the stations by room for the floor map, and finds the one that
  a link names. `FloorView` estimates how much is drawn in one view. The
  server loads the floor too, to know its tables and to keep players inside its rooms.
  `FloorMovement` slides a player round walls and tables
  and finds somewhere to stand near a click. `FloorRoute` finds the way round
  whatever stands between the two. `StationTriggers` picks the station
  a player is standing at and facing. `StationPlacement` turns a station's place
  in metres into the position of its root in scene units. The room is drawn to
  the tables' size, so a root is never scaled.
- **`src/casino/motion/`** — moves balls and discs over a flat table (`D25`), for pool and
  crokinole. `FlatSurface` is a table as data: friction, a pull for one that slopes, walls,
  pegs and pockets. `FlatMotion` runs it in fixed steps and tells what touched what, in order.
  Within a step it goes from contact to contact, so a fast piece never passes through a wall.
  `ContactTimes` works out when the next one is. Pieces that lie against each other take a hit
  together (`GroupHit`), or a rack would not scatter. The same shot ends the same to the last digit in
  Node and every browser, so a server can play it and a page can show it again. That holds only
  while the code keeps to arithmetic that all of them round alike, which a test checks.
  A surface with `air` also lets balls hop, fly over each other and leave the table. Only a ball
  that is up has a `lift`, so a shot without a hop runs through the same steps as on a flat table.
- **`src/casino/editor/`** — the part of the map editor that needs no browser.
  `MapSession` is one sitting: the map, what is chosen, undo and redo, and the draft
  that a reload brings back. A change never edits a map but makes a new one
  (`MapEdits`, `RoomEdits`), so undo only has to go back to an older map, and an edit
  that cannot be done gives back the same map. A nook's corners and sides
  change the same way as a room's, but never move the room's. Two rooms that share a wall each hold
  a copy of it, so `SharedWalls` finds the copies and they change together, and
  doorways move along. `RoomFit` cuts a new room to fit round its neighbours.
  `PartMoves` turns drags and arrow keys into edits and snaps them, `MapTools` adds
  new things, and `PartSettings` lists what can be typed in or done for each part.
  `RoomLooks` changes how a room looks and holds the ready-made colour schemes.
  `MapWriter` writes a map
  the way the file is laid out by hand, so that Git shows only the lines that changed.
  `PlanView` and `PartOutlines` are the math of the plan, and `EditorEyes` walks or
  flies through the casino.
- **`src/scenes/slots/`** — the mechanical slot machine a player sits at, for `SlotScene`.
  `CabinetLayout` holds its sizes in metres, says what a player points at, and works out
  what they see, so that the buttons on the console stay large enough on a small screen.
  `SlotCabinet` builds it. `CabinetShell` has the parts that the still models on the floor
  share, and `CabinetArt` the pictures, so sitting down changes nothing. `PayGlass` turns
  the pay table into what the glass above the reels shows. `ReelMotion` gives the wheels
  their weight and `SlotReels` draws them. `HandlePull` is the handle with its spring: how
  hard it is pulled decides how fast and how long the wheels turn, and never where they
  stop. `LampShow` says how bright each lamp is, and never flashes one more than three
  times in a second. `SlotArms` and `SlotPlayer` are the player's own hands and body, and
  `CabinetTouch` reads the mouse or finger. `TapHands`, `MachineEyes`, `CabinetBlock` and
  `SlotLamps` serve the touch screen machine too.
- **`src/scenes/touchslot/`** — the touch screen machine, for `TouchSlotScene`. `TouchLayout`
  says where everything on the screen is, and `TouchArt` paints it, for the real machine and
  for the still one. `TouchMotion` plans a spin, and keeps the last reels in suspense when two
  moons have already landed. `WinShow` says how large a win is celebrated.
- **`src/scenes/baccarat/`** — the Baccarat table a player sits at, for `BaccaratScene`.
  `BaccaratLayout` says where everything lies and how wide the camera looks, so that the
  felt fills the screen above the buttons. `BaccaratTable` builds it, and
  `BaccaratFelt` paints the print, the scoreboard and the signs. `CoupMotion` plans when
  each card leaves the shoe and turns over, and `BaccaratCards` shows any moment of that
  plan, which is how a press can hurry the deal. The still table on the floor has the
  same shape and print, so sitting down changes neither.
- **`src/scenes/craps/`** — the Craps table that players stand round, for `CrapsScene`.
  `CrapsShape` holds its sizes and `CrapsLayout` says where every spot and the puck lie.
  `CrapsTableModel` builds the walls and the rail, for the still table on the floor too.
  `CrapsPlaces` says where each seat stands and reaches. `DiceArm` moves the hands of one
  player: they rest on the rail, move chips, and take the dice, shake them and throw them.
  `CrapsStance` turns that into a whole body and `CrapsPlayers` draws everybody.
  `DiceToss` plans a flight for any hand, any toss and any numbers, in which the dice never touch
  each other or go through a wall. `CrapsDice` shows it, and `CrapsEyes` decides what the player
  sees: the bets, the end of the table, or the dice where they stop.
  `FeltChips` turns everyone's bets into the chips on the felt.
  `CrapsFelt` paints the print, which follows the rules in play.
- **`src/editor/`** — the map editor's page, on the dev server only (`?editor=1`).
  `PlanPanel` is the plan, drawn as SVG, and `CasinoView` the 3D casino beside it.
  `PartPanel` shows the settings of what is chosen, `ProblemList` what `MapChecker`
  finds, and `ToolBox` holds the tool in hand for both views.
  They never talk to each other: both show the `MapSession` and change it.
  `MapFileClient` opens and saves the file through `scripts/map-file-server.js`,
  which the dev server runs. That accepts only a page it served to this computer,
  only a map the game can read, and only if the file is still the one that was
  opened. The editor must not load `CasinoFloor`, or each save would reload the page.
- **`src/games/<id>/rules/`** — pure rules of the casino games. In `slots`,
  `SlotMachines` describes each machine as data (reels, lines and pay table) and
  `SlotSpin` works out what a set of stops pays. The stops alone are enough to show
  a spin again. `SlotEngine` plays a machine: it takes the stake and pays the win in
  one step, so there is never a spin that is paid for but not settled.
  `SoloSlotSession`, beside the rules, runs it with the solo wallet. In `baccarat`,
  `Coup` deals the two hands by the drawing rules and `BaccaratBets` settles the bets.
  `BaccaratTableEngine` is a table with any number of seats. Players' balances are not
  part of it. In `craps`, each bet is one row in `CrapsBets` that says when it is open,
  what a roll does to it and what it pays. `CrapsTableEngine` holds the point and
  the bets that a roll has not decided, and `CrapsRules` lists what players can change.
  A saved table that cannot be right gives back the stakes that can still be read.
  `SharedBetSession` is one player's place at a table where everyone bets on the same cards
  or dice. A scene plays it without knowing whether the table is in the page
  (`SoloSharedBetSession`) or on the server (`OnlineSharedBetSession`), and only shows
  other players and the clock if `online` is there. The solo one plays with one seat. It keeps
  the solo wallet, and saves the rules with the table when they are not the standard ones.
  Rules change only while no bet is undecided. The wallet and the table are two
  writes, so the one that is good for the player goes first.
  `CrapsText` puts the rules in play into words. In `pool`, `darts` and `crokinole`, a `MatchEngine`
  (`src/core/Match.ts`) says whose turn it is, what a move does and how the computer plays.
  `MatchSession` is a match without saying where it is played: `SoloMatchSession` keeps it in the
  page and saves it, and `OnlineMatchSession` follows the server's. Nothing loads the games below yet. In `dice`, `SicBo` and `ChoHan`
  list each bet and the odds a roll pays it, and `DiceBets` settles them. In `holdem`,
  `SevenCardEvaluator` turns the best five of up to seven cards into a number
  that compares in poker order, and `PotManager` builds and pays side pots.
- **`src/game/`** — the model and rules. `Card`, `Deck`, `HandManager`,
  `PlayerFunds`, `GameStorage`, `GameState`, `BlackjackGame`, `TableSession`,
  `SoloTableSession`, and `GameActions` (which coordinates
  `actions/DealingSequencer`, `actions/PlayerActions`, `actions/DealerAI`, and
  `actions/RoundSettlement`).
- **`src/game/rules/`** — pure rule functions. No Babylon, DOM, storage, or
  scene imports.
- **`src/multiplayer/`** — modules shared by the browser and the
  optional [multiplayer service](ROADMAP.md#m11-optional-multiplayer-open-tables-in-progress)
  (`ROADMAP.md` D14). `Chips` turns the shared Blackjack payouts into exact
  integer cents. `ServerShoe` is the service's private shoe: it shuffles with an injected RNG, checks capacity before a round, and
  serializes for restarts. `Protocol` defines the wire messages and validates
  untrusted client input; a face-down card crosses the wire only as an opaque
  id. `FloorProtocol` holds the messages of the shared floor. None of them has a field for
  free text. `TableTypes` defines the authoritative multi-seat table record, seat/hand
  types, clock port, and deterministic ledger entry ids. `TableEngine` owns
  seating and betting, `TableRoundFlow` owns the deal, shared insurance, turns,
  dealer play and settlement on top of `TableShared`, `TableViewBuilder`
  projects public snapshots and private legal actions, `TableSerializer`
  validates restart snapshots. All of that is Blackjack's, and `BlackjackTableGame` offers
  it to the service as a `TableGame`: how to seat a guest, act, run out a timer, save, and
  show a table. `SeatRegistry` routes guests across tables of every game.
  `MatchTableGame` does the same for any game with a `MatchEngine`: `MatchTable` is the saved
  table, `MatchTableRun` carries out one change to it, and `MatchProtocol` holds its messages. The
  match waits for a player who drops out, and then the others choose how it goes on.
  `SharedBetTableGame` does it for any game with a `SharedBetEngine`:
  `SharedBetTable` is the saved table with its rules, `SharedBetTableRun` carries out one
  change to it, and `SharedBetProtocol` holds its messages. A player sends all their bets
  each time one changes, so what they had down when a connection dropped still counts.
  Betting closes after 15 seconds, or once everyone connected is ready. `CrapsTableGame`
  adds taking turns to throw. The server draws the dice when the throw arrives, and the
  toss only tells the browsers how they fly. A slow or dropped shooter is thrown for. A
  dropped player keeps the seat while a bet of theirs is undecided. Leave gives back the
  bets that can come down, and the rest are played out. `SharedBetSnapshotReducer` applies
  the events. A round that nobody bet on does not count against a player who sat it out.
  A visit to the Cashier starts only after the server saves the reservation.
  The browser keeps the seat in the tab and lets go of the table. The table skips
  the reserved seat for betting and idle checks. Rejoining cancels the hold,
  and a server restart preserves its original deadline.
  A player who drops or reloads during their own turn gets the reconnect time to
  come back, once a turn. A phone that loses its signal closes no socket, so the
  same applies when a new connection takes over the acting seat.
  `MultiplayerBoundary.test.ts` keeps browser globals, browser adapters,
  solo sessions, rendering and server dependencies out of shared code.
- **`src/online/`** — browser adapters for the optional service.
  `OnlineClient` manages the WebSocket. It ignores the close code and reconnects
  after every lost socket, unless the player left online play, a server message
  such as `table_busy` told it to stop, or the handshake kept failing.
  `FloorConnection` joins the shared floor as soon as the page opens, and quietly tries
  again whenever that fails. It gives `OnlineClient` a stand-in for a socket that shares
  the floor's real one, so a table works the same with either. It also keeps the other visitors in the
  player's room. Each place that is sent names its floor of the building, because the floors share their coordinates. The
  server seats whoever joins, so closing a socket never keeps a guest away. The
  client drops message types it does not know, so the server can add one without
  a `PROTOCOL_VERSION` bump. `OnlineHttpClient` handles HTTP requests.
  `OnlineTableSession` exposes the Blackjack table to the UI, and `OnlineSharedBetSession`
  the table of any game with shared bets. The second shows a bet at once and sends quick taps as one
  message. It puts the bets back if the server refuses them, and tells of a round only once the
  next one is open. `OnlineClient` itself knows no game: each session names the messages it reads.
  `ClientConfig` reads the service address
  from `<meta name="dsb-multiplayer-url">` or build configuration without
  network requests, and `sw.js` leaves live API and WebSocket traffic to the
  network.
- **`src/debug/`** — `DebugManager` exposes the model and scene to DevTools,
  and `DebugDialogs` holds the debug HTML dialogs. `GameScene` loads
  `DebugManager` dynamically in development only so production omits it and
  its `window` globals. See [browser diagnostics](TOOLS.md#2-browser-diagnostics).

## 4. Domain model (`src/game`)

### Card and deck

- `Card` holds a `Suit`, a `Rank`, a `faceUp` flag, and a unique id. Blackjack
  card valuation (`11` for Ace, `10` for face cards) lives in
  `HandEvaluator.getCardValue(card)` so `Card` stays game-agnostic.
  `flip()` toggles the flag and awaits `onFlip`; `setFaceUp()` changes the flag
  without notifying. Every card created or restored goes through
  `HandManager.registerFlipCallback` so the visualizer hears about flips.
- `Deck` builds `numDecks` copies of 52 cards, shuffles with Fisher-Yates, and
  draws from the end. It resets when fewer cards remain than the threshold it was
  given; `BlackjackGame` passes `MIN_CARDS_BEFORE_SHUFFLE`. Debug-only methods set the shoe to all 2s or draw a named
  card.
- `HandManager` fans a flip out to registered listeners. The card only
  needs one callback, even if several subscribers must finish work.

### Funds and storage

- `PlayerFunds` takes a `FundsStorage` port and a starting balance, saves after
  every change, refuses amounts that are negative or not finite, and refuses to
  deduct more than the balance. `BlackjackGame` gives it `GameStorage` and
  `DEFAULT_FUNDS`.
- `CasinoWalletStorage` holds the solo balance every casino game will share, and
  one saved round per game under `dsCasino_round_<gameId>`. The balance stays
  under Blackjack's old `damnSimpleBlackjack_funds` key, in chips, and becomes
  cents only when read. That keeps a single copy, which older versions can still
  read. `GameStorage` loads and saves Blackjack's funds through it.
- `GameStorage` owns Blackjack's save format and reads the legacy single-hand save
  when the multi-hand entry is absent. Its `KeyValueStorage` handles the
  prefix and raw reads and writes. An invalid active-game snapshot clears only
  the round keys while keeping funds and settings. See
  [restoration](#7-persistence-and-round-restoration) before changing either
  the format or the order of writes.

### `BlackjackGame`

The [facade](../DamnSimple-Blackjack/src/game/BlackjackGame.ts) owns the
hands, including which one is active. Each `PlayerHandInfo` has its own
stake and outcome. A hand can be finished with player actions and still be
waiting for the dealer to determine its result. Do not treat a stand as a win.

Use the visible score for the table. The dealer logic needs the full
`HandScore`, including whether an Ace still counts as eleven. Numeric score
accessors discard that distinction.

### `GameActions` and `src/game/actions/`

1. `GameUI.onConfirmBet` clears the old visuals and calls `startNewGame`.
   `GameActions` checks the stake, enters `Dealing`, creates the first hand,
   deducts the stake and saves before the first card moves.
2. `DealingSequencer.runInitialDealSequence` deals the dealer's hole card,
   the player's first card, the dealer's upcard and the player's second card.
   Its `checkInitialBlackjack` reveals the hole card for a player natural
   and pays or pushes. Otherwise it checks insurance and passes control to
   the player. The dealer does not peek before a double.
3. `PlayerActions` handles the active hand. A split costs a matching stake.
   The second card moves into a new hand. The original hand gets a replacement
   now, and the new hand gets its second card when it becomes active.
4. `GameActions.proceedToNextActionOrEndGame` skips resolved hands. On the
   next hand it waits for the new layout before dealing. After the last hand
   it reveals the hole card. If no hand is still `InProgress`, it settles
   insurance on the opening pair and ends the round. A dealer natural also
   ends play immediately. Otherwise `executeDealerTurn` plays out the dealer
   hand for comparison, including against players who stood.
5. `DealerAI.executeDealerTurn` asks `DealerRules` whether to draw after
   each card. `RoundSettlement` handles a dealer bust or compares the hands
   at stand, both through `HandOutcome.evaluateHandOutcome`, which pairs each
   hand's result with its payout. `Payouts` returns the **total credit**, including any returned
   stake. Adding the stake again would pay twice. Every path ends with
   `RoundSettlement.finishRound` so the saved result reflects the settled
   hands even when all split hands busted.

### Insurance

`GameActions` tracks whether an offer is open, whether the player has
decided and how much was staked. A zero stake alone cannot tell the UI
whether to show the offer again. `BlackjackGame` delegates these queries.

- `openInsuranceOfferIfEligible` (`PlayerActions`) opens the offer after the
  initial deal when `InsuranceRules.isInsuranceEligible` holds: one two-card
  hand that is not a natural and a face-up dealer Ace. It does not reopen a
  resolved offer.
- `playerTakeInsurance` deducts `InsuranceRules.calculateInsuranceCost` of the
  first hand's bet and resolves the offer. `playerDeclineInsurance` resolves it with no stake.
- Hit, Stand, Double, and Split decline an open offer implicitly.
- `resolveInsurance` (`RoundSettlement`) pays through
  `Payouts.calculateInsurancePayout(stake, dealerHasBlackjack)` and sets the
  result message shown for a forfeit or a win.
- A save from before the offer fields existed loads through the legacy
  `insuranceTakenThisRound` and `insuranceBetPlaced` values (D6).

### Rules (`src/game/rules`)

| Module | Decides |
|--------|---------|
| `HandEvaluator` | Card values, a hand's score and softness (`HandScore`), blackjack, bust |
| `SplitRules` | Whether a hand may split or double, and whether a split hand auto-stands |
| `Payouts` | What a settled hand and an insurance stake return |
| `DealerRules` | Whether the dealer hits |
| `RulesConfig` | The house-rule toggles, defaulting to `Constants` |

These are the single source of rule truth (D2). Toggle-dependent rules take a
`RulesConfig` parameter that defaults to `DEFAULT_RULES_CONFIG`. `Payouts`
pays 3:2 only when the caller's `isBlackjack` flag and the cards agree, and
never for split Aces.

## 5. Scenes, controller, and UI

### Boot and Settings

`index.ts` waits for `DOMContentLoaded` and loads the fonts and the casino floor's
file together. It then finds `#renderCanvas`, loads quality and UI scale from
`GameStorage`, creates the `Engine`, and opens `CasinoFloorScene`. The player starts
in the elevator, which opens automatically on the main floor. `FloorUI` shows the play-money
notice. A saved round or online seat takes the player straight to their table. Until the floor is ready the page shows the loading sign, which is plain HTML and SVG in
`index.html` because it must appear before the bundle.
The sign carries the play-money notice too, for a player whose link leads straight to a table.
`LoadingSign.ts` fades it out, or turns its lights off to show a startup error
and a button that reloads the page.

`src/games/GameFiles.ts` loads each game from a file of its own, so `bundle.js`
holds only what every game needs. Import a game's scene anywhere else for its
types only, or it lands in the main bundle again. A file that fails to load is
tried again for a few seconds. Then the floor offers Try Again, or the loading sign
does if the floor itself is missing.

`sw.js` saves the floor and every game for offline play, from a list that
`scripts/service-worker-plugin.js` writes during the build. The first visit after an
update still runs the old version, and the site no longer has its files. So `sw.js` keeps
the version before the newest one, for a player who sits down at a game after the update arrived.

Each loader answers with a function that opens the game as a `StationScene`, which is
all that `index.ts` knows about it. Leave every game's own ways behind that interface.

Sitting down, standing up and joining an online table build or remove a `StationScene`. The Babylon scene and
the HUD stay, so a table's `dispose` must remove everything it added, including
its camera and lights. `e2e/hud-layers.spec.ts` counts what is left.

Settings is not a scene. `SettingsUI` is a layer over the table, which stays as
it is: cards keep moving and online play carries on. A scrim takes clicks, and
`HudHost` holds back the table's keys. Each change applies at once.
`CardVisualizer` and `MultiSeatCardVisualizer` replace card faces in place when
the quality changes. Reset Funds sets the live balance, which saves itself, and
a hand in progress keeps its bet. Online, `StatusStrip` repeats the table's
message above the panel.

### `GameScene`

Creates the environment and UI for both modes. Solo wires the model, card
and bet visuals, felt status and `GameController`. Online connects the existing
session to the multi-seat renderer and `OnlineGameController`.

### `SlotScene`

Runs a `SoloSlotSession` with `SlotCabinet`, `SlotPlayer` and `SlotUI`. The player bets with
the buttons on the machine: a left click adds a chip, a right click or a long press takes one
back, and any whole number of chips up to the machine's most will do. The handle starts the
spin, and the Spin button and its key pull it. The spin is settled and saved before the reels
move. They only show it, and the win stays out of the funds on screen until they stop. A
reload in the middle therefore shows the finished spin.

### `TouchSlotScene`

Runs the same session and `SlotUI` with `TouchCabinet`. The chips to bet with are on the
screen, and the one real button spins. Free spins belong to the saved round: each is settled and
saved before its reels move, like any other spin, and the stake stays what it was. They run by
themselves once the player starts them. After a reload the rest of them wait for a press.

### `BaccaratScene`

Runs a `SoloBaccaratSession` with `BaccaratTable` and `BaccaratUI`. As with slots, the
round is settled and saved before the first card moves, and the funds, totals and
scoreboard on screen give nothing away until the cards can be read. Chips on the felt
are not a stake until the deal, so a reload while betting only clears them. The
finished round stays on the table until the player deals again or makes new bets. A
press just after the last card does nothing, because it was meant to hurry the cards.

### `CrapsScene`

Runs a `SharedBetSession`, solo or online, with `CrapsTable` and `CrapsUI`. Bets last over several rolls, so
unlike in Baccarat a chip is paid for and saved as soon as it lies on the felt. A roll is
settled and saved before the dice fly, and the screen gives nothing away until they can be
read. `HandGrip` turns the player's hand into a toss, which decides how the dice fly and
never what they show. It measures the hand on the screen and not on the felt, because the view
turns to the end of the table as soon as the player has the dice. A reload says how the last roll went if no bet has changed since.

Online, the dice stay in the hand until the server says what they show. Everyone sees the same
throw, because the numbers and the toss alone decide the flight, and sees the hand of whoever shakes the dice. If nobody else is still betting, the player
can throw at once, as at a table of their own. `TableCompany` puts the others into words.
The clock and the seats come from `online` in the session.

`openChangeableRules` adds `RulePicker` to the rules dialog. It builds the choices from
the game's own `RuleList`, so another game only has to pass its list.

### `MatchScene`

Runs a `MatchSession` for every game that is played as a match, with `MatchUI` and the board that
the game brings (`MatchBoard`). A move is worked out before it is shown, by the page alone or by
the server online, and the board plays the same shot back. Moves that arrive meanwhile wait their
turn, and **Hurry** shows the end at once. The board leaves room for the power bar all the time,
so that it never jumps aside. `CueControl` aims and shoots for crokinole.

A board can have `company`: people who walk round it and see each other. Its controls then work
all the time, not only on the player's turn. The scene sends the player's own pose to the others a few times a second. The
server passes it on (`match_pose`) and keeps nothing, so a pose is only a picture and never decides anything.

### Throwing darts

`src/scenes/darts/` holds the board and everybody at it. `DartsBoard` puts it together. Places are in metres from the
middle of the station, and `DartPlan` has the few that matter: the board, the line at the official distance, and
where people stand.

- `DartPlayer` walks a player, or the computer, to the line and out of the way again. Nobody can step over the line.
- `DartArm` times a throw. A player's own arm swings at once, but keeps the dart until the table has answered, because
  only the answer says where it lands. A thrower who has not reached the line yet is waited for, though not for long.
- `DartBody` is what others see of somebody. `DartActor` and `poseDartPlayer` sketch the figure with its darts.
- `DartEyes` decides what the player sees. Somebody at the line sees only the board, clear of the panels.
- `DartSet` draws every dart in the board, in the air and in the hands. `ScoreSlate` writes what is left in chalk.

### Playing with a cue

`src/scenes/cues/` holds everything that a game with a cue needs, apart from its table and rules.
`PoolBoard` puts it together. Places are in metres from the middle of the table.

- `TableWalk`, `CuePlayer` and `CueStance` say where a player can walk, what they look at, and
  where they stand for a shot: beside the line of the cue, so that it never goes through them. A ball
  that is far away takes a thigh on the rail with the other foot on the floor, and then a rest.
- `CueStroke` turns the speed of the player's hand into power. `CueStrike` times a shot that is
  shown. A player's own shot starts as soon as the cue meets the ball. The table's answer
  confirms it, and a refusal puts the balls back.
- `CueBody` is what others see of somebody. It arrives a few times a second, for a `BodyTrail`.
  `ComputerBody` walks the computer to the shot that `choosePoolMove` would play without missing.
- `FigureActor` and `poseFigure` sketch a figure with its cue, for `buildFigure`. `CueStick` draws the cue.
- `CueEyes` and `CueCamera` decide what the player sees and take the camera from one view to the next.
- `CueHands` reads the keys, the mouse, drags and taps.

A raised cue drives the ball into the cloth, so that it hops. How far it can be raised is a list of
steps in `PoolShot`, with their sines written out. `traceHop` plays such a shot ahead in the simulator, and
`DotTrail` draws its way, because a straight line cannot show it.

In pool, `ShotCall` holds the ball and pocket that the player calls. It follows their aim until they name another.
`ballsToCall` says when the rules ask for a call, and which balls it may name. A table on the floor that nobody
plays at is always `PLAIN_TABLE`. `buildPoolTable` gives it the look of the chosen game once a match shows it.

### `GameController`

The mediator. It gives `BlackjackGame` an `AnimationSink` adapter: `cardDealt`,
`renderCards`, and `flipCard` await the matching `CardVisualizer` work, then
refresh the debug hand display and the UI. `onStateUpdated` and
`onHandModified` refresh the same two, and a move to `GameOver` also re-renders
the cards.

For a restored round, the controller waits for the scene, renders the saved
cards in place and calls [`GameActions.resumeRestoredRound`](#7-persistence-and-round-restoration).

### UI composition

`GameUI` owns the table's panels and forwards `update`, `applyUIScale`,
`setCurrencySign`, `dispose`, and [key presses](#8-controls).

The panels are pixels on a canvas, so `StatusUI` also passes the table to
`Announcer.ts`, which writes what changed to a hidden `aria-live` line in
`index.html`. It leaves out countdowns.

- `StatusUI` shows scores, funds, bets and insurance. Solo sends the status
  to `TableStatusDisplay` on the felt. Online, `OnlineReadouts` keeps the
  message, countdown, local faces and split totals upright. A connection or
  error banner takes priority over the message. `SeatHudUI` projects each
  numbered badge and the active turn marker from the card anchors.
- `NavigationUI` — the settings button and the welcome sign. Players sit down on the casino
  floor, so they no longer see the welcome sign, and `CS69` removes it. In `Initial` it
  (`factories/WelcomeSign.ts`) fades in with a chasing bulb marquee, and its
  Sit Down button fades it out before the bet panel appears.
  `WelcomeSignLayout` holds its geometry as pure numbers, so a test checks
  that the words fit the face; `WelcomeSignArt` paints it. The cog opens
  Settings at any time. `ActionColumnUI` shows Leave and
  the end-of-round choices. Solo hides Leave during a hand, and
  `GameUI.onLeaveTable` rejects it; online keeps it at every phase.
- `BettingUI` — the bet panel. It takes a bet for each zone the session lists
  (`BetZoneDescriptor`), and Blackjack lists one. `src/ui/BetSlip.ts` holds the
  pure bet math. The chips are `BET_CHIPS` (`src/ui/BetChips.ts`); a click or tap adds one, and a right-click or a long
  press removes it (`factories/ChipControl.ts`, `PressGesture`). Clear empties the bet, and
  Confirm needs at least the zone's minimum. A solo player who cannot afford that is
  told to use Reset Funds in Settings. The panel reports its bet through
  `GameUI`, so the table shows it as chips before the round starts. The game canvas has no browser context menu.
- `ActionColumnUI` — the action buttons of any game. The session describes them
  as `StationActionDescriptor` rows (`src/core/CasinoStationSession.ts`), and
  Blackjack's rows are in `src/game/BlackjackStation.ts`. A key and a click run
  the same check: the session must still offer that command. `GameUI` runs
  Same Bet, Change Bet and Leave itself, because they also clear the table or
  ask first. `ActionButtonLayout` sizes and
  positions the vertical stack for the viewport and UI scale so buttons remain
  readable on small screens without overlapping the top HUD.

Modal dialogs wear the welcome sign's bulb marquee as a border. `ConfirmDialog`
draws it in Babylon GUI (`factories/MarqueeFrame.ts`); the HTML dialogs use
`factories/HtmlMarquee.ts`, styled in `index.html` with the loading sign. The
bulbs hold still when the player's system asks for reduced motion.

`ActionColumnUI` passes the session an `isAnimating` callback wired from
`GameScene` through `GameUI` (`() => this.gameController?.isAnimating() ?? false`).

### Debug manager

`DebugManager` owns the debug dialogs. Their menu visibility has its own
storage key outside the game save. Use a scratch browser profile for
[forced hands](TOOLS.md#2-browser-diagnostics).

## 6. Animation flow

A Hit crosses the model boundary twice. The UI requests an action, then
the model waits for the visual step before deciding what happens next.

```mermaid
sequenceDiagram
    participant UI as ActionColumnUI
    participant M as BlackjackGame / GameActions
    participant P as PlayerActions
    participant D as DealingSequencer
    participant C as GameController sink
    participant V as CardVisualizer
    UI->>M: playerHit()
    M->>P: playerHit()
    P->>M: dealCardToHand()
    M->>D: dealCardToHand()
    D->>D: Draw and append the card
    D->>C: cardDealt()
    C->>V: createCardMesh()
    V-->>C: Card has landed
    C-->>D: Refresh the UI and resolve
    D-->>M: Return the card
    M-->>P: Resume the action
    P->>P: completePlayerHit()
```

- [AnimationSink](../DamnSimple-Blackjack/src/game/animation.ts) separates
  work that must finish before play can advance from notifications such as
  `onHandModified`, which refresh the display. `CardAnimator` tracks
  outstanding promises in `activeAnimations`. A split can move several
  meshes during a single layout step.
- `sampleDealMotion` in `DealMotion.ts` defines the arc and turn.
  `animateCardDealing` samples it into keyframes. The start height comes
  from the same calculation that draws the top of the shoe.
- For a reveal the sink awaits `Card.flip()`. `HandManager` waits for all
  registered listeners. The default sink in Node still flips the card.
  [AnimationSequencing.test.ts](../DamnSimple-Blackjack/src/game/__tests__/AnimationSequencing.test.ts)
  holds steps open to test when the model can advance.

## 7. Persistence and round restoration

`BlackjackGame` loads funds and builds the shoe before it asks `GameActions`
to restore the round. `PlayerFunds` saves balance changes independently of
the round snapshot. A new balance can therefore coexist with an old stake.
The shoe order is never saved. Changing the bet on the panel alone does
not write a new round snapshot.

`startNewGame` first saves the empty hand and bet after deducting the stake.
Each dealt card is saved when it joins a hand, before the game awaits its
animation. An interrupted initial deal resumes with the cards still missing.
The game saves the next active hand before moving the cards so a reload
during the transition preserves the previous hand's stand.

Restoration rebuilds the hands and insurance state and registers flip
callbacks on the restored cards. After the view renders,
`GameActions.resumeRestoredRound` continues a saved `Dealing` round without
charging again. A restored dealer turn uses the same `playDealerPhase` as
live play, so insurance alone never triggers a draw after a reload.
On a player turn it completes a resolved hand, deals the
missing second card to a one-card split hand, or re-evaluates the latest player
card.

Missing state starts an empty table. `SavedRound` checks every saved card, hand
and flag, and gives fields that older saves lack a default. If any part of the
round is corrupt, the whole round is dropped and the game starts at an empty
table with funds and preferences intact. Funds, bets and insurance retain half-dollars on reload. Test the
[old save paths](TOOLS.md#3-localstorage) in isolation.

## 8. Controls

See the [player controls](../readme.md#controls). `HudHost` holds the
only shortcut listener. It sits on the window, so keys work before the canvas
has focus, and offers each key to Settings if it is open, or else to the
game's panels. `GameUI` tries each of its panels in turn, and `SlotUI` and `FeltTableUI` answer for theirs. `FeltTableUI` holds what the panels of Baccarat and Craps share. Held keys, browser
chords, form fields and open dialogs are left alone. `Shortcuts.ts` maps the
welcome and betting keys as pure functions; an action button answers to the
key on its own label. The floor map and a game's rules close themselves on the key
that opened them, because the game's keys wait while they are open. The key list in `index.html` is what a screen reader
hears, so change it with the readme.

## 9. House rules

[RulesConfig](../DamnSimple-Blackjack/src/game/rules/RulesConfig.ts) takes
defaults from `Constants`. The [house rules matrix](../DamnSimple-Blackjack/src/game/rules/__tests__/HouseRulesMatrix.test.ts)
tests how changing a rule changes play. `BlackjackGame` takes the rules when it is
built, and every solo rule call reads them from `getRulesConfig()`. They are never
saved, so a reload finishes the round under the rules the new game was given.
`HouseRulesText` puts the active rules into words for the Rules tab in Settings and
the Rules button on the casino floor, and writes the odds printed on the felt. An online table sends its own rules. When Aces
may be split again, a split Ace that draws another Ace waits for Stand or Split and
takes no more cards. Online tables still stand on it. A two-card 21 after a split
does not by itself earn a natural payout. `Payouts` checks the cards,
the hand's natural flag and whether the hand came from split Aces.

## 10. Known limitations and technical debt

- **Some debug code reaches production.** `GameScene` imports `MultiSeatPreview`
  statically and `DialogStyles` carries the debug dialogs' CSS (`AD18`).
- **Hosting lightly proven.** The [hosting guide](HOSTING.md) and the load test
  have run on the playtest server, but only automated players have used it.
- **Manual visual/WebGL verification pending.** Listed in `TASKS.md` section V.

## 11. Glossary

- **Hand** — one set of cards with its own bet, result, and resolved flag.
  A split creates more than one.
- **Shoe / deck** — the draw pile. The game supports 1-8 decks.
- **Soft** — a hand that still counts an Ace as 11 (`HandScore.isSoft`).
- **Natural / blackjack** — 21 on the original deal, before any split.
- **Push** — a tie; the stake returns.
- **Split Aces** — a hand created by splitting Aces. It receives one card and
  auto-stands, unless the rules let a second pair of Aces split again. A 21 from
  it pays 1:1 under the confirmed rule.
- **Insurance** — an optional side bet, half the main bet, paying 2:1 when the
  dealer has a natural.
- **Animation sink** — the narrow interface through which the model awaits a
  visual step (`src/game/animation.ts`).
- **RulesConfig** — the injectable rule toggles whose default is `Constants`
  (`src/game/rules/RulesConfig.ts`).
