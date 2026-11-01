# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A documentation framework in `docs/`: `CONTEXT`, `ENGINEERING`, `ROADMAP`,
  `TASKS`, `TOOLS`, and an archive.
- `AGENTS.md` and `CONTRIBUTING.md` on-ramps.

### Changed

- `REFACTORING_PLAN.md` became `docs/ROADMAP.md`, restructured around
  milestones, decisions, and a feature index.

### Fixed

- Nothing yet.

## [0.1.0] - 2026-08-18

### Added

- Playable Blackjack: betting, Hit, Stand, Double Down, Split (including split
  Aces), Insurance, and 3:2 natural blackjack payouts.
- 3D table and cards with Babylon.js, and a Babylon GUI interface.
- Persistent funds and round state in `localStorage`, including a legacy
  single-hand save shape.
- Graphics-quality and UI-scale settings.
- A debug console (`debug.help()`) with forced hands, deck control, card
  inspection, and result tools.
- Pure rule modules under `src/game/rules/` and a Jest harness (4 suites, 28
  tests), plus `LayoutConstants.ts` to keep Babylon out of `Constants.ts`.

[Unreleased]: https://github.com/your-username/damn-simple-blackjack/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/your-username/damn-simple-blackjack/releases/tag/v0.1.0
