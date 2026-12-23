# Chess Room

A browser chess room replacing the previous PartyRush prototype.

## Features

- Full legal chess rules through chess.js: check, checkmate, stalemate, castling, en passant, promotion, repetition and draw detection.
- Click-to-move board with legal destination hints, last-move highlighting and board flip.
- Stockfish 19 Lite WebAssembly engine for bot play and unlimited repeatable, user-triggered position analysis (each search is bounded by depth and a time safety limit).\n- Move coaching compares the position before and after the latest move, classifying likely blunders, inaccuracies and solid moves.\n- Personalization: saved display name, five board themes, three piece styles and adjustable move animations.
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


## Stockfish engine

Chess Room loads the Stockfish.js 19 Lite single-threaded WebAssembly build in a browser Web Worker from jsDelivr. It powers bot moves and board-aware hints in both single-player and online matches. The single-threaded build avoids cross-origin isolation headers and is a lighter download than the full engine. The existing local search remains as a fallback if the engine cannot load.

Stockfish.js is maintained by Nathan Rugg and is distributed under the GNU General Public License v3.0. See the [Stockfish.js project](https://github.com/nmrugg/stockfish.js) and [license](https://www.gnu.org/licenses/gpl-3.0.html). The engine is fetched from the npm package at runtime; it is not bundled into this repository.


## Accounts and starting Elo

Chess Room uses Supabase Auth for email/password accounts. A player must have a confirmed email and a matching row in `public.chess_profiles` before the lobby or either game mode can open.

The database trigger creates the chess profile when an auth user is created. Starting Elo is selected at signup (400–2000, in 100-point steps) and stored in `initial_elo`; authenticated clients have SELECT permission and can only UPDATE `display_name`. The display name editor saves to the account profile. The initial rating, current rating, peak rating and record cannot be edited from the browser. The app does not award rating changes for browser-only bot or peer-to-peer matches because those results are not server-verifiable.

### Email OTP template

In Supabase Dashboard → Authentication → Email Templates → Confirm signup, configure the confirmation email to display the one-time code variable `{{ .Token }}` (rather than only a confirmation URL). The app's verification screen accepts the six-digit signup OTP. Make sure email confirmations are enabled and set the Site URL / redirect allow-list to the deployed Chess Room URL.

For reliable delivery to real users, configure a custom SMTP provider in Supabase Authentication settings. The built-in sender is intended for testing and may have delivery/rate restrictions.

### Supabase project

- Project ref: `dzceiyfdgovaszucqzlj`
- Frontend uses the publishable key only. Never put a Supabase secret or service-role key in browser code.
- Chess-specific account data lives in `chess_profiles`; the existing general-purpose `profiles` table is not modified.

## Recent game archive

Completed bot and private-room games are saved locally per signed-in account on the current device. The dashboard shows the latest six results, win/draw/loss totals, favorites, and PGN copy/export. This archive is device-local; it is not yet synchronized between devices or stored as a server-side account history. Bot and peer-to-peer results remain unrated until a server-validated rating service is implemented.
