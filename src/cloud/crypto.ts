export interface EncryptedEnvelope {
  v: 1;
  s: string; // base64 salt (16 bytes)
  i: string; // base64 iv (12 bytes)
  d: string; // base64 ciphertext
}

const APP_PEPPER = 'st-local-vault-2026-v1';
const PBKDF2_ITERATIONS = 120_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(
  secret: string,
  salt: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function buildSecret(userSub: string, passphrase?: string): string {
  const cleanPass = (passphrase ?? '').trim();
  return `${APP_PEPPER}::${userSub}::${cleanPass}`;
}

export async function encryptPayload(
  payload: unknown,
  userSub: string,
  passphrase?: string
): Promise<string> {
  const saltBuffer = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuffer);
  crypto.getRandomValues(salt);

  const ivBuffer = new ArrayBuffer(12);
  const iv = new Uint8Array(ivBuffer);
  crypto.getRandomValues(iv);

  const key = await deriveAesKey(buildSecret(userSub, passphrase), salt);
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  const envelope: EncryptedEnvelope = {
    v: 1,
    s: bytesToBase64(salt),
    i: bytesToBase64(iv),
    d: bytesToBase64(new Uint8Array(cipherBuffer)),
  };
  return JSON.stringify(envelope);
}

export async function decryptPayload<T>(
  rawEnvelope: string,
  userSub: string,
  passphrase?: string
): Promise<T> {
  const parsed = JSON.parse(rawEnvelope) as EncryptedEnvelope;
  if (!parsed || parsed.v !== 1 || !parsed.s || !parsed.i || !parsed.d) {
    throw new Error('Formato de archivo cifrado inválido');
  }

  const salt = base64ToBytes(parsed.s);
  const iv = base64ToBytes(parsed.i);
  const data = base64ToBytes(parsed.d);

  const key = await deriveAesKey(buildSecret(userSub, passphrase), salt);
  const plainBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  const text = new TextDecoder().decode(plainBuffer);
  return JSON.parse(text) as T;
}
