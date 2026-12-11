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
