# ROADMAP progress log

History of what landed before the 2026-10-31 docs restructure, and the review
corrections that shaped the current plan. Read only for background; current
status is `../ROADMAP.md` section 4.

## 2026-08-08 — the refactoring plan

A code review identified production-readiness issues:

1. Payout and scoring math was embedded in a very large `GameActions`, so it
   could not be tested in isolation.
2. Insurance was incomplete: the offer window was not enforced and there was
   no decline or explicit forfeit path.
3. A single global animation callback caused flaky split behavior.
4. The production build was not treated as an artifact: development mode and
   console output were shipping concerns.
5. There was no linting or formatting, and some state was duplicated.

The plan was written as phases 0a through 3, with a rollback point per phase.

## 2026-08-18 — Phase 0a and its corrections

Phase 0a delivered four pure rule modules and a Jest harness: 4 suites, 28
tests. The modules were:

- `HandEvaluator` — `calculateScore` returning `{ score, isSoft }`,
  `isBlackjack`, `isBust`.
- `SplitRules` — `canSplit`, `isSplitAcesHand`,
  `shouldAutoStandAfterSplit`.
- `Payouts` — `calculatePayout`, `calculateInsurancePayout`.
- `DealerRules` — `shouldDealerHit(score, isSoft)`.

`Constants.ts` was split so the Babylon `Vector3` moved to
`LayoutConstants.ts`. That was the genuine enabler for the Node test
environment.

The same review found that Phase 0a did not integrate the modules:

> An exhaustive scan found importers of the four rule modules only inside
> `src/game/rules/` and its tests. Their symbols were absent from the running
> bundle. The tested copy was the copy that never ran, and the duplication had
> increased.

Corrections recorded at the time, all still relevant:

- `ALLOW_DOUBLE_AFTER_SPLIT` and `ALLOW_RESPLIT_ACES` were declared but
  referenced nowhere, not even by `SplitRules`.
- The `DEALER_HITS_SOFT_17 = true` path had no test because `DealerRules`
  read the module-level `Constants` singleton and the value is hardcoded
  `false`.
- The live score accessors returned a bare number, so nothing computed
  softness; `DealerRules.shouldDealerHit(score, isSoft)` was not adoptable
  until the pipeline carried `isSoft`.
- `Payouts.calculatePayout` trusted the caller's `isBlackjack` flag rather
  than deriving it.
- `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO` and the fallback winnings ratio were
  both `1.0`, so the split-aces branch was a no-op and its test had no
  discriminating power.
- `SplitRules.isSplitAcesHand` was a bare property read with no caller.
- The live `BlackjackGame.canSplit` had two guards the pure rule omitted:
  `GameState.PlayerTurn` and `!isResolved`.
- The three `dealerHasBlackjack` checks were not equivalent: the one in
  `resolveInsurance` also required a face-up Ace.
- The original plan used line numbers throughout; every one was stale within
  ten days because the counts appear to have excluded blank lines. The
  convention became "cite symbols, never line numbers."

## 2026-10-31 — docs restructure

The single `REFACTORING_PLAN.md` became this `docs/` tree:

- `CONTEXT.md` — architecture and current behavior.
- `ENGINEERING.md` — rules, gate commands, gotchas.
- `ROADMAP.md` — vision, decisions, milestones, features, risks.
- `TASKS.md` — concrete one-commit items, recipes, manual checks.
- `TOOLS.md` — commands, debug console, browser diagnostics, recipes.
- `archive/` — this log and finished tasks.

Status was re-verified against the tree on the same day:

- 28 tests pass; no production file imports `rules/`.
- The live payout path still hardcodes `bet * 2.5`.
- The insurance state still spans four fields across two classes.
- `GameActionUI.isGameBusy` reads `window.gameController`, which is never
  assigned.
- `npm run build` produces a ~70 MiB bundle because of inline source maps.
- `Constants.DEFAULT_NUM_DECKS` (6) and `GameStorage.loadNumDecks()` (1)
  disagree.
