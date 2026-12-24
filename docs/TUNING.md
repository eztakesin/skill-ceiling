# Tuning from playtests

The shipped numbers were set against simulated players. Before an event, watch real people play and adjust. Every number is in `src/core/balance.ts`; after a change run `npm test` and `npm run calibrate`.

## What to record

Ask at least ten people of mixed skill to play twice each. Export the scores from the operator panel: the CSV has altitude, average reaction, false starts, hits, accuracy, best combo and time on target for every run.

## What good looks like

| Measure | Target | If it is off |
|---|---|---|
| A first-time player finishes without asking a question | Nearly everyone | Reword the instruction lines in `src/render/scenes.ts` (`DRILL_INFO`), or lengthen `brief.durationMs` |
| First-run altitude for a non-gamer | 20 to 45 km | Raise or lower the three pay rates together |
| Share of all runs that reach space | Under 1 in 10 | Change `SPACE_KM` only as a last resort; prefer the pay rates |
| Time on target in Slipstream for a casual player | 40% to 65% | Ring size (`tracking.radiusStart`, `radiusEnd`) and speed (`speedStartPx`, `speedEndPx`) |
| Targets hit in Climb by a casual player | 15 to 25 | Target size (`flick.radiusStart`, `radiusEnd`) and lifetime (`targetLifeMs`) |
| False starts per run | Under 1 on average | If higher, the wait signal is not clear enough on this screen |
| Second run beats first run | Most players | If not, the game is too random; check for stutter and input lag |
| Whole visit, including initials | Under 90 seconds | Shorten `flick.durationMs` or `tracking.durationMs` |

## Pay rates

Each drill has one main dial:

- Liftoff: `reaction.maxKm` and `reaction.minKm`
- Climb: `flick.baseKm`
- Slipstream: `tracking.kmPerSec`

Keep any one drill under about 60% of a typical total, so that no single skill decides the board. The test `tests/balance.test.ts` checks this for the simulated players and will fail if a change breaks it; update the simulated players in `src/core/bots.ts` to match what you measured, then the test bands.

## Machine check

Before opening the booth, on the actual machine and screen:

1. Operator panel shows a steady frame rate at the screen's refresh rate.
2. Play one run with sound on.
3. Leave a run half way and confirm it returns to the attract screen in about 10 seconds.
4. Open the second screen and confirm a new score appears there.
5. Export the CSV and open it.
