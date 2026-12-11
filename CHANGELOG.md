# DS Bot changelog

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
