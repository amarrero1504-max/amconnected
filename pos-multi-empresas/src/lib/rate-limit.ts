import "server-only";

type Bucket = { fails: number; blockedUntil: number; windowStart: number };

const buckets = new Map<string, Bucket>();
const MAX_FAILS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 5 * 60 * 1000;

function prune(now: number) {
  if (buckets.size < 500) return;
  for (const [key, bucket] of buckets) {
    if (bucket.blockedUntil < now && now - bucket.windowStart > WINDOW_MS) {
      buckets.delete(key);
    }
  }
}

export function assertLoginAllowed(key: string): void {
  const now = Date.now();
  prune(now);
  const bucket = buckets.get(key);
  if (bucket && bucket.blockedUntil > now) {
    const mins = Math.ceil((bucket.blockedUntil - now) / 60000);
    throw new Error(`Demasiados intentos. Espera ${mins} min.`);
  }
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || now - bucket.windowStart > WINDOW_MS) {
    bucket = { fails: 0, blockedUntil: 0, windowStart: now };
  }
  if (bucket.blockedUntil > now) {
    buckets.set(key, bucket);
    return;
  }
  bucket.fails += 1;
  if (bucket.fails >= MAX_FAILS) {
    bucket.blockedUntil = now + BLOCK_MS;
    bucket.fails = 0;
    bucket.windowStart = now;
  }
  buckets.set(key, bucket);
}

export function clearLoginFailures(key: string): void {
  buckets.delete(key);
}
