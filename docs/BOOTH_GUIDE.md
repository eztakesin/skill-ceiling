# Booth guide

Everything an operator needs on one page.

## Set-up

1. Build once on any machine with Node 22.18 or newer: `npm install`, then `npm run build`.
2. Pick one way to run it on the booth machine:
   - **Local server (recommended):** copy the project, run `npm run booth`, open `http://127.0.0.1:4173`.
   - **Any static host:** upload the `dist/` folder and open its address.
   - **Single file:** copy `dist/skill-ceiling-offline.html` to the machine and open it in the browser. No server, no network.
3. Put the browser in fullscreen: press F11, or use the operator panel. For an unattended booth, start Chrome or Edge in kiosk mode, for example `chrome --kiosk --app=http://127.0.0.1:4173`.
4. Plug in a mouse. Nothing else is needed.

The game scales to any screen. It is designed at 16:9; other shapes get bars at the edges.

## Second screen (optional)

Open the same address with `#board` at the end in a second browser window (for example `http://127.0.0.1:4173/#board`), drag that window to the second monitor and click it once to make it fullscreen. It shows the top ten and announces each new score within two seconds.

Both windows must be in the same browser on the same machine: the board is stored in that browser. A different browser or a private window has its own, empty board.

## Operator panel

On the attract screen, press and hold the top-left corner of the game for 2.5 seconds. A ring fills while you hold.

| Button | What it does |
|---|---|
| SOUND | Turns sound effects on or off. Remembered. |
| RUNS | FAIR RANDOM: each player gets a fresh, equally hard run. TOURNAMENT: every player today gets the identical run. Remembered. |
| EXPORT SCORES AS CSV | Downloads every stored score with its skill breakdown. |
| FULLSCREEN | Enters or leaves fullscreen. |
| HOLD TO CLEAR THE BOARD | Hold for 2 seconds to delete all scores. A tap does nothing. |
| CLOSE | Back to the attract screen. Also closes by itself after a minute. |

The panel also shows the number of scores, how many runs were started, finished and abandoned, the version and the frame rate.

## Options in the address

Add these to the page address, joined with `&`:

- `?event=Your%20Event` shows the event name on the attract screen and the second screen (letters, digits and basic punctuation, up to 28 characters).
- `?mode=tournament` starts in tournament mode.
- `?sound=0` starts with sound off.

Example: `http://127.0.0.1:4173/?event=Demo%20Day&sound=0`

## What the game does by itself

- A player who stops touching the mouse for 10 seconds during a drill is cancelled; nothing is saved.
- The results screen moves on after 9 seconds; initials entry saves the score without a name after 15 seconds of no input; the board returns to the attract screen after 12 seconds.
- Switching away from the tab cancels a run in progress.
- The board keeps the best 200 scores.

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| No sound | Browsers only allow sound after the first click. Check SOUND in the operator panel and the machine's volume. |
| Second screen stays empty | It is in a different browser or profile from the game window. Open both in the same browser. |
| Scores gone after restart | The browser was in private mode, or its site data was cleared. Use a normal window and export the CSV at the end of each day. |
| Panel says old data was unreadable | The stored board was damaged, so a clean one was started. Nothing else is affected. |
| Motion looks choppy | Check the frame rate in the operator panel. Close other programs, or lower the screen resolution. |
| System cursor visible on top of the game | The pointer left the browser window. Use fullscreen or kiosk mode. |
