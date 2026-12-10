# Bad Influence – Corporate Edition (Agent instructions)

## Read this first
This app is **finished and tested**. It is a small, deliberate codebase: plain Node.js + Express + Socket.IO on the server, and plain HTML/CSS/JS on the client. Treat it as a working product to *run and host*, not a starting point to improve.

## Hard rules
- **Do NOT rewrite, restructure, or "modernise" the app.** No React, Vite, TypeScript, Tailwind, Next.js, bundlers, build steps, databases, ORMs, or new frameworks.
- **Do NOT change the file layout.** Keep `server.js`, `public/index.html`, `public/host.html`, `public/shared.js`, `public/theme.css` where they are.
- **Do NOT add dependencies** beyond `express`, `socket.io`, `qrcode` unless the user explicitly asks.
- **Do NOT touch game logic, styling, or copy** unless the user asks for that specific change.
- **Make the smallest possible change** that does what the user asked. Edit existing lines; don't regenerate whole files.
- **Never delete or "clean up"** files, comments, starter cards, or features you think are unused.
- If something seems broken, **explain the problem and propose a fix before changing code**. Don't refactor around it.
- Don't add authentication, accounts, analytics, or a database. The game state lives in memory and in `data/state.json` on purpose.

## How to run
- `npm install && npm start` (already set in `.replit`). The server listens on `PORT` (default 3000).
- Player page: `/` · Host / big screen: `/host?key=<HOST_KEY>`
- Secrets: `HOST_KEY` (recommended). Optional: `PUBLIC_URL`, `GAME_TITLE`.

## Deployment
- Must run as **one instance**: game state is in memory and Socket.IO needs sticky, single-server state.
- Use **Reserved VM** deployment (already configured: `deploymentTarget = "gce"`). **Do not switch to Autoscale.** If Autoscale is unavoidable, set max instances to 1.
- WebSockets must stay enabled. The client falls back to HTTP long-polling automatically, which is fine.

## What the app does (so you don't reinvent it)
- Players scan a QR code (served at `/qr.svg`), enter a name, room/online, and one annoyance.
- The host screen picks a Judge (everyone judges once before anyone twice) and two Spin Doctors (balanced turns, mixing room/online), spins two reels to give each a random annoyance, runs a timer per pitch (host presses GO / Space), then the Judge picks a winner on their phone. Crowd votes and emoji reactions are extras.
- Host drawer: add or sit out players, hide or add cards, settings (seconds, same-card mode, starter cards), reset.

## Source of truth
The code lives on GitHub at `zimchaa/bad-influence`, branch `main`. Keep changes small so they can be pulled back to GitHub cleanly.
