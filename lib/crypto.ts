import { scryptSync } from 'node:crypto';
import sodiumImport from 'libsodium-wrappers';

// libsodium-wrappers' release used here (0.8.4, observed via the ESM build
// declared in package.json) ships a partial API surface under tsx + Node —
// `crypto_pwhash` and `crypto_pwhash_*` constants are missing from the
// post-await sodium binding, while `crypto_secretbox_*`, `crypto_generichash`,
// `randombytes_buf`, `from_string`, and `to_string` work fine. We therefore:
//   - Use libsodium for the encryption primitive (XChaCha20-Poly1305 secretbox)
//     and for the API-key fingerprint (8-byte BLAKE2b). Both work.
//   - Use Node's native scrypt for KDF (the params are deliberately shared
//     with `lib/auth.server.ts`'s password hasher, but neither imports this
//     file — duplication is bounded to the SCRYPT_PARAMS constant). scrypt is
//     well-tested under Node 18+'s OpenSSL 3 and we explicitly set `maxmem`
//     to clear the default scrypt cap.
//
// Under Turbopack the default import is occasionally wrapped once as
// `{ default: t }`; the ternary drills once. Plain Node ESM unwraps for us.
const sodium = (sodiumImport as unknown as { default?: typeof sodiumImport })
  .default ?? sodiumImport;

let initialized = false;

/** Wait for libsodium's wasm init + method population to finish. */
async function ensureReady(): Promise<void> {
  if (!initialized) {
    await sodium.ready;
    initialized = true;
  }
}

// ----- KDF (Node-native scrypt; same params as lib/auth.server's password hasher)

// scrypt params sized for an interactive-time KDF that still resists
// offline brute force. OWASP recommends N>=131072, r=8, p=1 with keylen>=32.
const SCRYPT_PARAMS = { N: 131072, r: 8, p: 1, keylen: 32 } as const;
// Node's OpenSSL 3 backend computes a default `maxmem` for scrypt that is
// too small for N=131072, r=8 and rejects with
// "ERR_CRYPTO_INVALID_SCRYPT_PARAMS / error:030000AC ... memory limit
// exceeded". OpenSSL requires maxmem >= 128 * N * r * p bytes — for
// N=131072, r=8, p=1 that's ~134 MiB. Set to 256 MiB for headroom.
const SCRYPT_MAXMEM = 256 * 1024 * 1024;

/**
 * Derive a 32-byte key from a passphrase + 16-byte salt using scrypt.
 * Returns a Uint8Array compatible with the libsodium secretbox APIs
 * so the encryption layer can stay unchanged.
 *
 * KDF migration note: this was Argon2id via libsodium's crypto_pwhash
 * earlier in v1 development, but the bundled libsodium-wrappers release
 * does not expose `crypto_pwhash` under tsx + Node, so we swapped to
 * scrypt. v1 has no migration path for existing `providers.json` files
 * encrypted under the old Argon2id KDF; users upgrading must either
 * re-enter their API keys or delete `data/providers.json` to re-bootstrap.
 */
export async function deriveKey(
  passphrase: string,
  salt: Uint8Array
): Promise<Uint8Array> {
  return scryptSync(
    passphrase,
    Buffer.from(salt),
    SCRYPT_PARAMS.keylen,
    {
      N: SCRYPT_PARAMS.N,
      r: SCRYPT_PARAMS.r,
      p: SCRYPT_PARAMS.p,
      maxmem: SCRYPT_MAXMEM,
    }
  );
}

// ----- libsodium bindings (XChaCha20-Poly1305 + BLAKE2b) ------------------

// Sizes for the encrypted-store primitives. Both are documented values;
// we hardcode them because libsodium-wrappers' corresponding constants
// aren't reliably exposed under tsx + Node (only the methods on the
// post-await binding are guaranteed).
const PWHASH_SALT_BYTES = 16;
const SECRETBOX_NONCE_BYTES = 24;

export async function newSalt(): Promise<Uint8Array> {
  await ensureReady();
  return sodium.randombytes_buf(PWHASH_SALT_BYTES);
}

export async function newNonce(): Promise<Uint8Array> {
  await ensureReady();
  return sodium.randombytes_buf(SECRETBOX_NONCE_BYTES);
}

/** Encrypt a UTF-8 string with XChaCha20-Poly1305 (secretbox). */
export async function encryptString(
  key: Uint8Array,
  plaintext: string
): Promise<{ nonce: Uint8Array; ciphertext: Uint8Array }> {
  await ensureReady();
  const nonce = await newNonce();
  const ciphertext = sodium.crypto_secretbox_easy(
    sodium.from_string(plaintext),
    nonce,
    key
  );
  return { nonce, ciphertext };
}

export async function decryptString(
  key: Uint8Array,
  nonce: Uint8Array,
  ciphertext: Uint8Array
): Promise<string> {
  await ensureReady();
  const plain = sodium.crypto_secretbox_open_easy(
    ciphertext,
    nonce,
    key
  );
  return sodium.to_string(plain);
}

/** Stable, low-collision fingerprint of a secret — used as the masked display value. */
export async function fingerprint(secret: string): Promise<string> {
  await ensureReady();
  const hash = sodium.crypto_generichash(
    8,
    sodium.from_string(secret),
    null
  );
  return Buffer.from(hash).toString('hex');
}

/** Constant-time string comparison (no sodium dependency). */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
