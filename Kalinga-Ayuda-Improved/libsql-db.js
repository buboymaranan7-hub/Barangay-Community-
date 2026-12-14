const path = require('node:path');
const fs = require('node:fs');
const { Worker } = require('node:worker_threads');

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url) {
  throw new Error('TURSO_DATABASE_URL is required. Create a Turso database and configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in .env.');
}

const sharedBuffer = new SharedArrayBuffer(8 + 32 * 1024 * 1024);
const control = new Int32Array(sharedBuffer, 0, 2);
const payload = new Uint8Array(sharedBuffer, 8);
const decoder = new TextDecoder();
const worker = new Worker(path.join(__dirname, 'libsql-worker.js'), {
  workerData: { sharedBuffer, url, authToken },
});
worker.unref();
let closed = false;

function request(message) {
  if (closed && message.op !== 'close') throw new Error('Database connection is closed.');
  Atomics.store(control, 0, 0);
  Atomics.store(control, 1, 0);
  worker.postMessage(message);
  const wait = Atomics.wait(control, 0, 0, 120000);
  if (wait === 'timed-out') throw new Error('Turso database request timed out after 120 seconds.');
  const length = Atomics.load(control, 1);
  const response = JSON.parse(decoder.decode(payload.subarray(0, length)));
  if (!response.ok) {
    const error = new Error(response.error?.message || 'Turso database request failed.');
    error.code = response.error?.code || undefined;
    throw error;
  }
  return response.value;
}

class LibsqlStatement {
  constructor(sql) { this.sql = sql; }
  all(...args) { return request({ op: 'query', sql: this.sql, args }).rows; }
  get(...args) { return request({ op: 'query', sql: this.sql, args }).rows[0]; }
  run(...args) {
    const result = request({ op: 'query', sql: this.sql, args });
    return { changes: result.rowsAffected, lastInsertRowid: result.lastInsertRowid };
  }
}

const db = {
  prepare(sql) { return new LibsqlStatement(sql); },
  exec(sql) { request({ op: 'exec', sql }); },
  // SQLite PRAGMA settings are managed by Turso/libSQL. Read-only PRAGMA queries
  // should use prepare(...).all(); these setters are intentionally no-ops.
  pragma() { return undefined; },
  transaction(callback) {
    if (typeof callback !== 'function') throw new TypeError('transaction() expects a callback.');
    const wrapped = (...args) => {
      request({ op: 'begin' });
      try {
        const result = callback(...args);
        request({ op: 'commit' });
        return result;
      } catch (error) {
        try { request({ op: 'rollback' }); } catch {}
        throw error;
      }
    };
    wrapped.immediate = wrapped;
    wrapped.deferred = wrapped;
    wrapped.exclusive = wrapped;
    return wrapped;
  },
  async backup(destination) {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    const snapshot = { format: 'kalinga-libsql-snapshot-v1', createdAt: new Date().toISOString(), tables: {} };
    for (const { name } of tables) snapshot.tables[name] = db.prepare(`SELECT * FROM \"${String(name).replace(/\"/g, '\"\"')}\"`).all();
    await fs.promises.writeFile(destination, JSON.stringify(snapshot, null, 2), { mode: 0o600 });
  },
  close() { request({ op: 'close' }); closed = true; worker.terminate(); },
};

request({ op: 'ready' });
module.exports = db;
