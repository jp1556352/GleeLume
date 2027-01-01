# GleeLume project guidance

- Preserve existing hub and Clue & Seek behavior while adding games.
- Use GleeLume branding and original art. Do not add resident names or sensitive personal data.
- The Node WebSocket server is authoritative for game state, random rolls, movement, and turn validation. Keep new game state isolated by session ID.
- Pairing tokens must be unpredictable and must never be included in public game updates after creation. Validate all controller actions server-side.
- Do not add challenge or power-up mechanics to Rise & Roll until staff approve the rules.
- Run the relevant Node unit and WebSocket integration tests for server changes. Label physical-device checks separately from simulation.
- Do not publish or merge changes without owner approval.

## Every new game needs a Walkabout attraction

- Add a distinct, freely explorable location in the same change as its hub card. Follow the checklist in [docs/WALKABOUT.md](docs/WALKABOUT.md).
- Keep every game directly accessible from the library. A separate, optional Games QR panel opens the selected game on a phone. Keep launch controls out of the attraction registry and scenery. Avoid compulsory interactions, scores and objectives in the estate.
- Connect the location to the footpaths, map, tour, phone routes and signs. Test access, exits, collision geometry, reduced motion, asset availability and the Pages build. Keep tests in tools/estate.test.mjs in step with the library markup.
- A game is fully integrated only after its Walkabout location has been built and tested. Run the Walkabout checks and keep the DOCX issue register current.
