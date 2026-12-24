# Skill Ceiling

**How high can your aim take you?** A 60-second, mouse-only booth game. Three quick drills turn your reaction time, flick aim and tracking into altitude. Reach 100 km and you are in space.

![Attract screen with the self-playing demo and the top scores](docs/screenshots/attract.png)

Built for a booth: nobody has to explain it, a run takes about a minute, it resets itself when a player walks away, and the high scores live on the booth machine with no network at all.

| | |
|---|---|
| ![Liftoff: click when the light turns green](docs/screenshots/liftoff.png) | ![Climb: click each target as it appears](docs/screenshots/climb.png) |
| ![Slipstream: keep the cursor inside the moving ring](docs/screenshots/slipstream-space.png) | ![Results: altitude, layer reached and a breakdown per skill](docs/screenshots/results.png) |

## How it plays

One run is three drills, about 60 seconds in all. The score is your altitude in kilometres, and the sky behind the game is the score: daylight and clouds at the start, stars in the stratosphere, an aurora near 85 km, and the curve of the planet once you pass 100 km.

| Drill | Skill | What you do | How it pays |
|---|---|---|---|
| **1. Liftoff** | Reaction | Wait for the green light, then click. Five signals. | Up to 4.8 km per signal at 170 ms or faster, sliding down to 0.5 km at 600 ms. A click before the light, or faster than 100 ms after it, earns nothing. |
| **2. Climb** | Flick aim | Click each target as it appears. 20 seconds. | 0.96 km per hit, times 1.5 down to 0.6 for speed, times up to 1.6 for an unbroken combo. A miss costs 0.35 km and the combo. |
| **3. Slipstream** | Tracking | Keep the cursor inside a ring that drifts, speeds up and shrinks. 18 seconds. | 1.75 km per second inside the ring, rising to 1.5 times that while you stay inside without a break. |

The layer you finish in is your rank: Troposphere (0 to 12 km), Stratosphere (to 50), Mesosphere (to 85), Thermosphere (to 100), then Space.

After the run you see the altitude, a breakdown per skill and where you would land on the board; you enter three initials with the mouse; the board shows your place.

## What makes it booth-ready

- **No tutorial.** The attract screen shows a simulated player running the three drills, and each drill opens with a one-line instruction card that cannot be skipped by a stray click.
- **Mouse only.** Every screen, including initials entry, works with one button. A keyboard is optional. Input goes through pointer events, so a touch screen should behave the same way; that has not been tried on a touch device yet.
- **It always comes back.** Every screen has its own timeout. A player who walks away mid-run is cancelled after 10 seconds and nothing is saved; a finished run with no initials is saved without a name. A hidden tab cancels the run in progress.
- **Local leaderboard, second screen.** Scores are kept in the browser's local storage on the booth machine. Open the same page with `#board` at the end of the address in a second window, drag it to a TV, and it shows the top ten and announces each new score. No server, no accounts.
- **Fair runs.** Every player gets a fresh run that is equally hard by construction (see [Methodology](docs/METHODOLOGY.md)). For a head-to-head on stage, tournament mode gives everyone the identical run for the day.
- **Operator panel.** Hold the top-left corner for 2.5 seconds on the attract screen: sound on or off, run mode, export scores as CSV, fullscreen, clear the board (hold to confirm).
- **Offline.** No web fonts, no image or audio files, no requests after the page loads. `npm run build` also writes one self-contained HTML file for a USB stick.
- **Family-friendly board.** Three letters only, with a short block list for the obvious ones.

![Second-screen leaderboard](docs/screenshots/second-screen.png)

## Run it

Needs Node 22.18 or newer.

```bash
npm install
npm run dev        # play at the address Vite prints
npm test           # 99 automated tests
npm run build      # dist/ for any static host, plus dist/skill-ceiling-offline.html
npm run booth      # serve the built game at http://127.0.0.1:4173
```

Other commands: `npm run check` (type check), `npm run calibrate` (how the scoring spreads simulated players), `npm run shots` (render every screen to `shots/*.png` without a browser).

Options in the page address:

| Option | Example | Effect |
|---|---|---|
| `event` | `?event=Demo%20Day` | Event name shown on the attract screen and the second screen |
| `mode` | `?mode=tournament` | Same run for every player that day (`fair` is the default) |
| `sound` | `?sound=0` | Start with sound off |
| `#board` | `/#board` | Second-screen leaderboard instead of the game |

Booth set-up, kiosk mode and troubleshooting are in the [Booth guide](docs/BOOTH_GUIDE.md).

## How the code is organised

```
src/core/      Game rules as pure TypeScript: no DOM, no clock, no randomness of its own
  balance.ts     every tunable number in one file
  reaction.ts    drill 1      flick.ts   drill 2      tracking.ts   drill 3
  game.ts        the state machine: attract, brief, drill, results, initials, board, operator
  leaderboard.ts local board, initials check, CSV export
  bots.ts        simulated players (attract demo, tests, calibration)
src/render/    Canvas 2D drawing: sky, scenes, effects, second-screen board
src/platform/  Browser glue: sizing, pointer and key events, sound, local storage
tests/         Vitest suites, including a fake canvas and a fake page
scripts/       calibrate, render screenshots, single-file build
```

Time and input are passed into the game from outside, so the same code runs in the browser at any refresh rate and in tests with a fake clock. That is what lets the test suite play thousands of complete runs in a few seconds.

## Tests

`npm test` runs 99 tests in 11 files. They cover:

- each drill's rules and scoring, including edge cases (false starts, misses, expired targets, frame stutters);
- fairness: every run has the same reaction waits and the same cursor travel, only the order and directions change;
- frame-rate independence: the tracking ring follows the same path and pays the same at 30, 60 and 144 frames per second;
- the full loop and every timeout path back to the attract screen;
- the leaderboard: ordering, ties, the size cap, damaged storage, CSV export;
- every screen's text, read back from a recording canvas;
- the real page script driven through fake browser events: a full run by mouse, initials saved to local storage, the operator panel, the second screen;
- a soak run: 250 back-to-back simulated visitors of mixed skill, more than three hours of booth time, with walk-aways and menu mashing.

## Balance

Numbers in `src/core/balance.ts` were set against four simulated players, not against people. `npm run calibrate` prints the current spread (400 runs each):

| Simulated player | 10th percentile | Median | 90th percentile | Reaches space | Typical layer |
|---|---|---|---|---|---|
| novice | 27.6 km | 31.4 km | 35.4 km | 0% | Stratosphere |
| casual | 49.2 km | 54.3 km | 59.8 km | 0% | Mesosphere |
| skilled | 82.1 km | 88.5 km | 95.1 km | 0% | Thermosphere |
| pro | 120.0 km | 125.5 km | 128.3 km | 100% | Space |

These are models (normally distributed reaction times, Fitts's law pointing, delayed tracking with jitter). Real playtests decide the final numbers; [Tuning](docs/TUNING.md) says what to watch and which constants to change.

## Assets and credits

All art is drawn in code and all sound is synthesised in the browser. There are no image, font, audio or data files from anyone else in this repository.

Skill Ceiling is an independent project. It is not owned, endorsed or sponsored by Cloud9, JetBrains, GRID or Riot Games, and it uses none of their names, logos, characters or game content.

## Licence

[MIT](LICENSE)
