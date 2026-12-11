# Testing DS Bot v4 (experimental)

## Install alongside V3
1. Keep your V3 bookmark as it is.
2. Make a new Safari bookmark named "DS Bot v4 beta" and paste the v4 code as its address.
3. Run only one at a time. Tapping v4 stops V3 if V3 is running. To go back to V3, reload the page and tap the V3 bookmark.

## First run (10 minutes, Hybrid)
- Panel appears middle-right with "v4 beta".
- Within a minute it visits Shop, Events, then each skill page once ("Surveying skills").
- News: any posts marked Claim get collected (gems go up in the header).
- Dailies: it starts the best-scoring daily. If the game starts gathering materials for it, the task reads "Game is running this daily … waiting". That is expected.
Pass: no screen it opens stays stuck, nothing you opened gets closed within 90 s, gems/coins counts look right.

## Bug checks
- Inventory: during a gather the task shows "Gathering X (need N)" and stops once you own N. It should not keep going after the count is reached.
- No restarts: while an activity matches the quest step, the progress bar should never reset to 0 because of the bot.
- Purchases: Settings → Keep coins = 50000. The bot should never drop your coins below that.
- Automation: if you own Task Queue, start it; the bot should switch to "Your Task Queue is running".

## Mode checks
- Max XP: after the survey, it starts the highest XP/hour activity. It shouldn't switch again within 5 minutes unless something is clearly (15%) better.
- Gem Farming: dailies first, then story quests.
- Quest: same as V3, without restarts.
- Gold Farming (beta): Thieving if unlocked, otherwise best measured coins/hour, otherwise falls back to Max XP and says so.
- Manual Grind: open a skill, Settings → Grind this skill.

## Send results
Settings → Export log. It copies a report (or shows it in a box to copy). Paste it into the chat with a screenshot of anything odd. The report includes XP/hour per activity, purchases, stuck events and any price anomalies.

## 4.1 checks
- Survey: the task shows "Surveying skills (3/7)" and finishes within 2 minutes, even during a quest fight or with a live event. Export → `decisions`/`log` shows "survey done" or which skill couldn't be opened.
- Tracking: Export → `tracking.coinsCheck` and `gemsCheck` should read "ok". "Tracking: exact" in the panel means numbers come from the game itself.
- Settings open on the phone: the panel stays on screen and scrolls; stats hide until you tap Done.
- Combat: in Max XP, after "Checking combat targets", the Why line may pick a fight. Export → `combatTargets` lists each target's XP/h and food/h, and `food` your stock.
- Upgrades: Export → `shopRanking` lists the top options per currency with their return per coin/gem.
- Doing now shows "Mining 15 in 23m" once the bot has seen that skill's page and has a few minutes of XP data.
