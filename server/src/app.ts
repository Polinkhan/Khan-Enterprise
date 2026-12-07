import express, { type NextFunction, type Request, type Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { NeedsApproval } from '../../mobile/src/db/sales.ts';
import { HttpError } from './auth.ts';
import { apiRoutes } from './routes/api.ts';
import { authRoutes } from './routes/auth.ts';

/**
 * One SQLite connection, one request at a time. The shop's posting logic awaits between statements,
 * so running requests concurrently could interleave two transactions on the same connection.
 * A single shop's traffic is small, so a queue costs nothing noticeable.
 */
function serialize() {
  let tail: Promise<void> = Promise.resolve();
  return (_req: Request, res: Response, next: NextFunction) => {
    const prev = tail;
    let release!: () => void;
    tail = new Promise<void>((r) => { release = r; });
    let released = false;
    const done = () => { if (!released) { released = true; release(); } };
    res.on('finish', done);
    res.on('close', done);
    prev.then(() => next());
  };
}

/** Errors from shared code are written "বাংলা / English"; the API answers in English and keeps the Bangla. */
function splitMessage(msg: string): { error: string; error_bn?: string } {
  const i = msg.indexOf(' / ');
  return i < 0 ? { error: msg } : { error: msg.slice(i + 3), error_bn: msg.slice(0, i) };
}

export function createApp(raw: DatabaseSync) {
  const app = express();
  app.disable('x-powered-by');
  // Behind nginx on the same machine: take the client address from X-Forwarded-For (sign-in rate limits use it).
  app.set('trust proxy', 'loopback');
  app.use(express.json({ limit: '10mb' }));
  app.use(serialize());

  app.get('/health', (_req, res) => { res.json({ ok: true }); });
  app.use('/api/auth', authRoutes(raw));

  app.use('/api', apiRoutes(raw));

  app.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json(splitMessage(err.message));
    if (err instanceof NeedsApproval) return res.status(403).json({ ...splitMessage(err.message), code: 'needs_approval' });
    if (err instanceof SyntaxError) return res.status(400).json({ error: 'Invalid JSON' });
    const msg = err instanceof Error ? err.message : String(err);
    // Validation errors from the shared rules are bilingual; anything else is unexpected.
    if (msg.includes(' / ')) return res.status(400).json(splitMessage(msg));
    if (/UNIQUE constraint|FOREIGN KEY constraint|CHECK constraint/.test(msg)) return res.status(400).json({ error: msg });
    console.error(err);
    return res.status(500).json({ error: 'Something went wrong on the server' });
  });
  return app;
}
