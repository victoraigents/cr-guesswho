# Card Sleuth

A two-player deduction game played in the browser on two phones, using Clash Royale cards.

1. Player 1 creates a room and picks a board size (12 to 30 cards).
2. Player 2 joins with the 4-letter room code or the share link.
3. The server deals a random board that both players share, and gives each player a hidden secret card from it. Each room and each rematch gets a new board.
4. Players take turns asking yes/no questions ("Does it cost 4 elixir or more?") and tap cards to rule them out.
5. Name your opponent's card to win. A wrong guess does not end the game: the card is crossed out on your board for good, your opponent is told, and in turn mode the guess uses your turn. In face-to-face mode, play just continues.

The phone layout comes first: the whole board fits on one portrait screen.

## Room options

The player who creates a room can turn these on. They apply to both players and to every rematch.

- **Choose your own card**: each player picks their secret card instead of getting a random one.
- **Warn when your card is ruled out**: alerts a player when the opponent rules out their secret card.
- **Face to face**: questions are asked out loud, with no turns.
- **Troops only**: the board is drawn from troops only, with no spells or buildings.

## Hype animations

Each player picks an **Animations** level, on the home screen or in the in-game menu (Log): **Off**, **Light** or **Hype**. It only changes what that player sees and hears, and the setting is kept on the device.

**Light** keeps things calm, with a few small effects: a ray sweeps along a row or column of your board when you rule out its last card, each card you rule out gives a small puff, and the last cards, wrong guesses and the end of the game get a small banner (with a few fireworks when you win). Nothing covers the screen and nothing plays in the background. The line ray also plays in Hype, with a COMBO! shout.

With **Hype**, something happens on screen every second:

- **All game long**: random explosions, rising elixir drops, crowns and emoji, emote bubbles, lightning, a glowing arena and sparks wherever you tap. These effects never block a tap.
- **Arena callouts** on the clock: BATTLE!, then 2x ELIXIR! after 1 minute, OVERTIME!, 3x ELIXIR! and SUDDEN DEATH!
- **Reactions**: an explosion and a spell shout (FIREBALL!, THE LOG!…) on every card you rule out, a hit on the opponent's counter when they rule cards out, YES / NO stamps on answers, banners for incoming questions, your turn and guess mode.
- **Big full-screen animations** with flashes, shake, confetti and emoji when the opponent gets down to 10, 5, 3, 2 and then 1 card left; when your own board gets down to 5, 2 and then 1 card left; on a wrong guess; and at the end (a crown rain on victory, a fallen king tower on defeat). Each milestone plays once per game and resets on a rematch. A big animation lasts about 2 seconds, and a tap dismisses it.

**Hype sound** (on by default, with a switch under Hype animations and a 🔊 button in the game's top bar) adds explosions, airhorns, fanfares and a battle beat that speeds up as someone gets close to the end. Every sound is synthesized in the browser with the Web Audio API: there are no audio files. Browsers only start audio after a tap, so sound begins with your first tap on the page.

With the system's reduced-motion setting, the text and colours stay but the shake and particles are dropped.

## Implementation plan

The work is tracked as GitHub issues, done in this order:

1. Project scaffold: server, client shell, tests, CI
2. Card catalog: 120 cards with images, random board selection
3. Rooms and lobby: create and join by code, choose the board size
4. Game engine: secret cards, turns, questions and answers, guesses, rematch
5. Mobile-first game UI
6. Reconnection and robustness
7. Deploy with Dokploy (https://cr-guesswho.victor.tf)

## Stack

- Node.js 24, Express and Socket.IO. The server is authoritative and keeps rooms in memory.
- A plain HTML, CSS and JavaScript client with no build step.
- Tests with `node --test`.

## Development

```sh
npm install
npm run dev        # http://localhost:3000, restarts on change
npm test           # node --test
npm run import-cards   # refresh data/cards.json and public/cards/*.webp from RoyaleAPI
```

To play on two phones on the same Wi-Fi network, open `http://<your-computer-ip>:3000` on both.

## Deployment

The app is a single Node.js process. Rooms live in memory, so run **one replica**. A restart ends the games in progress.

- `Dockerfile`: Node 24 alpine, production dependencies only, runs as the `node` user, listens on `PORT` (default 3000), `HEALTHCHECK` on `GET /healthz`.
- **Dokploy**: an application with source *Git* (`https://github.com/victorboudet/cr-guesswho.git`), build type *Dockerfile*, auto-deploy on push, and the domain `cr-guesswho.victor.tf` with HTTPS (Let's Encrypt) to container port 3000. Traefik passes WebSocket upgrades through, so Socket.IO needs no extra configuration.

## Legal

Card data and images come from [RoyaleAPI](https://github.com/RoyaleAPI/cr-api-assets).

This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see [Supercell's Fan Content Policy](https://supercell.com/en/fan-content-policy/). This is a free, non-commercial fan project.
