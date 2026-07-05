#!/usr/bin/env node
/**
 * Pre-hash the admin password. Output goes into data/secrets.json
 * under the `adminHash` field, so the plaintext doesn't have to
 * live anywhere on disk.
 *
 *   node scripts/admin-set-password.mjs
 *
 * Prompts for a password (or reads ADMIN_PASSWORD env), prints a line
 * in the format `scrypt$N$r$p$<saltb64>$<hashb64>`, and tells you to
 * paste it into data/secrets.json (chmod 600). Use this when:
 *
 *   - bootstrapping a fresh install without going through /setup
 *   - restoring admin from a backup where only the hash was kept
 *   - rotating to a known password on automation-driven deploys
 *
 * APP_SECRET and the admin hash live in DATA_DIR/secrets.json — they
 * are NOT env vars in v1. Pre-hashing keeps a plaintext password
 * from ever touching secrets.json on disk.
 */
import { createInterface } from 'node:readline';
import { randomBytes, scryptSync } from 'node:crypto';

function rl() {
  const i = createInterface({ input: process.stdin, output: process.stderr });
  return {
    ask: (q) => new Promise((res) => i.question(q, res)),
    close: () => i.close(),
  };
}

async function readPass() {
  const env = process.env.ADMIN_PASSWORD;
  if (env) return env;
  const r = rl();
  process.stderr.write('Enter new admin password: ');
  const a = await r.ask('');
  process.stderr.write('Confirm:                       ');
  const b = await r.ask('');
  r.close();
  if (a !== b) {
    console.error('Passwords do not match.');
    process.exit(2);
  }
  return a;
}

const password = await readPass();
const salt = randomBytes(16);
const N = 16384;
const r = 8;
const p = 1;
const keylen = 64;
const derived = scryptSync(password, salt, keylen, { N, r, p });
const hash = `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${derived.toString('base64')}`;

console.log('\nScrypt hash (store as ADMIN_PASSWORD_HASH in your .env or secret store):');
console.log(hash);
console.log('\nThen stop exporting ADMIN_PASSWORD. v1 still uses plaintext so keep it until v2 ships.');
