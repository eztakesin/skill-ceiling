# Methodology

## The problem

The Event Mini Game category asks for a game a fan can play at a booth while waiting in line. That sets hard constraints the design has to meet before it can be fun:

- a stranger must understand it with no explanation;
- a run must be short, with a clear end and a score;
- it must work with whatever input a booth has, at minimum one mouse;
- it must reset cleanly between players and survive a full day unattended;
- scores must mean something, or the leaderboard is noise.

Skill Ceiling answers each of these directly. This page explains how.

## One idea: skill becomes altitude

The game measures the three mechanical skills that aim-heavy esports depend on, in the order a player naturally warms up:

1. **Reaction**: wait for a signal, click.
2. **Flick**: jump the cursor to a target and click it.
3. **Tracking**: keep the cursor on something that moves.

Each drill pays out in kilometres and the three add up to one number. The score is also the scenery: the background sky is drawn from the current altitude, so the player and everyone watching can see the run rise through cloud, into the dark, past an aurora and over the curve of the planet. The layers of the real atmosphere (troposphere to 12 km, stratosphere to 50, mesosphere to 85, thermosphere, and space from 100 km) double as rank names, and 100 km gives every player the same clear goal: get to space.

A single cumulative number was chosen over three separate scores because a booth leaderboard needs one column, and because a weak first drill should leave the player still wanting to finish the run.

## No tutorial

Three things replace a tutorial:

- **A self-playing demo.** The attract screen runs the real game with a simulated player in a framed preview, so a passer-by watches all three drills before touching the mouse. It is the same code as the game, not a video.
- **One instruction per drill.** A card shows for 2.6 seconds before each drill with a single line ("WAIT FOR GREEN. THEN CLICK!"). Clicks are ignored while it shows, so impatient clicking cannot skip it.
- **Signals that do not rely on colour alone.** The reaction signal changes colour, shape and word ("WAIT" to "GO!"); the tracking ring switches between a dashed and a solid outline as well as amber and green.

## Fair scores

A leaderboard is only worth chasing if two players faced the same test. Fully random runs are unfair (one player gets short, predictable waits and nearby targets); one fixed run is fair but can be memorised by watching the player in front. Skill Ceiling uses runs that are random but equally hard by construction:

- **Reaction:** every run uses the same five waits before the signal (1.1 s to 2.7 s) in a shuffled order. Total waiting time is identical; the next wait cannot be predicted.
- **Flick:** the distance from each target to the next comes from a fixed set of twelve jump lengths, reshuffled each time the set is used up. Cursor travel per twelve targets is identical for everyone; only the directions differ. Target size shrinks on the same schedule for everyone.
- **Tracking:** the ring follows the same speed curve and the same steering strength in every run; only the steering phases come from the seed.

The tests check these properties across many seeds rather than trusting them.

For a staged head-to-head there is a **tournament mode**: every player that day gets the identical run, derived from the event name and the date.

Three more details protect the numbers:

- A click sooner than 100 ms after the signal counts as a false start: nobody reacts that fast, so it was a guess.
- The tracking ring's path is advanced in fixed 8 ms steps, so it does not depend on the monitor's refresh rate, and a frame longer than 100 ms earns nothing, so a stutter can never help.
- If the browser tab is hidden mid-run the run is cancelled instead of paused.

Reaction times include the booth's own display and mouse delay. That delay is the same for every player on the same machine, so scores are comparable within an event; they are not comparable between different machines.

## Scoring

All constants are in `src/core/balance.ts`.

- **Liftoff** pays 4.8 km for a reaction of 170 ms or faster, falling in a straight line to 0.5 km at 600 ms. False starts and timeouts pay nothing.
- **Climb** pays 0.96 km per hit, multiplied by speed (1.5 for a hit within 300 ms of the target appearing, down to 0.6 at 1.1 s) and by combo (4% per consecutive hit, capped at 1.6). A miss costs 0.35 km and the combo. An ignored target expires after 1.6 s and breaks the combo.
- **Slipstream** pays 1.75 km per second inside the ring, rising to 1.5 times that after three unbroken seconds inside.

The weights were chosen so that no single drill decides the result (each stays under 60% of the total for every simulated player) and so that space is rare.

## Calibration with simulated players

The scoring was tuned against four simulated players before any person played it. Each one drives the real game through the same input calls a mouse makes:

- reaction times drawn from a normal distribution, with an occasional false start;
- pointing by Fitts's law (movement time grows with distance and shrinks with target size), a minimum-jerk path, and scatter around the aim point;
- tracking by following where the ring was a moment ago, with a slowly wandering hand jitter.

`npm run calibrate` prints the result. With the shipped numbers the four models land in four different layers (stratosphere, mesosphere, thermosphere, space) with clear gaps between them, and only the strongest reaches space.

This is a sanity check on the shape of the scoring, not evidence about people. The models' parameters are estimates. The numbers should be re-tuned from real playtests; `docs/TUNING.md` describes how.

## Booth readiness

- **State machine with a timeout on every state.** attract, instruction card, drill, results, initials, board and operator panel each have a path back to the attract screen that needs no input. A test starts from each state, sends nothing and checks the game returns.
- **Walk-aways.** Ten seconds without mouse movement or a click during a drill cancels the run and saves nothing. A finished run is never lost: if nobody enters initials it is saved without a name.
- **Bounded memory.** Visual effects, the event queue and the leaderboard all have fixed caps. A soak test plays 250 back-to-back visitors (more than three hours of simulated booth time, with walk-aways, menu mashing and refused initials) and checks the caps and the board after every visitor.
- **Storage that cannot break the booth.** The board is local storage on the booth machine. Damaged data starts a clean board and tells the operator; a full or blocked store falls back to memory.
- **Any screen.** The game draws on a fixed 1920 by 1080 stage scaled to fit the window, so distances and difficulty are the same on a laptop and a TV.
- **No dependencies at run time.** Art is drawn in code, sound is synthesised, fonts are the system's. The built game is one HTML file and one 54 KB script, or a single self-contained HTML file.

## How it was tested, and what was not

Tested automatically (99 tests): rules, scoring, fairness properties, frame-rate independence, every screen's text, the full loop through the real page script with simulated browser events, storage, and the soak run. Every screen was also rendered to an image through the game's own drawing code and inspected.

Not covered by automated tests, and to be confirmed by hand on real hardware: behaviour in each browser, sound, fullscreen, touch input, frame rate on the booth machine, the single-file build opened straight from disk, and the two-window leaderboard across two monitors.
