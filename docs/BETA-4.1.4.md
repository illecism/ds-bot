# 4.1.4 beta — accounting regression review

Based on stable 4.1.3. No new gameplay modes or navigation rewrite. Reward windows are conservative observations, not exact allocations: concurrent training can be included, and manually claimed rewards outside observed windows may still skew rates. The optimizer excludes reward windows, long or hidden intervals, activity transitions and noncombat cross-skill changes. Total XP/hour still includes rewards. A fresh beta-only cache avoids polluted old rates. Reward attempts are serialized for four seconds; balance differences are evidence, not proof of claim success. Unknown expectations are not treated as failures. Daily ETA remains a rough estimate, not an actual measured completion forecast. Firemaking parser accepts a standalone XP label; live DOM still needs validation. Level changes request a bounded background resurvey; stale data can remain usable until refreshed.

## Validation
- Source and distribution syntax compiled without executing game code; inline encoding round-trip checked.
- 13 pure accounting classification/verification cases passed. Run `node tools/test-accounting.js`.
- Not tested in live game or real iPhone Safari. Verify 15–30 minutes of Hybrid, daily claims, offline gains, mode switching, and skill unlocks. Compare balances manually and check rewardAudit/XP buckets. Roll back immediately on navigation or idle regression.
