# Game research integration notes — 2026-12-11

Source: Claude report supplied by founder, game build 2.154.0, guest total level 212, phone and desktop emulation. Treat reported live observations as third-party evidence, not independently verified facts.

## Implemented in 4.2.3
- questBoard.weekId, milestonesClaimed (five booleans), days (seven with six quests each), claimed counts; compare boardQuestsClaimed when available. UI buttons remain action boundary.
- Milestone thresholds: 9, 17, 26, 34, 42 claimed quests; labels 10/20/40/60/100 Gems. Reported reset Monday 09:00 UTC, actual weekId controls guards.
- Export game contentVersion, layout, compact setting, visible seasonal tabs and carnival summary.

## Next research-backed work
- Daily planner: objectiveType, targetId, currentAmount, targetAmount, claimed, estSec, unlocksAtUtc. Validate exact row identity before pressing; account for internal IDs differing from display labels. Respect weeklyQuester and Task Queue.
- Seasonal discovery: carnival.eventId, Quests role=tab controls, visible event names/deadlines. Winter Bake-Off one Spiced Yule Log uses two Frost Eggs, Cooking 1, one point. Actual payout and claim controls unverified. Other reported recipes: Winter Plum Tart (Cooking 30, two Winter Plum and one Frost Egg), Gingerbread Knight (60, two Ginger Crumb and one Frost Egg), Grand Plum Pudding (85, two Winter Plum and one Golden Sugar).
- Elemental Apprenticeship: founder's screenshots confirm level-300 gate, seven-day timer, Air/Fire/Storm circles of ten quests, first step Catch 150 Raw Shrimp. Report did not observe it on level-212 account; script absence unresolved. Need exact live action/claim controls before automation.
- Navigation: phone aria-label/aria-current, desktop rail active/text; skill-tile-selected; effective time after boosts. Keep existing selectors until regression-tested.
- Sources listed in report: https://wiki.dragonscapeidle.com/board/ ; https://wiki.dragonscapeidle.com/guides/events ; https://wiki.dragonscapeidle.com/guides/automation ; https://wiki.dragonscapeidle.com/guides/best-permanent-upgrades .

## Boundaries
Read-only observation and ordinary UI actions only, subject to game rules. No save changes, debug flags, payment manipulation, evasion or limit bypass. Third-party automation permission has not been established.

## Second research review — Kimi (received 2026-12-11)

Kimi's supplied report labels itself 2026-12-12 and reviews the older 4.1.3-exp baseline (c64b104). Date discrepancy not independently resolved. Its live bundle fetch failed: reconstructed markup and device-tested assertions are derived from existing bot code/docs, not fresh independent DOM observations. Use it as historical regression evidence, not as validation of 4.2.3 or the current game.

### Useful additions
- Preserve the regression matrix: mobile compact tiles, event badge lines, mobile idle wording, desktop/mobile daily headings, seasonal tab selection, dungeon heading absent before unlock, dynamic viewport sizing.
- Record exact visible control evidence when a parser fails; prefer bounded, sanitized excerpts rather than full page HTML or full player state.
- Elemental wiki chain slugs reported: elemental-air-circle, elemental-fire-circle, elemental-storm-circle. These are leads, not proven live selectors.
- Cross-check helper lifecycle and avoid interrupting built-in single-daily, Weekly Quester, or Task Queue operations.
- Test base versus effective action durations and reward attribution separately from the UI layer.

### Evidence conflicts and decisions
- Wiki URL is a useful secondary hint, not canonical inside Quests: Claude observed stale URLs there.
- Weekly rollover should use validated weekId, not infer from countdown text.
- Claimed milestone flags take precedence over style heuristics; unknown/conflicting states do not trigger claims.
- Claude's observed Bake-Off recipe details and founder's actual Apprenticeship screenshots outrank reconstructed event descriptions.
- No independent confirmation of permission for third-party automation; no conclusions about detection or safety of automated accounts.

### Next QA gates
1. Validate 4.2.3 board snapshot against actual claimed and unclaimed milestone states, with phone reload and new-week fixtures.
2. Validate daily quest identity, progress, duration and input dependencies before switching planners.
3. Capture bounded event UI evidence for available actions, disabled/claimed states and deadlines; no arbitrary actions or state writes.
4. Recheck Firemaking parsing, skill cache freshness, and foreground/background accounting.

No gameplay changes or version promotion in this documentation update.

## Third research review — Muse (received 2026-12-11)

Founder-supplied report: game version 2.154.0, main-BztYOhIL.js, reported inspection of main, gamedata, quests, English i18n, news and CSS bundles, plus desktop guest UI at total level 19–23. Bot baseline 4.1.3 at 1ec11ecc980fe8c26cf5a8820d4ebf2a651704fb. These are third-party observations, not independently reproduced by DS Bot maintainers. The low-level guest could not inspect the live board, Events or News UI.

### Newly useful evidence
- Elemental Apprenticeship: reported quests-bundle grant event_window_elemental_apprenticeship (total level 300, seven days); chain IDs elemental_air_circle, elemental_fire_circle, elemental_storm_circle. Personal timer, not global schedule. Consistent with founder screenshots. Claude's main-bundle-only search does not exclude definitions in the separate quests bundle. Actual action and claim controls remain unverified.
- Four event categories: community ladders, quest chains, merchants, and temporary rate bonuses. Keep account-specific and global deadlines separate; recognize unknown events for display only until supported and verified.
- Winter Bake-Off: reported contribution window Dec 9–17, 09:00 UTC, total level 100, one-day grace field (claim-window interpretation unverified). Four recipes agree with Claude; reported base durations/XP: Yule Log 6s/300, Plum Tart 12s/900, Gingerbread Knight 20s/1800, Plum Pudding 25s/2500. Reward tables report 1200 shared and 525 personal gems maximum; actual payout and claim control still need live confirmation.
- Daily board: reported i18n carryover heading "Rewards from last week's board" and loading text "Loading quest board...". Completed unclaimed quest rewards may persist at reset; milestone carryover is not established. Do not mark an empty/loading board done. Week identity plus fresh UI and reset boundary should govern cache invalidation.
- Activity banner accessible name reportedly contains activity, XP/hour, success and bank count. Candidate read-only source; confirm on phone. Candidate row-xp, row-xp-base, row-success-chance, skill-success-chance test IDs from bundle; verify live rendering before relying on them. Distinguish selected versus active skill tile.
- Feature gates, first-run boot/modal flow, locale and optional event-visibility settings can explain missing UI without a parser failure. Record total level, page, build and layout in bounded diagnostics; do not collect account IDs or full saves.
- Some high-value mining nodes are finite; nominal XP/time alone is not sustainable throughput. Success, inputs, unlocks and current modifiers affect estimates. Preserve measured rates and distinguish reward XP from training XP.
- Reported shop prices conflict with guide prices (Task Queue, Auto-Heal, Offline Time, Loadout Mastery and Basic Rod). Never treat either report's price list as live purchase authority.

### Conflicts and verification limits
- Muse's preference for DOM-primary decisions versus Claude's state-primary recommendation: use schema-validated read-only state as one signal, corroborate with scoped visible controls; unavailable/conflicting evidence must not trigger an action. Keep DOM fallback for observation. Week rollover is not inferred from clock alone.
- Muse suggests wiki link as canonical; retain Claude's warning about stale Quests-area links.
- Muse's claim that a reached, enabled milestone is claimable is contradicted by founder's screenshots and 4.2.0 diagnostics; preserve 4.2.3 claimed-flag veto.
- Story gem totals differ (Claude 92,790 vs Muse 99,090); individual totals and newest Sanctum additions need reconciliation, not hard-coded planning values. Report's daily objective list mentions slay while its exclusion list includes slayer; do not assume availability.
- No third-party automation authorization established by any of the three reports. No evasion, save writes, account linking, payment manipulation or rate-limit bypass.

### Proposed release sequencing (not shipped)
1. Confirm 4.2.3 on founder's phone, especially claimed flags and fresh claimable chest.
2. Read-only diagnostics/compatibility: boot/loading/gating states, activity banner, XP/success selectors, cache freshness, sanitized event observations and explicit carryover detection.
3. Event dashboard: separate personal and global deadlines; show verified objectives, prerequisites and progress; unknown types informational only. Confirm actual event UI and game rules before any additional automated gameplay.
4. Progression reference data: version-tagged skill unlocks, item aliases, recipes, tool requirements and finite-node flags; no hard-coded prices or current event status.

Documentation only; no new executable release or stable promotion.
