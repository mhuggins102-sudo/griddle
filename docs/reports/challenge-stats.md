# Challenge statistics from the challenge bot

Run on 2027-01-02 by `tools/calibrate-challenges.js`: 200 games per challenge, a fresh board and fresh draws each game, the bot's vocabulary capped at the 8,000 most common words, its usual spread of play (it takes one of its three best options a quarter of the time).

The bot is a greedy player that never misses a word it knows, so its scores run above a person's; the spread between challenges is the useful part. Columns: **Target** is the current pass mark and **Pass** the share of the bot's games that reached it; **Mean**, **P25**, **Median**, **P75**, **Min** and **Max** describe its final scores (words, the twist's points, the tile ladder, any turn bonus); **Twist pts** is what the twist's own bonus scored per game (the bonus twists only; a rule or deal twist has no bonus of its own, nor does a twist whose effect is a move or a view, such as Clairvoyant, Choice Draw and Corner Cutter); **vs plain** is the mean against plain play on the same seeds (for a deal twist the letters differ, so it is a guide); **Draws** is the bot's draws per game.

## Bonus points

| Challenge | Target | Pass | Mean | P25 | Median | P75 | Min | Max | Twist pts | vs plain | Draws |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Diagonal Dividend | 175 | 49% | 176 | 163 | 174 | 190 | 108 | 235 | 26.6 | +18 | 0.2 |
| Open Field | 175 | 58% | 179 | 163 | 180 | 194 | 122 | 247 | 21.1 | +21 | 0.3 |
| Crossroads | 175 | 63% | 181 | 165 | 183 | 195 | 121 | 238 | 22.4 | +23 | 0.2 |
| Short Stack | 175 | 80% | 191 | 177 | 194 | 208 | 120 | 235 | 36.7 | +34 | 0.3 |
| Long Haul | 175 | 48% | 170 | 151 | 172 | 189 | 107 | 235 | 11.2 | +12 | 0.3 |
| Hot Spots | 200 | 49% | 198 | 180 | 198 | 214 | 145 | 271 | 51.7 | +40 | 0.2 |
| Premium Squares | 200 | 36% | 189 | 171 | 191 | 207 | 117 | 244 | 34.5 | +32 | 0.2 |

## Letters and draws

| Challenge | Target | Pass | Mean | P25 | Median | P75 | Min | Max | Twist pts | vs plain | Draws |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clairvoyant | 150 | 68% | 161 | 146 | 161 | 178 | 103 | 242 | – | +3 | 0.4 |
| Choice Draw | 150 | 80% | 171 | 157 | 174 | 185 | 120 | 242 | – | +14 | 2.4 |
| Drought | 100 | 76% | 111 | 100 | 110 | 121 | 66 | 159 | – | -47 | 1.2 |
| Dry Well | 150 | 69% | 158 | 142 | 159 | 173 | 87 | 211 | – | +0 | 0.3 |
| Vowel Flood | 150 | 70% | 159 | 146 | 159 | 174 | 93 | 211 | – | +2 | 0.4 |
| Heavy Metal | 150 | 68% | 158 | 145 | 159 | 173 | 99 | 237 | – | +0 | 0.2 |
| Penny Tiles | 150 | 68% | 161 | 145 | 161 | 177 | 105 | 214 | – | +3 | 0.2 |
| What You See | 150 | 67% | 159 | 142 | 160 | 176 | 102 | 242 | – | +2 | 0 |
| Quandary | 125 | 58% | 131 | 117 | 129 | 144 | 87 | 197 | – | -27 | 0.6 |
| Stamp | 175 | 28% | 160 | 146 | 159 | 177 | 99 | 224 | – | +3 | 0.5 |

## Which words count

| Challenge | Target | Pass | Mean | P25 | Median | P75 | Min | Max | Twist pts | vs plain | Draws |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| No Shorties | 150 | 37% | 143 | 124 | 142 | 161 | 77 | 228 | – | -15 | 1.6 |
| Full Lines | 125 | 33% | 119 | 100 | 117 | 138 | 62 | 217 | – | -39 | 3.1 |
| Mirror | 125 | 54% | 131 | 115 | 126 | 145 | 77 | 203 | – | -27 | 0.6 |
| Slant | 100 | 45% | 98 | 86 | 97 | 109 | 60 | 146 | – | -60 | 0.7 |
| Bullseye | 100 | 9% | 79 | 70 | 78 | 89 | 47 | 124 | – | -78 | 2.5 |
| Chain Reaction | 150 | 50% | 151 | 132 | 150 | 167 | 98 | 218 | – | -7 | 0.2 |
| Fresh Tiles | 125 | 1% | 67 | 54 | 62 | 75 | 38 | 175 | – | -91 | 8.3 |
| Twins | 88 | 18% | 69 | 56 | 68 | 81 | 33 | 141 | – | -89 | 3.2 |

## The board and the moves

| Challenge | Target | Pass | Mean | P25 | Median | P75 | Min | Max | Twist pts | vs plain | Draws |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Corner Cutter | 150 | 70% | 162 | 145 | 162 | 178 | 101 | 221 | – | +4 | 0.3 |
| Three Jokers | 200 | 57% | 203 | 189 | 205 | 218 | 148 | 253 | – | +45 | 0.1 |
| Blitz | 100 | 38% | 95 | 84 | 94 | 106 | 60 | 136 | – | -63 | 0 |
| Conveyor | 125 | 13% | 102 | 86 | 99 | 115 | 54 | 192 | – | -56 | 0 |
| Boulders | 175 | 34% | 163 | 147 | 164 | 178 | 96 | 221 | – | +6 | 0.4 |
| Build Around | 175 | 72% | 191 | 173 | 191 | 206 | 127 | 287 | – | +33 | 0.5 |

## Across the catalogue

- Mean score over every challenge: 148.
- The bot reaches the target in 51% of its games on average; easiest for it: Short Stack (80%), Choice Draw (80%), Drought (76%); hardest: Fresh Tiles (1%), Bullseye (9%), Conveyor (13%).

