// Simple, durable JSON file store. One file per game, written atomically
// (temp file + rename) so a crash mid-write can never corrupt a saved game.

import fs from 'node:fs';
import path from 'node:path';

export class FileStore {
  constructor(dataDir) {
    this.dir = path.join(dataDir, 'games');
    fs.mkdirSync(this.dir, { recursive: true });
  }

  fileFor(gameId) {
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(gameId)) throw new Error('Invalid game id');
    return path.join(this.dir, `${gameId}.json`);
  }

  save(record) {
    const file = this.fileFor(record.game.id);
    const tmp = `${file}.${process.pid}.tmp`;
    const payload = JSON.stringify({
      version: 1,
      game: record.game,
      hostToken: record.hostToken,
      teamTokens: record.teamTokens,
      baseUrl: record.baseUrl,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      rev: record.rev,
      actionLog: record.actionLog || null,
    });
    fs.writeFileSync(tmp, payload, { encoding: 'utf8', mode: 0o600, flush: true });
    fs.renameSync(tmp, file);
  }

  loadAll() {
    const out = [];
    let files = [];
    try {
      files = fs.readdirSync(this.dir).filter((f) => f.endsWith('.json'));
    } catch {
      return out;
    }
    for (const f of files) {
      try {
        const raw = fs.readFileSync(path.join(this.dir, f), 'utf8');
        const rec = JSON.parse(raw);
        const g = rec?.game;
        if (rec?.version !== 1 || !g || this.fileFor(g.id) !== path.join(this.dir, f)
          || !Number.isFinite(rec.updatedAt) || typeof rec.hostToken !== 'string' || rec.hostToken.length !== 32
          || ![g.castIds, g.solution, g.announcements].every(Array.isArray)
          || !Array.isArray(g.teams) || g.teams.length !== g.config?.teamCount
          || !['lobby', 'playing', 'finished'].includes(g.status)
          || (g.status === 'playing' && !g.teams[g.turn?.activeTeamIndex])
          || !g.teams.every((t, i) => t?.index === i
            && [t.cards, t.notebook, t.observations, t.accusationLog, t.notifications].every(Array.isArray)
            && (t.isAI || typeof rec.teamTokens?.[t.id] === 'string'))
          || (rec.actionLog != null && (!Array.isArray(rec.actionLog) || !rec.actionLog.every(e => typeof e?.key === 'string'))))
          throw new Error('Invalid save structure');
        rec.rev = rec.rev || 0;
        out.push(rec);
      } catch (err) {
        // Do not let one corrupt file stop the server; keep it for inspection.
        console.error(`[store] Skipping unreadable save ${f}`);
      }
    }
    return out;
  }
}
