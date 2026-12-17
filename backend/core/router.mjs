// Runs the billing API without a web server: give it a method, an address and
// a body, and it returns { status, data } exactly as the server would send.
// Used by the browser-only live demo and by the tests.
import { errorResponse, registerRoutes } from './routes.mjs';

export function createApi(db) {
  const routes = [];
  const add = (method) => (path, handler) => {
    const keys = [];
    const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_, key) => { keys.push(key); return '([^/]+)'; })}$`);
    routes.push({ method, pattern, keys, handler });
  };
  registerRoutes({ get: add('GET'), post: add('POST'), put: add('PUT'), delete: add('DELETE') }, db);

  return function handle(method, url, body) {
    const address = new URL(url, 'http://app.local');
    for (const route of routes) {
      if (route.method !== method.toUpperCase()) continue;
      const match = address.pathname.match(route.pattern);
      if (!match) continue;

      const req = {
        params: Object.fromEntries(route.keys.map((key, i) => [key, decodeURIComponent(match[i + 1])])),
        query: Object.fromEntries(address.searchParams),
        body: body ?? {}
      };
      let status = 200;
      let data;
      const res = {
        status(code) { status = code; return res; },
        json(value) { data = value; return res; }
      };
      try {
        route.handler(req, res);
        // Copy the result as a network round trip would, so callers can't
        // change data held by the API by editing what they got back.
        return { status, data: JSON.parse(JSON.stringify(data)) };
      } catch (err) {
        const { status: errorStatus, body: errorBody, unexpected } = errorResponse(err);
        if (unexpected) console.error(err);
        return { status: errorStatus, data: errorBody };
      }
    }
    return { status: 404, data: { error: 'Not found.' } };
  };
}
