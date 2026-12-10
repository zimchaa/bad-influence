# ❄ Bad Influence – Corporate Edition (Winter Spin)

A hybrid icebreaker for in-room and online players. People scan a QR code, add their name and one annoying thing about corporate life, and play from their phones. The big screen (shared in Teams) runs the show.

- **Host screen:** `/host` – put it on the room screen and share it in Teams
- **Players:** `/` – the QR code on the host screen points here

## How a round works
1. Host presses **Start** (or **Space**). The server picks a **Judge** (everyone judges once before anyone judges twice, alternating room/online) and two **Spin Doctors** (fewest turns first, mixed room/online where possible).
2. Two reels spin and land on a random annoyance for each Spin Doctor (never their own card; players' cards before starter cards).
3. Host presses **GO**: Spin Doctor A gets the timer (20s by default), then **GO** again for B. Phones show their card, a countdown and "stuck? try an angle" prompts.
4. The Judge taps the winner on their phone (or the host clicks "Judge's pick"). Everyone else can vote **crowd favourite** for fun.
5. Reveal → **Next round**. Use **🏆 Podium** at the end.

Phones also have an emoji bar; reactions float up on the big screen.

## Host controls
| | |
|---|---|
| **Space** | main action (Start / GO / Stop timer / Next) |
| ↻ Card A / B | redraw a card (e.g. someone wrote about a real person) |
| ⤼ New line-up | re-pick Judge and Spin Doctors (if someone has dropped off) |
| 👥 Players | add people without phones, switch room/online, sit someone out, remove |
| 🎩 Hat | see/hide/add annoyances (moderation) |
| ⚙ | seconds per pitch, head-to-head mode (same card for both), starter cards on/off, reset |
| F / M | fullscreen / mute |

## Settings (environment variables)
| Var | Purpose |
|---|---|
| `HOST_KEY` | Recommended. Locks the host screen: open `/host?key=YOURKEY` |
| `PUBLIC_URL` | Force the URL in the QR code (normally auto-detected) |
| `GAME_TITLE` | Change the title (default "Bad Influence") |
| `PORT` | Default 3000 |

The game state is saved to `data/state.json`, so a restart mid-game picks up where it left off.

## Hosting

**It must run as one server instance.** Game state lives in memory, so don't use autoscaling with more than 1 instance.

### Replit (quickest)
1. Create a new **Node.js** Repl and upload these files (or import from GitHub).
2. In **Secrets**, add `HOST_KEY`.
3. Press **Run**. The preview URL (`…replit.dev`) works while the Repl is open, which is fine for a 30-minute session.
4. For a stable URL, **Deploy → Reserved VM** (the `.replit` file is already set to this). Avoid Autoscale unless max instances = 1.

### Render (free alternative)
New → Web Service → connect the repo → Build `npm install`, Start `npm start`, add `HOST_KEY`. Free instances sleep when idle, so open the page 2 minutes before you start.

### Run locally + tunnel
`npm install && npm start`, then `npx cloudflared tunnel --url http://localhost:3000` (or ngrok) and share the https URL.

## Run locally
```
npm install
npm start
# host: http://localhost:3000/host   players: http://localhost:3000/
```
