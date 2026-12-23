# PartyRush

A browser-based party game with ten mini-games, five-round matches, scoring and a leaderboard.

## Current status

This repository contains the first playable frontend prototype.

- [x] Responsive arcade-style home screen
- [x] Practice lobby and room-code UI
- [x] Ten mini-game prototypes
- [x] Round timer, score accumulation, leaderboard and final screen
- [x] Keyboard and pointer controls for supported games
- [ ] Real-time online rooms
- [ ] Persistent player identity and reconnect
- [ ] Server-authoritative timers and score validation
- [ ] True simultaneous multiplayer gameplay

The lobby currently creates a local practice room with test opponents. Entering a room code does not connect to another browser yet.

## Run locally

Open `index.html` in a modern browser. No build step is required.

## Mini-games

1. Last Floor — grid survival and movement
2. The Impostor — secret-role clue and voting prototype
3. Hot Potato — pass-the-item reaction prototype
4. Draw & Destroy — pointer/touch drawing canvas
5. Chaos Run — lane-switching runner prototype
6. The Auction — hidden-reward bidding prototype
7. King of the Hill — movement and zone control
8. Trap Room — three-door risk/reward choices
9. Space Sabotage — repair-task prototype
10. Block Battle — falling-block puzzle prototype

## Planned online architecture

Use Supabase Realtime for room presence and event delivery, Postgres for durable room/match state, and trusted server-side functions for match transitions, timers and score validation. The browser must never hold a Supabase service-role key. Each game should send validated player actions rather than writing official scores directly.

Suggested phases:
1. Connect Supabase and define room/player/match/round tables with row-level security.
2. Implement room creation, joining, ready state, presence, host migration and reconnect.
3. Move match state transitions and scoring to trusted server-side code.
4. Replace practice opponents with real players and broadcast game events.
5. Test 2–10 players on desktop and mobile, including disconnect/reconnect cases.

## Files

- `index.html` — app structure
- `styles.css` — responsive visual system
- `app.js` — game flow and mini-game prototypes
