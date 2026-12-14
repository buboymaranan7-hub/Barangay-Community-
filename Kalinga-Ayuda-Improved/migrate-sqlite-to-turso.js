#!/usr/bin/env node
require('dotenv').config();
const path = require('node:path');
const fs = require('node:fs');
const { createClient } = require('@libsql/client');

const sourcePath = path.resolve(process.argv[2] || path.join(__dirname, 'data', 'barangay-lost-found.sqlite'));
const targetUrl = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!fs.existsSync(sourcePath)) {
  console.error(`Source SQLite database not found: ${sourcePath}`);
  process.exit(1);
}
if (!targetUrl) {
  console.error('Set TURSO_DATABASE_URL in .env before running the migration.');
  process.exit(1);
}

// Initialize the current application schema on Turso before copying legacy rows.
// This ensures newer columns and constraints exist even when the SQLite source is older.
const appDb = require('./db');
const sourceFileUrl = `file:${sourcePath.replace(/\\/g, '/')}`;
const source = createClient({ url: sourceFileUrl });
const targetConfig = { url: targetUrl };
if (authToken) targetConfig.authToken = authToken;
const target = createClient(targetConfig);

function quoteIdentifier(value) { return `"${String(value).replace(/"/g, '""')}"`; }

async function main() {
  console.log(`Reading source database: ${sourcePath}`);
  const tableResult = await source.execute("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid");
  const tables = tableResult.rows.map(row => ({ name: row.name, sql: row.sql })).filter(row => row.sql);

  // db.js has already created/upgraded the current Kalinga schema on Turso.
  // Copy parent tables before dependent tables. Self-referencing tables are copied in
  // primary-key order so threaded comments retain their parent references.
  const names = new Set(tables.map(t => t.name));
  const dependencies = new Map(tables.map(t => [t.name, new Set()]));
  for (const table of tables) {
    const fk = await source.execute(`PRAGMA foreign_key_list(${quoteIdentifier(table.name)})`);
    for (const row of fk.rows) {
      if (row.table && names.has(row.table) && row.table !== table.name) dependencies.get(table.name).add(row.table);
    }
  }
  const ordered = [], visited = new Set(), visiting = new Set();
  function visit(name) {
    if (visited.has(name) || visiting.has(name)) return;
    visiting.add(name);
    for (const parent of dependencies.get(name) || []) visit(parent);
    visiting.delete(name); visited.add(name); ordered.push(name);
  }
  for (const table of tables) visit(table.name);

  for (const name of ordered) {
    const columnsResult = await source.execute(`PRAGMA table_info(${quoteIdentifier(name)})`);
    const columnInfo = columnsResult.rows;
    const columns = columnInfo.map(row => row.name);
    const primaryKey = columnInfo.filter(row => Number(row.pk) > 0).sort((a, b) => Number(a.pk) - Number(b.pk)).map(row => row.name);
    if (!columns.length) continue;
    const rowsResult = await source.execute(`SELECT * FROM ${quoteIdentifier(name)} ORDER BY rowid`);
    const rows = rowsResult.rows;
    if (!rows.length) {
      console.log(`  ${name}: 0 rows`);
      continue;
    }
    const colSql = columns.map(quoteIdentifier).join(', ');
    const placeholders = columns.map(() => '?').join(', ');
    const conflictTarget = primaryKey.length ? `(${primaryKey.map(quoteIdentifier).join(', ')})` : '';
    const updateColumns = columns.filter(column => !primaryKey.includes(column));
    const conflictAction = primaryKey.length
      ? (updateColumns.length ? `DO UPDATE SET ${updateColumns.map(column => `${quoteIdentifier(column)}=excluded.${quoteIdentifier(column)}`).join(', ')}` : 'DO NOTHING')
      : 'DO NOTHING';
    const sql = `INSERT INTO ${quoteIdentifier(name)} (${colSql}) VALUES (${placeholders}) ON CONFLICT${conflictTarget} ${conflictAction}`;
    const chunkSize = 100;
    for (let offset = 0; offset < rows.length; offset += chunkSize) {
      const statements = rows.slice(offset, offset + chunkSize).map(row => ({
        sql,
        args: columns.map(column => row[column] === undefined ? null : row[column]),
      }));
      await target.batch(statements, 'write');
    }
    console.log(`  ${name}: ${rows.length} rows copied`);
  }

  console.log('Migration completed. Verify the application and keep the original SQLite file as a backup.');
}

main().catch(error => {
  console.error('Migration failed:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  await Promise.allSettled([source.close(), target.close()]);
  try { appDb.close(); } catch {}
});
