# Chess Room

A browser chess room replacing the previous PartyRush prototype.

## Features

- Full legal chess rules through chess.js: check, checkmate, stalemate, castling, en passant, promotion, repetition and draw detection.
- Click-to-move board with legal destination hints, last-move highlighting and board flip.
- Search-based chess bot with four selectable strengths.
- Board-aware **Think for me** feature: searches legal continuations, then explains the recommended move and lets the player play it.
- Online private rooms using PeerJS peer-to-peer data connections. The host is White and validates Black's move requests before broadcasting the move history.
- Move list, simple clocks, undo in bot mode, rematch and responsive layout.

## Run

Deploy the repository as a static site (for example on Vercel), or serve it locally over HTTP. The app loads chess.js and PeerJS from public CDNs, so internet access is required.

## Online play

1. Both players open the deployed site.
2. Host selects **Online Match → Create Room** and shares the six-character code.
3. Guest selects **Join Room** and enters the code.
4. Host plays White; guest plays Black.

PeerJS uses its public signaling service for connection setup. The match itself is peer-to-peer. The host browser validates incoming moves and sends the complete move list to the guest. This is suitable for casual private games, not tournament-grade anti-cheat or guaranteed uptime. If the host closes the page, the room ends.

## Bot and hints

The bot uses legal move generation and alpha-beta minimax search with a material and positional evaluation. The hint feature searches candidate legal moves before explaining the top recommendation. This is a lightweight browser engine, not Stockfish, and should not be described as grandmaster-strength.

## Project files

- `index.html` — app shell
- `styles.css` — responsive chess interface
- `app.js` — board, rules integration, search bot, hints and online rooms
