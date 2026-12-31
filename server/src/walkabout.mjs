import { randomBytes } from 'node:crypto';
import { destinations } from '../../walkabout/world.mjs';

const token = () => randomBytes(24).toString('base64url');
const SESSION_MS = 15 * 60 * 1000;

export class WalkaboutService {
  constructor(now = () => Date.now()) { this.now = now; this.games = new Map(); this.pairs = new Map(); }
  get(id) {
    const game = this.games.get(id);
    if (!game || this.now() - game.updated > SESSION_MS) {
      if (game) { this.games.delete(id); this.pairs.delete(game.pairToken); }
      throw Object.assign(new Error('This Walkabout session expired. Start a new one on the game screen.'), { name: 'GameError', code: 'INVALID_TOKEN' });
    }
    game.updated = this.now(); return game;
  }
  create() {
    const game = { gameId: token(), hostToken: token(), pairToken: token(), placeId: null, progress: 0, paused: false, arrived: false, phoneConnected: false, updated: this.now() };
    this.games.set(game.gameId, game); this.pairs.set(game.pairToken, game.gameId); return game;
  }
  host(id, hostToken) { const game = this.get(id); if (game.hostToken !== hostToken) throw Object.assign(new Error('Host link is invalid.'), { name: 'GameError', code: 'INVALID_TOKEN' }); return game; }
  pair(pairToken) { const id = this.pairs.get(pairToken); if (!id) throw Object.assign(new Error('Phone link is invalid.'), { name: 'GameError', code: 'INVALID_TOKEN' }); return this.get(id); }
  choose(game, placeId) {
    if (!destinations.some(place => place.id === placeId)) throw Object.assign(new Error('Choose a place shown on the map.'), { name: 'GameError', code: 'BAD_PLACE' });
    game.placeId = placeId; game.progress = 0; game.paused = false; game.arrived = false; return this.view(game);
  }
  steps(game, count) {
    if (!Number.isInteger(count) || count < 1 || count > 10) throw Object.assign(new Error('Invalid step count.'), { name: 'GameError', code: 'BAD_STEPS' });
    const place = destinations.find(item => item.id === game.placeId);
    if (place && !game.paused && !game.arrived) {
      game.progress = Math.min(place.steps, game.progress + count);
      game.arrived = game.progress === place.steps;
    }
    return this.view(game);
  }
  pause(game, paused) { if (typeof paused !== 'boolean') throw Object.assign(new Error('Invalid pause setting.'), { name: 'GameError', code: 'BAD_PAUSE' }); game.paused = paused; return this.view(game); }
  view(game) { return { gameId: game.gameId, placeId: game.placeId, progress: game.progress, paused: game.paused, arrived: game.arrived, phoneConnected: game.phoneConnected }; }
}
