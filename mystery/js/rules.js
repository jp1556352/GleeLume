// Player-facing rulebook for Clue & Seek.
// One source of truth for the full rules screen, the quick-rules modal on the
// TV and the short "how to play" sheet on the phone controller.

import { RULES, WITNESSES, QUESTIONS, ROOMS } from '../../shared/content.mjs';

export const RULE_SECTIONS = [
  {
    id: 'story',
    icon: 'home',
    title: 'The story',
    html: `
      <p>Someone has vanished at <strong>Wrenfield Hall</strong> — and someone in the house is responsible. Each mystery is a hidden triple:</p>
      <ul class="rule-triple">
        <li><strong>Who is missing?</strong> One of the residents or guests.</li>
        <li><strong>Where are they hidden?</strong> One of the ten rooms of the hall.</li>
        <li><strong>Who is responsible?</strong> Another member of the household, never the missing person.</li>
      </ul>
      <p>All teams investigate the same house at the same time. You share one big screen showing the board, while each team keeps its own evidence cards and notes on its phone.</p>`,
  },
  {
    id: 'setup',
    icon: 'users',
    title: 'Setting up',
    html: `
      <ul>
        <li><strong>Teams:</strong> from ${RULES.MIN_TEAMS} to ${RULES.MAX_TEAMS}. The host chooses how many seats are for people; every other seat is filled by an <strong>AI investigator</strong> so at least six teams always take part.</li>
        <li><strong>Joining:</strong> in the lobby the big screen shows a private QR code for every human team. Each team scans its own code on a phone. Each invite works once. Late teams can scan when their turn arrives.</li>
        <li><strong>Dice:</strong> the host chooses one or two six-sided dice for movement.</li>
        <li><strong>Number of mysteries:</strong> either one mystery, or one mystery per six teams. Incomplete groups of six round <em>down</em>, with a minimum of one: 6–11 teams play one case, 12–17 play two, 18–23 play three and 24 play four.</li>
        <li><strong>Evidence cards:</strong> every possible Missing person and Responsible person has two cards, and every room has one. The three cards belonging to each hidden case are removed, and the rest are dealt as evenly as possible — no team ever has more than one card more than another.<br>A card in your hand proves that person or room is <strong>not</strong> part of the solution.</li>
        <li><strong>Card sharing:</strong> the host chooses whether an eliminated team's evidence cards are passed to the remaining teams.</li>
      </ul>`,
  },
  {
    id: 'turn',
    icon: 'clock',
    title: 'On your turn',
    html: `
      <p>Teams take turns in seat order, starting with Team 1. On your turn you may do each of these <strong>once</strong>:</p>
      <ol>
        <li><strong>Ask one staff witness a question</strong> — before or after rolling the dice.</li>
        <li><strong>Attempt one rescue</strong> — before or after rolling the dice.</li>
        <li><strong>Roll the dice and move</strong> to a room you can reach. You must move at least one room; you cannot stay put. After you move, your turn ends and play passes to the next active team.</li>
      </ol>
      <p>If you are not sure, you can ask your question and try a rescue <em>before</em> rolling, or roll first and still ask and accuse before you choose a room.</p>`,
  },
  {
    id: 'witnesses',
    icon: 'search',
    title: 'Questioning the staff',
    html: `
      <p>Three members of staff saw what happened at Wrenfield Hall. They always answer truthfully, though they only know what they noticed.</p>
      <div class="rule-witnesses">
        ${WITNESSES.map((w) => `<div class="rule-witness"><strong>${w.name}</strong><span>${w.role}</span><p>${w.intro}</p></div>`).join('')}
      </div>
      <p>You may ask any witness any of these ${QUESTIONS.length} questions:</p>
      <ul>
        ${QUESTIONS.map((q) => `<li><strong>${q.short}:</strong> ${q.label.replace('{character}', 'a person').replace('{room}', 'a room')}</li>`).join('')}
      </ul>
      <p>Their answers point you toward the right wing of the house, the exact room where a missing person is hidden, the culprit linked to a room, or they clear an innocent person. Sometimes a witness simply has nothing new to add. A question about a case that has already been solved gets no new information.</p>`,
  },
  {
    id: 'rooms',
    icon: 'map',
    title: 'Searching rooms and moving',
    html: `
      <p>The hall has ${ROOMS.length} rooms joined by corridors. Moving to an adjoining room usually costs one step; some longer routes cost two. With a roll of 6 or more you will usually have several rooms to choose from.</p>
      <p>When you move into a room, your phone tells you <strong>privately</strong> whether anything is hidden there:</p>
      <ul>
        <li><strong>Signs of someone hidden</strong> — this room is the hiding place for one of the unsolved cases. It does not tell you who is hidden there.</li>
        <li><strong>All calm</strong> — nobody is hidden in this room. You can rule the room out.</li>
      </ul>
      <p>The big screen shows where every active team is standing, but only your own phone shows what you found.</p>`,
  },
  {
    id: 'rescue',
    icon: 'check',
    title: 'Rescue accusations and lives',
    html: `
      <p>When your deductions prove who is missing, where they are hidden and who is responsible, make a <strong>rescue accusation</strong> on your turn.</p>
      <ul>
        <li><strong>Correct:</strong> the case is solved and announced on the big screen, your team scores a rescue, and you may carry on with the rest of your turn (you can still roll and move).</li>
        <li><strong>Wrong:</strong> your team loses one of its ${RULES.START_LIVES} lives. Nothing about the solution is revealed. You may still finish your turn.</li>
      </ul>
      <p>You can attempt a rescue once per turn. Every team starts with ${RULES.START_LIVES} lives.</p>`,
  },
  {
    id: 'elimination',
    icon: 'heart',
    title: 'Elimination and evidence cards',
    html: `
      <p>A team that loses its last life is <strong>eliminated</strong>. Eliminated teams leave the board and take no more turns.</p>
      <ul>
        <li><strong>With card sharing on:</strong> the eliminated team's evidence cards are dealt at random to the active teams with the fewest cards. The sizes of the active teams' hands never differ by more than one, and each receiving team gets a private note. If the final active team is eliminated, its cards leave play.</li>
        <li><strong>With card sharing off:</strong> the eliminated team's cards are withdrawn from play and never revealed.</li>
      </ul>`,
  },
  {
    id: 'winning',
    icon: 'trophy',
    title: 'Winning the game',
    html: `
      <p>The game ends as soon as every missing resident has been rescued. The team (or teams) with the <strong>most rescues</strong> wins — if teams are level on rescues, they share the win.</p>
      <p>If every team is eliminated before all cases are solved, the game ends with the mystery unsolved and no winning team.</p>`,
  },
  {
    id: 'ai',
    icon: 'spark',
    title: 'AI investigators',
    html: `
      <p>AI teams use the same rules as everyone else. They only reason from their own cards, their own searches and the answers they were given, and they never guess an accusation — they only accuse when their notes prove the answer. Their turns have a short, calm pause so everyone can follow along.</p>`,
  },
  {
    id: 'help',
    icon: 'hand',
    title: 'Accessibility and getting help',
    html: `
      <p>Settings on the big screen and on each controller let you enlarge the text, switch on high contrast and turn off decorative motion. Everything works with a keyboard, focus stays inside dialogs, and status changes are announced to screen readers. No information is shown by colour alone.</p>
      <p>Progress is saved automatically after every move. If the big screen reloads, choose <strong>Continue saved game</strong>; if a phone drops out, refresh the controller in the same browser. The host can pause and resume play, replace the active offline phone or skip its turn without costing a life.</p>`,
  },
];

export function rulesHTML({ compact = false } = {}) {
  const secs = compact ? RULE_SECTIONS.slice(0, 6) : RULE_SECTIONS;
  return `<div class="rules-doc${compact ? ' rules-doc-compact' : ''}">
    ${secs.map((s) => `<section class="rule-section" aria-labelledby="rule-${s.id}">
      <h3 id="rule-${s.id}">${s.title}</h3>
      ${s.html}
    </section>`).join('')}
  </div>`;
}

export const QUICK_TIPS = [
  'Check "My cards" to see who is ruled out.',
  'Question one witness per turn — you can ask before or after rolling.',
  'Roll the dice, then tap a reachable room. Your phone tells you privately if anything is hidden there.',
  'Open "Notebook" to see who is still possible and when an answer is proven.',
  'Only accuse when your notebook says you can prove it: a wrong rescue costs a life.',
];
