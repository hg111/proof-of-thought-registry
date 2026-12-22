import path from "path";

/* ---------- Safe optional helpers (non-Stripe) ---------- */

function opt(name: string, fallback: string): string {
  const v = process.env[name];
  return v && v.length ? v : fallback;
}

function optInt(name: string, fallback: number) {
  const v = process.env[name];
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

/* ---------- REQUIRED helper ---------- */

function req(name: string): string {
  const v = process.env[name];
  if (!v || !v.length) {
    throw new Error(`Missing env var: ${name}`);
  }
  return v;
}

/* ---------- Safe config (may be imported anywhere) ---------- */

export const config = {
  appBaseUrl: opt("APP_BASE_URL", "http://localhost:3333"),
  dataDir: opt("DATA_DIR", path.join(process.cwd(), "data")),
  maxTextChars: optInt("MAX_TEXT_CHARS", 50000),
  pricingTiersEnabled: (() => {
    // START FIX: Direct access required for Next.js to inline the value on client
    // We check both for backward compatibility (server-side might use non-public var)
    // Default to true if undefined to ensure active in Production
    const val = process.env.NEXT_PUBLIC_PRICING_TIERS_ENABLED ?? process.env.PRICING_TIERS_ENABLED;
    return val === undefined ? true : val === 'true';
    // END FIX
  })(),
  freeTrialEnabled: (() => {
    const val = process.env.NEXT_PUBLIC_FREE_TRIAL_ENABLED ?? process.env.FREE_TRIAL_ENABLED;
    return val === undefined ? true : val !== "false";
  })(),
  freeTrialDailyLimit: optInt("FREE_TRIAL_DAILY_LIMIT", 5),
  freeEngravedLimit: optInt("FREE_ENGRAVED_LIMIT", 100),
  freeMaxArtifactBytes: optInt("FREE_MAX_ARTIFACT_BYTES", 2 * 1024 * 1024),
  paidMaxArtifactBytes: optInt("PAID_MAX_ARTIFACT_BYTES", 15 * 1024 * 1024),
  teamMaxArtifactBytes: optInt("TEAM_MAX_ARTIFACT_BYTES", 100 * 1024 * 1024),
  freeMaxArtifactsPerChain: optInt("FREE_MAX_ARTIFACTS_PER_CHAIN", 5),
  paidMaxArtifactsPerChain: optInt("PAID_MAX_ARTIFACTS_PER_CHAIN", 25),
  maxArtifactBytes: optInt("FREE_MAX_ARTIFACT_BYTES", 2 * 1024 * 1024),
  diskSoftLimitPct: optInt("DISK_SOFT_LIMIT_PCT", 75),
  diskHardLimitPct: optInt("DISK_HARD_LIMIT_PCT", 90),
};

/* ---------- Stripe authority config (FAIL FAST - LAZY) ---------- */

export const stripeConfig = {
  get secretKey() { return req("STRIPE_SECRET_KEY"); },
  get webhookSecret() { return req("STRIPE_WEBHOOK_SECRET"); },
  get priceGenesis() { return req("STRIPE_PRICE_GENESIS"); },
  get priceMinted() { return req("STRIPE_PRICE_MINTED"); },
  get priceEngraved() { return req("STRIPE_PRICE_ENGRAVED"); },
};