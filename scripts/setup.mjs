// Creates .env with strong random secrets. Leaves an existing .env alone.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const at = (p) => new URL(`../${p}`, import.meta.url);
if (existsSync(at('.env'))) {
  console.log('.env already exists, nothing changed.');
} else {
  const secret = () => randomBytes(32).toString('hex');
  const env = readFileSync(at('.env.example'), 'utf8')
    .replace(/^JWT_ACCESS_SECRET=$/m, `JWT_ACCESS_SECRET=${secret()}`)
    .replace(/^FILE_SIGNING_SECRET=$/m, `FILE_SIGNING_SECRET=${secret()}`);
  writeFileSync(at('.env'), env, { mode: 0o600 });
  console.log('Created .env with new random secrets.');
}
