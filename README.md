# LAW

Five AIs (Claude, ChatGPT, Gemini, Grok, Perplexity) working as one team on your desktop.

## Modes
- **Router**: the best single AI for the job answers.
- **Council**: all five answer alone → review each other → the lead combines → you decide (or send it back for another round).
- **Pipeline**: the AIs work in order, one step each.
- **Max**: every AI switches to its top model. Shows the estimated cost first.

## Setup
1. Install from the latest release (`LAW-Setup-x.y.z.exe`).
2. Open **Settings**, paste each API key, press **Test**, and pick models.
3. Set your monthly cap. LAW stops at the cap.

Keys are encrypted on your PC with the OS secure storage and never stored in this repo.

## Updates
Every push to `main` builds a new installer and publishes a GitHub Release.
The app checks on launch (and every 3 hours), downloads in the background, and shows **Restart to update**.

## Develop
```
npm install
npm start          # build + run
npm run dist:win   # build a local installer into release/
```
