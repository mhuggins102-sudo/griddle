# Which percentile of the bot should set a target

Made on 2027-01-02 from the bot's saved distributions (data/challenge-calibration.json: 200 games per challenge, the 8,000-word cap) and the daily leaderboard: 43 days with scores (2026-11-18 to 2027-01-01), 83 human plays by 5 players, each set against GridBot's line for the same grid.

## How a player compares with the bots

- A human play scored a median 0.72 of GridBot's score on the same grid (quartiles 0.60 and 0.83); 7% of plays beat GridBot.
- The regulars (2 players with 20 plays or more): GuyIncognito median 0.71 over 39 plays; JoeyJoeJoe median 0.72 over 27 plays.
- GridBot is the stronger bot. On the same 200 plain 5×5 boards (the calibration tool's seeds), GridBot as the daily plays it (the 8,000-word cap, draws and wilds on) scores a mean 169.4 against the challenge bot's 157.7: 1.07× (median board ratio 1.05; GridBot ahead on 72% of boards). The challenge bot takes one of its three best options a quarter of the time; GridBot never does.
- So a player's score on a challenge board is modelled as the bot's score there × 1.07 × a ratio drawn from that player's daily plays. A target lets a player pass in the share of (board, ratio) pairs that reach it.

## What each rule would let the regulars pass

A rule takes one percentile of the bot's 200 scores as the target, rounded up to a multiple of five. "Bot passes" is the share of the bot's own games at or above that rounded target, averaged over the challenges (the rounding takes a few points off the nominal share). The player columns are the estimated share of that player's attempts that would pass, averaged over the challenges.

| Rule | Bot passes | GuyIncognito (39 plays) | JoeyJoeJoe (27 plays) | HansMoleman (8 plays) | All plays |
|---|---:|---:|---:|---:|---:|
| Target at the bot's p60 | 38% | 10% | 10% | 28% | 13% |
| Target at the bot's p50 | 48% | 13% | 13% | 32% | 16% |
| Target at the bot's p40 | 58% | 17% | 17% | 37% | 20% |
| Target at the bot's p30 | 68% | 21% | 22% | 43% | 24% |
| Target at the bot's p25 | 73% | 24% | 25% | 46% | 27% |
| Target at the bot's p20 | 78% | 28% | 29% | 51% | 31% |
| Target at the bot's p15 | 83% | 32% | 33% | 56% | 35% |
| The hand-set targets as they are | 50% | 14% | 15% | 33% | 17% |

## Per challenge

"Regulars" is the estimated share of the regulars' attempts that would pass at the target beside it. The rows run from the challenge the bot finds easiest to the one it finds hardest at the current target. Where the bot itself plays badly (Fresh Tiles, Bullseye, Conveyor, Twins) its numbers say little, so those rows carry no estimate: a person who plans ahead does better there than the bot does.

| Challenge | Target now | Bot passes | Regulars | Target at p40 | Regulars | Target at p30 | Regulars | Target at p20 | Regulars |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Choice Draw | 150 | 80% | 28% | 170 | 13% | 165 | 16% | 150 | 28% |
| Short Stack | 175 | 80% | 22% | 190 | 12% | 180 | 18% | 175 | 22% |
| Drought | 100 | 76% | 25% | 110 | 14% | 105 | 18% | 100 | 25% |
| Build Around | 175 | 72% | 22% | 185 | 16% | 180 | 19% | 170 | 26% |
| Vowel Flood | 150 | 70% | 20% | 155 | 16% | 150 | 20% | 145 | 24% |
| Corner Cutter | 150 | 70% | 22% | 155 | 18% | 150 | 22% | 145 | 26% |
| Dry Well | 150 | 69% | 18% | 155 | 15% | 150 | 18% | 140 | 27% |
| Penny Tiles | 150 | 68% | 21% | 155 | 17% | 150 | 21% | 145 | 25% |
| Clairvoyant | 150 | 68% | 21% | 155 | 17% | 150 | 21% | 145 | 25% |
| Heavy Metal | 150 | 68% | 18% | 155 | 15% | 150 | 18% | 140 | 27% |
| What You See | 150 | 67% | 20% | 155 | 16% | 150 | 20% | 140 | 29% |
| Crossroads | 175 | 63% | 16% | 180 | 13% | 170 | 19% | 160 | 27% |
| Open Field | 175 | 58% | 15% | 170 | 18% | 165 | 22% | 160 | 26% |
| Quandary | 125 | 58% | 18% | 125 | 18% | 120 | 23% | 115 | 28% |
| Three Jokers | 200 | 57% | 13% | 200 | 13% | 195 | 15% | 185 | 22% |
| Mirror | 125 | 54% | 19% | 125 | 19% | 120 | 23% | 115 | 28% |
| Chain Reaction | 150 | 50% | 15% | 145 | 18% | 135 | 26% | 130 | 31% |
| Diagonal Dividend | 175 | 49% | 13% | 175 | 13% | 165 | 19% | 160 | 23% |
| Hot Spots | 200 | 49% | 11% | 190 | 16% | 185 | 19% | 175 | 27% |
| Long Haul | 175 | 48% | 12% | 165 | 17% | 155 | 24% | 145 | 33% |
| Slant | 100 | 45% | 12% | 95 | 17% | 90 | 23% | 85 | 30% |
| Blitz | 100 | 38% | 10% | 90 | 20% | 90 | 20% | 85 | 27% |
| No Shorties | 150 | 37% | 11% | 140 | 17% | 130 | 25% | 120 | 35% |
| Premium Squares | 200 | 36% | 8% | 185 | 15% | 175 | 21% | 170 | 25% |
| Boulders | 175 | 34% | 8% | 160 | 15% | 155 | 18% | 145 | 27% |
| Full Lines | 125 | 33% | 13% | 115 | 20% | 110 | 24% | 95 | 41% |
| Stamp | 175 | 28% | 7% | 155 | 17% | 150 | 21% | 145 | 25% |
| Twins | 88 | 18% | – | – | – | – | – | – | – |
| Conveyor | 125 | 13% | – | – | – | – | – | – | – |
| Bullseye | 100 | 9% | – | – | – | – | – | – | – |
| Fresh Tiles | 125 | 1% | – | – | – | – | – | – | – |

## Caveats

- The ratios come from daily grids (5×5 and 6×6, with the day's twist), one counted attempt a day. A challenge can be retried and learnt, so a regular who keeps at one should pass more often than the estimate.
- The strength ratio between the bots is measured on plain boards and assumed to hold under every twist.
- Only the top ten of a day and the few players who post reach the leaderboard; casual players who never post are not in the sample.
- Made by a scratch script from the session of 2 Jan 2027, not by a tool in the repo; the method is in HANDOFF.md.
