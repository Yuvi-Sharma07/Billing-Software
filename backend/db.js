// The local SQLite database on this PC, using the SQLite engine built into
// Node.js (node:sqlite, Node 22.13 or newer). No database server or native
// add-on is needed, so the app runs from a plain folder on any PC.
// Tables and helpers: core/schema.mjs.
const fs = require('node:fs');
const path = require('node:path');
const { createDatabase } = require('./core/schema.mjs');

let DatabaseSync;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  console.error(`This app needs Node.js 22.13 or newer (you have ${process.version}).`);
  process.exit(1);
}

function openDatabase(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new DatabaseSync(file);
  sqlite.exec('PRAGMA busy_timeout = 5000;');

  const db = createDatabase({
    exec: (sql) => sqlite.exec(sql),
    getRaw: (sql, params = []) => sqlite.prepare(sql).get(...params),
    allRaw: (sql, params = []) => sqlite.prepare(sql).all(...params),
    runRaw: (sql, params = []) => sqlite.prepare(sql).run(...params)
  });

  return {
    ...db,
    file,
    // Writes a consistent copy of the whole database to another file.
    backupTo(target) {
      sqlite.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    },
    close: () => sqlite.close()
  };
}

module.exports = { openDatabase };
