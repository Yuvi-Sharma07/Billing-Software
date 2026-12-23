// The live demo's "server", running inside the visitor's browser.
//
// Only included in the demo build (npm run build:demo). It runs the app's real
// API code (backend/core) on SQLite compiled to WebAssembly (sql.js), fills it
// with sample data the first time, and keeps the visitor's changes in this
// browser's localStorage. Nothing is sent anywhere.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { AxiosError } from 'axios';
import { createDatabase } from '../../../backend/core/schema.mjs';
import { createApi } from '../../../backend/core/router.mjs';
import { seedDemoData } from '../../../backend/core/demo-data.mjs';

const STORAGE_KEY = 'billing-software-demo-v1';
let started;

function toBase64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

function fromBase64(text) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

async function start() {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const saved = localStorage.getItem(STORAGE_KEY);
  let sqlite;
  try {
    sqlite = saved ? new SQL.Database(fromBase64(saved)) : new SQL.Database();
  } catch {
    sqlite = new SQL.Database(); // saved demo data was unreadable: start over
  }
  const fresh = !saved || sqlite.exec("SELECT name FROM sqlite_master WHERE name = 'Client'").length === 0;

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

  const handle = createApi(createDatabase({
    exec: (sql) => { sqlite.exec(sql); },
    getRaw: (sql, params = []) => rows(sql, params)[0],
    allRaw: (sql, params = []) => rows(sql, params),
    runRaw: (sql, params = []) => {
      sqlite.run(sql, params);
      const changes = sqlite.getRowsModified();
      const lastInsertRowid = sqlite.exec('SELECT last_insert_rowid()')[0].values[0][0];
      return { changes, lastInsertRowid };
    }
  }));

  const save = () => {
    try {
      const bytes = sqlite.export();
      // Older sql.js versions reset settings when exporting: switch foreign
      // keys back on to be safe, so deleting a client removes their records.
      sqlite.exec('PRAGMA foreign_keys = ON;');
      localStorage.setItem(STORAGE_KEY, toBase64(bytes));
    } catch {
      // Storage full or blocked (private window): the demo still works until the page is closed.
    }
  };

  if (fresh) {
    await seedDemoData(async (method, url, body) => {
      const { status, data } = handle(method, `/api${url}`, body);
      if (status !== 200) throw new Error(`Demo data: ${method} ${url}: ${data?.error}`);
      return data;
    });
    save();
  }
  return { handle, save };
}

// An axios adapter: answers the app's API requests from the in-browser API.
export async function demoAdapter(config) {
  started ??= start();
  const { handle, save } = await started;

  const method = (config.method || 'get').toUpperCase();
  const url = `${config.baseURL || ''}${config.url}`;
  const body = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data;
  const { status, data } = handle(method, url, body);
  if (method !== 'GET' && status < 400) save();

  const response = { data, status, statusText: String(status), headers: {}, config, request: {} };
  if (status >= 400) {
    const code = status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST;
    throw new AxiosError(data?.error || `Request failed with status code ${status}`, code, config, null, response);
  }
  return response;
}

// Throws away the visitor's changes and starts again with fresh sample data.
export function resetDemo() {
  localStorage.removeItem(STORAGE_KEY);
  window.location.reload();
}
