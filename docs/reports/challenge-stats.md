# Challenge statistics from the challenge bot

Drawn on 2027-01-02 by `tools/calibrate-challenges.js --retarget` from the stored distributions played on 2027-01-02: 200 games per challenge, a fresh board and fresh draws each game, the bot's vocabulary capped at the 8,000 most common words, the bot's usual spread of play (it takes one of its three best options a quarter of the time).

The bot is a greedy player that never misses a word it knows, so its scores run above a person's; the spread between challenges is the useful part. Columns: **Target** is the current pass mark and **Pass** the share of the bot's games that reached it; **Mean**, **P25**, **Median**, **P75**, **Min** and **Max** describe its final scores (words, the twist's points, the tile ladder, any turn bonus; the quartiles by nearest rank, the median of an even count the mid-point of its two middle values); **Twist pts** is what the twist itself scored per game: a bonus twist's bonus, or a word banked before play (Build Around's WALTZ); a rule or deal twist has nothing of its own to count, nor does a twist whose effect is a move or a view (Clairvoyant, Choice Draw, Corner Cutter); **vs plain** is the mean against plain play on the same seeds (for a deal twist the letters differ, so it is a guide); **Draws** is the bot's draws per game; **Suggested** is the tool's target at its --pass percentile, here p60: the score the bot reaches in about 40% of its games (a little fewer once rounded up to fives).

## Bonus points

| Challenge | Target | Pass | Mean | P25 | Median | P75 | Min | Max | Twist pts | vs plain | Draws | Suggested (p60) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Diagonal Dividend | 175 | 49% | 176 | 163 | 174 | 189 | 108 | 235 | 26.6 | +18 | 0.2 | 180 |
| Open Field | 175 | 58% | 179 | 163 | 179.5 | 194 | 122 | 247 | 21.1 | +21 | 0.3 | 190 |
| Crossroads | 175 | 63% | 181 | 164 | 183 | 195 | 121 | 238 | 22.4 | +23 | 0.2 | 190 |
| Short Stack | 175 | 80% | 191 | 177 | 194 | 208 | 120 | 235 | 36.7 | +34 | 0.3 | 200 |
| Long Haul | 175 | 48% | 170 | 150 | 172 | 189 | 107 | 235 | 11.2 | +12 | 0.3 | 180 |
| Hot Spots | 200 | 49% | 198 | 180 | 197.5 | 214 | 145 | 271 | 51.7 | +40 | 0.2 | 210 |
| Premium Squares | 200 | 36% | 189 | 171 | 190.5 | 207 | 117 | 244 | 34.5 | +32 | 0.2 | 200 |

## Letters and draws

| Challenge | Target | Pass | Mean | P25 | Median | P75 | Min | Max | Twist pts | vs plain | Draws | Suggested (p60) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clairvoyant | 150 | 68% | 161 | 145 | 161 | 178 | 103 | 242 | – | +3 | 0.4 | 170 |
| Choice Draw | 150 | 80% | 171 | 156 | 174 | 185 | 120 | 242 | – | +14 | 2.4 | 180 |
| Drought | 100 | 76% | 111 | 100 | 110 | 121 | 66 | 159 | – | -47 | 1.2 | 115 |
| Dry Well | 150 | 69% | 158 | 142 | 159 | 173 | 87 | 211 | – | +0 | 0.3 | 165 |
| Vowel Flood | 150 | 70% | 159 | 146 | 159 | 174 | 93 | 211 | – | +2 | 0.4 | 165 |
| Heavy Metal | 150 | 68% | 158 | 144 | 159 | 173 | 99 | 237 | – | +0 | 0.2 | 165 |
| Penny Tiles | 150 | 68% | 161 | 145 | 160.5 | 176 | 105 | 214 | – | +3 | 0.2 | 170 |
| What You See | 150 | 67% | 159 | 141 | 160 | 176 | 102 | 242 | – | +2 | 0 | 170 |
| Quandary | 125 | 58% | 131 | 117 | 129 | 144 | 87 | 197 | – | -27 | 0.6 | 135 |
| Stamp | 175 | 28% | 160 | 146 | 159 | 177 | 99 | 224 | – | +3 | 0.5 | 165 |

## Which words count

| Challenge | Target | Pass | Mean | P25 | Median | P75 | Min | Max | Twist pts | vs plain | Draws | Suggested (p60) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| No Shorties | 150 | 37% | 143 | 124 | 142 | 160 | 77 | 228 | – | -15 | 1.6 | 150 |
| Full Lines | 125 | 33% | 119 | 100 | 117 | 137 | 62 | 217 | – | -39 | 3.1 | 120 |
| Mirror | 125 | 54% | 131 | 115 | 126 | 144 | 77 | 203 | – | -27 | 0.6 | 135 |
| Slant | 100 | 45% | 98 | 86 | 97 | 108 | 60 | 146 | – | -60 | 0.7 | 105 |
| Bullseye | 100 | 9% | 79 | 70 | 78 | 89 | 47 | 124 | – | -78 | 2.5 | 85 |
| Chain Reaction | 150 | 50% | 151 | 132 | 149.5 | 167 | 98 | 218 | – | -7 | 0.2 | 160 |
| Fresh Tiles | 125 | 1% | 67 | 54 | 62 | 75 | 38 | 175 | – | -91 | 8.3 | 70 |
| Twins | 88 | 18% | 69 | 56 | 68 | 81 | 33 | 141 | – | -89 | 3.2 | 75 |

## The board and the moves

| Challenge | Target | Pass | Mean | P25 | Median | P75 | Min | Max | Twist pts | vs plain | Draws | Suggested (p60) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Corner Cutter | 150 | 70% | 162 | 145 | 162 | 178 | 101 | 221 | – | +4 | 0.3 | 170 |
| Three Jokers | 200 | 57% | 203 | 189 | 205 | 217 | 148 | 253 | – | +45 | 0.1 | 210 |
| Blitz | 100 | 38% | 95 | 83 | 94 | 106 | 60 | 136 | – | -63 | 0 | 100 |
| Conveyor | 125 | 13% | 102 | 86 | 99 | 115 | 54 | 192 | – | -56 | 0 | 105 |
| Boulders | 175 | 34% | 163 | 146 | 164 | 178 | 96 | 221 | – | +6 | 0.4 | 170 |
| Build Around | 175 | 72% | 191 | 172 | 191 | 206 | 127 | 287 | 32 | +33 | 0.5 | 200 |

## Across the catalogue

- Mean score over every challenge: 148.
- The bot reaches the target in 50% of its games on average; easiest for it: Choice Draw (80%), Short Stack (80%), Drought (76%); hardest: Fresh Tiles (1%), Bullseye (9%), Conveyor (13%).

