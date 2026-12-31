// Web push with nothing but built-in cryptography (RFC 8291, 8188 and 8292).
const enc = new TextEncoder()
const b64 = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const derive = async (secret: Uint8Array, salt: Uint8Array, info: Uint8Array, bytes: number) => {
  const key = await crypto.subtle.importKey('raw', secret as BufferSource, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: info as BufferSource }, key, bytes * 8))
}

export type Keys = { public_key: string; private_key: JsonWebKey }
export type Subscription = { endpoint: string; p256dh: string; auth: string }

export async function makeKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
  return {
    public_key: b64(await crypto.subtle.exportKey('raw', pair.publicKey)),
    private_key: await crypto.subtle.exportKey('jwk', pair.privateKey),
  }
}

export async function encrypt(to: Subscription, text: string): Promise<Uint8Array> {
  const theirs = unb64(to.p256dh)
  const mine = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair
  const minePublic = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey))
  const theirKey = await crypto.subtle.importKey('raw', theirs as BufferSource, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey }, mine.privateKey, 256))
  const secret = await derive(shared, unb64(to.auth), join(enc.encode('WebPush: info\0'), theirs, minePublic), 32)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', await derive(secret, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16) as BufferSource, 'AES-GCM', false, ['encrypt'])
  const iv = await derive(secret, salt, enc.encode('Content-Encoding: nonce\0'), 12)
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, join(enc.encode(text), new Uint8Array([2])) as BufferSource))
  return join(salt, new Uint8Array([0, 0, 16, 0, minePublic.length]), minePublic, body)
}

export async function authorization(endpoint: string, keys: Keys, contact: string): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', keys.private_key, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact }
  const unsigned = `${b64(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))}.${b64(enc.encode(JSON.stringify(claims)))}`
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned))
  return `vapid t=${unsigned}.${b64(signature)}, k=${keys.public_key}`
}

export const send = async (to: Subscription, text: string, keys: Keys, contact: string) =>
  fetch(to.endpoint, {
    method: 'POST',
    headers: { authorization: await authorization(to.endpoint, keys, contact), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' },
    body: await encrypt(to, text) as BodyInit,
    signal: AbortSignal.timeout(10000),
  })
