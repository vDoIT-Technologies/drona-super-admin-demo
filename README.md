# Drona Super Admin demo

The full Drona Super Admin panel, running without a backend. Any email and password signs in.

```bash
npm install
npm run dev      # http://localhost:5174
npm run build
```

Vercel builds and publishes every push to `main`.

## How it works

- The pages are the same files as `super-admin-frontend`.
- `src/api.js` sends every request to `src/demo` instead of a server. The route files in `src/demo/server/routes` are the backend's own, running in the browser on SQLite (sql.js).
- `src/demo/sample.sqlite` holds **made-up** dealers, suppliers, sales, prices and rates. Never replace it with the real database: everything in this app can be downloaded by visitors.
- The Inventory pages use the Warehouse App's sample data in `src/services/warehouse.js`. It is separate from the database above, so the main Dashboard and Orders do not reflect changes made there.
- The Dealer pages follow the Dealer App prototype. Their orders and reward requests go into the database above, so they appear under Sales. The open dealer, language and carts are kept by `src/services/dealer.js`.
- Changes are kept in each visitor's browser. **Reset demo data** in the account menu starts again.

## Connecting the real backend

Build with `VITE_API=live` and serve the API at `/api` (or set `VITE_API_BASE`). The four Production pages also need `VITE_PRODUCTION_API=live` and the endpoints listed in `src/services/production.js`.
