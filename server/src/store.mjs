// Simple, durable JSON file store. One file per game, written atomically
// (temp file + rename) so a crash mid-write can never corrupt a saved game.

import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export class FileStore {
  constructor(dataDir) {
    this.dir = path.join(dataDir, 'games');
    fs.mkdirSync(this.dir, { recursive: true });
  }

  fileFor(gameId) {
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(gameId)) throw new Error('Invalid game id');
    return path.join(this.dir, `${gameId}.json`);
  }

  async save(record) {
    const file = this.fileFor(record.game.id);
    const tmp = `${file}.${process.pid}.tmp`;
    const payload = JSON.stringify(serialise(record));
    fs.writeFileSync(tmp, payload, { encoding: 'utf8', mode: 0o600, flush: true });
    // On Windows a transient sharing lock can prevent replacing the last
    // save. Retry only this atomic operation. The service awaits it before
    // publishing a change and still rolls back on persistent failure.
    for (let attempt = 0; ; attempt++) {
      try {
        fs.renameSync(tmp, file);
        return;
      } catch (error) {
        if (process.platform !== 'win32' || error.code !== 'EPERM' || attempt >= 5) throw error;
        await delay(10 * 2 ** attempt);
      }
    }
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
        validateRecord(rec, f.slice(0, -5));
        out.push(rec);
      } catch (err) {
        // Do not let one corrupt file stop the server; keep it for inspection.
        console.error(`[store] Skipping unreadable save ${f}`);
      }
    }
    return out;
  }
}


function serialise(record) {
  return {
      version: 1,
      game: record.game,
      hostToken: record.hostToken,
      teamTokens: record.teamTokens,
      baseUrl: record.baseUrl,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      rev: record.rev,
      actionLog: record.actionLog || null,
  };
}

function validateRecord(rec, expectedId) {
  const g = rec?.game;
  if (rec?.version !== 1 || !g || g.id !== expectedId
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
  return rec;
}

// Server-only Supabase REST adapter. A dedicated high-entropy credential is
// checked by RLS; no service-role key or save payload is sent to browsers.
export class SupabaseStore {
  constructor({ url, key, token, fetchImpl = globalThis.fetch }) {
    const base = new URL(url);
    if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/' || base.search || base.hash)
      throw new Error('SUPABASE_URL must be an HTTPS origin');
    if (!key || !/^[a-f0-9]{64}$/.test(token || '')) throw new Error('Incomplete durable storage configuration');
    this.endpoint = new URL('/rest/v1/glee_game_saves', base);
    this.key = key;
    this.token = token;
    this.fetch = fetchImpl;
    this.healthy = true;
  }
  async request(url, init = {}) {
    const r = await this.fetch(url, {
      ...init,
      headers: { apikey: this.key, 'x-gleelume-storage-token': this.token, ...init.headers },
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error('Durable save storage request failed: HTTP ' + r.status);
    return r;
  }
  async loadAll() {
    const records = [];
    let probe = false;
    const page = 100;
    for (let offset = 0; ; offset += page) {
      const url = new URL(this.endpoint);
      url.searchParams.set('select', 'game_id,payload');
      url.searchParams.set('order', 'game_id.asc');
      url.searchParams.set('limit', String(page));
      url.searchParams.set('offset', String(offset));
      const rows = await (await this.request(url)).json();
      if (!Array.isArray(rows)) throw new Error('Unexpected durable save response');
      for (const row of rows) {
        if (row.game_id === '_storage_probe') { probe = row.payload?.storage_ready === true; continue; }
        try { records.push(validateRecord(row.payload, row.game_id)); }
        catch { console.error('[store] Skipping invalid durable game save'); }
      }
      if (rows.length < page) break;
    }
    if (!probe) throw new Error('Durable save storage access not verified');
    return records;
  }
  async save(record) {
    // Fail closed after an ambiguous write; a restart reloads the authoritative
    // database state rather than accepting conflicting moves.
    if (!this.healthy) throw new Error('Durable storage unavailable');
    try {
      const payload = serialise(record);
      validateRecord(payload, record.game.id);
      const url = new URL(this.endpoint);
      url.searchParams.set('on_conflict', 'game_id');
      await this.request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({game_id: record.game.id, payload, updated_at: new Date(record.updatedAt).toISOString()}),
      });
    } catch (err) { this.healthy = false; throw err; }
  }
}
