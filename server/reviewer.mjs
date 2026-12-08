const cookieName = 'whats_good_reviewer';
const encoder = new TextEncoder();
const algorithm = { name: 'HMAC', hash: 'SHA-256' };
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const cookiePattern = new RegExp(`(?:^|;\\s*)${cookieName}=(${uuid})\\.([0-9a-f]{64})(?:;|$)`);

export function canIdentifyReviewers(env) {
  return typeof env.RATING_COOKIE_SECRET === 'string' && env.RATING_COOKIE_SECRET.length >= 32;
}

async function reviewerKey(env, usage) {
  return crypto.subtle.importKey('raw', encoder.encode(env.RATING_COOKIE_SECRET), algorithm, false, [usage]);
}

export async function reviewerId(request, env) {
  const match = request.headers.get('cookie')?.match(cookiePattern);
  if (!match || !canIdentifyReviewers(env)) return null;
  const [, id, signature] = match;
  const bytes = Uint8Array.from(signature.match(/../g), pair => Number.parseInt(pair, 16));
  const verified = await crypto.subtle.verify('HMAC', await reviewerKey(env, 'verify'), bytes, encoder.encode(id));
  return verified ? id : null;
}

export async function reviewerCookie(env, secure) {
  const id = crypto.randomUUID();
  const signed = await crypto.subtle.sign('HMAC', await reviewerKey(env, 'sign'), encoder.encode(id));
  const signature = Array.from(new Uint8Array(signed), byte => byte.toString(16).padStart(2, '0')).join('');
  return `${cookieName}=${id}.${signature}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}
