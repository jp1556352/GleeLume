import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FileStore } from '../src/store.mjs';

test('Windows sharing conflict retries just the rename, preserving the last durable file', {
  skip: process.platform !== 'win32'
}, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glee-lock-'));
  const store = new FileStore(dir);
  const record = { game: { id: 'test001' }, rev: 1 };
  await store.save(record);
  const file = store.fileFor(record.game.id);
  let attempts = 0;
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    assert.equal(to, file);
    assert.equal(JSON.parse(fs.readFileSync(to)).rev, 1);
    if (++attempts < 3) throw Object.assign(new Error('temporary lock'), { code: 'EPERM' });
    rename(from, to);
  });
  record.rev = 2;
  await store.save(record);
  assert.equal(attempts, 3);
  assert.equal(JSON.parse(fs.readFileSync(file)).rev, 2);
  attempts = 0;
  fs.renameSync.mock.mockImplementation(() => {
    attempts++;
    throw Object.assign(new Error('persistent failure'), { code: 'EPERM' });
  });
  await assert.rejects(store.save({ ...record, rev: 3 }), { code: 'EPERM' });
  assert.equal(attempts, 6);
  assert.equal(JSON.parse(fs.readFileSync(file)).rev, 2);
  attempts = 0;
  fs.renameSync.mock.mockImplementation(() => {
    attempts++;
    throw Object.assign(new Error('other failure'), { code: 'ENOSPC' });
  });
  await assert.rejects(store.save({ ...record, rev: 3 }), { code: 'ENOSPC' });
  assert.equal(attempts, 1);
});
