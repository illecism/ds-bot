# V4.5.5 mobile QA beta

Based on V4.5.4 phone export, game 2.154.0. This maintenance candidate preserves paused startup and the existing manual event/equipment scope. It does not implement automatic event starts or gear swaps. Third-party permission and native upgrade gate remain unresolved.

- Event focus provides a concrete first-bake or shared-reward checklist from fresh observations; actual event availability and rewards must be verified in-game. Combat tabs no longer overwrite event observations.
- Equipment observations retained by context for this session, including last-seen age; no automatic equip. Same-context explicit zero replaces old observation; unknown does not.
- Activity banner falls back to existing visible top-bar activity text, without inventing XP rates.
- Bait selection/confirmation is manual to avoid incorrect item or quantity. Existing other purchase confirmations check currency permission, price and reserve; audit reports balance delta, not item quantity. Quantity reconciliation remains manual.
- Story start logs an activity verification after 20 seconds when still in the same work session; mismatch may reflect dependency gathering, not necessarily a failed quest. No automatic restart introduced.
- Survey export marks cached snapshots separately and provides best-effort live stock; unknown stays null. No complete cache invalidation redesign.
- Advisor settings copy distinguishes recommendation sorting from mode selection.

Validation: 13 pure regression assertions, source/dist syntax, bookmarklet encoding. No live iPhone/browser validation. Stable/main untouched. Manual test: reload, confirm paused, open event and inspect guidance; open equipment then leave and verify retained item; test Herring bait prompt and select correct item/quantity manually; check objective diagnostics; export. Do not promote until phone QA passes.
