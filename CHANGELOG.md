# DS Bot changelog

## 4.5.1-beta (2026-12-11)
- Separate completed and claimed board counts, add review states and claim-label observations.
- Separate observed gem gains by context; add copy confirmation and bounded banner evidence.
- Mobile acceptance still pending.

## 4.5.0-beta (2026-12-11)
- Add customizable advisory priorities for events, unlocks, rewards and training.
- Rank only recent observations; export recommendations and validated board summary.
- Existing gameplay priorities unchanged; suggestions are manual.

## 4.4.0-beta (2026-12-11)
- Add versioned partial knowledge dataset and read-only progression reference in Modes.
- No new automated actions.

## 4.3.0-beta (2026-12-11)
- Separate seasonal observations, approximate personal/community timers, recipe requirements, qualification and circle/objective progress.
- Build-gated reference values and bounded discovery of unclassified tabs.
- Read-only event companion; no new gameplay actions.

## 4.2.5-beta (2026-12-11)
- Separate clean training rates from wall-time rates; account for paused and suspended time.
- Accept compact XP labels and export row marker evidence.
- Build-scoped survey cache; retain prior release for rollback.

## 4.2.4-beta (2026-12-11)
- Add read-only Events dashboard and bounded compatibility observations.
- Wait for boot and board loading; do not interpret absent day tabs as a finished board.
- Log level context and recognize additional Events headings.
- No new automated event actions; phone QA pending.

## 4.2.3-beta (2026-12-11)
- Read validated weekly board milestone flags and claimed quest counts; skip unknown or conflicting states.
- Reset milestone guards on observed new week; export game version, layout, board and seasonal observations.
- Document founder-provided research findings; seasonal execution deferred.

## 4.2.2-beta (2026-12-11)
- Detect claimed milestone indicators before attempting a reward.
- Skip unknown controls and export chest-state evidence; retain one-attempt guard.
- Includes movable panel from 4.2.1.

## 4.2.1-beta (2026-12-11)
- Drag handle for compact and expanded panel, persistent placement and reset control.
- Viewport and panel resizing clamp position; gameplay engine unchanged.

## 4.2.0-beta (2026-12-11)
- Redesigned mobile panel with Home, Modes, Settings and Logs tabs.
- Custom Hybrid priorities and task switches; dedicated Daily Quests; remove standalone gold/gem modes.
- Keep pause accessible on collapsed panel and isolate beta settings.
- Seasonal gameplay adapters deferred pending real UI fixtures. See docs/BETA-4.2.0.md.

## 4.1.5-beta (2026-12-11)
- Fix clean XP/hour history index and separate gross and net coin rates.
- Avoid repeated milestone claims within a loaded session.
- Improve diagnostic evidence for unreadable Firemaking XP and daily progress.
- Ten new regression assertions; iPhone validation pending.

## 4.1.4-beta (2026-12-11)
- Conservative clean activity XP accounting and reward-window audit; isolate old measurement cache.
- Improve daily ETA target lookup, refresh stale skill surveys after levels change, report unreadable XP labels, and export fresh daily progress when visible.
- 13 pure accounting tests; actual phone QA pending. See docs/BETA-4.1.4.md.

## 4.1.3-exp (2026-12-11)
- Dailies now work through past days: Today's dailies first, then each unfinished past day (oldest first, e.g. Day 1 → Day 4), one day at a time until it is finished. Applies to Hybrid and Gem Farming. The "Why" line names the day being worked.

## 4.1.2-exp (2026-12-11) — hotfix
- Fixed: the Combat page wasn't recognised on saves where dungeons aren't unlocked yet, so the combat check was skipped (`nav-fail: could not open the combat page`). Combat is now recognised from its Targets list (Fight buttons or area headers) or the combat Wiki link. Found in the first iPhone export of 4.1.1; nothing else changed.

## 4.1.1-exp (2026-12-11) — hotfix (no new features)
Fixes the iPhone regression in 4.1.0 (bot 100% idle, survey "NaN/?", Quest Mode bouncing back to Fishing).

### Root causes
- **Skill tiles on phones were never recognised.** With the game's "Smaller icons" skill row, a tile is labelled just "Mining" (the level is in its title, "Mining · Lv. 15"). 4.1.0 (and V3) only matched "Mining, Lv. 15". With no tiles found, the level list stayed empty and every "open Mining" fell back to the Skills tab, which reopens the last skill (Fishing). This one bug caused the NaN, the idle survey and the Quest Mode loop.
- **"NaN/?"**: the survey label read its counter before the survey had ever set it.
- **Shop/news/events/survey repeating**: changing mode, pressing Start/ON and stuck recovery all wiped every timer, so each switch re-ran every check.
- **Stale "Why"**: mode changes did not clear the decision text, the training target or the story-quest box.
- **Quest Mode on the Bake-Off tab**: the Quests tab can open on the seasonal event sub-tab; the bot pressed QUESTS again and again instead of the Quests sub-tab.
- **Panel clipping**: the whole panel scrolled, so its header and controls went off screen.

### Fixed
- Skill tiles read in both layouts (large tiles and Smaller icons); levels come from the tiles; the open page is identified from the game's Wiki link (…/skills/mining) with the skill header as a second check.
- All page navigation is bounded: 10 tries per minute, then that page is skipped for 5 minutes and a `nav-fail` entry records the page, Wiki link and visible tabs.
- Skill survey: 25-second budget of active survey time, 3 tries per skill, each failure recorded with its reason, results cached for 6 hours (also across reloads). It runs while the hero is busy and never blocks progress.
- Max XP with no rates (survey failed or not done yet): surveys once, then grinds the highest gathering skill instead of waiting.
- Idle watchdog: when the hero is idle for 20 s the bot works through fallbacks: the mode itself, an activity measured earlier, a daily, the story quest, then grinding a gathering skill. Each fallback gets 25 s, and one that fails is skipped for 10 minutes, so recovery never repeats the same failing move.
- Housekeeping (news, shop, events, survey, combat check) runs only while the hero is busy, one at a time, 45 s max. Shop: first visit, then every 30 minutes or when the saved-for item becomes affordable.
- Mode change clears the old mode's work and explanation but keeps timers and measurements. Pause/start no longer wipes timers.
- Stuck check applies only while busy with no progress for 3 minutes. It no longer pauses the bot after 4 tries.
- Panel: header with pause (⏸/▶) and minimise stays fixed; only the body scrolls; opaque background; ends above the game's nav bar. No NaN/undefined can reach the panel.
- Time tracking: idle and navigation time now count as their own activities, so the activity list adds up to the session.

### Export additions
`detection` (Wiki link, page, open skill, tiles, tabs), `failures` (nav-fail, detect-fail, watchdog, stuck, timeouts), `survey2` (ok/failed with reasons), `modeStats`, `efficiencyRanking`.

### Not changed
Daily Quest and Event (Bake-Off) modes are on hold until the core engine is confirmed stable on your phone.

## 4.1.0-exp (2026-12-11) — stability and optimization
### Fixed
- Survey could get stuck ("Surveying skills for XP rates" forever). Root cause: an event badge such as "+25% Mining Speed" adds a line to the skill page header, so the bot never recognised it had arrived on that page. Header detection now allows extra lines. The survey also gives each skill 4 tries and the whole survey 2 minutes, and stuck recovery resets it. The same fix makes "train to Lv. N" work on skills with a live event.
- Balance tracking: coins and gems now come from the game's memory (exact) when readable. A failed screen read is skipped instead of being counted as spending everything and earning it back. The export includes a start/now reconciliation.
- Phone panel clipping with Settings open: the panel now fits the visible screen (dvh), scrolls inside itself, uses a compact 3-column settings grid and hides the stats while Settings is open.

### New
- Combat in XP/hour: reads every unlocked combat area's targets (the game's own XP/h and food/h estimates) and lets Max XP pick a fight. Fights are only chosen if your food can sustain them for about 30 minutes.
- Upgrades by return on investment: estimated XP-equivalent over the next 72 hours of play per coin or gem, using your real idle time, skill mix and XP/hour. Buys the best affordable option, or one that's at least 60% as good; otherwise saves for the best. Coins and gems are ranked separately.
- Time to the next level for the skill being trained, from the skill page's "XP to next" and your measured rate.
- Time breakdown: quest, training, gathering and idle, as a bar in the panel and minutes in the export.
- "Why" line in the panel plus a decision history in the export (top alternatives with their scores).
- Shop → Daily gem claim (the tab appears at total level 200).


- Level-locked quest steps: when a step shows "Train · Lv. N" instead of Start, the bot reads the skill from the step (Mine → Mining, Catch → Fishing, Chop → Woodcutting …), trains that skill's best activity until it reaches Lv. N, then goes back and starts the step. The panel shows "Training Mining to Lv. 15 (now Lv. 9)".
- Combat level locks are logged and skipped for now (Hybrid moves on to Max XP).

## 4.0.0-exp (experimental, 2026-12-11)
Separate build. V3 (3.x) stays the stable release and is unchanged.

### Fixed (verified against V3 code and the live game)
- Inventory counts: V3 read the skill page header instead of the item row, so every count came back 0. V4 finds each row from its own action button (Start / Cook / Stop / Lv. N / Get It) and reads that row's count.
- Gathering ran too long: with counts stuck at 0, V3 always gathered until its cap (4× the gather setting). V4 stops as soon as it has enough, and its time cap scales with the amount needed (at most 30 minutes).
- Retry cooldowns never expired for "Get It" tools and missing-item purchases. V4 compares every cooldown with its expiry time.
- Unneeded restarts: V3 pressed Start on a quest step the first time it saw it, and again whenever progress didn't move for 30 seconds (slow fights). V4 leaves an activity alone when it matches the step or progress is still counting up.
- Over-broad buttons: V3 closed anything labeled Close (including panels you opened), clicked any "Continue", "OK", "Free" or "Claim…" button. V4 only auto-closes known popups (welcome back, level-up and unlock notices, account reminder, quest complete, announcements) and gives other screens 90 seconds before closing them.
- Game automation: V3 overrode the Task Queue and Weekly Quester. V4 detects them (and a daily quest the game is running itself) and stays hands-off except for claiming rewards.
- Phone layouts: the Dailies board and News list look different on phones; both are handled.

### New
- Modes: Hybrid (default), Max XP, Gem Farming, Quest, Gold Farming (beta), Manual Grind.
- Session stats: XP/hour (15-minute window), measured XP/hour per activity, gems and coins earned/spent, coins/hour, levels gained, session time.
- Skill survey every 20 minutes: XP per action and action time for every unlocked row, used by Max XP.
- Live event awareness: reads "+N% <Skill> Speed/XP" bonuses from the Events page and applies them to XP estimates.
- Dailies (Weekly Quest Board): ranks quests by gems + lump-sum XP per estimated minute, claims finished quests and reached milestones, and works through past days that are still open.
- News rewards: opens posts marked Claim and collects their gems (2,000 gems in testing).
- Inventory-aware gathering with a dependency stack (up to 4 levels): gathers what the step needs plus 10%.
- Multi-objective bonus: a daily that also counts for the story quest scores higher.
- Upgrade buying ranked by benefit per cost, with separate coin and gem permission and minimum reserves for each. Skill gloves are considered for the skill you train most.
- Stuck detection: no progress for 45 s idle or 3 min busy triggers recovery; 4 stalls in 15 minutes pauses the bot.
- Purchase audit: logs an "anomaly" if a purchase takes a different amount than the price it showed.
- Diagnostic export (Settings → Export log): copies a JSON report, or shows it in a box to copy.
- Read-only game state: reads XP, inventory and automation status from the game's memory. It never writes; if unavailable, the bot works from the screen only.

### Known limits
- Max XP compares non-combat skills only; combat is not scored yet.
- Gold Farming uses Thieving when unlocked, otherwise the best measured coin source, otherwise Max XP. It never sells items.
- Gear swapping and potions are not automated.
- iPhone Safari pauses pages in the background, so the bot only acts while the game is on screen (the game's offline progress still counts).

## 3.0 (stable)
Middle-right panel, gem spending switch, speed bait, Axe Upgrades, quest chain auto-pick, phone "Idle..." fix, Get It on quest steps, stuck purchase screen cancel.

## 2.0
Coin purchases (tools, bait, Auto-Heal, upgrades), Collect Gains, announcement rewards, bulk gathering, faster loop.

## 1.0
Quest autopilot, popups, gather on missing materials, Manual Grind, screen-on.
