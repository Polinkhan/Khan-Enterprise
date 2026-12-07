// If the owner forgets their password or PIN: npm run reset-login -- --phone 01712345678
// Sets password and PIN back to 00000 and signs that person out everywhere; they choose new ones at next sign-in.
import { parseArgs } from 'node:util';
import { randomBytes } from 'node:crypto';
import { normalizeBdPhone } from '../../mobile/src/domain/phone.ts';
import { openDatabase, q } from './db.ts';
import { DEFAULT_SECRET, sha256 } from './auth.ts';

const { values } = parseArgs({ options: { phone: { type: 'string' } } });
const phone = normalizeBdPhone(values.phone ?? '');
if (!phone) {
  console.error('Usage: npm run reset-login -- --phone 01XXXXXXXXX');
  process.exit(1);
}
const file = process.env.DB_FILE ?? 'khan-shop-server.db';
const db = q(openDatabase(file));
const u = db.get<{ id: string; name: string }>('SELECT id, name FROM app_user WHERE phone = ?', phone);
if (!u) {
  console.error(`No account with mobile number ${phone}`);
  process.exit(1);
}
const salt = randomBytes(16).toString('hex');
db.run('DELETE FROM user_secret WHERE user_id = ?', u.id);
db.run('UPDATE app_user SET pin_salt = ?, pin_hash = ?, updated_at = ? WHERE id = ?', salt, sha256(salt + DEFAULT_SECRET), Date.now(), u.id);
db.run('DELETE FROM session WHERE user_id = ?', u.id);
db.run('DELETE FROM login_attempt WHERE user_id = ?', u.id);
console.log(`${u.name} can now sign in with password 00000 and will be asked to choose a new password and PIN.`);
