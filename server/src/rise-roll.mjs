import { randomBytes, randomInt } from 'node:crypto';

const THEMES = new Set(['meadow', 'coast', 'garden', 'sunrise']);
const SIZES = new Set([25, 50, 75, 100]);

function makeBoard(size, random = randomInt) {
  const count = Math.max(3, Math.floor((size - 1) / 12));
  // Keep the penultimate square clear so an exact-roll game always has a safe
  // final step from size-1 to the finish.
  const used = new Set([1, size - 1, size]);
  const ladders = [];
  const snakes = [];
  const pick = () => random(2, size - 1);
  let attempts = 0;
  while (ladders.length < count && attempts++ < 5000) {
    const from = pick(), to = Math.min(size - 1, from + random(4, Math.max(5, Math.floor(size / 3))));
    if (to > from && !used.has(from) && !used.has(to)) { used.add(from); used.add(to); ladders.push({ from, to }); }
  }
  attempts = 0;
  while (snakes.length < count && attempts++ < 5000) {
    const from = pick(), to = Math.max(2, from - random(4, Math.max(5, Math.floor(size / 3))));
    if (to < from && !used.has(from) && !used.has(to)) { used.add(from); used.add(to); snakes.push({ from, to }); }
  }
  if (ladders.length < count || snakes.length < count) throw new Error('Could not make a playable board');
  return { ladders, snakes };
}

export class RiseRollService {
  constructor({ now = Date.now, random = randomInt } = {}) { this.now = now; this.random = random; this.games = new Map(); this.pairs = new Map(); }
  create(config = {}) {
    const teams = Math.max(2, Math.min(8, Number(config.teams) || 2));
    const size = SIZES.has(Number(config.size)) ? Number(config.size) : 50;
    const theme = THEMES.has(config.theme) ? config.theme : 'meadow';
    const gameId = randomBytes(12).toString('base64url');
    const pairToken = randomBytes(24).toString('base64url');
    const hostToken = randomBytes(32).toString('base64url');
    const game = { gameId, hostToken, config: { teams, size, theme, bonusChallenges: false, powerUps: false, winnerMode: config.winnerMode === 'all' ? 'all' : 'first', exactRoll: Boolean(config.exactRoll) }, board: makeBoard(size, this.random), teams: Array.from({ length: teams }, (_, i) => ({ id: i, name: `Team ${i + 1}`, position: 1, finished: false, place: null })), turn: 0, started: false, ended: false, lastRoll: null, message: 'Review the settings, then start the game.', pairToken, controllerId: null, connected: false, expiresAt: this.now() + 15 * 60_000 };
    this.games.set(gameId, game); this.pairs.set(pairToken, gameId); return this.publicView(game);
  }
  publicView(g) { const { pairToken, hostToken, controllerId, ...view } = g; return structuredClone(view); }
  get(id) { const g = this.games.get(id); if (!g || this.now() > g.expiresAt) throw Object.assign(new Error('Game session expired.'), { name: 'GameError', code: 'EXPIRED' }); return g; }
  resume(id, token) { const g=this.get(id);if(typeof token!=='string'||token!==g.hostToken)throw Object.assign(new Error('This host session is not valid.'),{name:'GameError',code:'NOT_HOST'});return this.publicView(g); }
  pair(token, controllerId) {
    const id = this.pairs.get(token), g = id && this.get(id);
    if (!g || g.ended) throw Object.assign(new Error('Pairing code expired. Ask the host to show a new code.'), { name: 'GameError', code: 'PAIR_EXPIRED' });
    if (g.controllerId && g.controllerId !== controllerId) throw Object.assign(new Error('This game is paired to its shared phone already.'), { name: 'GameError', code: 'PHONE_ALREADY_PAIRED' });
    g.controllerId = controllerId; g.connected = true; g.expiresAt = this.now() + 15 * 60_000; return this.publicView(g);
  }
  disconnect(id, controllerId) { const g = this.games.get(id); if (g?.controllerId === controllerId) g.connected = false; }
  start(id) { const g = this.get(id); g.started = true; g.message = `${g.teams[g.turn].name} is first.`; return this.publicView(g); }
  roll(id, teamId, controllerId = null) {
    const g = this.get(id);
    if (!g.started || g.ended) throw Object.assign(new Error('The game is not accepting rolls.'), { name: 'GameError', code: 'NOT_PLAYING' });
    if (controllerId && g.controllerId !== controllerId) throw Object.assign(new Error('This phone is not paired to this game.'), { name: 'GameError', code: 'NOT_PAIRED' });
    if (g.lastAcceptedRollAt && this.now() - g.lastAcceptedRollAt < 1200) throw Object.assign(new Error('Roll received already. Wait for the current move to finish.'), { name: 'GameError', code: 'DUPLICATE_ROLL' });
    g.lastAcceptedRollAt = this.now();
    if (g.teams[g.turn].id !== teamId) throw Object.assign(new Error('It is another team’s turn.'), { name: 'GameError', code: 'OUT_OF_TURN' });
    const die = this.random(1, 7), team = g.teams[g.turn], next = team.position + die;
    if (!g.config.exactRoll || next <= g.config.size) team.position = Math.min(next, g.config.size);
    let event = null;
    if (team.position < g.config.size) {
      const ladder = g.board.ladders.find(j => j.from === team.position);
      const snake = g.board.snakes.find(j => j.from === team.position);
      if (ladder) { team.position = ladder.to; event = 'ladder'; }
      else if (snake) { team.position = snake.to; event = 'snake'; }
    }
    if (team.position === g.config.size) { team.finished = true; team.place = g.teams.filter(t => t.finished).length; }
    g.lastRoll = { team: team.name, value: die, event };
    g.message = `${team.name} rolled ${die}${next > g.config.size && g.config.exactRoll ? ' and needs an exact roll to finish' : ''}${event === 'ladder' ? ' and climbed a ladder' : event === 'snake' ? ' and slid down a snake' : ''}.`;
    if (team.finished && g.config.winnerMode === 'first') { g.ended = true; g.message = `${team.name} wins the game!`; }
    else if (g.teams.every(t => t.finished)) { g.ended = true; g.message = 'Every team has finished. The finishing order is shown below.'; }
    else { do { g.turn = (g.turn + 1) % g.teams.length; } while (g.teams[g.turn].finished); }
    return this.publicView(g);
  }
}
