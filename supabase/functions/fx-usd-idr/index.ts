const TTL_MS = 15 * 60 * 1000;
const STALE_MAX_MS = 24 * 60 * 60 * 1000;
const PROVIDER_TIMEOUT_MS = 4000;
const MAX_ATTEMPTS = 3;

type FxResponse = {
  pair: "USD/IDR";
  rate: number | null;
  source: string | null;
  updatedAt: string | null;
  stale: boolean;
  ttlSeconds: number;
  warning?: string;
  error?: string;
};

type CacheState = {
  rate: number;
  source: string;
  updatedAt: string;
  cachedAt: number;
};

let memoryCache: CacheState | null = null;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < MAX_ATTEMPTS) {
        await delay(300 * Math.pow(2, attempt - 1));
      }
    }
  }
  throw new Error(`${label} failed: ${String(lastError)}`);
}

async function fetchCoinGeckoUsdcIdr(): Promise<{ rate: number; source: string }> {
  const res = await fetchWithTimeout(
    "https://api.coingecko.com/api/v3/simple/price?ids=usd-coin&vs_currencies=idr",
    PROVIDER_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`status ${res.status}`);
  const data = await res.json();
  const rate = Number(data?.["usd-coin"]?.idr);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("missing usd-coin.idr");
  return { rate, source: "coingecko-usdc" };
}

function okResponse(payload: FxResponse, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "GET") {
    return okResponse(
      {
        pair: "USD/IDR",
        rate: null,
        source: null,
        updatedAt: null,
        stale: false,
        ttlSeconds: Math.floor(TTL_MS / 1000),
        error: "Method not allowed",
      },
      405,
    );
  }

  const now = Date.now();
  if (memoryCache && now - memoryCache.cachedAt <= TTL_MS) {
    return okResponse({
      pair: "USD/IDR",
      rate: memoryCache.rate,
      source: memoryCache.source,
      updatedAt: memoryCache.updatedAt,
      stale: false,
      ttlSeconds: Math.floor(TTL_MS / 1000),
    });
  }

  try {
    const live = await withRetry("coingecko-usdc", fetchCoinGeckoUsdcIdr);
    const updatedAt = new Date().toISOString();
    memoryCache = {
      rate: live.rate,
      source: live.source,
      updatedAt,
      cachedAt: now,
    };
    return okResponse({
      pair: "USD/IDR",
      rate: live.rate,
      source: live.source,
      updatedAt,
      stale: false,
      ttlSeconds: Math.floor(TTL_MS / 1000),
    });
  } catch (_err) {
    // continue to stale cache branch
  }

  if (memoryCache && now - memoryCache.cachedAt <= STALE_MAX_MS) {
    return okResponse({
      pair: "USD/IDR",
      rate: memoryCache.rate,
      source: "cache-stale",
      updatedAt: memoryCache.updatedAt,
      stale: true,
      ttlSeconds: Math.floor(TTL_MS / 1000),
      warning: "Live FX providers unavailable. Showing last known rate.",
    });
  }

  return okResponse({
    pair: "USD/IDR",
    rate: null,
    source: null,
    updatedAt: null,
    stale: false,
    ttlSeconds: Math.floor(TTL_MS / 1000),
    error: "USD/IDR rate unavailable",
  }, 503);
});
