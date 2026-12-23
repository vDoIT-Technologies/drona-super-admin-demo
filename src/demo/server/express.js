// The small part of Express the routes use, so the backend's route files run in the browser unchanged.
export function Router() {
  const routes = [];
  const add = (method) => (path, ...handlers) => {
    const keys = [];
    const pattern = new RegExp(`^${path.replace(/\/$/, '').replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}/?$`);
    routes.push({ method, pattern, keys, handlers });
  };
  return { routes, get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH') };
}

// Finds the route and runs its handlers. Resolves to { status, body }, or undefined when nothing matches.
export function dispatch(router, req) {
  for (const route of router.routes) {
    const match = route.method === req.method && route.pattern.exec(req.path);
    if (!match) continue;
    const out = { status: 200, body: null };
    const res = {
      status(code) { out.status = code; return res; },
      type() { return res; },
      attachment() { return res; },
      json(body) { out.body = body; return res; },
      send(body) { out.body = body; return res; },
    };
    const full = { ...req, params: Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(match[i + 1])])) };
    for (const handler of route.handlers) {
      let passed = false;
      handler(full, res, () => { passed = true; });
      if (!passed) break;
    }
    return out;
  }
  return undefined;
}
