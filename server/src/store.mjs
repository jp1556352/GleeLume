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
    fs.writeFileSync(tmp, payload, 'utf8');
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
        if (rec && rec.game && rec.game.id && typeof rec.hostToken === 'string') {
          rec.rev = rec.rev || 0;
          out.push(rec);
        }
      } catch (err) {
        // Do not let one corrupt file stop the server; keep it for inspection.
        console.error(`[store] Skipping unreadable save ${f}: ${err.message}`);
      }
    }
    return out;
  }
}
