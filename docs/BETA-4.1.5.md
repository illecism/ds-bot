# V4.1.5 beta

Based on 4.1.4 phone export: 2,521 clean XP; 17,547 XP during the daily claim window; +10 gems and net -1,800 coins. Fixed the history-column mismatch that returned null clean XP/h. Named rate keys prevent recurrence. Gross observed coin inflow and net change now separate. At most one automatic attempt per milestone threshold per loaded session, to avoid repeated attempts on already claimed-looking buttons. Reload after a weekly reset if needed; a failed milestone may require manual claim. Added bounded visible row text for unparsed Firemaking XP and daily observation timestamp/state. Does not claim to fix Firemaking parsing or cooking helper behavior; no live DOM fixture yet. No new gameplay modes. Stable unchanged.

Tests: source and distribution syntax, inline encoding, ten rate/milestone assertions executed in isolated JS. Prior accounting regression tests retained. Actual iPhone and CDN execution not tested.
