# 4.1.1 review — iPhone regression (58 s recording, 4.1.0-exp)
| Symptom | Root cause | Fix |
|---|---|---|
| "Surveying … (NaN/?)" | Survey label used `surveyIdx + 1` before the counter existed; skill list empty | Counter initialised; label guarded; panel strips NaN/undefined |
| 100% idle, 0 XP/h | Survey looped (no tiles found) and ran before any mode action | Housekeeping only while busy; watchdog fallbacks after 20 s idle |
| Quest Mode returns to Fishing | Phone "Smaller icons" tiles use `aria-label="Mining"`, `title="Mining · Lv. 15"`; 4.1.0/V3 only matched "Mining, Lv. 15" | Tiles read in both layouts; Wiki-link page detection |
| Mode switch doesn't help | Same tile bug in every mode | as above |
| Old "Why" after mode change | Mode change never cleared `st.why`, training target or quest box | `resetMode()` |
| Shop visited repeatedly | Mode change / ON / stuck recovery wiped all timers | Timers never wiped; shop cadence rules |
| Panel clipping | Whole panel scrolled, header lost | Fixed header, body scrolls, opaque |
| (found in testing) Quest Mode stuck on Bake-Off tab | Quests tab can open on the event sub-tab | Click the Quests/Dailies sub-tab wherever it is |
| (found in testing) Survey "timed out" | Budget counted time while paused | Budget counts only active survey time |

V3 comparison: V3 used the same "Name, Lv. N" tile lookup, so it would fail the same way with Smaller icons. V3's simple "do the mode's work first" order is kept; housekeeping no longer runs ahead of it.

Live-tested in the game at phone size (402×660 and 375×812) with Smaller icons on: Quest (sub-tab switch, real step started; Mining training from the Quests page with the hero idle), Max XP (cold start, failed-survey fallback), Gem Farming, Gold, Hybrid, Manual Grind (normal and a missing skill → logged → watchdog recovered in 34 s), five rapid mode switches (0 shop visits), minimised panel (kept running), export.

# V4 review notes

## Reported bugs: verdicts
| Finding | Verdict | Evidence |
|---|---|---|
| Gathering continues longer than necessary (33 copper ore, 8/10 bars) | Confirmed | Caused by the inventory bug below: the stop condition never saw a count above 0. |
| Inventory quantity reads the wrong element | Confirmed | Live test: V3's lookup returned the skill header ("Fishing…") for Raw Pilchard, so the count read 0 while the player had 41. |
| Purchase cooldowns never expire | Confirmed for 2 of 5 | Tool "Get It" and missing-item "Buy for" cooldowns checked only whether a key existed. Shop, quest Get It and milestone cooldowns compared times correctly. |
| 700 ms loop restarts activities | Partly confirmed | The interval itself wasn't the cause. Restarts came from the quest logic pressing Start on its first look and after 30 s without progress. |
| Gathering can run 4× the setting | Confirmed | V3 set the cap to 4× the gather time whenever it had a target; with counts at 0 it always hit the cap. |
| Quest selection takes the first available quest | Confirmed, low impact | Rewards aren't shown before a chain starts and chains unlock in order. V4 prefers main-story chains over side chains. |
| Broad selectors hit unintended UI | Confirmed | Any "Close"-labelled control, generic Continue/OK, any "Free" or "Claim…" button. |
| Interferes with Task Queue / Weekly Quester | Confirmed (code + wiki) | V3 never checked. The wiki says starting any action pauses the queue and ends a Quester run. |

## Research highlights (wiki.dragonscapeidle.com)
- Combat XP: 4 XP per damage to the attack style and 1.33 to Health, times min(1, (monster level + 10) / (your level + 10)). Fighting far below your level wastes XP.
- Every skill needs 13.5M XP for level 99. Processing skills are capped by input supply.
- Axes cut woodcutting time; each gem Axe Upgrade is −5% interval. Skill gloves are +5% XP (500 gems; the guide calls them the best consumable).
- Event bonuses (for example +25% Mining Speed) aren't in the wiki rates, so V4 reads them live.
- Gems: Weekly Quest Board pays 10 per quest plus 230 in milestones (650 a week). Story Episode I pays 375. News posts pay rewards (500 each in testing). Shop Daily claim appears at total level 200.
- Gold: Thieving pays coins directly; selling is out of scope for the bot.
- Starting any action pauses the Task Queue and ends a Weekly Quester run.

## Unexpected behaviour to report to the developer
1. Possible undercharge (from V3 testing, not reproduced): a 10-pack bait purchase once took 1,000 coins instead of 2,000. V4 now logs any price/charge mismatch as an "anomaly" in the export.
2. Worth confirming as intended: pressing Start on a single daily quest runs a gather-then-make helper (stored as a Weekly Quester "single" run) even without the 1,000-gem Weekly Quester upgrade.
3. The quest progress line under the top bar sometimes disappears on desktop while a quest is active.
4. Wording differs between layouts: "Idle..." on phones vs "Nothing running" on desktop; Dailies shows "Weekly progress" on phones vs "Resets in" on desktop.

No balances, timers, saves or purchases were altered. The bot only presses the game's own buttons and reads the screen and game memory.

## 4.1 investigation (from the iPhone recording review)
| Item | Finding |
|---|---|
| Survey stuck during Giant Rat fight | Confirmed root cause: skill pages with a live event badge didn't match the header pattern, so the survey retried the same page forever. Fixed, plus per-skill and total time limits. |
| Session XP/coin/gem tracking | Logic was correct when reads succeed, but a failed screen read counted as a full spend + earn. Now uses exact game values, skips failed reads, and reconciles start + earned − spent = now. |
| Mobile panel clipping | `84vh` in iPhone Safari is taller than the visible area. Now `100dvh − 150px` with internal scrolling. |

### More legitimate gem sources and multipliers (wiki)
- Shop → Daily claim: 10/day signed in, 25 with Discord linked, 50 with a free Patreon link; appears at total level 200 (the bot now claims it). One-time 500 gems each for linking Discord and Patreon (manual).
- Pet Pass: currently free to activate until launch; needs the Pets skill (Episode V).
- Sanctums (level 99 chains) pay 2,000–6,750 gems each; cloaks give −15% Woodcutting/Mining interval, −10% Thieving, Chefs' Ladle −10% Cooking; two rings +10% Smithing/Firemaking XP.
- Combat XP falls off below your level: × min(1, (monster level + 10) / (your level + 10)). The game's per-target XP/h already accounts for this.
