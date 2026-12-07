import { createApp } from './app.ts';
import { openDatabase } from './db.ts';
import { getTenant } from './auth.ts';

const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? '0.0.0.0';
const DB_FILE = process.env.DB_FILE ?? 'khan-shop-server.db';

const raw = openDatabase(DB_FILE);
const app = createApp(raw);

app.listen(PORT, HOST, () => {
  console.log(`Khan Enterprise server on http://${HOST}:${PORT}  (database: ${DB_FILE})`);
  if (!getTenant(raw)) console.log('No shop yet. Create it with: npm run create-shop -- --owner "Name" --phone 01XXXXXXXXX');
});
