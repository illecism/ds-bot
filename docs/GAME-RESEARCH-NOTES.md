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
