import { promises as fs } from 'node:fs';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { env } from './env';

const FILE_VERSION = 1;

interface SecretsFile {
  v: number;
  /** 32-byte hex used as the JWT signing key for admin sessions. */
  appSecret: string;
  /** null on first boot; populated by /api/auth/setup. */
  adminHash: string | null;
  createdAt: string;
  updatedAt: string;
}

let cached: SecretsFile | null = null;

function secretsPath(): string {
  return path.join(env().DATA_DIR, 'secrets.json');
}

async function ensureDataDir() {
  const dir = env().DATA_DIR;
  if (!existsSync(dir)) await fs.mkdir(dir, { recursive: true, mode: 0o700 });
}

function generateAppSecret(): string {
  return randomBytes(32).toString('hex');
}

/** Read (or initialize) the secrets file. Idempotent and safe across hot reloads. */
export async function loadSecrets(): Promise<SecretsFile> {
  if (cached) return cached;
  await ensureDataDir();
  const file = secretsPath();
  if (!existsSync(file)) {
    const envOverride = process.env.APP_SECRET?.trim();
    const newFile: SecretsFile = {
      v: FILE_VERSION,
      appSecret: envOverride && envOverride.length >= 32 ? envOverride : generateAppSecret(),
      adminHash: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await saveSecrets(newFile);
    return newFile;
  }
  const raw = await fs.readFile(file, 'utf8');
  const parsed = JSON.parse(raw) as SecretsFile;
  if (parsed.v !== FILE_VERSION) {
    throw new Error(
      `Unsupported secrets.json version ${parsed.v}; expected ${FILE_VERSION}.`
    );
  }
  cached = parsed;
  return parsed;
}

async function saveSecrets(next: SecretsFile): Promise<void> {
  await ensureDataDir();
  next.updatedAt = new Date().toISOString();
  await fs.writeFile(secretsPath(), JSON.stringify(next, null, 2), {
    encoding: 'utf8',
    mode: 0o600,
  });
  cached = next;
}

/** Synchronous accessor for the JWT signing key. Requires loadSecrets() to have run first. */
export function getAppSecret(): string {
  if (!cached) {
    throw new Error(
      'Secrets not initialized; call await loadSecrets() during boot.'
    );
  }
  return cached.appSecret;
}

export async function getAdminHash(): Promise<string | null> {
  const f = await loadSecrets();
  return f.adminHash;
}

export async function setAdminHash(hash: string): Promise<void> {
  const f = await loadSecrets();
  f.adminHash = hash;
  await saveSecrets(f);
}

export async function resetAppSecret(): Promise<string> {
  const f = await loadSecrets();
  f.appSecret = generateAppSecret();
  await saveSecrets(f);
  return f.appSecret;
}

/** Used by /api/auth/setup to know whether to render the setup form. */
export async function isFirstBoot(): Promise<boolean> {
  const f = await loadSecrets();
  return f.adminHash === null;
}

/** Test helper. */
export function __resetSecretsForTesting() {
  cached = null;
}
