const { parentPort, workerData } = require('node:worker_threads');
const { createClient } = require('@libsql/client');

const control = new Int32Array(workerData.sharedBuffer, 0, 2);
const payload = new Uint8Array(workerData.sharedBuffer, 8);
const decoder = new TextDecoder();
const encoder = new TextEncoder();
let client;
let activeTransaction = null;

function normalize(value) {
  if (typeof value === 'bigint') return Number(value);
  if (value instanceof Uint8Array) return Buffer.from(value).toString('base64');
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = normalize(item);
    return out;
  }
  return value;
}

function splitSql(script) {
  const statements = [];
  let start = 0, quote = null, lineComment = false, blockComment = false;
  for (let i = 0; i < script.length; i++) {
    const ch = script[i], next = script[i + 1];
    if (lineComment) { if (ch === '\n') lineComment = false; continue; }
    if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i++; } continue; }
    if (quote) {
      if (ch === quote) {
        if (script[i + 1] === quote) i++;
        else quote = null;
      } else if (ch === '\\' && quote !== ']') i++;
      continue;
    }
    if (ch === '-' && next === '-') { lineComment = true; i++; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i++; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === ';') {
      const sql = script.slice(start, i).trim();
      if (sql) statements.push(sql);
      start = i + 1;
    }
  }
  const tail = script.slice(start).trim();
  if (tail) statements.push(tail);
  return statements;
}

function toRow(row) {
  if (!row) return row;
  if (typeof row.toJSON === 'function') return normalize(row.toJSON());
  return normalize(Object.fromEntries(Object.entries(row)));
}

async function execute(sql, args = []) {
  const executor = activeTransaction || client;
  const safeArgs = args.map(value => value === undefined ? null : value);
  const result = await executor.execute({ sql, args: safeArgs });
  return {
    rows: result.rows.map(toRow),
    rowsAffected: Number(result.rowsAffected || 0),
    lastInsertRowid: result.lastInsertRowid == null ? 0 : Number(result.lastInsertRowid),
  };
}

async function handle(message) {
  const { op, sql, args = [] } = message;
  if (op === 'ready') return { ready: true };
  if (op === 'begin') {
    if (activeTransaction) throw new Error('Nested database transactions are not supported.');
    activeTransaction = await client.transaction('write');
    return { ok: true };
  }
  if (op === 'commit') {
    if (!activeTransaction) throw new Error('No active database transaction.');
    const tx = activeTransaction; activeTransaction = null;
    await tx.commit();
    return { ok: true };
  }
  if (op === 'rollback') {
    if (activeTransaction) {
      const tx = activeTransaction; activeTransaction = null;
      await tx.rollback();
    }
    return { ok: true };
  }
  if (op === 'exec') {
    if (!activeTransaction) {
      await client.executeMultiple(sql || '');
    } else {
      const statements = splitSql(sql || '');
      for (const statement of statements) await execute(statement);
    }
    return { ok: true };
  }
  if (op === 'query') return execute(sql, args);
  if (op === 'close') {
    if (activeTransaction) { await activeTransaction.rollback(); activeTransaction = null; }
    await client.close();
    return { ok: true };
  }
  throw new Error(`Unsupported database operation: ${op}`);
}

try {
  const config = { url: workerData.url };
  if (workerData.authToken) config.authToken = workerData.authToken;
  client = createClient(config);
} catch (error) {
  // The first request reports initialization failures through the shared channel.
  client = null;
  workerData.initError = error.message;
}

parentPort.on('message', async (message) => {
  let response;
  try {
    if (!client) throw new Error(workerData.initError || 'Could not initialize the Turso client.');
    response = { ok: true, value: await handle(message) };
  } catch (error) {
    response = { ok: false, error: { message: error.message, code: error.code || null, stack: error.stack || null } };
  }
  let bytes = encoder.encode(JSON.stringify(response));
  if (bytes.length > payload.length) {
    bytes = encoder.encode(JSON.stringify({ ok: false, error: { message: 'Database response exceeded the 32 MB bridge limit.' } }));
  }
  payload.fill(0, 0, Math.min(bytes.length, payload.length));
  payload.set(bytes.subarray(0, payload.length));
  Atomics.store(control, 1, bytes.length);
  Atomics.store(control, 0, 1);
  Atomics.notify(control, 0, 1);
});
