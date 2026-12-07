// Usage: npm run create-shop -- --owner "Abu Khan" --phone 01712345678 [--shop-en "Khan Enterprise"]
//        [--shop-bn "খান এন্টারপ্রাইজ"] [--address "Mirpur, Dhaka"] [--lang en|bn]
import { parseArgs } from 'node:util';
import { openDatabase } from './db.ts';
import { createShop } from './shop.ts';

const { values } = parseArgs({
  options: {
    owner: { type: 'string' }, phone: { type: 'string' }, 'shop-en': { type: 'string' }, 'shop-bn': { type: 'string' },
    address: { type: 'string' }, lang: { type: 'string' },
  },
});
if (!values.owner || !values.phone) {
  console.error('Usage: npm run create-shop -- --owner "Name" --phone 01XXXXXXXXX [--shop-en ...] [--shop-bn ...] [--address ...]');
  process.exit(1);
}
const file = process.env.DB_FILE ?? 'khan-shop-server.db';
try {
  await createShop(openDatabase(file), {
    ownerName: values.owner, ownerPhone: values.phone, shopNameEn: values['shop-en'], shopNameBn: values['shop-bn'],
    address: values.address, lang: values.lang === 'bn' ? 'bn' : 'en',
  });
  console.log(`Shop created in ${file}. The owner signs in with ${values.phone} and password 00000, then sets a new password and PIN.`);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
