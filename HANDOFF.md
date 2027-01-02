# Handoff notes (session of 15 Nov 2026, updated 18 Nov)

17 Dec, later (Gold / Relics runs back; the second list): `SHOW_PERK_MODES` is gone from js/ui.js. Under Free Play, Single
Round keeps the Base / Twists switch (`#opt-twist-seg`) and Multi Round shows Gold / Relics instead (`#opt-run-seg`,
radios `#opt-run-gold` / `#opt-run-relics`, `settings.run` 'gold' | 'relics'; `syncPerksSeg` swaps the two and dims the
run switch in practice mode with `#freeplay-perknote`); a saved `settings.perks` / `relics` migrates to `settings.run` at
boot. js/wordui.js `runKind()` (null in practice) drives `perksEnabled` / `relicsEnabled`; `freeTwistOpts()` returns
nothing unless the mode radio is Single Round, so a run never carries a twist. No run posts to the leaderboard (the
finish calls `afterBoard` only for a non-levels board; `initLeaderboard({ perksOn: () => false, levelBoards: false })`,
`localBests` without the level kinds, `bestReachedBySize` skips relic entries; `LB_EPOCH` 4: `migrateScoreBoards` also
drops a pending level post and the `level:` cache keys, once); the finish records every non-practice
board in the history (`entry.twistPts`, the twist's points on the board, from `perkSummary`; `relics: true` + `relicPts`),
keeps `bestRelics5/6` and `bestReachedRelics5/6` beside `bestPerks*` / `bestReached*`. Stats (js/ui.js `renderStats`)
builds its filters once and redraws `#stats-results`: kinds All games / Daily / Single / Multi (`stats.kind`; All games
leaves the runs out since 17 Dec), then Base | Twist (`stats.twist` 'base' | 'all' | id; the Twist radio shows
`#stats-twist`, a button naming the twist shown; a tap on it or on the Twist switch opens the shared twist picker,
`openStatsTwistPicker`, the native select and `showPicker()` being unreliable on phones) or, under Multi, Gold | Relics
(`stats.run`); `statsEntries` / `statsSummary` / `tilesHtml({ top, cards })`: Top level appears under Multi only (the
ladder of the run kind shown); the "Twist / game" tile (`+N`, the average `twistPts` of the games shown; boards from before 17 Dec
have none and are left out) under Daily / Single Base ('–') and under any Twist view; Cards used is a wide row under
Multi + Gold. The twist dialog `#w-twist` is a `.sheet` at the foot of the screen (✕, Play or a tap outside closes it;
`trapTab`) and doubles as the run intro (`openRunIntro`: Gold run / Relics run at a fresh run's level 1); the tutorial's mini
board uses the game's own container-query tile rules (`.board.plain` no longer excludes `.mini`), so its tiles are
the game's. Marathon tiers Gold 75 / Silver 100 / Bronze 150 (`MARATHON.tiers`); the tracker stacked each tier's name
over its figure so the marks fit on a phone (superseded by the third list below: name above the line, figure under it), and drops the names from 150 tries. The
twist picker's hint paragraph is gone. Later the same day: four top-bar looks went on trial under
Settings > Top bar, and on 18 Dec the owner chose A with Score moved 18px right: that is now the stylesheet's only
portrait layout of the top card (`.word-hud .hud-item` left-aligned; the HUD grid `auto minmax(20px, 38px) auto 20px 1fr`,
whose spacer column is the 18px and gives way first on a narrow phone so the Home button stays on the card, which the
trial's plain `margin-left: 18px` did not; the rule line's 5px 12px padding, 10px with the track under the short-screen
rules; all in the portrait media block); the Settings row, `settings.topLayout`
and `applyTopLook` are gone (a saved `topLayout` is simply ignored); and the names were aligned: challenges slant-bonus / small-change /
pick-of-three are now Diagonal Dividend / Short Stack / Choice Draw (ids unchanged, so saved progress keeps), and the
Diagonal Swap card and relic are Corner Cutter after the challenge of that name; Clairvoyant / Peek, Hot Spots / Gold
Sticker, Heavy Metal / Heavy Hitters and Fresh Tiles / Open Field stay apart on purpose. Probes: `.scratch/multiround.cjs` (the switch, a Gold and a Relics run, no
posts, the Stats ladders), `stats.cjs` (the new filters), `relics.cjs`, `freetwist.cjs`, `rulebook.cjs`, `wordpop.cjs`,
`challenges.cjs` (the new tiers) all pass against `node tools/serve.js 8080`.

17 Dec, the third list: the marathon tracker stacks each tier's name above the line and its figure below, both centred
on the tick (`.mar-tick i` / `small`, absolute; `.mar-track:not(.tight)` takes 24px of head room; the tight mode drops
the names). The twist picker (js/ui.js `openTwistPicker({ title, first, chosen, onChoose, onClose })`) is shared:
`openFreeTwistPicker` (Random first; saves `settings.freeTwist`) and `openStatsTwistPicker` (All twists first; sets
`stats.twist` and `stats.lastTwist`), the Stats `<select>` being a `<button id="stats-twist">` now, opened by a tap on
the Twist switch's label (setTimeout, so the radio has its state) or on the button. `#w-twist` is a bottom `.sheet`
(`.intro-sheet`; head with `.mk-fam` over the title and a ✕, scroll, foot with Play; ✕, Play, Escape and a tap outside
close it, Tab is trapped) and `openRunIntro()` fills it with Gold run / Relics run at a fresh run's level 1 (`runToShow`
in `start`; through the tutorial's onClose on a device's first game; never on a resume, a retry, a replay or level 2);
the "Relics run · beat a level" strip line is gone. Stats: All games is Daily + Single only (`kindOk` drops 'levels'),
Top level shows under Multi alone; `#freeplay-live` is gone from the Free Play sheet. The rulebook runs Twists,
Challenges, Gold runs, Relics runs (chapters 9-12; the challenges borrow twists, the two runs sit together) and the
tutorial's last page is titled Gold run / Relics run / Twists. A played day's board (`openDaily`) shows Replay in the
foot (`#btn-lb-replay`, `showReplay`; `#leaderboard .sheet-foot.three` with Join beside it) → `ctx.replayDay(day)` →
ui.js `replayDay`: closes the archive and goes through `chooseMode('free', { replayDay })` so a saved Single or Multi
Round is asked about first ("Start a replay of Dec 11's grid instead"); `startMode` deals `dailySpec(day)` as a free
replay with `twist` / `twistDay`, so nothing is counted and the twist lands where the day put it. The round-3 review's
one confirmed finding (look B's 24px figures and 22px gap pushing the Home button off a phone under 400px) was fixed by a
nested `@media (max-width: 399px)` rule (gone with look B on 18 Dec). New probe `.scratch/thirdlist.cjs`; `stats.cjs`, `multiround.cjs`, `relics.cjs`,
`freetwist.cjs`, `rulebook.cjs`, `endpops.cjs` and `daily-twist.cjs` were updated to the sheet and the picker. The turn
track's spent segments are `var(--ok)` (green in every look) rather than the accent, which is vermilion in Ink and coral
in Sky and made every spent bar look like the three-turn warning (`.last`, `var(--danger)`).

18 Dec: Reset device data gained "Open the daily grids again" (`#reset-dailies`, on by default, hidden until a day has
been played): `resetData` then drops `word.dailies` / `word.daily`, and every day's next play counts like a first one, on
the boards too (the server keeps the greater score, so a better try replaces the first; the owner's call, the morning's
build having kept such days off the boards with `word.dailyPosted` marks, which `LB_EPOCH` 6 now posts again and drops,
a plain day raising the personal best and reaching the Base board as a first play would have).
Without the switch the days stay played as before, whether or not the name goes with the reset. A forgotten name removes
the rows; a name kept keeps the outbox's daily posts through the reset (the rest of the outbox goes), so a day scored
offline still reaches its board. The same review found that the 17 Dec
build before 8c44772 let a Multi Round run carry the Free Play twist, and such boards had set `word.twistBests` (posted on a
join or rename): `finish` and `bestTwistScores` now leave a run's board out of the twist bests, and `LB_EPOCH` 5 rebuilds
`word.twistBests` from the history without them (the Twist posts waiting are dropped and queued again from the rebuilt
bests). The schema's `submit_score` accepts kind 'score' only now. Probe `.scratch/resetdaily.cjs`.

18 Dec, later: the owner's next list. Nothing is said under the board as it opens any more (the mode, replay, shared and
practice lines went; a link's "Score to beat: N" is the one line left, said nowhere else). The result card's title never
wraps (`white-space: nowrap`; a long note wraps on the right instead). Starting a marathon drops a challenge in progress
(`ui.store.challengeGame = null` in `pressMarathon`), so that board never counts as the marathon's first try. Stats: the
Base / Twist switch (Gold / Relics under Multi) sits beside the size switch and the kind switch under them; the `#stats-twist`
box is gone, every tap on Twist opening the picker and a line over the tiles (`.stats-scope`) naming the twist chosen (the
switch's label stays Twist: a twist's name there pushed the switch off the row on a 390px phone, and the row's segments
have 10px side padding so it holds at 360px). Relics: the ✦ is drawn
larger than its count (`.relic-glyph`, 1.6em in the HUD button, 1.35em in the sheet's chip); the relic offer makes the
result card a bottom sheet like the others (`#w-result.offer-up`: full width, on the bottom edge, square bottom corners)
rather than the floating card; and the pick can be changed until Next level (`unpickRelic` in `js/relics.js`: the first
relic leaves `kept`, the other goes in; the cards are never disabled, their "Kept" / "Not taken" labels unchanged). New
probe `.scratch/hudfit.cjs` measures the top card on a Gold run at 320-390px wide (the Home button inside the card, the
Turn→Score spacer 20-38px), the check the 18 Dec review left unverified when the usage limit cut it off. It found two
things: the `@media (max-width: 374px)` rule's `gap: 8px` re-added gaps under the five-column grid (now `gap: 0` with the
gaps as columns, `auto minmax(8px, 26px) auto 8px 1fr`), and a plain Gold run at turn 25 of a 6×6 with two-figure gold
clipped the Home button by 21px on a 375px phone under the old layout too: on phones up to 420px a run's bar
(`.word-hud.run-bar`, set by the HUD render so the bar stays tight at the end, when the gold button hides) now draws its
figures at 20px (18px on a short screen) and its buttons at 36px (18px / 34px under 375px), the gold pill keeping its own
width (`:not(.hand-btn)`: forced to the icon size its count spilled into the Bag button), which fits at 320-390px. A bar
with five tool buttons (Boggle and Undo together, a Mamacita practice board: `.five-tools`, set the same way) takes the
tightest sizes (18px figures, 34px buttons, 3px gaps) on phones up to 420px: the Home button was clipped by 17-32px at
375-390px before, unreachable on a 375×812. In the landscape phone's 300px panel (`(min-width: 640px) and (max-height:
480px)`) a run's bar closes its gaps to 6px / 3px and the gold pill's padding to 8px, so the Home button no longer runs
past the panel at turn 25 with two-figure gold (14px before; a three-figure count reaches 6px into the padding and no
further). A practice run at 320px still overfills the bar by a few px, as it always did. The review of this round also had:
the result title "Marathon complete!" was the one title too wide to stay on one line beside its badge on a 320px phone
and in the landscape panel, so it reads "Marathon done!" now; the docked relic offer keeps the home-indicator inset on its
foot (`.offer-up .sheet-foot`) and square bottom corners under Chrome and Ink (their result-card radius outweighed
`.offer-up`); the restart of a challenge still says that the run given up counted as a try (the one note `start()` says;
a plain restart and the level-passed / relic-kept lines say nothing); a link's score to beat is said on a day's grid already
under way too; and `LB_EPOCH` 6 raises the personal best and posts to Base for a plain day the morning build had marked.

17 Dec (Twists under Free Play; the perk modes hidden; superseded above where the two differ): `SHOW_PERK_MODES` (false, top of js/ui.js) hid the Base / Advanced
switch (`#opt-perks-seg`), the Relics row (`#opt-relics-row`), help chapters `#help-ch-perks` / `#help-ch-relics` (the
visible chapters renumbered at boot), the leaderboard's Top level tab (`levelBoards: false` → `#lb-kind-level-row`), the
Stats' Top level and Cards used tiles and its Base / Advanced kinds; a saved `settings.perks` / `relics` was cleared at boot.
The Free Play sheet's second switch is Base / Twists (`#opt-twist-seg`, `syncTwistSeg`): Twists opens the picker
`#twistpick` (`openTwistPicker`, Random first then `TWISTS`; Escape or ✕ without a choice → Base; the label reopens it
once a twist is chosen, after a `setTimeout` so the label's own click has given the radio the focus); `settings.freeTwist`
(null | 'random' | id), `freeTwistOpts()` → `startMode` passes `twist`/`twistPick` ('fixed' | 'random'; Random draws
`pickTwist(settings.lastFreeTwist)`). js/wordui.js `startGame`: `twistId` for a free or levels board (never with a
challenge; a relic/perk run is skipped when a twist is on), `applyDailyTwist(state, { key: daily ? day : String(drawSeed)
})`, `explainTwist` once per twist on the device (`settings.twistShown`; a daily always explains), `game.twist` /
`twistPick` / `twistSeen`; `nextTwist(g)` for New board / New run (same twist, or another at random after Random);
`startNextLevel` carries the twist through the run; the finish keeps `word.twistBests["size:twist"]` and `bestTwist5/6`,
sets no personal best, the result line is "New Long Haul best!" / "Long Haul best: N"; `sharePayload` adds the twist
to the line and the link (`&twist=`, js/share.js `shareLink` / `parseShareLink`, `error: 'twist'` for an unknown id →
toast; functions/index.js names it). Leaderboard: `LB_EPOCH` 3 (`migrateScoreBoards` in js/game.js drops pending Twist
posts without a twist and the `score:N:perks*` cache keys, and re-queues `bestTwistScores(word)` for a named player);
`queueResult` keys Twist entries by twist and refuses one without; `boardKey` appends `:twist` on score+perks;
`flush` sends `p_twist` on Twist entries only (a server from before the column still takes the rest) and keeps a stuck
twist entry from blocking the plain ones; `fetchBoard` sends `p_twist` for one twist's board. The sheet: Daily has
Today / Yesterday / Earlier (`#lb-day-earlier`, the day picker `#lb-daypick` built from `calendarWeeks` with
`dailyRecords`, `view.pickedDay`, `viewDay()`; closed without a day → Today; Done closes both), High scores on Twist shows
`#lb-twist` (`view.twistId`, `shownTwist()` names the status); `defaultBoards`/`allBoards` skip the level boards.
Stats (js/ui.js): `stats.kind` all | daily | free (base | advanced with the flag), `stats.twist` all | base | id
(`#stats-twist`), `twistRows()` (each twist's best and games; the stored bests join under All games), `twistsHtml` (a
`.stats-twists` details), the Best twist tile, the recent rows name the twist. Schema: `leaderboard.twist text not null
default ''` in the PK and the index `leaderboard_board_twist_idx`; `submit_score(…, p_twist default null)` requires a
twist on the Twist board and stores '' elsewhere; `get_leaderboard(…, p_twist default null)` on the Twist board without a
twist gives each player's best across twists (twistless rows excluded) and with one that twist's rows; the old signatures
are dropped (verified on a local Postgres 16: fresh install, rerun, upgrade from the previous schema). Tests in
test/leaderboard.test.js, test/store.test.js, test/daily-twists.test.js, test/share.test.js, test/functions.test.js;
probes `.scratch/freetwist.cjs`, `.scratch/lbsheet.cjs`, `.scratch/stats.cjs`, `.scratch/rulebook.cjs` (the older
`share.cjs`, `wordpop.cjs` and `lbcache.cjs` were brought up to date: the twist dialog dismissed, the per-twist result
line, the Free Play stats kind, three boards prefetched, Base / Twist). Rulebook: chapter 1 points at the Twists chapter,
the perk asides in chapters 2 and 3 are `.perk-only` spans hidden with the flag, Scoring mentions a twist's points,
Challenges speak of "a rule of their own" (not a twist). Tutorial (js/tutorial.js): `opts.twist` (from both
`openTutorial` calls in js/wordui.js and the rulebook's button) names the board's twist on the first page and the last
page is `twistPage` unless a perk or Relics run is in play. The review's fixes: `closeDayPicker(quiet)` reloads the
board the day switch names (`view.loadedKey`), today's and yesterday's calendar cells are their own switches; `TWIST_BY_ID`
has a null prototype ('constructor' is no twist); a board from a link sets no `twistBests` entry, its history entry is
`shared: true` and `bestTwistScores` skips it; `openFreePlay` and `resetData` call `syncTwistSeg`; `closeFreePlay` closes
the picker with the sheet; `trapTab(e, dlg)` in js/sheet.js holds the focus in `#twistpick`, `#lb-daypick` and
`#stats-cards`; the Stats re-render gives the focus back to the filter control that had it.

15 Dec (after the twists): the review's fixes (commit 58505ab "Daily twists: review fixes"): the twist dialog line sits after the
start-of-board message chain and, on a device's first game, waits for the tutorial (`onClose` in js/tutorial.js `open`);
a replay of a daily carries `twist`/`twistDay` into `start` (w.lastBoard records `daily` and `twist`), re-lays the twist with
`applyDailyTwist` on the same cells, sets `game.ofDay` (the result card's trophy opens that day's board; the share line and
link name the day), and `dailyTwist()` no longer needs the daily mode; `hideTwistDialog` on leaving or starting a board, Tab
held on Play, `closeTwistDialog` marks seen only on a daily; the W×3 tile lands off the W×2's lines (`sameLine`);
`isDailyKey` round-trips through `dailyKey` (no 2026-13-05); `monthPlan` plans nothing for a month outside 1-12;
`migrateDailies` also drops `word.boards` entries of the old daily grids. Leaderboard and stats rules (the user's): the
score boards' `perks` flag now means Twist (daily grids with a twist; `bestTwist5/6`, `bestTwistScore`, `afterBoard`'s
`twist`), Base takes plain boards and twistless dailies, a perk run posts its level only; the switch's second label follows
the kind (`modeName`/`syncControls`); a twisted daily sets no personal best (its result line is "best with a twist") and
the Stats Base kind leaves it out (`entry.twist`; Daily keeps every day). The server's old Advanced scores are the user's
to clear: `delete from public.leaderboard where kind = 'score' and perks;`. The words line's chips are buttons: a tap
opens the word's card in `#w-tilepop` (`wordPopHtml`: the tiles with a wild as its letter, Letters / n-letter bonus /
extras by `perkLabel` / Total, then Show definition → `showDefinition` fetches api.dictionaryapi.dev once a page,
`definitionHtml` writes up to three parts of speech with two senses each, or "No definition found" / "could not be
reached" with Try again). Probes `.scratch/daily-twist.cjs` (two parts) and `.scratch/wordpop.cjs`.

15 Dec (the word card's second pass, the user's feedback and the second review): the card's tiles are the grid's own
markup (`span.tile.locked[.wild][.bline]` > `.face.letter` > `.ch`/`.val`, plus the `.pbadge` of a square, sticker or
W×2/W×3 tile) under `.tilepop .wp-tiles`, sized like the mini board's (40px, `--tile-radius` × 0.75), so every look's
tile rules apply unchanged; the definition is folded on every open (`wordPopHtml` always writes the link; the cache in
`definitions` makes a second press instant); the senses are numbered by the card (`.wp-n` spans, the `ol` without
markers: Safari drew its markers outside the list, where `.tp-scroll` clipped them); `placePop()` (split out of
`openPopAt`) refits the popup to its anchor and the screen, measured from the screen's edge, and runs again when the
definition is written in; `.tp-scroll` reaches the popup's own edge (negative margins) so a tile's glow is not clipped.
A word the dictionary lacks reads "X is on the game's word list, but the dictionary we look up has no entry for it" (a
sample of 120 list words: 5 of 60 common-tier and 39 of 60 rare-tier words get a 404). Review fixes: the tutorial's
`onClose` runs after the event that closed it (`setTimeout`, js/tutorial.js), so the Escape that closes the tutorial
cannot also close the twist dialog it opens; the callback re-checks the game, `twistSeen` and `w.over`;
`migrateDailies` also drops pending `{kind:'score', perks:true}` posts (perk-run scores under the old meaning, Twist
now) and the `score:N:perks` cache keys, and the boards walk's cap is 20000 days (a wild clock only); the leaderboard's
score boards keep their own second mode (`view.twist`, Base on open) apart from the level boards' `view.perks` (the perk
cards setting): `second()`, `syncControls` re-checks the radio for the kind, `defaultBoards` prefetches `score:N:plain`.
The second review's fixes: `lockWord` records `entry.letters` (the letters as scored, a wild as `*`) and, under a perk
record, `entry.marks` (cell → `×2`/`×3`/`+5`/`W×2`/`W×3`), and the card draws those (an older entry: the board as it is
now), with `.locked` only while the cell is still locked; the popup's padding moved onto `.tp-scroll` so a tile's glow
above the row is inside the clip; `placePop` clamps `--arrow-x` onto the box and sets `.noarrow` when the popup had to
cover its anchor; `showDefinition` keeps only meanings that are objects with a definitions array, renders in a
try/catch (an unreadable entry is dropped from the cache and shown as an error), parks the focus on the `.wp-def` box
(tabindex -1) when the link it held goes, and `closeTilePop` hands the focus back to the anchor when it was inside; the
score boards' cleanup is under its own marker `store.lbEpoch` / `LB_EPOCH` (`migrateScoreBoards`, run from `loadStore`
on a save without it, since a save could reach daily epoch 2 before the boards' meaning changed), `migrateDailies` is
daily-only again; `archiveMonths` always lists the first daily's month (a clock behind it crashed the archive);
test/daily-twists.test.js pins plan entries instead of comparing the memoized plan with itself.
Then (the user's next list and the third review): Wiktionary is the card's second dictionary (`lookUp(api, word, parse)`
with `fromDictionaryApi` / `fromWiktionary`; the latter reads `data.en`, lowercases the part of speech and strips the
definitions' HTML through `DOMParser`, which loads and runs nothing); the no-entry line says "neither dictionary";
the wild's star in the card is shaded like its letter (`.wp-tiles .face.letter.wild .val`); the badges are sized for
the card's tiles (`.wp-tiles .tile .pbadge`: 7px, `.dw` 6px, since the board's cqw sizes bottom out at 9px); the rule
line's text is indented to the chips' text (`padding-left: 20px`); `placePop` keeps the popup within the box its anchor
sits in (`.topcard` or `.sheet-body`) and centres it on that box when it is as wide as it, so a full-width card lines
up with the top container; the arrow is clamped 20px in from the popup's corners (12px sat in the rounded corner's
cut-out); `migrateScoreBoards` queues the twist best (`word.bestTwist{size}`) again for each dropped `{score, perks}`
post, since a post of that shape made after 6c11d88 is a twisted daily's (a perk run's has no twist best and goes);
the store test exercises the gate with `lbEpoch: 1` rather than asserting what the default spread supplies.

14 Dec (Daily Grid twists): js/daily.js plans each month (`monthPlan(month)`, memoized, hashed from `gridlock-daily-month:`):
half the days each size (an odd one either way), per size `round(n*4/15)` plain days and the rest one twist each from `TWISTS`
(11: id, name, `tag(size, perk)` for the rule line, `text(size)` for the dialog), shuffled, so a 15-day half has every twist once
and 4 plain; the days before `DAILY_FIRST` have no plan (old hash size, no twist). `dailySpec(key)` now returns `twist` from the
plan (seeds unchanged); `dailyTwist(key)`; `applyDailyTwist(state, spec)` sets `state.perk` (flags with `openFieldPts` 5,
`crossroadsPts` 3, `shortStackPts` 5; placements from `gridlock-daily-twist:` on distinct non-wild cells: Power Pair one or two
×2+×3 pairs, Premium Squares `PREMIUM_SQUARES[size]` (6x6 now ×3 corners plus ten ×2: 2,3,32,33,12,18,17,23,14,21), Gold
Sticker one or two +5, Double Word `doubleWord` and on 6x6 `tripleWord`, Bonus Line a row or column); `twistTag`. Engine:
`emptyPerk` has `doubleWord`/`tripleWord`/`bonusLine` null; `perkExtras` pays `triple-word` (letters ×2 more), spent in
`lockWord`; `perkLabel` 'Triple Word'. UI: js/wordui.js `dailyTwist()`, `extrasLabel()` ('twist' on the tally and result for a
challenge or a daily twist); startGame applies the twist and saves `game.twist`/`game.twistSeen`; `#w-twist` dialog
(`openTwistDialog` once per grid, Play or Escape marks it seen; `twistWhere` names the line); `renderRule` daily branch;
the W×3 badge; the share line adds the twist's name. js/ui.js: `#daily-sub` names the day's twist; the archive's days carry
`.twisted` (a dot), the size and twist in the aria-label and title. js/leaderboard.js: the day's head names it. Migration:
`DAILY_EPOCH` 2 in js/game.js, `migrateDailies` at `loadStore` for a save below it (dailies and the single `daily` field
cleared, `dailyGame` null, pending daily posts and `daily:` cache keys dropped; history, stats and identity kept). The server
rows are the user's to clear (`delete from public.daily_leaderboard;`) once the build is on production. Tests
test/daily-twists.test.js, test/store.test.js; probe `.scratch/daily-twist.cjs` (a fixed clock on 14 and 21 Dec 2026).
Deferred: the Stats sheet does not separate plain daily days from twisted ones.

12 Dec (Relics, experimental): js/relics.js is the mode: `RELICS` (36, each `kind` active | placed | passive | run and
`from`, the level its offer can first come at), `newRelicRun`, `beginRelicLevel` (flags, extra turns from Extra Turn and
Time Bank's `bank`, the placements on distinct free cells, `used` and `offer` reset), `ensureOffer`/`pickRelic`/
`offerPending`, `relicBlock` (used this level; Mulligan before the first move and before any lock, Second Wind with a step back, Letter Change
with an unlocked letter; else the card's `playBlock`), `netCatches` (Safety Net), `timeBankAfterPass`, `relicGoal`
(`RELIC_GOALS`: 80 +10 / 120 +15). Engine: `applyPerkAction(state, action, { free })` costs no turn for an active;
`letterchange` action; `perkExtras` pays `heavy`, `double-word` (spent in `lockWord`) and `bonus-line`; `perkLabel` names
them. UI (js/wordui.js): `relics()`, `relicsEnabled()` (settings.relics under Advanced, not practice); startGame takes
`opts.relics` or starts a run at level 1 (random seed, no `takePrepared`/`prefetch`, goal from `relicGoal`); `game.relics`,
`game.netPass`; `goalReached` counts a net pass; `relicsBank` at the pass; `spendCard` marks `used` when there is no gold
run; `cardBlock` goes through `relicBlock`; `playCard` knows mulligan/second-wind/letter-change; `armCard` tags
`w.perk.relic` so `doPerkAction` plays free (a free relic that moved letters is still a move for Mulligan: `record`);
`showPassed` → `renderOffer` (two `.offer-card`s in `#w-offer` above the tally; `fitBoardAbove` then lays the sheet over the full-size board instead of shrinking it, Next disabled until the pick,
`syncNextButton`); `startNextLevel` passes `relics` and names the pick; `finish` has `relicGame`: no stats, no leaderboard,
no retry, title "Run over"; the ✦ `#w-hand` opens `#w-relics` (`renderRelics`, `useRelic`). Peek with Choice Draw shows
the three in the bag panel and the hold menu. Settings toggle `#opt-relics` (js/ui.js, which also skips the home-screen
prefetch while Relics would start, `relicsOn`), the Free Play Advanced label, help chapter 11 (`#help-relics`), the
tutorial's relics page. Tests test/relics.test.js; probe `.scratch/relics.cjs` (a pass is forced by editing the save).
The word bot on 40 random boards (`tools/relic-sim.js`): 5x5 final mean 198 (banked 134), 6x6 284 (219); so the plain
bot clears the Relics goals to about level 10 to 13 before any relic: the schedule is the user's first guess, to tune.

10 Dec (icons, sharing): icons/icon.svg is the tile icon, its G and 2 outlined into paths (fontTools) so no browser
draws them with a font of its own; tools/make-icons.js (Playwright) renders the PNGs in icons/ (favicons 16/32/48, 192,
512, maskable, Apple touch) plus favicon.ico and apple-touch-icon.png at the site root; the head links the PNG favicons
by size (no SVG link: pickers that draw SVG with their own font, or cannot draw it, were showing another icon), the Apple
icon (180) and manifest.webmanifest (standalone), with the app-capable metas and an Open Graph title and description (no
og:image). Share: every new game records `startBoard` (the letters as dealt); `w.share` is built at the end of a board
(`sharePayload`) and `copyShare` renders a 1080 PNG (`renderShareCard` in js/share.js, the look's colours) for
`navigator.share` with files, else the clipboard; the link is `?daily=` or `?grid=&draw=`, plus `&score=`, read once at
boot (`parseShareLink`, `openShared` in js/ui.js; a board from a link starts through `startMode('free', { board,
drawSeed, size, score })`, its bag `bagForBoard`). Probe `.scratch/share.cjs`. The share carries the picture and the url
only (no line of text; a press on the link opens the grid; no og:image, so the link is a plain line). functions/index.js
is a Cloudflare Pages Function served for "/" only (tested in test/functions.test.js; `npx wrangler pages dev .` runs it
locally): a link with a score gets og:title "Can you beat my N?" (iMessage shows a link's title and its site, never its
description, so the question is the title) and a description naming the daily grid's day or the free grid, but only for a
link the game will open (a real day from the first grid to the day after the server's, letters that are a board; the
function imports `decodeBoard` and `isDailyKey`/`DAILY_FIRST`, which Pages bundles); any error there serves the plain page.
The score goes into the link only when the reader plays the same game (`beat` in `sharePayload`: a daily grid, or a plain
Single Round board with no cards, no retry and no practice; a challenge, a perk run or its retry, a practice board or a
Multi Round level, which stops at its goal, shares a link with no score). A board opened from a scored link keeps `beat`
(through `chooseMode`/`startMode`/`resumeChoice` for the daily path too; a day's grid already under way takes the score if
it has none) and the strip says "score to beat N". The draw seed is base 36; a board from a link
is `g.shared` (stats yes, leaderboard no); Fresh Deal resets `startBoard`; the maskable and Apple icons are the rounded
tile on cream (`onCream()` in the tool; the user chose it over edge to edge).

10 Dec (later): Candy, Neon and Sky each have their own cues (CANDY, NEON (the old PLAYFUL, its draw now a coin), SKY in
js/sound.js; STYLES keeps 'playful' as neon's old name) and moves (css/style.css: candyBounce/candyJelly/candyBoing,
wildWobble/wildPop/neonFlicker, skyFloat/skyLift/skyGlide). Mirror 125, Premium Squares 200.

10 Dec: two more looks, Chrome (dark, brushed metal, cyan; Exo 2) and Ink (light, letterpress, vermilion; Lora): token
blocks at the end of css/style.css with their own logo, lock, swap, flip and goal-bar animations; cue sets CHROME and
INK in js/sound.js (`setSoundStyle` takes any name in STYLES; `tone` gained a `cutoff` low-pass); `SOUND_STYLES` in
js/ui.js maps a look to its cues. Probe `.scratch/themes.cjs`. The swap's second tile carries `.swap-b` (js/board.js) so a
look can move both, and both carry `.swap-v` on an up-or-down swap (Ink turns those about the x axis, `inkTurnV`); a look's swap keyframes must use `translate`/`rotate`/`scale`, never `transform`, which the board
uses inline for the slide. Every fixed corner is overridden per look at the end of css/style.css.

6 Dec: Rotor dropped (31 challenges; the block-turn engine and UI stay, unused); Small Change +5 (`perk.shortStackPts`),
Open Field 175, Corner Cutter 150; Mirror reads right to left along rows and diagonals either way, bottom to top
down columns (`wordRuleReason`); the tracker's wins fill is the share of challenges beaten within the tries fill, and
its labels drop the tier names from 100 tries on; `#w-restart` in the HUD (challenges only; `restartChallenge` in
js/wordui.js) deals a fresh board of the same challenge and counts a marathon try.

2 Dec (latest): the user chose row design A (a target chip, a check badge, beaten rows tinted); designs B and C and
the Settings row that picked them are gone (`settings.chRows` may linger in old stores, unread). The board shrinks
under a rule line only while `#w-preview` is open; the Challenges page reads Marathon with the terms as its intro
while a run is on (the card's own label hidden), the idle card says "Race to beat all 32 challenges! Can you finish
within 100 tries?"; "tries" is the word everywhere (rows, card, home, result badge, rulebook).

2 Dec (later): the Challenges page lists by kind (`GROUPS`, `c.group`; `CHALLENGES` is in that order), rows carry a
target chip and a check badge, a marathon's rows say attempts and the beating score (`marathon.attempts`) and a beaten one is a div
(not entered again; `chooseMode` refuses too); the count at the top is the marathon's wins while one runs; no card
outlook; the tracker's labels thin to figures when the marks crowd (`.mar-track.tight`); no strip message at a
challenge's start. Five targets retuned.

2 Dec: the Marathon has no play limit: Gold within 50 plays, Silver 75, Bronze 100, a Completed ribbon beyond
(`MARATHON.tiers`; `marathonTier` never null; no 'over' ending). The card shows wins and attempts over a tracker bar
(`renderMarathonTrack`, `.mar-track`); the result card of a marathon play says only Passed or x short (the tier shows
only on the play that completes the run). Fourteen targets retuned by hand in js/challenge-targets.js.

30 Nov: challenges are pass/fail: one target each (`js/challenge-targets.js`, set by hand; `ch.target`, `passes`,
`challengePassed` from the record's best, `passCount`), 32 of them (Marathon, Horizon, Downpour, Perimeter, Lucky Dip,
Eight Words dropped; Open Field +5, Crossroads +3 via `perk.openFieldPts/crossroadsPts`; Blitz 13 turns). The
Marathon (`MARATHON`, `marathonPlay/startMarathon/endMarathon/marathonTier` in js/challenges.js; `word.marathon`,
`word.marathons`; the card on the Challenges page; a run given up counts in `giveUpSaved`) has tiers Gold ≤ 36,
Silver ≤ 44, Bronze ≤ 52, Completed ≤ 64 plays: first guesses, the user has not settled on the limit. The calibration
tool writes one target (`--pass` percentile). Probe `.scratch/challenges.cjs`.

29 Nov: the leaderboard remembers every board fetched (`store.lbCache`, key from `boardKey`, per player, pruned to
`CACHE_MAX`) and opens with those rows while `fetchBoard` refreshes them (one request per board shared by whoever asks;
`fresh: true` after a post); `prefetch` warms the four default boards from the home screen (`showHome`, once a minute),
all eight on open, the archive's played days as the calendar renders (`prefetchDays`), a daily result card's day, and the
boards an outbox flush changed. A failed refresh keeps the rows with a line under them. The sheet's mode switch reads
Base / Advanced (ids `lb-perks-off/on` unchanged).

29 Nov: the score popup in play is the result card's popup (`#w-tilepop`, `openPopAt(html, anchor, 'below')` puts it
under the HUD score or the level bar, arrow up) with the breakdown line by line (`scorePopHtml`); the old dark toast
(`#w-pop`, `.score-pop`, `showPop`) is gone. A popup anchored in the top card closes on any state change (`renderAll`)
and on Escape; the rows sit in a `.tp-scroll` wrapper so the popup's arrow is not clipped by scrolling; the tile
buttons' aria-labels name their figure before the hint. The result card's spare-turns tile reads "3 turns" and opens a popup
(`tilePopHtml('turns')`: 10 points per remaining turn); `.rs-tile.pos` keeps a button tile's number green. The turn
counter holds at the last move once the board is full or a finish is pending (`renderHud`'s `stopped`, `finishSoon`).

28 Nov: the Stats sheet's second filter is the kind of game (`stats.kind` in js/ui.js): All games, Daily (the daily
grids), Base (every board without perk cards, daily grids included: the old No cards) and Advanced (perk runs: the old
Perk cards). The row always shows.

28 Nov: a daily grid given up (no score) stays open to play again, from the button and the archive (`dayPlayed` in
js/daily.js); only a scored day is spent.

28 Nov: a save slot per kind of game (`wordGame`, `challengeGame`, `dailyGame`; `gameSlot` in js/game.js; an old single-slot
save of a daily or a challenge is moved at boot): free play, a challenge and a daily can all be in progress; the resume
question is asked only within a kind. The Free Play sheet has Continue beside Play; the home buttons drop "Continue".

28 Nov: Mamacita mode, a sub-switch of practice mode (`settings.mamacita`): a word may lock on locked tiles alone
(`lockConflict` skips that rule when `state.rules.mamacita` is set; `syncRules` in wordui.js keeps the flag on the state
while the setting is on) and a Boggle button in the HUD redraws every unlocked tile for a turn (engine action
'boggle', its own shake and sound). Deliberately absent from the rulebook and the tutorial. Probe `.scratch/mamacita.cjs`.

28 Nov: the Daily Grid has an archive: with today's and yesterday's done the button opens a calendar sheet
(`#daily-archive`, helpers `archiveMonths`/`calendarWeeks`/`dayState`/`dayPossessive` in `js/daily.js`) of every day since
`DAILY_FIRST`, each tappable to play or showing its score; every day's record is kept now and posts to its day's board
(`submit_daily` takes any day since the first grid: rerun `supabase/schema.sql`). Probe `.scratch/dailyarchive.cjs`.

28 Nov: the Free Play sheet is three switches (size; Single Round / Multi Round, Single first and the default, kept as
`settings.freeMode`; Base / Advanced for perk cards, `settings.perks`, dimmed under Single Round) and a Play button;
the perk-cards toggle left the settings menu.

19 Nov: the home screen's size switch, Multi Round and Single Round now live in a Free Play sheet (`#freeplay`, opened by
`#btn-freeplay`; the radios keep their ids, so `boardSize()` is unchanged); Daily Grid, Free Play and Challenges sit in one
button group. Challenges (home button, page of 38 twists on a fresh 5x5 board each time, three trophies each; engine rules in
`state.rules`, catalogue in `js/challenges.js`, targets from `tools/calibrate-challenges.js`, bot in `js/challengebot.js`;
probe `.scratch/challenges.cjs`). 6x6 challenges are the next step the user asked for.

18 Nov: Rewind steps back through cards played as well as moves and unplays them (gold refunded, card back in
the shop); every card play now leaves a tagged history snapshot and the old `undoFloor` is gone. Hint lights the
best lockable word for the rest of the level. New cards Lock (lock one tile, 5) and Diagonal Swap (corner-to-corner
swaps for the level, 5); Gold Rush costs 5. 31 cards, 86 tests; the perks and shop probes cover the new cards.

Where the work stands, what the two background checks found, and what is left for a later session.
Branch: `claude/gesture-ui` (deployed from there). Everything below is committed and pushed.

## One thing you still have to do yourself

Once the merge is live, in the Supabase SQL Editor: `delete from public.daily_leaderboard;` (the grids were
redrawn on 14 Dec) and `delete from public.leaderboard where kind = 'score' and perks;` (the old Advanced
scores, which the Twist board would otherwise show as twistless rows), then run the current
`supabase/schema.sql` again (paste the whole file). Every statement checks first, so a rerun only adds
what is missing: this time the `twist` column, its key and index, and the `submit_score` /
`get_leaderboard` functions that take a twist. Until it is run, a twisted board's post sits in the
player's outbox and is retried later (the plain scores and the daily grids still post).

## Done this session

- Leaderboard: eight boards (size x perk cards x high score / top level) plus the Daily Grid's per-day
  board; the sheet opens on Daily / Today from the home screen, with Today / Yesterday under Daily.
- Settings: Perk cards first (plain wording), Practice mode ("Unlimited undos; no stats/leaderboard") with
  a "Show available words" sub-switch that is dimmed until practice mode is on, then sounds and appearance.
  The device-data footnote is gone. Old saves that had the word list on count as practice mode on.
- How to play: an opened chapter snaps its title to the top. The tutorial gains a last page on gold and the
  shop when perk cards are on. Mode names: Multi Round (levels), Single Round (one board), Daily Grid.
- Practice mode applies to both rounds: it offers Undo (as far back as the last draw or the last perk card)
  and, with the sub-switch, the word list; the list never shows under a result sheet. No undo otherwise.
- Daily Grid: one board a day for everyone, 5x5 or 6x6 as the month's plan decides, most days with a twist (`js/daily.js`), one try; once
  today's is played the button offers yesterday's if it was missed, then waits for tomorrow; a daily given
  up for another game counts as played; the result card's trophy opens that day's leaderboard alone.
- Home: Daily Grid, the size switch, Multi Round, Single Round; no Continue button (the mode with a game
  in progress is highlighted and pressing any mode offers to continue or start over); nothing is
  highlighted when no game is in progress.
- From the two background checks (below), the clear findings were applied in the last commit: "one gold
  coin" restored in chapter 9 (a rename had mangled it), Undo's accessible name, "Wild costs two" in
  chapter 1, chapter 2 and the tutorial, chapter 9 title without "(experimental)", chapter 3's wild
  wording, chapter 7's replay sentence, chapter 8's name-prompt sentence, chapter 9's shop and dimmed-card
  sentences, the tutorial's "Multi Round" and "percentage points" wording, README mode names and function
  count; Undo is refused once a level's goal is reached and while a card is armed, and clears a lit hint;
  `undoFloor` is clamped after Rewind and reset by Fresh Deal; a board saved with its last turn spent is
  scored on resume in every mode; a practice board resumed with the setting off still says it is not
  counted; a reset that keeps the leaderboard name keeps the daily grids played; the rulebook's "Watch the
  tutorial" passes the saved game's mode.

- Word list: the whole of ENABLE (28,743 words of 3 to 6 letters, the public-domain stand-in for the
  Scrabble dictionary) plus the modern supplement is now accepted, in two tiers in `data/words.txt`: the
  common tier first (exactly the old list, most common first), then a `#rare` line and the rest. The bot
  (which sets level goals) and `isCommonWord` use the common tier only, so goals are unchanged; players
  can lock any listed word. Rebuild with `node tools/build-words.js --sources .scratch/dict` (sources are
  downloaded with curl when missing).

- 23 Dec: two control settings, both defaulting to what was there. Slide controls (`settings.slide`:
  `flick` | `arrows` | `tap`): A puts an arrow button at each end of every row and column in four gutters
  round the board (`#w-frame`, `display: contents` when off, so the board sits in its wrap as before;
  `buildFrame` in js/wordui.js; `frameWanted` says when the gutters show: a live board, not under the
  result sheet, where their room goes back to the board so a short phone still fits it above the card, a
  relic offer excepted since that sheet lies over the board, and the landscape layout too, where the card
  docks beside the board; every max-width cap on `.board.plain` has a frame twin in css/style.css with the
  same height budget, since the frame is `--fx` (the gutters) taller than its board, and a floor of
  230px + `--fx`, and the framed board's own cap is `none !important` so the `:has()` caps cannot shrink it
  inside the frame); B shows
  only a tapped tile's row and column arrows, and a press opens the cards' preview panel with the line
  moved one step, each press one more (the other arrow one back), Lock in plays the slides one turn each
  (`openSlidePreview`, `slideSteps`). With A or B the flick is off: `onPointerMove` latches a drag as soon
  as a neighbour is reached, `onPointerUp` never slides. Long Flick accepts the arrows too (its arrows dim
  for a line under three free tiles, as its tiles do). A refused press (a challenge without slides, a locked
  line) first drops a tapped first letter, or the strip would keep the prompt over the message. Tile menu
  (`settings.tileMenu`: `words` | `corner` | `beside`): the buttons carry both looks in the markup
  (`.tm-words`, `.tm-tile`), the setting's class on `#w-tilemenu` picks one; `menuFaces` fills the tiles
  (letter, value, ×3 for Choice Draw), the aria-labels (Wild and Rotate carry static ones in the markup)
  and the `#tm-note` line (Peek, Pick of 3; the menu is at least 118px wide with a note, for a lone Draw
  tile). The tutorial's Slide page (from a game or from Home) and the legend's slide item follow the
  setting ('Arrows' for A and B: the row has no room for more). `MOVE_NAMES.slide` is 'Slides' and
  Conveyor's tag says slides, since with A or B there is no flick. Probe: .scratch/controls.cjs.
- 23 Dec (later): the flick-or-swap reading, Slide controls C and D, and GridBot. The default flick now
  reads three things before the average speed: a finger resting `GRAB_MS` (90 ms) on the tile before it moves
  has grabbed it (`g.grab`: a drag however fast it then goes), the release speed over the last
  `RELEASE_WINDOW_MS` (70 ms) of pointer samples settles the clear cases (`STOP_SPEED` 2 tiles/s: the finger
  had stopped on the neighbour, a swap; `LIFT_SPEED` 8: still moving, a flick), and only between them the old
  average-speed line decides (`wasFlick`, `releaseSpeed`); every speed counts a tile as at least
  `SPEED_UNIT_PX` (64px), so a small board asks the same finger speed as a large one. While a movement reads
  as a flick its line lights (`.flick-on`, `flickHint` with hysteresis at 1.2× / 0.8× the line, one 8 ms
  pulse; 24 Dec: off at 1.0×, the line follows the finger's axis, a resting finger clears it, see below). C (`two`) hides the top and left gutters (`.arrow-frame.on.two`: a two-column, two-row grid, `--fx`
  one gutter) and a press slides towards the arrow. D (`pad`) has no frame (`frameWanted` excludes it;
  `arrowsOn()` stays true so drags swap): `#w-dpad` in the strip, a circle in four clip-path sectors with a
  hub that swallows taps at the centre, shown on a live board, idle until a tile is tapped; `syncPad` enables
  the sectors for the tapped tile's row and column, dims a line that cannot slide (superseded 24 Dec: the
  step preview is gone, `onPad` goes through `onArrow` with the tile's row or column, one step a press).
  `.word-screen.pad` sets `--below` (98px then, 96px now), which every portrait board cap subtracts, so the
  pad fits above the fold down to 320×568 (board 230). Legend 'Pad'.
  GridBot (`settings.gridBot`, default on): `botDaily(key, dict)` in js/wordbot.js (built around
  `botPlayState`, which honours a twist's perk record; `botPlay` is unchanged in result) plays the day with
  `DAILY_WORD_RANK_CAP` 8000 (`wordAllowed`), two lines on a twisted day (twist-aware, and twist-blind
  replayed under the twist by `replayBot`), keeping the better (`line`: 'twist' | 'plain'); the record
  `{ v: 1, dict, key, size, twist, score, banked, perkPoints, line, steps }` with compact steps
  (`compactSteps` / `expandSteps`: L word cells pts score; S/W/N move score setup setupPts instead
  insteadPts twoMoves) is ~0.6–1.1 KB. The worker takes `{ id, daily }`; `workerJob` in js/wordui.js wraps
  both jobs with the inline fallback. `ensureGridBot(day)` runs at a daily's start (and when a card or the
  sheet asks for a missing record) and stores `store.word.gridBot[day]` once; a stored record is never
  computed again (it is the line the player saw), is carried through a reset with the daily records and
  dropped by `migrateDailies`. The result card's `#w-result-bot` line (`syncGridBot`: 'GridBot 162 · beat it
  by 12 ›', 'GridBot is playing…' until it lands) and the leaderboard's `li.bot` row (unranked, under the
  players; `ctx.gridBot(day)` and `gridBotReady(day)` refresh it when the record lands) open the
  walk-through, js/botwalk.js (`#w-botsheet`): the record replayed on the day's board (the longest start of
  it the current word list still replays; the rest as text), a mini board with the step's tiles outlined,
  'Turn k of n', the score after the step, the word or move and the reason (the word set up or headed for,
  what it passed over), Prev / Next / Done, arrow keys, Escape. Tests: test/gridbot.test.js (determinism,
  the cap, the round trip, replay, a plain-line day). Probes: .scratch/gesture-tune.cjs,
  .scratch/controls-cd.cjs, .scratch/gridbot.cjs.
- 24 Dec: the second pass on the above. Slide controls B and D lost the step preview: every arrow or pad
  press is one step and one turn, applied at once (`onArrow` → `doAction(action)`; 25 Dec: the tapped tile
  is let go with the step under B and D, `w.first = null` before `doAction`, so the arrows go and the pad
  idles until the next tap). `openSlidePreview` / `slideSteps` are gone; the preview machinery stays for the
  cards. D's pad moved out of the strip into `#w-below`, a flex row shared with `#w-bag` (25 Dec: above the
  legend, between the board and the strip, in portrait and in the landscape grid): the pad at the right
  (`justify-content: flex-end`), the bag's letters filling the left (narrower, so taller; under D the bag is
  on from the board's start, `w.showBag = padOn()`, and joins when D is chosen mid-game, `syncControls`;
  `.word-screen.pad #w-bag` is tighter so the row stays the pad's height); landscape gives the row the old
  `bag` grid area; `--below` 96px.
  Tile menu C (`inline`, `.tilemenu.tiles.inline .tm-chev`): A's tiles with the arrow level with the letter,
  8px in from the edge. GridBot: the leaderboard shows nothing of a day this device has not played (5b
  below covers the whole list), the walk-through opens straight at turn 1 and plays each step as the game
  would (`animateStep`: lock-pop with the word's points floating from `#w-bot-float`, `animateMoves` for a
  slide, `animateAction` for a swap, nudge or draw, `wild-pop`, the game's sounds; 25 Dec: Prev plays too), the
  sheet body is a fixed `min(92dvh, 600px)` so every page is the same height, and a last page ('Final
  score') keeps the board and lays out `scoreRows(lastState, 'twist')` as `.rs-tile`s with the total
  (`view.final`; a line the current word list cannot replay to its end keeps the old one-line figure on its
  last turn). The start page went: the rulebook's Daily Grid paragraph explains the 8,000-word vocabulary.
  The engine now considers draws and wilds (see js/wordbot.js: draws valued as the expectation over the
  bag, never by peeking at the seeded outcome; wilds against their two-turn cost; compact steps D and X).
  Leaderboard: an unplayed day's Daily tab shows `#lb-play` ('Play today's grid to see its leaderboard',
  a Play button → `ctx.playDay` → `chooseMode('daily', day)`) instead of the list; `load` returns before
  `fetchBoard` (the home screen's and the sheet's `prefetch` still warm today's and yesterday's boards, so
  the rows are there the moment the day is played); the status line under a list is the size and the twist only
  ('5×5 · Gold Sticker'), the day being in the title or the day row. The High Score tab already held the
  dailies' first attempts: `afterBoard` queues a `score` entry for every non-replay board, the daily's
  `daily` entry besides. Probes: .scratch/controls.cjs (B and the three tile menus), .scratch/controls-cd.cjs
  (D, with the bag beside the pad), .scratch/padfit.cjs (the pad row at 320×568, 360×640, 390×844 and in
  landscape), .scratch/gridbot.cjs (turn 1, the animated lock, the final page), .scratch/lbgate.cjs.
  From the review of both passes: the flick hint goes out at 1.0× the line (`FLICK_HINT_OFF`, where the
  average stops saying flick), follows the finger's dominant axis (`g.hintLine`), never lights a line the
  release would refuse, lights a locked tile's line too, and a finger still for `REST_MS` (100 ms) is read
  at once as stopped (`armRest` / `onRest`: hint off, the neighbour promised as a hover would); under B and D
  a refused press keeps the pick (`keepPick` in `onArrow`) and the strip's pick prompt names the control, a
  transient message showing over it. The walk-through counts turns (a wild is two: `turnLabel`,
  `totalTurns`), listens on the document (Escape and the arrows work wherever the focus is, Tab alone is
  trapped), moves the focus off Prev before disabling it, resets its page and float layer on open and on
  every step, paints a wild tile `.wild`, and has no final page when the record's tail could not be read
  (`broken`). The tally wraps (`minmax(60px, 1fr)`); the pad row hides under a docked card and under a
  card's panel (`--below: 0px`). Leaderboard: `load` records `loadedKey` before the gate (the day picker
  compares it) and clears `shown` when it empties the list (GridBot's record could re-show another day).
  Engine: `replayBot`'s `pointsOf` takes the placing `bestLockable` chose (highest lockValue), and a draw
  of expectation 0 is no move. `#lb-play-text` is a `role="status"`; `dayPhrase` in js/ui.js lowercases
  only Today's / Yesterday's.
- 25 Dec: the follow-ups. Slide controls D's row (`#w-below`: the bag's letters, the pad) sits between the
  board and the legend now, in portrait and in the landscape grid (`bag` before `strip` in the areas), and
  the bag is on from the board's start under D (`w.showBag = padOn()`; `syncControls` turns it on when D
  is chosen mid-game; the header's bag button still toggles it, and the choice is kept on the board as
  `game.bagOff`, so a resume keeps the list as it was left); under a card's panel the whole row hides
  (`--below` is the board's then); `.word-screen.pad #w-bag` is a little
  tighter so the list beside the pad stays about the pad's height. B and D let the tapped tile go with the
  step (`onArrow` clears `w.first` before `doAction`; `doAction`'s `keep` is gone): the arrows go, the pad
  idles, a tap picks again; when the keyboard's focus was on the arrow or sector pressed, it follows the
  tile where the step took it, so Enter picks it again. The tutorial, the rulebook's Slide bullet and the README say so. GridBot's
  records are computed ahead for today and yesterday once played (`prefetchGridBot` from `showHome`, beside
  the leaderboard's `prefetch`; `ensureGridBot` still dedupes through `w.botRuns`), so the leaderboard's
  GridBot row is there the moment the sheet opens rather than popping in after the worker; earlier days
  still compute on their first look. Records carry `BOT_RECORD_VERSION` (2, in js/wordbot.js): a record
  written before the version existed (the 23–24 Dec builds; only the 23 Dec 22:21 build's lines lacked
  draws and wilds, the next build's already had them) is ignored and played again on its next look, mostly
  to the same line; `ensureGridBot` saves over such a record (saving only into an empty slot left the old one
  in place and the worker looping). The home-screen prefetch stands down without a module worker
  (`w.botWorkerDown` after a worker error): a main-thread run there would stall the home screen. The walk-through: `renderText`
  (the page's words) runs before the board moves, so the line and reason show with the animation, not
  after it (`showPage`); every page change to a replayed page plays its step, Prev as well as Next, from
  the board before it; a press while a step plays cuts it (`animRun++`, `animating = false`) and the next
  page shows at once, its board painted after the cut step's last touches (`await anim`, the running
  animation's promise; `pageSeq` drops a stale continuation); the final page sounds the board's end as the
  game does for a daily (`endSound`: `fanfare` for a full board, else the closing `lock` thud; a line whose tail
  cannot be shown reads its end off the record's locks, `recordFilled`); and
  `paint` marks the twist on the mini board as `renderBoard` does (×2/×3 squares, +5 stickers, W×2/W×3
  tiles, the Bonus Line's underline; first `markTwist` per tile, since 25 Dec evening the marks layer, below). Probes: .scratch/controls.cjs
  and controls-cd.cjs (the tile let go, the bag on from the start beside the pad), .scratch/padfit.cjs
  (the row above the legend at three sizes and in landscape), .scratch/gridbot.cjs (words before the
  step, Prev animates, a mid-step press, the twist's badges), .scratch/botprefetch.cjs (today and
  yesterday computed at boot, an older record replaced after one run, the row there on open, nothing
  with GridBot off), .scratch/behave-bd.cjs (from the review: B and D after the step by pointer and
  keyboard, a refused press, the bag's state across a resume, a card's panel under D, the finishing step).
  The review of this batch (three finders, three verifiers, eleven findings, all confirmed) gave the
  record save over an older version, the prefetch standing down without a worker, the whole row hiding
  under a card's panel, the keyboard's focus following the tile, the bag's choice kept on the board, a
  tail line's end read off the record, and the 'under the legend' wording in the rulebook, the tutorial
  and two comments. GridBot draws on two days of the archive only (14 Dec, turn 18; 22 Dec, turn 24):
  a draw wins only when the bag's expectation beats every move, rare by design.
- 25 Dec (evening): three more. The twist's marks (×2/×3 squares, +5 stickers, W×2/W×3 tiles, the Bonus
  Line's underline) left the tiles for a layer over the grid, `.marks` in the board (`syncMarks` in
  js/board.js, one `.mark` cell per marked square placed by `grid-area`, `container-type: inline-size` so
  the cqw sizes hold; `twistLabel` keeps the tile's aria text), so a slide, drag or swap moves the letter
  out from under its mark and the mark never moves; the layer sits over a dragged tile (z-index 6). The
  walk-through's small board scales the marks down with its letters (`.board.plain.mini .mark .pbadge`:
  lower floors) and its sheet is sized to the day: `fitSheet` renders every page's words with the body at
  `height: auto`, keeps the tallest (the sheet's 92dvh max still caps it) and sets it inline, again on a
  resize; the CSS height is only the fallback before it runs. A daily given up from the resume sheet
  ('Start … instead', reached from the home screen, the archive or the leaderboard's Play) is scored as it
  stands: `settleSaved(mode)` in js/wordui.js runs `startGame(true, { mode, settle: true })` (the save
  loaded with its defaults, then an early return before anything is shown) and `finish(true, true)`, so
  the day's record, the stats entry and the leaderboard's post are those of a played day, the slot is
  cleared and the day cannot be started over; `giveUpSaved` in js/ui.js awaits it and toasts the figure.
  Probes: .scratch/marks.cjs (the layer over the cells, still through a slide and a drag),
  .scratch/settle.cjs (two turns, Home, leaderboard → Earlier → an unplayed day → Play → the sheet's
  wording, the settled record, the posts, the new day from turn 1, today's list shown), and the GridBot
  probe's scale and fit checks.
  Review (three finders, three verifiers; 12 findings, all confirmed, all fixed): the word card's Bonus Line
  bar had gone with the renamed selector (`.tile.bline::before, .mark.bline::before` now); the marks did
  not dim with their tiles (each `.mark` carries `data-cell`, `applyLineFocus` and `renderBoard` mirror
  `line-on`/`perk-ok`/`perk-picked` onto them, CSS dims them under `.line-focus`, `.targeting` and
  `.frozen`); `twistLabel(pk, i, size)` names the Bonus Line on a tile's aria-label; the settle ran
  `ensureDict` first, so with the word list unreachable it failed and the old abandoned path reopened the
  day (`startGame` skips the dictionary for a settle, and `giveUpSaved` now returns false, the save kept
  and a toast shown, when the settle cannot run, which is also the answer while another start is pending:
  `w.starting` refuses the settle rather than clearing a slot a pending `start(true)` would deal again);
  an untouched daily (no turn taken) is dropped unscored and the day stays open (`settleSaved` returns
  `{ day, score: null }`, the sheet says 'Nothing played yet, so it stays open to play later'); the settled
  figure's toast waits until no sheet is open (`announceWhenClear`, so it neither covers the new board's
  twist dialog nor is hidden by it) and `#toast` is a `role=status` region, its text set a frame after it
  shows; stale 'stays open to play again' comments reworded; the walk-through sheet overflowed the 92dvh
  cap on phones held sideways (the row layout now starts at 560px wide, the board
  `min(42%, 230px, calc(92dvh - 140px))`, the tally one row there); the five-tile tally wrapped at 360-363px
  (the narrow rule is `max-width: 363px`); `fitSheet` restores `aria-live` in a finally, and
  `gridBotRecord` rejects a record with an unknown step code, so a damaged record is computed again
  instead of opening a broken sheet. Probes: .scratch/botland.cjs (landscape fits, the tally row, the
  damaged record), marks.cjs part two (the card's bar), settle.cjs parts two to four (the word list
  unreachable, an untouched daily, a pending start), gridbot.cjs counting pages in turns (a wild is two).

- 27 Dec: the guided first game. How to Play's "Watch the tutorial" is "Play the tutorial" and starts
  `ui.word.start(false, { mode: 'tutorial' })` (`startTutorial` in js/ui.js); a device's first board (any mode) no
  longer opens the walk-through but the offer sheet `#tut-offer` ("New here?": Play the tutorial / Skip; ✕ and a tap
  outside skip; `ctx.offerTutorial` from `startGame`'s end, `answerOffer` in js/ui.js), Play clearing the fresh board's
  slot (untouched, a daily deals the same again) and either choice setting `tutorialSeen`; the twist dialog or run intro
  follows a Skip as before. js/lesson.js holds the board (`LESSON_ROWS` READB / RUOTE / WNIEM / TSONE / SLAMP, chosen
  so the slide makes BREAD, the swap ROUTE, the nudge M→N makes DEN down column 5 through two locked tiles, the
  draw at seed 7 turns the W into an A for BRATS later, the wild on ROUTE's O makes R?N read RUN), `lessonPerk()`
  (one ×2 square on cell 0, `squareCard` 'lesson-square', labelled '×2 square' in js/perks.js RELIC_LABELS and by
  `extrasLabel`), `LESSON_STEPS` (kind move / lock / note; `text(opts, state)` HTML per Slide controls setting,
  `short(opts)` the reminder, `cells` the tiles that ring) and the checks `lessonMatches(step, action)` /
  `lessonLockMatches(step, cand)`. In js/wordui.js: `startGame` rewrites a tutorial's opts to the fixed board, draw
  seed, size 5, no practice, no twist; `w.game.lesson = { step }`; `isLesson()`, `lessonStep()` (null once the twelve
  are done), `lessonRefuse(step)` (shake, buzz, the reminder in the strip), `lessonAdvance()`; the gates in `doAction`
  and `commitLock` (advance after the move lands) and in `onTileTap` (any lock tried during a step, the lesson's word
  from its far end included, or one the engine would refuse, gets the reminder rather than the engine's words: words
  read one way); a lesson is never a practice board (practice false in the opts rewrite), so Undo, Boggle and the word list
  never show in it; `renderCoach()` fills `#w-coach` (step n of 12, the text written once
  per step so the live region reads it once, Next on a note; `w.coachKey`), `renderBoard` sets `.coach-target`;
  `persist()` skips the lesson (js/game.js `gameSlot('tutorial')` is 'tutorialGame', never written); `finish` keeps it
  out of `boards`, the history block, the leaderboard and the slot clearing, titles the card Tutorial done with "Tap a
  figure for its breakdown · not counted", again = Play again (the handler starts the lesson afresh), no Share
  (`showResult` takes `share: false`), no Replay. CSS: `.topcard .coach` (tinted, under the rule line; `grid-area: goal`
  in the landscape panel), `.coach-target` pulse (`coachPulse`, off under reduced motion). The rulebook's Help
  chapter names the button. Tests: test/lesson.test.js (the steps on the engine with the shipped list, the matching
  checks, the wording per control). Probe: lesson.cjs (the offer on a first Daily and a first Free Play, Play / Skip /
  ✕, the whole lesson under the default controls with every refusal, the free tail, ? still the walk-through, the
  result card, nothing recorded or queued, Play again, How to Play's button with a daily saved, A's arrow wording and
  refusal, landscape placement).
  Review (three finders, three verifiers; 21 findings, all confirmed, all fixed): the step words follow the Tile
  menu look too (`lessonOpts` passes `tileMenu`; `drawItem` / `wildItem` name the ? and ★ tiles under A and B); the
  card's refusal line (`#w-coach-warn`, `w.coachWarn`, cleared by its timer or the next step) because the strip
  sits below the fold on a 320x568 phone; a board cap while the card is up on screens under 700px tall
  (`.word-screen:has(#w-coach:not([hidden])) .board.plain`, 320px off the height, `--below` subtracted); the bag closed
  at a lesson's start under Slide controls D; the card capped and its text 13px in a landscape under 420px tall; the
  ring on a locked target (`.board .tile.locked.coach-target` outranks `.tile.locked`, so reduced motion keeps it);
  the offer a real dialog (focus on Play, Tab trapped, Escape skips with `stopImmediatePropagation`, the answer
  deferred a tick so the twist dialog it opens never sees the same key; `ctx.dismissOffer` from the Home button);
  `tutorialSeen` spent when the offer opens, the offer only over a fresh first board (`firstBoard`: level 1, no
  replay / retry / perks / relics), Play keeping a shared or beat board's slot and clearing another only at turn 0,
  Skip opening the twist dialog only with the word screen up; the lesson gate ahead of the engine's reason in
  `onTileTap`; the focus after Next (the new step's first tile, Next again, or the card, `tabindex=-1`); the Home
  button's label in a lesson; the walk-through's page 1 naming the tutorial (js/tutorial.js `goalLine`); the offer
  foot's gap (`#tut-offer .sheet-foot`); the wording of step 3 (locked tiles change colour) and step 10 (the wild's
  two turns are its price); the README's stale first-game clause. Probes: lesson.cjs part five (the fixes), lesson2.cjs
  (B, C, D and the tile looks A, B, C through the whole lesson). Later: the bag also kept closed when the controls
  sync under D mid-lesson, and the card's padding and text trimmed under 340px wide (`@media (max-width: 340px)`)
  so the strip fits a 320x568 phone under every control at step 1.

- 28 Dec: the guided game plays the whole board, and Slide controls E. js/lesson.js now has eighteen steps on the board
  READB / RUOTE / WNIOM / TUPNI / SPEED (`LESSON_ROWS`): an intro page (20 turns, one per move; a hand on the turn
  count), the slide, BREAD, a press on the score (`kind: 'tap'`, target 'score'), a press on BREAD's chip (target
  'word', `word: 0`), the swap, ROUTE, the nudge, DEN down the last column, the draw (seed 7 still gives the A), a note
  with a hand on the bag button, the wild, RUN, BRATS down the first column, INPUT read backwards along row 4 (its
  `cells` in reading order, the I first; "words read forwards or backwards"), BLIND corner to corner through the wild,
  TONE down column 4, SPEED along the last row: every tile locked at turn 15 of 20 (`LESSON_TURNS`), so the result
  shows 9 words 147 (the square's 3 has its own row), ×2 square 3, 25 tiles 36, 5 turns 50, total 236. The step words are short (under 200 characters
  of text, a unit test holds it) and follow the Slide controls (E included: `slideHow`, `swapHow`, `menuHow`) and
  the Tile menu look. `lessonTapMatches(step, target, index)` is the third check. In js/wordui.js: `lessonTapped`
  (from `showScorePop` / `showWordPop`) advances a tap step and re-renders the card only (a renderAll would close the
  popup under the HUD); the pointing hands are `#w-fingers` (a fixed layer in `#screen-word`, z-index 15, under the
  sheets at 20+ and the popup at 26), `FINGER_SVG`, `setFingers` / `placeFingers` (one hand per anchor at its lower
  edge, hidden while `#w-tilepop` is up, re-placed on window resize and any scroll, capture), `stepAnchor(step)`
  (`#w-turn-item`, `#w-score-item`, `#w-bag-btn`, the chip `#w-locked .lw[data-i]`), set from `renderCoach`; the
  result card's figure buttons get an inline `.finger` in `showResult` when `isLesson()`, removed by their click; the
  Next handler's focus goes to a tap step's anchor. Slide controls E (`settings.slide` 'hold'; `holdOn()`, and
  `arrowsOn()` is false for it): `HOLD_MS` 250, `HOLD_PULSE_MS` 20; on pointerdown the timer runs `takeHold` instead
  of the menu; in `onPointerMove` a `holdOn()` branch turns a press that moves into mode 'slide' (`slideHint`: the
  tile follows along the finger's axis up to a tile, the line lights with `.flick-on` from `FLICK_MIN_TRAVEL`, 0.3 tiles, the travel that slides on release) and a held tile
  that moves into a grabbed drag (`g.grab`, the common swap path); `onPointerUp` opens the menu for 'held' and slides
  one step for 'slide' when the travel is at least `FLICK_MIN_TRAVEL` (a locked line shakes with "locked in place");
  `snapBack` and `cancelGesture` clear the new modes; `openMenu` skips its own buzz under E; the legend spans
  `#w-legend-swap` / `#w-legend-slide` / `#w-legend-hold` read Hold, drag / Drag / Hold, lift; Settings option E with
  its note (js/ui.js `SLIDE_NOTES.hold`); js/tutorial.js's Slide, Swap, Nudge and Draw pages say it under E; the
  rulebook's Swap, Slide and Nudge bullets and the Help paragraph. CSS: `.tile.held` (scale 1.1, tinted, ringed),
  `.fingers` / `.finger` (`fingerBob`, off under reduced motion), `.rs-tile .finger`, `.rs-tile` positioned. Tests:
  test/lesson.test.js plays all eighteen steps (full board, 15 turns, +50, 236, INPUT read from cell 19, BLIND on the
  diagonal) and checks the words under E. Probes: .scratch/lessonlib.cjs (shared: the gestures under every control,
  `playLesson` through to the result card with the hands checked at each step), lesson.cjs (the offer, the whole game
  under the default controls with every refusal, the result card's hands, nothing recorded, Skip, Free Play's offer,
  landscape, the earlier review's fixes), lesson2.cjs (A, B, C, D, E through the whole game with the tile looks),
  hold.cjs (E on a free board: early drags slide at any speed and in either axis, a wobble does nothing, the hold's
  class, ring and buzz, hold then drag swaps, hold then release opens the menu, held and put back does nothing, a tap
  picks; the setting, its note, the walk-through's pages). The review that followed (four finders, four verifiers;
  25 findings, all confirmed, all fixed): the hold menu under Tile menu C shows tiles, so the lesson's draw and wild
  steps name the ? and ★ tiles for it too (`tileWords`); E's words say "lights up" rather than "buzzes" everywhere
  (the lesson, the setting's note, the walk-through, the rulebook), since iOS Safari has no Vibration API and a mouse
  user never buzzes; the intro says a wild costs two; the RUN step writes the wild as ★; the BREAD chip is "just
  below" (in landscape the words are a list, not a row); the flick slide step lost its double colon and the swap step
  its repetition; `lessonTapped` calls `placePop()` after the card's words change, so BREAD's popup lands under the
  chip instead of over it; `lessonAdvance` clears the strip's refusal reminder (`clearTransient` + `renderStrip`), so
  "Flick row 1 first" does not outlive the slide; the result card's board floor is `LESSON_BOARD_PX` (150) in a
  lesson, so the four figures and their hands show above the footer at 320x568; the legend under E gets
  `.legend.hold` (11px, tighter gaps, 20px icons, labels nowrap) so Hold, drag / Drag / Hold, lift fit one row at
  every phone width and in landscape; `slideHint` lights the line only from `FLICK_MIN_TRAVEL` (what a release
  slides); a locked tile moved early under E neither lifts nor follows the finger (`g.lockedTile` in the
  press→slide branch); a held tile let go after a twitch short of `SWAP_TRAVEL` opens its menu (`g.held`) instead of
  doing nothing; the walk-through's Swap page under E rewrites its example ("Hold the A until it lights up, then drag
  it onto the E") and its first page in a lesson no longer promises free turns; the "New here?" offer and the
  rulebook's Draw and Wild bullets describe the full-game lesson and E's release; the coach card's placeholder reads
  Step 1 of 18; stale comments gone. The probes carry the new cases (the strip after a move, the popup under the
  chip, the figures in view, the 0.22-tile hint, the twitch menu, the legend at eight sizes in
  scratchpad/legendfit.cjs).

- 28 Dec (later): the draw rule, the legend's gap, and the lesson's card and script reworked. A Draw never returns
  the letter it replaces: js/words.js `applyWordAction` 'draw' draws again while the letter matches the tile (the
  matching letter goes back; rejection, not exclusion, so a board whose draws all differed from their tiles replays
  as it did, and the lesson's seed-7 draw still gives the A), `drawableCount(bag, letter)` says what a tile can
  draw, and a bag holding only the tile's letter refuses ("Only Qs are left in the bag"; `validateWordAction` too).
  js/perks.js `drawLetters(state, n, avoid)` / `peekDraws(state, n, avoid)` follow the same rule, so a Choice Draw
  never offers the tile's own letter and Peek's label on the menu shows what that tile would get; js/wordbot.js
  `drawExpectation` leaves the tile's own letter out of the odds and `BOT_RECORD_VERSION` is 3 (stored lines are
  played again); js/challengebot.js reads the Choice Draw options and Peek's letter per tile (`peekDraws(state, n,
  own)`), samples a plain draw without the tile's letter (`sampleLetter(bag, rng, own)`) and skips a tile whose
  letter is all the bag holds; the multi-tile redraws (Exchange and Fresh Line in js/perks.js `redraw`, Mamacita's
  Boggle in js/words.js) draw each tile the same way (its own letter goes back and another is drawn; a tile whose
  letter is all the bag holds keeps it). The board UI's Draw item and dead-end check use `drawableCount` and Choice
  Draw refuses when `peekDraws(st, 3, old)` comes back empty; the bag
  panel and the Peek card say "next from the bag" (the hold menu's Draw line says what the tile itself would get);
  the rulebook's Draw bullet, the walk-through's Draw page and the lesson's draw step say "never the same letter". The legend: the empty
  pad row (`#w-below`, a flex child) took a 10px gap on each side, so the strip sat 20px under the board where the
  board sits 10px under the top card; `.below:not(:has(> :not([hidden])))` hides the row when the bag and the pad are
  both closed. The default controls' "Now tap the last letter of the word" after a first tap is gone (the legend
  stays; B and D keep their arrow/pad line). The lesson (js/lesson.js, 23 steps): the ×2 square is cell 17 (the P of
  row 4, first locked by INPUT, after every kind of move has been shown: INPUT 25, BREAD 23, total still 236); the
  press on BREAD's chip follows its lock (the card names the 23 banked, `banked()` reads any state); the press on
  the score comes after BLIND (21 tiles: word points, the square's 3 and the tile bonus 4 are all on it); the draw
  step says "never the same one"; after SPEED four `tap` steps with `target: 'figure'` and `pop` 'words' / 'perks' /
  'tiles' / 'turns' (`LESSON_FIGURES`) press the result card's figures one at a time, then a closing page;
  `lessonOnCard(i)` tells the card steps from the board's. The card (`#w-coach`, the live region, so the step count is
  read with the words): the words run across it (`#w-coach-text`) over `.coach-nav` with `#w-coach-prev`, `#w-coach-step` and `#w-coach-next`
  (Next `.ghost` unless the step is a note, and on the last page; Prev disabled on the first); `fitCoach` measures
  every step's words on `#w-coach-probe` (absolute, hidden, the text's width) and sets `--coach-h`, the `.coach-text`
  min-height, keyed on the card's width and the controls, so the top card keeps one height through the board (the
  empty words row's `min-height: calc(1.3em + 2px)` matches a row of chips for the same reason; the probes assert the
  height step by step); the refusal line (`#w-coach-warn`) is gone, a refusal flashes the card (`.coach.refused`,
  `coachRefuse`, cleared by `w.refuseTimer`) and says its line in the strip, scrolled into view where the strip sits
  below the fold (D at 320x568); `.tile.first-pick.coach-target` shows the
  yellow pick over the ring. `lessonAdvance` stores `snapshotForUndo(state)` in `w.game.lesson.history[step]` before
  the step count moves (its callers advance before applying the move), and `lessonBack` (Prev) restores the step's
  state, clears the pick, the menu, the popup and the undo stack, and on a board step after the finish reopens the
  board (`w.over` false, the result sheet closed, `sheet-up` / `over` off, the strip back, `fitBoardAbove`); Prev
  within the card steps keeps the result up. `renderCoach` shows the card whenever a step exists (`w.over` no longer
  hides it), sets Prev/Next, the fixed-layer hand for the board's targets and `placeResultHand()` for a figure step:
  one `.finger` appended to `#w-tally` (`.rs-tiles` positioned, `.rs-tiles.handed` a 24px band under the tiles) at
  the named figure's centre and lower edge, visible while its popup is up so the next press is shown; on a phone held
  sideways the result card takes the panel's place (`dockInPanel` returns that) and `dockCoach(true)` moves the lesson's
  card under the board, where the strip was, so the closing steps' words and Prev stay in view (`undock` puts it back);
  the landscape media query caps the card at `calc(100dvh - 230px)` (264 under D, whose pad row shares the panel) as a
  flex column whose words scroll under the pinned Prev / Next row, and `dockInPanel` counts a docked card as the panel's
  so its decision never flips with it; `placePop` caps a popup's `.tp-scroll` to the room above its anchor when there is none (a result
  figure's list on a phone held sideways), so it never lies across the other figures and the hand; a keyboard's Prev
  back to the first page moves the focus to Next or the card before Prev is disabled; the figure buttons' hint and the
  empty popup's line name the extras as the tally does (×2 square, twist, card, relic); `showResult`
  tags each figure button with `data-pop` and its click calls `lessonTapped('figure', pop)`, and gives the sheet
  `.lesson` (Play again and Home in one row, `.result-sheet.lesson .sheet-foot`) so the figures and the hand show
  above them at 360x640; `LESSON_BOARD_PX` is 120 (the hand's band is 24px) so they show at 320x568 too; `finish`
  renders the card after the result sheet and the lesson's line is "Not counted". `setFingers` places the hands again 350ms on
  and a new chip's `animationend` places them too (the chip slides in, so its first rect is 10px off). Tests:
  words.test.js (never the same letter, even over the others, the refusal, one generator step when the first letter
  differs), perks.test.js (Choice Draw and Peek for a tile), gridbot.test.js (the brute force leaves the tile's letter
  out; a bag of that letter alone is worth 0), lesson.test.js (23 steps, the square on INPUT, the score pressed with
  all three kinds of points, the figures' order, the words read on any state). Probes: lessonlib.cjs `playLesson`
  (the top card's height at every step, Prev twice and forward again, the yellow pick, the score pressed on step 16,
  the figures pressed in order with the hand moving, Prev through the card steps and back onto the board, SPEED
  locked again), lesson.cjs (the ×2 mark on cell 17, the flash in place of the warn line, the score pressable on any
  step), lessonland.cjs (a phone held sideways at 844x390, 740x360, 667x375: Next whole on step 1, keyboard Prev's focus,
  the card under the board on the result steps, the popup clear of the next figure, Prev back onto the board; D's chip
  reachable at 740x360), the rest unchanged.
- 28 Dec (evening): How to Play and the lesson's card. How to Play (`openHelp` in js/ui.js) for a new player (no
  `settings.tutorialSeen`): every chapter closed, the scroll at the top, and the Tutorial button highlighted (`.btn.attn`:
  the primary colour and a pulsing ring, `attnPulse`; a still ring under reduced motion) with Close plain for the while;
  once the tutorial or the first game's offer has been seen, Close is primary again and the chapters are left as the
  player had them (the first open on a fresh load). Entering the tutorial from there spends the offer (`startTutorial`
  already set `tutorialSeen`). The foot has three buttons side by side down to 320px (`.help-foot`): Tutorial, Quick
  guide (closes the sheet and opens the walk-through of js/tutorial.js for the game Play would start, with what the
  in-game ? passes: the saved Free Play game's size, mode, goal, twist, turn count and free moves, else Single or Multi
  Round per the Free Play setting; the old "Watch the tutorial" passed only the mode, goal and twist) and Close; `#help .sheet-body` is `min(92dvh, max(50dvh, 320px))` tall, so about half a
  portrait screen with the chapters scrolling inside. The lesson (js/lesson.js, 24 steps): a page before INPUT explains
  the ×2 square (the first word locked through it scores the letter double: the P worth 6 rather than 3) with the tile
  ringed and a pointing hand on it (`target: 'cell'`, `cell: LESSON_SQUARE`; `stepAnchor` finds the board tile); INPUT's
  words say the P pays double; the twists figure is asked for by that name; the closing page sends the player to How to
  play and the ? on a board (the ? is hidden on the lesson's board, `#w-help` in the HUD render, and the walk-through's
  tutorial line is gone). The card shows no "Step x of y" (`#w-coach-step` and `.coach-step` removed; Prev and Next at
  the row's ends; `data-step` on `#w-coach` carries the number for the probes). The result card's figures are labelled
  by their kind alone, words / twists / tiles / turns (`scoreRows` with `extrasName()`, which replaces `extrasLabel()`:
  twists, or cards / relics for a run's extra points; `extrasNoun()` for the hints; the bot walk-through's final page
  the same), the popups unchanged with the counts and detail, except that the tiles ladder says "N of M tiles locked"
  when no rung carries the count. The review that followed (four finders, four verifiers) fixed: a first tap on the ×2
  page's P (or any tile during a page or a press step) left a yellow pick that survived Next, so the asked-for tap on
  INPUT's I was refused as a second tap (now a first tap on a page or press step gets the reminder, and `lessonAdvance`
  drops any pick); the reduced-motion still ring on the Tutorial button lost to a theme's `.btn-primary` shadow (the
  rules carry `#help`); the rulebook's and quick guide's "perks tile" now say cards / relics, README's "golden Perks
  tile" too; the HUD score popup's extra row and the figures' hints use the same name (the lesson's popup keeps
  "×2 square"); stale comments on the step count; the probes endpops, kbpop and gridbot that asserted "3 turns" / "twist=". Tests: lesson.test.js (24
  steps, the ×2 page's target and words, the shifted indices, the closing page not naming the hidden button). Probes:
  lessonlib.cjs (`coach().step` is the number from `data-step`; the ×2 page with its ring and hand, a lock refused on
  it, Next to INPUT; the figures words 147 / twists 3 / tiles 36 / turns 50), lesson.cjs (the help foot's labels, no
  highlight after the offer, Quick guide opening the walk-through, no ? in a lesson and back on an ordinary board; a new
  player's How to Play: chapters closed, Tutorial pulsing, Close plain, half the screen, a chapter still opening, the
  tutorial from there, then no offer on the first Daily and no highlight after; 320x568: the three buttons in one row,
  nothing clipped), lessonland.cjs (Next on the ×2 page in its sequence).
- 31 Dec: the Challenges page, two targets and a deal change. Each row's line reads "Best 180 • Avg 142 • 12 plays • 40% won"
  (`challengeFigures(ch, word)` in js/challenges.js; `renderChallenges` in js/ui.js joins the parts, each held together
  with non-breaking spaces, with " •" and a non-breaking space, so a narrow screen wraps before a bullet; the bullet is
  the home screen's separator: on 1 Jan the owner chose it over the middle dot, so the Free Play and Challenges lines,
  a saved game's description (`describeSaved`, also the resume sheet) and the marathon card and rows on this page
  changed to it; on 2 Jan the rest followed the same rule: a bullet between separate facts or figures set side by
  side (the result card's lines, split and re-joined on " • " in `showResult`; the marathon badge; the share title;
  the leaderboard's heading, status and tooltips; the Stats rows and subtitles; the bag panel's title; the rule line
  over the board; the goal bar's retry; the shop and relics sheet subtitles; GridBot's figure; the walk-through's
  turn notes), the middle dot where it joins a name to its description or sits inside a hint in small type (the
  rulebook's lists, the legend, the tile menu's Draw sub, the Buy button, the slide and rotate notes, toasts, a
  relic's kind label and placement text, a word card's extras)). The record (`word.challenges[id]`) keeps every score (`scores`, oldest first; the finish
  in js/wordui.js pushes each total); the average and the share won are over those, so a changed target re-reads the
  share as it does the pass. A record from before has no list: `challengeScores(word, id)` reads the challenge's
  boards still in the game history (the last 200 boards, so fewer than its plays for a well-played challenge) and adds
  the record's best when no board left in the history scored it (a real play, so a challenge passed long ago never reads as never
  won; the review caught a "Passed" row with "0% won"); the next play writes that list into the record and adds
  itself. The figures show once the sample has two plays or is the whole record (a lone best of several plays says
  nothing: "Best 180 • 12 plays"), and the share rounds to 1–99 unless every play or none passed. Targets: Quandary
  and Fresh Tiles 150 → 125 (`js/challenge-targets.js`). Conveyor's deal (`deal: { qNeedsU: true }`, `dealChallenge`)
  deals again when the board holds a Q and no U (about 8% of deals; a seed rarely needs more than two redraws, one in 200,000 needs five, and the loop gives up after fifty; the same
  generator runs on, so a seed still gives one board everywhere the board is rebuilt from it: the starting grid a
  share picture rebuilds for an old save, `startingBoard`, and the bot's calibration; the HUD's restart deals a fresh
  seed as before); nothing in the rulebook or on the page says so, by the owner's wish. Tests: the Conveyor deal (400
  seeds, the tile count, a challenge without the rule keeping the discarded board) and the figures (142 tests). Probe:
  .scratch/chfigures.cjs (the rows' lines for a record with scores, one from before with boards in the history, one
  without, and one unplayed; the two targets on their chips; a Blitz board ended under Slide controls D writes the
  history's scores and its own into the record).
- 2 Jan: challenge statistics from the bot. `botPlayChallenge` returns `perkPts` (the board's perk effects' points,
  `perkSummary`, the twist's own bonus under a challenge). tools/calibrate-challenges.js prints p25, the share of
  games reaching the current target ("reach"), and the twist's points per game ("twist": a perk twist's bonus plus
  any score banked before play, so Build Around counts WALTZ's 32; null for the rest) beside its old columns, stores
  p25 and perkPts with `--write`, and `--report <path>` writes a markdown table per group with the challenge names,
  targets, pass share, mean, quartiles, min, max, twist points, the mean against plain play and draws, plus a line
  across the catalogue (easiest and hardest three by the exact share, only with six rows or more; a shorter run
  lists them all in order). The path is taken from the repository root unless absolute, its folder is made, and the
  report is written after `--write`'s files so a bad path cannot lose a calibration; under `--retarget` the report
  is drawn from the stored distributions (its header says so, with their game count and vocabulary cap).
  Quantiles are by nearest rank (`pct`), the median of an even count the mid-point of its two middle values (before
  2 Jan `pct` took the value one rank above, so a re-derived target can sit a point or two lower before the rounding
  up to fives). docs/reports/challenge-stats.md is the run of 2 Jan 2027 (200 games per challenge, `--vocab 8000`,
  four threads, about half an hour: Fresh Tiles, Full Lines and Three Jokers take 2–4 s a game and set the pace,
  Twins and Bullseye under a second, the rest about 0.1 s). The report's last column, Suggested, is the target at
  the `--pass` percentile (p60 by default: the score the bot reaches in 40% of its games, rounded up to fives). In
  the report a perk twist that pays nothing (Clairvoyant, Choice Draw, Corner Cutter) shows "–" for its twist
  points, like a rule twist (the console table keeps the 0). `--save` (new; implied by `--write`) keeps a run's
  distributions in data/challenge-calibration.json without touching the targets, each entry with its game count and
  vocabulary cap; the stored ones are this run's (entries for ids no longer in the catalogue stay as they were), so
  `--retarget --pass <p> --report <path>` re-derives targets from them in seconds. The targets were not touched (no
  `--write`). The review that followed (one finder, one verifier) caught the report path (an absolute path crashed
  after the run), the silent `--retarget --report`, the quantile rank, the easiest/hardest overlap on a short list,
  Build Around's banked word and two doc claims; all fixed and the report regenerated.
- 2 Jan, later: which percentile should set a target. The user wants a decent player to pass 25–35% of attempts.
  docs/reports/target-rule.md (hand-made from a scratch script, not a tool) sets the bot's distributions beside the
  daily leaderboard: 43 days and 83 human plays fetched with `get_daily`, GridBot's line for each day from
  `botDaily`, so each play has a same-grid ratio to GridBot (the two regulars' median 0.71–0.72, quartiles
  0.59–0.81; humans beat GridBot in 7% of plays); on the same 200 plain boards (the tool's seeds) GridBot as the
  daily plays it (`botPlayState` with the 8,000-word cap, draws and wilds on) scores 1.07× the challenge bot (169
  vs 158; a first measurement through `botPlaySeed` gave 1.21, wrongly: `botPlay` passes only `onProgress`, so the
  cap was ignored and the whole vocabulary played; the review caught it), so a player's score on a challenge board
  is modelled as the bot's score × 1.07 × a ratio drawn from their daily plays. Under that model a target at the
  bot's p60 (the tool's default rule) lets the regulars pass about 10% of attempts, p50 13%, p40 17%, p30 22%,
  p25 25%, p20 28%; the hand-set targets average 15% with a wide spread (Choice Draw 28%, Stamp 7%). The estimate
  is per attempt from one counted daily a day, so a player who retries and learns a challenge passes more often
  than it says; the Challenges page's own "% won" figures are the check. The model says nothing useful about Fresh
  Tiles, Bullseye, Conveyor or Twins, where the bot itself plays badly. No target was changed: the rule is the
  user's call.
  Test: the bot test asserts `perkPts` (0 under Conveyor, at least 5 under Open Field).

## The background checks (all findings now verified)

Two workflows read the rulebook, the tutorial and the daily-grid commit and raised findings; a third
workflow later verified every finding that the first two had left unvoted, with three independent readers
each. Everything that was confirmed has been applied (the last commits on the branch); the rest was refuted.

Applied from the audit and the review: Wild costs two turns (chapters 1 and 2, the tutorial); chapter 1
says Multi Round ends a board the moment the goal is reached; chapter 2 names the Rewind card as the one
way to take a draw back, and the retry's early end; chapter 3's exact-repeat rule applies anywhere, the
ending rule is stated as forms versus words made with a suffix, and Unlock / Letter Trade are pointed
to; chapter 7's replay sentence, chapter 8's name prompt, chapter 9's title, shop, dimmed-card and perks-
tile sentences; the tutorial's Lock, Word points, Filling the board and Perk cards pages; the Hint and
Unlock card texts; the README's stale counts and names. Code: Undo refused after a pass or with a card
armed, undoFloor clamped after Rewind and Fresh Deal, a board saved on its last turn scored on resume, a
practice board resumed with the setting off still marked, a reset keeping the daily grids played, Hint
refunded when nothing can be lit, Fresh Deal carrying over the cards played before the first move, a
stuck daily entry no longer holding the plain outbox entries back, the resume sheet naming the daily's day.

Refuted (leave as is): chapter 1 "unlimited undo", chapter 3 "no abbreviations", chapter 5's board-choice
and retry wording, chapter 6's bag notes, most chapter 7 and 8 additions, chapter 9's "at any time", the
Gold Rush and Power Pair / Triple Up texts, and the claim that practice Undo could step past a draw on a
retry of a perk-run board (undoable() already refuses a draw snapshot).

## How to verify things here

- `npm test` (142 node:test tests).
- Browser probes in `.scratch/*.cjs` (gitignored): start the dev server with `node tools/serve.js 8080`,
  then `node .scratch/<name>.cjs`; they print PASS/FAIL lines and screenshots next to themselves. The ones
  touched this session: leaderboard, tutorial, undo, endscreens, resultshots, round5, perks, search, shop,
  intent, floatclamp, statsshots, settingsshot, passwords, homefit, homegaps.
- `supabase/schema.sql` was verified on a local Postgres 16 as a fresh install, as an upgrade from each
  earlier version, and as a rerun.
