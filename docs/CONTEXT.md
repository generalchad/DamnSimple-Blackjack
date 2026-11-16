# CONTEXT

DamnSimple-Blackjack's architecture and current behavior; read it before making
changes. `ENGINEERING.md` has the workflow and engineering rules,
`ROADMAP.md` the plan and decisions, and `TASKS.md` the concrete work items.

## 1. What this is

A browser Blackjack game built with TypeScript, Babylon.js, and Babylon GUI.
The player bets, plays one or more hands against a dealer, and keeps funds and
the current round in `localStorage`. There is no server, account, or network
dependency.

- **Goals:** a readable 3D table, a responsive 2D interface, correct and
  testable house rules, persistent funds and round, installable web/desktop/mobile
  delivery (PWA first, native wrappers ready), a clean boundary around
  general-purpose "Damn Simple" table/card modules for reuse in future games,
  and a codebase a contributor can change without holding the animation flow in
  their head.
- **Non-goals (for now):** multiplayer, real-money play, a backend, or a second
  rendering backend.

The npm project is nested one level below the Git root:

```
DamnSimple-Blackjack/                  Git root: readme.md, docs/, AGENTS.md
└── DamnSimple-Blackjack/              npm root: package.json, tsconfig.json
    └── src/                           application source
```

All npm commands run in the nested folder.

## 2. Current status

- Build health is enforced by `npm run typecheck`, `npm run lint`, `npm test`,
  `npm run test:coverage`, and `npm run build`, automated via
  `.github/workflows/ci.yml` (`ROADMAP.md` M5, M6).
- The game is playable end to end, and all pure rule modules in
  `src/game/rules/` (`HandEvaluator`, `SplitRules`, `Payouts`, `DealerRules`,
  `RulesConfig`) are integrated into production code (`ScoreCalculator.ts` has
  been retired).
- Jest tests cover the active rule, storage, bankroll, core boundary, insurance,
  animation sequencing, and logger modules. See `ROADMAP.md` section 4.
- Split, insurance, and save/reload have no recorded manual pass; `TASKS.md`
  section V lists what needs eyes.
- `npm run build` uses `webpack.prod.js` (`devtool: false`) and produces an
  ~11.3 MiB production bundle along with PWA manifest, icons, and offline
  Service Worker.

## 3. Architecture

```
                       index.ts
                (Game: engine, scene switch,
                 settings, currency, quality)
                    |                 |
                    v                 v
              GameScene          SettingsScene
        (table, cards, UI, debug)   (graphics, scale,
                    |                language, funds)
     +--------------+--------------+
     |              |              |
     v              v              v
CardVisualizer  GameUI        DebugManager
 TableEnvironment  |              (console + dialogs,
     |             |               window globals)
     |             v
     |        StatusUI / NavigationUI /
     |        BettingUI / GameActionUI
     |             |
     +-------> GameController <-------+
                    |
                    v
              BlackjackGame  (facade: hands, dealer,
                    |          active index, scores)
                    v
               GameActions   (round flow, bets,
                    |          insurance, settlement,
                    |          LastAnimatedAction)
          +---------+---------+
          v                   v
     HandManager          PlayerFunds
          |                   |
          v                   v
        Deck              GameStorage
          |
        Card

     src/game/rules/  (pure: HandEvaluator, SplitRules,
                       Payouts, DealerRules; imported only
                       by their tests today)
```

Dependencies point downward. `src/game` does not import Babylon, scenes, or
UI. `src/scenes` and `src/ui` may import the model. `DebugManager` is the one
view-side exception: it imports UI dialogs and exposes the model on `window`,
and it is development-only.

### Layer responsibilities

- **`src/index.ts`** — `Game`, the browser bootstrap. Creates the engine,
  loads quality and UI-scale settings, switches between `GameScene` and
  `SettingsScene`, applies the currency sign, and owns the render loop.
- **`src/scenes/`** — Babylon scenes. `GameScene` wires the model, visuals,
  UI, debug manager, and controller. `SettingsScene` builds the settings
  panel.
- **`src/scenes/components/`** — `CardVisualizer` (card meshes, textures,
  deals, flips, layout, animations), `TableEnvironment` (table, lights,
  camera), `DeckVisual` (the deck, a stack as tall as the shoe is full), and
  `GameController` (the mediator between model callbacks and visuals/UI).
  `DeckStack.deckStackHeight` is the one place the deck's height is computed,
  so a deal starts where the top of the deck is drawn. `CardBackTexture`
  paints the back that the cards and the deck share.
- **`src/ui/`** — Babylon GUI. `BaseUI` holds shared texture sizing and
  disposal. `GameUI` composes `StatusUI`, `NavigationUI`, `BettingUI`, and
  `GameActionUI`. `factories/DialogFactory.ts` holds the debug dialogs,
  `CustomPromptDialog`, and `ConfirmDialog`.
  `Theme.ts` is the one palette for panels and dialogs, on the canvas and in
  the page. `factories/ThemedControls.ts` builds Babylon GUI panels, buttons,
  and rows from it, and `factories/DialogStyles.ts` is the stylesheet for the
  HTML dialogs.
- **`src/core/`** — the reusable "Damn Simple" core barrel (`src/core/index.ts`)
  and `storage/KeyValueStorage.ts`. Re-exports game-agnostic building blocks
  (`Card`, `Suit`, `Rank`, `Deck`, `HandManager`, `PlayerFunds`, `FundsStorage`,
  `KeyValueStorage`, `StorageBackend`, `AnimationSink`, `NOOP_ANIMATION_SINK`,
  `Logger`, `LogLevel`), guarded by `src/core/__tests__/CoreBoundary.test.ts`.
- **`src/game/`** — the model and rules. `Card`, `Deck`, `HandManager`,
  `PlayerFunds`, `GameStorage`, `GameState`, `BlackjackGame`, and
  `GameActions` (which coordinates `actions/DealingSequencer`,
  `actions/PlayerActions`, `actions/DealerAI`, and `actions/RoundSettlement`).
- **`src/game/rules/`** — pure rule functions. No Babylon, DOM, storage, or
  scene imports. `HandEvaluator`, `SplitRules`, `Payouts`, `DealerRules`.
- **`src/debug/`** — `DebugManager`: console commands, debug dialogs, forced
  scenarios, and `window.debug` / `window.game` / `window.scene` /
  `window.cardViz` / `window.gameUI`.

## 4. Domain model (`src/game`)

### Card and deck

- `Card` holds a `Suit`, a `Rank`, a `faceUp` flag, and a unique id. Blackjack
  card valuation (`11` for Ace, `10` for face cards) lives in
  `HandEvaluator.getCardValue(card)` so `Card` stays game-agnostic.
  `flip()` toggles the flag and calls `onFlip`; `setFaceUp()` changes the flag
  without notifying. Every card created or restored goes through
  `HandManager.registerFlipCallback` so the visualizer hears about flips.
- `Deck` builds `numDecks` copies of 52 cards, shuffles with Fisher-Yates, and
  draws from the end. It resets when fewer than `MIN_CARDS_BEFORE_SHUFFLE`
  cards remain. Debug-only methods set the shoe to all 2s or draw a named
  card.
- `HandManager` wraps the deck and keeps a map of flip listeners keyed by id
  (`"cardVisualizer"` is the visual one). It is the only place that fans a
  card flip out to multiple subscribers.

### Funds and storage

- `PlayerFunds` accepts an optional `FundsStorage` port (defaulting to
  `GameStorage`) and default balance (`DEFAULT_FUNDS`), saves after every
  change, refuses negative amounts, and refuses to deduct more than the
  balance. `BlackjackGame` constructs its own instance.
- `GameStorage` is a static class that delegates raw storage operations to a
  prefix-configured `KeyValueStorage` (`src/core/storage/KeyValueStorage.ts`,
  prefix `"damnSimpleBlackjack_"`). It saves the game state, the hands, the
  active hand index, the dealer hand, the bet, the result, funds, quality, UI
  scale, insurance, and deck count. It also reads the legacy single-hand key
  `damnSimpleBlackjack_playerHand` when the multi-hand key is absent. Keys are
  a compatibility surface: do not rename one without a migration (D6).
- `GameStorage.loadGameState()` returns a `LoadedGameState`. A missing or
  invalid state returns an empty snapshot; an invalid active-game snapshot
  calls `clearAllGameData()`. That is destructive and is why save-shape
  changes need a test.
- `GameStorage.loadNumDecks()` defaults to `Constants.DEFAULT_NUM_DECKS` (`6`)
  when nothing is stored or when the stored value is invalid.

### `BlackjackGame`

The facade the UI and controller hold. It owns the player hands
(`PlayerHandInfo[]`), the active hand index, and the dealer hand, and it
delegates every action to `GameActions`. It exposes `HandScore` accessors
(`getPlayerHandScore`, `getPlayerHandScoreForHand`, `getDealerHandScore`,
`getDealerFullHandScore`) backed by `HandEvaluator.calculateScore`, along with
numeric `.score` wrappers.

`PlayerHandInfo` is the per-hand record: `id`, `cards`, `bet`, `result`,
`isResolved`, `canHit`, `isBlackjack`, `isSplitAces`, and `isSplitHand`.

`BlackjackGame` delegates insurance queries and actions (`isInsuranceOfferOpen`,
`isInsuranceOfferResolved`, `getInsuranceBetAmount`, `getInsuranceResultMessage`,
`playerTakeInsurance`, `playerDeclineInsurance`) to `GameActions`.

It carries two callback surfaces (`onHandModified` and `onStateUpdated`) and
delegates visual sequencing to an injected `AnimationSink` (`setAnimationSink` /
`getAnimationSink`, defaulting to `NOOP_ANIMATION_SINK`).

### `GameActions` and `src/game/actions/`

The round-flow coordinator. `GameActions` holds the game state, result, current
and last bet, the three insurance fields (`insuranceOfferOpen`,
`insuranceOfferResolved`, `insuranceBetAmount`, plus `insuranceResultMessage`),
`isActionInProgress`, `isDealingInitialSequence`, and the injected
`AnimationSink`, and delegates focused responsibilities to four modules under
`src/game/actions/`:

- **`DealingSequencer.ts`** — `runInitialDealSequence`, `dealCardToHand`, and
  initial deal progression.
- **`PlayerActions.ts`** — `playerHit`, `playerStand`, `doubleDown`,
  `playerSplit`, `playerTakeInsurance`, and `playerDeclineInsurance`.
- **`DealerAI.ts`** — `executeDealerTurn`, `dealerHit`, `dealerStand`, and
  `requestRevealDealerHoleCard`.
- **`RoundSettlement.ts`** — `checkInitialBlackjack`, `resolveInsurance`, and
  per-hand/overall settlement via `Payouts`.

The state machine is `GameState`: `Initial`, `Betting`, `Dealing`,
`PlayerTurn`, `DealerTurn`, `GameOver`. `GameResult` is `PlayerWins`,
`DealerWins`, `Push`, `PlayerBlackjack`, `InProgress`.

Round flow:

1. `startNewGame` validates the bet, deducts it, sets `Dealing`, creates hand 0,
   saves state, and starts `runInitialDealSequence`, which awaits
   `dealCardToHand` for dealer/player/dealer/player in sequence.
2. When the four initial cards land, `checkInitialBlackjack` either reveals the
   dealer hole card and resolves a natural or opens the insurance offer (if
   the dealer shows an Ace) and enters `PlayerTurn`.
3. `playerHit`, `playerStand`, `doubleDown`, `playerSplit`,
   `playerTakeInsurance`, and `playerDeclineInsurance` guard on
   `!isActionInProgress && !isDealingInitialSequence` and await `AnimationSink`
   promises (`cardDealt`, `renderCards`, `flipCard`) directly.
4. `proceedToNextActionOrEndGame` advances to the next unresolved hand (awaiting
   `renderCards` and dealing a second card if the split hand has one card) or
   transitions to `DealerTurn`, awaits `requestRevealDealerHoleCard`, and runs
   `executeDealerTurn`.
5. The dealer draws in an awaited loop while
   `DealerRules.shouldDealerHit(score, isSoft)` is true and settles via
   `Payouts.calculatePayout`.

### Insurance today

- `BlackjackGame.isInsuranceAvailable()` derives availability from state,
  hand count, card count, the dealer's two cards, a face-up Ace,
  `insuranceTakenThisRound`, and funds.
- `playerTakeInsurance` deducts half the first hand's bet (rounded by
  arithmetic, not by a rule), writes four fields across two classes, and
  notifies twice.
- `playerHit`, `playerStand`, `doubleDown`, and `playerSplit` set
  `insuranceTakenThisRound = true` to close the offer implicitly. There is no
  decline action.
- `resolveInsurance` checks `HandEvaluator.isBlackjack(dealerHand)` and pays
  via `Payouts.calculateInsurancePayout(stake, dealerHasBlackjack)`, logging a
  forfeit otherwise.

M3 replaces this with `insuranceOfferOpen`, `insuranceOfferResolved`, and
`insuranceBetAmount`.

### Rules (`src/game/rules`)

| Module | Exports | Reads |
|--------|---------|-------|
| `HandEvaluator` | `calculateScore` → `HandScore { score, isSoft }`, `isBlackjack`, `isBust` | `Card` |
| `SplitRules` | `canSplit`, `shouldAutoStandAfterSplit` | `Card`, `RulesConfig` |
| `Payouts` | `calculatePayout`, `calculateInsurancePayout` | `Constants`, `HandEvaluator` |
| `DealerRules` | `shouldDealerHit(score, isSoft, config?)` | `RulesConfig` |
| `RulesConfig` | `RulesConfig`, `DEFAULT_RULES_CONFIG` | `Constants` |

These are the single source of rule truth (D2). `Payouts` trusts the caller's
`isBlackjack` flag.

## 5. Scenes, controller, and UI

### Boot and scene switching

`index.ts` waits for `DOMContentLoaded`, finds `#renderCanvas`, loads quality
and UI scale from `GameStorage`, creates the `Engine`, and switches to the game
scene. The render loop renders `currentSceneInstance`. `openSettings` disposes
the game scene and builds `SettingsScene`; `closeSettings` disposes settings
and builds a fresh game scene. That is why the model, controller, and
visualizer are recreated on every settings round trip.

### `GameScene`

Creates the model, `CardVisualizer`, `TableEnvironment`, `GameUI`,
`DebugManager`, and `GameController`, in that order. It exposes `update`,
`clearTable`, `applyGraphicsQualitySetting`, `applyUIScaleSetting`,
`getGameUI`, `getScene`, `getBlackjackGame`, and `dispose`.

### `GameController`

The mediator. It registers `onHandModified`, `notifyCardDealt`, and the
animation-complete callback, then:

- on a hand modification, re-renders cards, updates the debug hand display,
  and updates the UI;
- on a card deal, calls `CardVisualizer.createCardMesh`;
- on a visual completion, calls `GameActions.onAnimationComplete` behind an
  `isProcessingVisualComplete` guard;
- on the logical completion callback, updates the UI and debug display, then
  re-renders cards if no animation is in progress, with a delayed retry.

It also restores a live round into the right flow (`DealerTurn` starts the
dealer; a busted active hand is resolved) using `setTimeout` to let the scene
settle.

### UI composition

`GameUI` owns the four panels and forwards `update`, `applyUIScale`,
`setCurrencySign`, and `dispose`:

- `StatusUI` — funds, bet, hand scores, dealer score, result text, insurance
  display.
- `NavigationUI` — sit down, new game, settings, leave.
- `BettingUI` — the bet panel. The chips are `BET_CHIPS` (`src/ui/BetChips.ts`,
  with the pure bet math); a click or tap adds one, and a right-click or a long
  press removes it (`factories/ChipControl.ts`). Clear empties the bet, and
  Confirm needs at least `MIN_BET`. The game canvas has no browser context menu.
- `GameActionUI` — Hit, Stand, Double, Split, Insurance, Leave. Buttons are
  built from the `ActionButtonDescriptor` table, and the keys W/S/A/E/F/Q
  trigger the same button observables.

`GameActionUI.isGameBusy()` checks an `isAnimating` callback wired from
`GameScene` through `GameUI` (`() => this.gameController?.isAnimating() ?? false`).

### Debug manager

`DebugManager` creates the debug menu, hand display, and deck inspector,
exposes the model on `window`, and provides console commands (`debug.help()`).
It can set state, results, funds, and bets; add, clear, or flip cards; start
normal, split, and insurance scenarios; force wins and pushes; toggle the
Babylon inspector; and inspect render order. It also keeps its menu visibility
in its own `localStorage` key, outside `GameStorage`.

## 6. Animation flow

Visual steps are sequenced with awaited `Promise<void>` calls through
`AnimationSink` (`src/game/animation.ts`):

- `CardVisualizer` tracks in-flight animations in `activeAnimations: Set<Promise<void>>`.
  `createCardMesh`, `animateCardDealing`, `animateFlip`, `animateMeshToTransform`,
  and `renderCards` resolve only when the Babylon animation finishes.
- A deal is not a straight slide. `DealMotion.sampleDealMotion` is the pure
  shape of one (a quick start, an arc, a turn at the top, a soft landing), and
  `animateCardDealing` samples it into keyframes. The card starts face down
  on top of the deck.
- `Card.flip()` returns `Promise<void>` and `HandManager` awaits all registered
  flip listeners (`Promise.all`).
- `GameController` passes an `AnimationSink` adapter to `BlackjackGame` so
  `GameActions` awaits `cardDealt`, `renderCards`, and `flipCard` without
  importing `CardVisualizer` or Babylon.js.
- In unit tests, `GameActions` defaults to `NOOP_ANIMATION_SINK` or accepts a
  controllable fake `AnimationSink` (`AnimationSequencing.test.ts`).

## 7. Persistence and round restoration

`GameActions.saveGameState()` writes on state changes, hits that continue the
turn, double downs, splits, insurance decisions, dealer hits, settlement, and
funds resets. The current bet is included in each snapshot; it is not saved on
every adjustment while the player is still choosing a bet. `BlackjackGame`'s
constructor calls `GameActions.loadGameState()`; if it returns false, the model
starts empty.

The first save of a round happens in `startNewGame` after the new hand and bet
are created and funds are deducted (`Dealing` state does not save prematurely),
so a reload during the initial deal captures the new round's initial state.
Treat "reload at any point" as a compatibility case, not only save points.

Restoration rebuilds `Card` instances, re-registers flip callbacks, restores
hands and the dealer, and restores insurance. `GameController` then repairs a
live round: it renders restored cards, flips a face-down dealer hole card, or
resolves a busted active hand. This repair path is one of the reasons M4
exists: with awaited animations, a restored round can be sequenced normally.

## 8. Controls

The user-facing control list belongs in `readme.md`. The source of truth for
the action keys is the `ActionButtonDescriptor` table in
`src/ui/GameActionUI.ts`; the settings scene and debug dialogs have their own
on-screen controls. Do not copy the key list into this file.

## 9. House rules

The values are declared in `src/Constants.ts` and exposed through
`DEFAULT_RULES_CONFIG`; `ROADMAP.md` section 5 (M2) tracks which are enforced.
Natural blackjack pays `config.BLACKJACK_PAYOUT_RATIO` (3:2 by default) via
`Payouts.calculatePayout` only when `hand.isBlackjack && !hand.isSplitAces &&
HandEvaluator.isBlackjack(hand.cards)`. Split-Aces 21 pays
`config.SPLIT_ACES_BLACKJACK_PAYOUT_RATIO` (1:1 by default), dealer play routes
`(score, isSoft)` through `DealerRules.shouldDealerHit`, re-splitting Aces is
gated by `config.ALLOW_RESPLIT_ACES` in `SplitRules.canSplit`, and
double-after-split is gated by `config.ALLOW_DOUBLE_AFTER_SPLIT` in
`SplitRules.canDoubleDown` using `PlayerHandInfo.isSplitHand`. All five
confirmed house rules are verified by `HouseRulesMatrix.test.ts`.

## 10. Known limitations and technical debt

- **Large visual/UI files.** `CardVisualizer` and `DialogFactory` remain large
  view-side modules.
- **Language switching is a stub.** The settings buttons call a handler that
  logs "not implemented".
- **Manual visual/WebGL verification pending.** Listed in `TASKS.md` section V.

## 11. Glossary

- **Hand** — one set of cards with its own bet, result, and resolved flag.
  A split creates more than one.
- **Shoe / deck** — the draw pile. The game supports 1-8 decks.
- **Soft** — a hand that still counts an Ace as 11 (`HandScore.isSoft`).
- **Natural / blackjack** — 21 on the first two cards.
- **Push** — a tie; the stake returns.
- **Split Aces** — a hand created by splitting Aces. It receives one card and
  auto-stands; a 21 from it pays 1:1 under the confirmed rule.
- **Insurance** — an optional side bet, half the main bet, paying 2:1 when the
  dealer has a natural.
- **Animation sink** — the narrow interface through which the model awaits a
  visual step (target state, M4).
- **RulesConfig** — the injectable rule toggles whose default is `Constants`
  (target state, M2).
