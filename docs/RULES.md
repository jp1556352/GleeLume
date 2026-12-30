# Clue & Seek — Rules

*Provisional title. A GleeLume Mystery for 6–24 team seats (phones), plus a shared
TV screen. Ages 10+, about 45–90 minutes.*

Someone is missing at Wrenfield Hall. Three members of staff saw what happened that
evening, and every team of investigators holds a handful of private evidence cards.
Work out who vanished, where they are hidden and who is responsible — then make a
**rescue accusation** before your luck runs out.

## 1. Equipment

- **One shared screen** (TV or laptop) showing the hall, the ten rooms, the turn and
  announcements. It never shows private cards or the solution.
- **One phone per human team**, joined by scanning that seat's QR code or opening
  its link in the lobby. Seats without a phone are played by the built-in AI
  investigators (each AI seat is shown as `AI` on the TV).
- **The cast**: 24 named residents of Wrenfield Hall, each also used as a possible
  person responsible. The number in play is `max(10, teamCount)` capped at 24:
  a 6–10 seat game uses the first 10 residents, larger games use more (up to all 24).
- **The rooms**: exactly 10 rooms at Wrenfield Hall:
  Library, Ballroom, Conservatory, Study, Entrance Hall, Dining Room, Drawing Room,
  Music Room, Kitchen, Games Room.
- **The evidence cards**: for each resident in the cast there is one *Missing* card
  and one *Responsible* card, plus one *Room* card for each of the 10 rooms. Cards
  belonging to the solution are removed; the rest are shuffled and dealt privately
  to the teams, round-robin, so hand sizes differ by at most one card.
- **The three witnesses** (fixed members of staff — they are not suspects):
  - **Mrs. Hetty Pemberton**, Housekeeper — knows every room and keeps a close eye on the corridors.
  - **Mr. Silas Crane**, Butler — discreet and precise; notices who goes where.
  - **Tilly Farrow**, Scullery Maid — young, quick, and always polishing something in the corridors.

## 2. Setup options (chosen by the host in the lobby)

| Option | Choices | Default |
| --- | --- | --- |
| Team seats | 6–24 | 6 on the server, 8 in the TV lobby screen |
| Human teams | 1 up to the number of seats; the rest are AI | 4 in the TV lobby screen |
| Dice for movement | 1 or 2 six-sided dice | TV lobby: 2 dice (engine default 1) |
| Number of mysteries | **One mystery** (1 disappearance) or **One per six teams** | One mystery |
| Redistribute cards | On / off | On |

**One per six teams** uses `max(1, floor(teams / 6))` mysteries, capped at 4: six or
seven teams → 1 mystery, eight to eleven → 1, twelve to seventeen → 2, eighteen to
twenty-three → 3, twenty-four → 4. Incomplete groups of six are rounded down, but
there is always at least one mystery.

With several mysteries, each has its own missing person, hiding room and responsible
person, and the same person cannot appear twice in the solution (as missing or
responsible) and the same room cannot be used twice. A single question, room search
or accusation only ever concerns one mystery at a time. Solved mysteries are
publicly announced.

Team names (up to 28 characters) can be edited by the host in the lobby. Teams that
are not human ("AI" seats) have investigator names such as *Inspector Sofia
Marchetti*.

## 3. Beginning the game

- The host presses **Start the investigation** once at least the required seats are
  set; phones that have joined move from the lobby to their team view.
- Each team gets 2 **lives**, a private hand of cards, a **notebook** (its private
  deductions), and a piece placed in the **Entrance Hall**.
- Turn order is seat order: seat 1, seat 2, … then round 1, turn 2, and so on.

## 4. What you can do on your turn

On your turn you may do each of the following **once**:

1. **Ask one witness one question** — before or after rolling.
2. **Make one rescue accusation** — before or after rolling, provided your team is
   still in the investigation.
3. **Roll the dice and move** to search one room. You must move at least one step.

You may take the question and the accusation in either order around the roll. Once
you have moved, your turn ends automatically and play passes to the next active
team. If you do not move, you can never roll again that turn; the turn only ends
when you move (there is no "pass" button — the dice always let you reach at least
one room).

### 4.1 Moving and searching rooms

- Roll the chosen dice (1 or 2 dice). The total is your movement budget for the turn.
- Rooms are joined by corridors and galleries with step costs of 1 or 2:

| From | To | Cost |
| --- | --- | --- |
| Library | Study | 1 |
| Library | Ballroom | 2 |
| Library | Entrance Hall | 2 |
| Ballroom | Conservatory | 2 |
| Ballroom | Entrance Hall | 1 |
| Conservatory | Dining Room | 1 |
| Conservatory | Entrance Hall | 2 |
| Study | Drawing Room | 1 |
| Study | Music Room | 2 |
| Entrance Hall | Dining Room | 2 |
| Entrance Hall | Music Room | 1 |
| Entrance Hall | Kitchen | 1 |
| Dining Room | Games Room | 1 |
| Drawing Room | Music Room | 1 |
| Music Room | Kitchen | 2 |
| Kitchen | Games Room | 1 |

- The phone lists every room you can reach within the dice total, with its step
  cost. Choose one; your piece moves there and the turn ends.
- **What you find is private to your team** and appears in your notebook:
  - If that room is the hiding place of an unsolved mystery, you are told a clue
    confirming someone is hidden there (you still need the missing person and the
    responsible person to make a rescue accusation — or you can question a witness
    about the room to learn who was responsible).
  - Otherwise you learn that nobody is hidden in that room, which rules it out for
    the rest of the game.
- Other teams only see where your piece went, not what you found.

### 4.2 Questioning witnesses

Choose **Ask a witness**, pick one of the three members of staff, then pick one of
five questions. Every answer is truthful and private to your team; it is saved in
your notebook. Each witness can answer every question type, with their own voice.

| Question | Target | Truthful answer |
| --- | --- | --- |
| *When did you last see {person}?* (`last_seen`) | A resident in the cast | If they are missing: the **wing** (West Wing, Heart of the House or East Wing) of their hiding room. If not missing: they are ruled out as missing. If their case is solved: that is stated. |
| *Do you know where {person} might be?* (`where_might_be`) | A resident | If they are missing: the **exact room** where they are hidden. If not missing: they are ruled out as missing. |
| *Was anyone recently in the {room}?* (`recent_room`) | One of the 10 rooms | If that room is a hiding place: the **responsible person** for that mystery. If the room is not a hiding place: it is cleared (nobody is hidden there). |
| *Can you confirm where {person} was that evening?* (`confirm`) | A resident | If they are the missing person: the **wing** of the hiding room. If they are the responsible person: the **wing** of the hiding room. Otherwise they are ruled out as responsible. |
| *Have you seen anything unusual tonight?* (`unusual`) | none | A truthful **voucher** that is new to your team: either a room that is certainly *not* a hiding place, or a resident who is certainly neither missing nor responsible. Vouchers rotate so the same fact is never given to your team twice; when nothing new can be offered the witness says so politely. |

Wing names: West Wing = Library, Study, Drawing Room; East Wing = Conservatory,
Dining Room, Games Room; Heart of the House = Ballroom, Entrance Hall, Music Room,
Kitchen.

Hints refer to the current unsolved mysteries. An answer about a person or room
already cleared by a solved case is simply "already solved" and gives no new
information.

### 4.3 Rescue accusations

Choose **Make a rescue accusation** and name three things:

1. the **missing person**,
2. the **room** where they are hidden,
3. the **responsible person**.

The missing person and the responsible person must be two different residents.

- If the three answers match an unsolved mystery exactly, the case is **solved**:
  the missing resident is found, the truth is announced on the TV, and your team
  gains one rescue. If that was the last open mystery the game ends immediately.
- If any detail is wrong, your team **loses a life**. The solution is never revealed
  by a wrong guess. A team has 2 lives; a wrong accusation with 2 lives left leaves 1,
  and one with 1 life left eliminates the team.

If your notebook can prove a single missing-person/room/responsible triple, the
notebook offers **Accuse this now**, which fills the accusation for you. You can
always choose to enter the three details manually instead (for instance to gamble
on a hunch).

### 4.4 Elimination and card redistribution

When a team loses its last life it is **eliminated immediately**:

- The team's turn ends at once (even if it had not rolled or moved) and play passes
  to the next active team.
- The eliminated team can no longer ask questions, search rooms or make accusations;
  its piece is removed from the board. Its phone still shows its notebook and the
  final results, and reloading the phone does not restore any power.
- **Redistribution on (default):** the eliminated team's evidence cards are given
  to the remaining active teams, greedily to the teams holding the fewest cards, so
  active hands still differ by at most one card. Each receiving team gets a private
  note saying how many cards it gained. The cards themselves stay private to their
  new holders — the TV only announces that the cards were shared.
- **Redistribution off:** the eliminated team's cards leave play with it. Fewer
  cards remain in play, so deduction may rely more on witnesses.

If the last active team is eliminated, the game ends immediately: the mystery
remains unsolved, nobody wins, and the final standings show every team eliminated.
When the final team is eliminated with redistribution on, its cards are first dealt
to the other active teams (none remain), then its hand is cleared — every card in
play is always accounted for.

## 5. Winning

- When every mystery has been solved, the game ends. The **winner is the team (or
  teams) with the most rescues**. Teams tied on the highest rescue count share the
  win. Having lives left does not score points; eliminated teams have 0 rescues and
  can never win.
- If every team is eliminated before all mysteries are solved, **no team wins** and
  the mystery remains unsolved. The final standings still show rescues (0 for all).
- A finished game has no further moves. The TV shows the final standings over the
  finished board whenever the game is reopened, and phones show the final standings
  where each team can review its own cards, notebook and the run of play (and return
  to the standings from there).

## 6. AI investigators

AI seats are played by a pure rule-based investigator on the server. An AI team
only uses its own cards, its own observations and its own question answers (plus
publicly solved cases) — the same information a human team in that seat would
have:

- It asks a question when it does not yet know a certain answer, picking the first
  useful line of enquiry: the responsible person for a room it knows hides
  someone, then uncleared candidate rooms, then missing candidates (preferring
  people it has a wing hint for), then remaining responsible-person candidates,
  and finally a general voucher question. It never repeats a probe it has already
  made.
- If its notes prove an exact triple it makes the rescue accusation straight away,
  and it never accuses otherwise.
- It rolls the dice and moves to a reachable room that is still a possible hiding
  place and not already known to it, preferring rooms it has not cleared or
  identified yet; if none is reachable it takes the first reachable room.
- AI turns run automatically, one step at a time, with a short pause so the TV can
  be followed. AI never sees the solution or another team's cards.

## 7. Running a game in the room (host tips)

- Put the TV on the lobby screen while people join. Each human seat shows a QR code
  and the full join link; read the link out if someone cannot scan.
- Seat changes in the lobby take effect immediately: reducing the number of human
  teams removes the last human seat(s) and disables their links (any phone using
  one is told its seat was changed). Increasing it again issues a fresh link.
  Existing human seats keep their pairings and names. Each QR works once.
- The host can pause and resume human and AI turns. For an offline active team,
  wait for reconnection, issue a new code (revokes the previous session), or
  confirm skipping just that turn. Lives, cards and the human seat are retained.
  An unpaired team can join when its turn comes up.
- Renaming a seat updates that team's phone heading in the lobby.
- The TV remembers the games it has hosted on that browser: after a refresh choose
  **Continue** to reopen the same game exactly where it was. Phones rejoin
  automatically after a refresh or a lost connection.
- **Save & exit** on the TV leaves the game on the server; reopen it with
  **Continue**. **Forget** only removes the entry from this TV's saved list — the
  game stays saved on the server, and saved games are never deleted automatically
  (clear `server/data/games` on the host to remove them). After 30 days without
  a committed game change the server retires the session, including host access.
  Retained files then require operator recovery.
