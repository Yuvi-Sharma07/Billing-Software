// The local SQLite database on this PC. Tables and helpers: core/schema.mjs.
//
// Two SQLite engines, same billing.db file format:
//   - Node's built-in node:sqlite (Node 22.13 or newer), used whenever it is
//     available: on Windows 10/11 and in development.
//   - sql.js (SQLite compiled to JavaScript) for older Node versions. The
//     portable app runs Node 12 on Windows 7 and 8, which have no newer
//     Node.js. The database is held in memory and written back to the file
//     after every change.
// Set BILLING_DB_DRIVER=sqljs to force sql.js (used by the tests).
const fs = require('fs');
const path = require('path');
const { createDatabase } = require('./core/schema.mjs');

function loadNodeSqlite() {
  if (process.env.BILLING_DB_DRIVER === 'sqljs') return null;
  try {
    const name = 'node:sqlite'; // built at run time so bundlers leave it alone
    return require(name).DatabaseSync;
  } catch {
    return null;
  }
}

async function openDatabase(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const DatabaseSync = loadNodeSqlite();
  return DatabaseSync ? openWithNodeSqlite(DatabaseSync, file) : openWithSqlJs(file);
}

function openWithNodeSqlite(DatabaseSync, file) {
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
    engine: 'node:sqlite',
    file,
    save() {}, // every change is already on disk
    // Writes a consistent copy of the whole database to another file.
    backupTo(target) {
      sqlite.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    },
    close: () => sqlite.close()
  };
}

// Runs fn with console warnings muted.
function quietly(fn) {
  const { warn } = console;
  console.warn = () => {};
  try {
    return fn();
  } finally {
    console.warn = warn;
  }
}

async function openWithSqlJs(file) {
  // sql.js's plain-JavaScript build. Its WebAssembly build needs features
  // Node 12 doesn't have. Starting it prints a notice that this build is
  // deprecated, which would only confuse the person using the app.
  const initSqlJs = require('sql.js/dist/sql-asm.js');
  const SQL = await quietly(() => initSqlJs());
  const sqlite = fs.existsSync(file) ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();

  const rows = (sql, params) => {
    const statement = sqlite.prepare(sql);
    try {
      statement.bind(params);
      const out = [];
      while (statement.step()) out.push(statement.getAsObject());
      return out;
    } finally {
      statement.free();
    }
  };

  const db = createDatabase({
    exec: (sql) => { sqlite.exec(sql); },
    getRaw: (sql, params = []) => rows(sql, params)[0],
    allRaw: (sql, params = []) => rows(sql, params),
    runRaw: (sql, params = []) => {
      sqlite.run(sql, params);
      return {
        changes: sqlite.getRowsModified(),
        lastInsertRowid: sqlite.exec('SELECT last_insert_rowid()')[0].values[0][0]
      };
    }
  });

  // Older sql.js versions reset the database's settings when exporting, so
  // foreign keys (needed for deleting a client's records with it) are
  // switched on again to be safe.
  const snapshot = () => {
    const bytes = sqlite.export();
    sqlite.exec('PRAGMA foreign_keys = ON;');
    return bytes;
  };

  // Writes the database to a new file first, then swaps it in, so a power cut
  // mid-write can't leave a half-written billing.db.
  const writeFile = (target, bytes) => {
    const temp = `${target}.saving`;
    fs.writeFileSync(temp, bytes);
    try {
      fs.renameSync(temp, target);
    } catch {
      fs.writeFileSync(target, bytes); // e.g. the file is briefly locked by antivirus
      fs.unlinkSync(temp);
    }
  };

  const save = () => writeFile(file, snapshot());
  save(); // creates the file, and saves any upgrade made on opening

  return {
    ...db,
    engine: 'sql.js',
    file,
    save,
    backupTo: (target) => writeFile(target, snapshot()),
    close: () => sqlite.close()
  };
}

module.exports = { openDatabase };
