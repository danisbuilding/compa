// Payment details at rest: AES-GCM with a key derived from the PAYMENT_DETAILS_KEY Worker secret.
// Stored form: "enc:v1:<iv base64url>:<ciphertext base64url>". Older rows are plain JSON and are
// re-encrypted the next time they're read once the secret is set (see paymentMethods in seller.js).

const PREFIX = 'enc:v1:';
let cached = { secret: null, key: null };

const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0));

async function key(env) {
  const secret = env.PAYMENT_DETAILS_KEY;
  if (!secret) return null;
  if (cached.secret !== secret) {
    const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`tamero-payment-details:${secret}`));
    cached = { secret, key: await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  return cached.key;
}

export const isEncrypted = (stored) => typeof stored === 'string' && stored.startsWith(PREFIX);
export const canEncrypt = (env) => !!env.PAYMENT_DETAILS_KEY;

// Object -> string for the details column. Without the secret it stays plain JSON.
export async function sealDetails(env, obj) {
  const json = JSON.stringify(obj || {});
  const k = await key(env);
  if (!k) return json;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(json)));
  return `${PREFIX}${b64u(iv)}:${b64u(ct)}`;
}

// Details column -> object. Encrypted rows need the secret; without it they read as empty.
export async function openDetails(env, stored) {
  if (!isEncrypted(stored)) {
    try {
      return JSON.parse(stored || '{}') || {};
    } catch {
      return {};
    }
  }
  const k = await key(env);
  if (!k) return {};
  try {
    const [iv, ct] = stored.slice(PREFIX.length).split(':');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, k, unb64u(ct));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch (e) {
    console.error('payment details decrypt failed');
    return {};
  }
}

// What the seller sees after saving: only the last four digits of account and card numbers.
export const SECRET_FIELDS = { spei: ['clabe'], debit_card: ['number'] };
export const MASK = '•••• ';
export const mask = (v) => {
  const digits = String(v || '').replace(/\D/g, '');
  return digits ? `${MASK}${digits.slice(-4)}` : '';
};
export const isMasked = (v) => typeof v === 'string' && v.startsWith('••••');
