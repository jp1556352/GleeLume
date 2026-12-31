# GleeLume project guidance

- Preserve existing hub and Clue & Seek behavior while adding games.
- Use GleeLume branding and original art. Do not add resident names or sensitive personal data.
- The Node WebSocket server is authoritative for game state, random rolls, movement, and turn validation. Keep new game state isolated by session ID.
- Pairing tokens must be unpredictable and must never be included in public game updates after creation. Validate all controller actions server-side.
- Do not add challenge or power-up mechanics to Rise & Roll until staff approve the rules.
- Run the relevant Node unit and WebSocket integration tests for server changes. Label physical-device checks separately from simulation.
- Do not publish or merge changes without owner approval.
