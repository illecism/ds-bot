# ds-bot

Auto-play bookmarklet for [DragonScape Idle](https://dragonscapeidle.com), built for iPhone Safari.

## Versions

| Version | Status | Loader (paste as a Safari bookmark address) |
|---|---|---|
| 4.5.0 | Beta — configurable Hybrid advisor | [`loaders/v4.5.0.txt`](loaders/v4.5.0.txt) |
| 4.4.0 | Beta — progression reference | [`loaders/v4.4.0.txt`](loaders/v4.4.0.txt) |
| 4.3.0 | Beta — seasonal companion | [`loaders/v4.3.0.txt`](loaders/v4.3.0.txt) |
| 4.2.5 | Beta — measurement and cache reliability | [`loaders/v4.2.5.txt`](loaders/v4.2.5.txt) |
| 4.2.4 | Beta — compatibility and event observations | [`loaders/v4.2.4.txt`](loaders/v4.2.4.txt) |
| 4.2.3 | Beta — read-only weekly board adapter | [`loaders/v4.2.3.txt`](loaders/v4.2.3.txt) |
| 4.2.2 | Beta — milestone state detection | [`loaders/v4.2.2.txt`](loaders/v4.2.2.txt) |
| 4.2.1 | Beta — movable panel | [`loaders/v4.2.1.txt`](loaders/v4.2.1.txt) |
| 4.2.0 | Beta — new UI and custom Hybrid | [`loaders/v4.2.0.txt`](loaders/v4.2.0.txt) |
| 4.1.5 | Beta — rate and milestone hotfix | [`loaders/v4.1.5.txt`](loaders/v4.1.5.txt) |
| 4.1.4 | Previous beta | [`loaders/v4.1.4.txt`](loaders/v4.1.4.txt) |
| 4.1.3 | Stable (promoted by project owner; iPhone validation of 4.1.3 pending) | [`loaders/v4.1.3.txt`](loaders/v4.1.3.txt) |
| 4.1.2 | Previous hotfix | [`loaders/v4.1.2.txt`](loaders/v4.1.2.txt) |
| 4.1.1 | Known working iPhone rollback | [`loaders/v4.1.1.txt`](loaders/v4.1.1.txt) |
| 4.1.0 | Superseded (idle on phones with Smaller icons) | [`loaders/v4.1.0.txt`](loaders/v4.1.0.txt) |
| 4.0.1 | Previous beta | [`loaders/v4.0.1.txt`](loaders/v4.0.1.txt) |
| 4.0.0 | First V4 beta (rollback) | [`loaders/v4.0.0.txt`](loaders/v4.0.0.txt) |
| 3.0.0 | Legacy stable rollback | [`loaders/v3.0.0.txt`](loaders/v3.0.0.txt) |

Each loader is a short bookmarklet pinned to one release's exact commit on jsDelivr (see [RELEASES.md](RELEASES.md)), so a bookmark never picks up untested changes. To downgrade, use another version's loader. Reload the game page before switching versions.

If a loader can't reach jsDelivr, every version also has a self-contained bookmarklet at `dist/v<version>/bookmarklet.txt`.

## Install on iPhone

1. Open the loader file for the version you want and copy its whole contents.
2. In Safari, bookmark any page and name it after the version, for example `DS Bot 4.1.3`.
3. Edit that bookmark and replace its address with the copied text.
4. Open dragonscapeidle.com, load your game, then tap the bookmark from the address bar or your bookmarks.

Tap the bookmark again to collapse or expand the panel.

## Modes (v4)

- **Hybrid**: daily quests, then story quests, then the best XP/hour activity. Collects news and daily gem rewards.
- **Max XP**: compares every skill row and combat target by XP/hour (live events included) and switches only when something is clearly better.
- **Gem Farming**: news rewards, the Weekly Quest Board and its milestones, then story quests.
- **Quest**: story chains. Trains a skill first when a step is level-locked.
- **Gold Farming (beta)**: Thieving or the best measured coin source. Never sells items.
- **Manual Grind**: keeps the game's "Best now" activity running in one skill.

Settings: separate switches for earning and spending gems, coin and gem reserves, respect for the game's Task Queue and Weekly Quester, screen-on, and a diagnostic export.

## Layout

```
src/       readable source (dsbot-v3.js, dsbot-v4.js)
dist/      built releases, one folder per version (dsbot.min.js, bookmarklet.txt)
loaders/   pinned loader bookmarklets
docs/      testing checklist and review notes
tools/     build script
```

## Releasing a version

```
node tools/build.js src/dsbot-v4.js 4.1.1
git add -A && git commit -m "Release 4.1.1"
git push
node tools/build.js src/dsbot-v4.js 4.1.1 $(git rev-parse HEAD)   # pin the loader to that commit
git add -A && git commit -m "Pin 4.1.1 loader" && git push
```

Add the new loader to the table above after it has been tested.

## Notes

The bot only presses the game's own buttons and reads what the game shows. It never edits saves, balances or timers. The game has leaderboards, so use it at your own risk.
