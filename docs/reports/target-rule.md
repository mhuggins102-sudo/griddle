# Which percentile of the bot should set a target

Made on 2027-01-02 from the bot's saved distributions (data/challenge-calibration.json: 200 games per challenge, the 8,000-word cap) and the daily leaderboard: 43 days with scores (2026-11-18 to 2027-01-01), 83 human plays by 5 players, each set against GridBot's line for the same grid.

## How a player compares with the bots

- A human play scored a median 0.72 of GridBot's score on the same grid (quartiles 0.60 and 0.83); 7% of plays beat GridBot.
- The regulars (2 players with 20 plays or more): GuyIncognito median 0.71 over 39 plays; JoeyJoeJoe median 0.72 over 27 plays.
- GridBot is the stronger bot: on 100 plain 5×5 boards it scores a mean 190.4 against the challenge bot's 157.7 on its plain control (1.21×). The challenge bot takes one of its three best options a quarter of the time; GridBot never does.
- So a player's score on a challenge board is modelled as the bot's score there × 1.21 × a ratio drawn from that player's daily plays. A target lets a player pass in the share of (board, ratio) pairs that reach it.

## What each rule would let the regulars pass

The rule names the bot's percentile that becomes the target (rounded up to fives); "bot passes" is the share of its own games at or above it.

| Rule | Bot passes | GuyIncognito (39 plays) | JoeyJoeJoe (27 plays) | HansMoleman (8 plays) | All plays |
|---|---:|---:|---:|---:|---:|
| Target at the bot's p60 | 40% | 20% | 21% | 42% | 24% |
| Target at the bot's p50 | 50% | 25% | 26% | 48% | 28% |
| Target at the bot's p40 | 60% | 31% | 32% | 54% | 34% |
| Target at the bot's p35 | 65% | 33% | 34% | 56% | 36% |
| Target at the bot's p30 | 70% | 37% | 37% | 60% | 39% |
| The hand-set targets as they are | 50% | 27% | 28% | 48% | 30% |

## Per challenge

"Regulars" is the estimated share of the regulars' attempts that would pass. The rows run from the challenge the bot finds easiest to the one it finds hardest at the current target. Where the bot itself plays badly (Fresh Tiles, Bullseye, Conveyor, Twins) the estimate says little: a person who plans ahead does better there than the bot's numbers suggest.

| Challenge | Target | Bot passes | Regulars | Target at bot 50% | Regulars | Target at bot 60% | Regulars |
|---|---:|---:|---:|---:|---:|---:|---:|
| Choice Draw | 150 | 80% | 47% | 175 | 23% | 170 | 27% |
| Short Stack | 175 | 80% | 41% | 195 | 23% | 190 | 27% |
| Drought | 100 | 76% | 42% | 110 | 27% | 110 | 27% |
| Build Around | 175 | 72% | 39% | 195 | 23% | 185 | 30% |
| Vowel Flood | 150 | 70% | 35% | 160 | 26% | 155 | 31% |
| Corner Cutter | 150 | 70% | 38% | 165 | 25% | 155 | 33% |
| Dry Well | 150 | 69% | 34% | 160 | 25% | 155 | 29% |
| Penny Tiles | 150 | 68% | 37% | 165 | 23% | 155 | 32% |
| Clairvoyant | 150 | 68% | 37% | 165 | 23% | 155 | 32% |
| Heavy Metal | 150 | 68% | 34% | 160 | 25% | 155 | 29% |
| What You See | 150 | 67% | 36% | 160 | 27% | 155 | 31% |
| Crossroads | 175 | 63% | 31% | 185 | 23% | 180 | 27% |
| Open Field | 175 | 58% | 30% | 180 | 26% | 170 | 34% |
| Quandary | 125 | 58% | 33% | 130 | 27% | 125 | 33% |
| Three Jokers | 200 | 57% | 28% | 205 | 24% | 200 | 28% |
| Mirror | 125 | 54% | 32% | 130 | 28% | 125 | 32% |
| Chain Reaction | 150 | 50% | 28% | 150 | 28% | 145 | 32% |
| Diagonal Dividend | 175 | 49% | 26% | 175 | 26% | 175 | 26% |
| Hot Spots | 200 | 49% | 25% | 200 | 25% | 190 | 32% |
| Long Haul | 175 | 48% | 24% | 175 | 24% | 165 | 31% |
| Slant | 100 | 45% | 24% | 100 | 24% | 95 | 31% |
| Blitz | 100 | 38% | 21% | 95 | 27% | 90 | 34% |
| No Shorties | 150 | 37% | 22% | 145 | 26% | 140 | 30% |
| Premium Squares | 200 | 36% | 19% | 195 | 22% | 185 | 30% |
| Boulders | 175 | 34% | 17% | 165 | 25% | 160 | 29% |
| Full Lines | 125 | 33% | 23% | 120 | 27% | 115 | 31% |
| Stamp | 175 | 28% | 17% | 160 | 27% | 155 | 31% |
| Twins | 88 | 18% | 9% | 70 | 27% | 65 | 35% |
| Conveyor | 125 | 13% | 10% | 100 | 29% | 95 | 35% |
| Bullseye | 100 | 9% | 7% | 80 | 27% | 75 | 35% |
| Fresh Tiles | 125 | 1% | 1% | 65 | 29% | 60 | 38% |

## Caveats

- The ratios come from daily grids (5×5 and 6×6, with the day's twist), one counted attempt a day. A challenge can be retried and learnt, so a regular who keeps at one should pass more often than the estimate.
- The strength ratio between the bots is measured on plain boards and assumed to hold under every twist.
- Only the top ten of a day and the few players who post reach the leaderboard; casual players who never post are not in the sample.
