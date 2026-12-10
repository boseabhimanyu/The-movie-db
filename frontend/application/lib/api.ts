import axios, {
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from "axios";

const BACKEND_API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ?? "";

const getBaseURL = () => {
  // Server-side (SSR / Server Components): call Render directly
  if (typeof window === "undefined") {
    return BACKEND_API_URL || "/api/v1";
  }

  // Client-side default: first-party proxy path for cookie-authenticated endpoints
  return "/api/v1";
};

// Exact public GET prefixes from router.go (no authMiddleware or optionalAuthMiddleware)
const PUBLIC_GET_PREFIXES = [
  "/movies",
  "/shows",
  "/people",
  "/settings",
  "/countries",
  "/menus",
  "/pages/homepage",
];

function isPublicReadRequest(config: InternalAxiosRequestConfig): boolean {
  const method = (config.method || "get").toLowerCase();
  if (method !== "get") return false;

  const url = config.url || "";
  const path = url.split("?")[0];
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  return PUBLIC_GET_PREFIXES.some(
    (prefix) =>
      normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`),
  );
}

export const api = axios.create({
  baseURL: getBaseURL(),
  withCredentials: true,
});

// Route unauthenticated browser GETs directly to Render (zero frontend Worker invocations & zero CORS preflights)
api.interceptors.request.use((config) => {
  if (
    typeof window !== "undefined" &&
    BACKEND_API_URL &&
    isPublicReadRequest(config)
  ) {
    config.baseURL = BACKEND_API_URL;
    config.withCredentials = false;
  }
  return config;
});

// --- In-Flight Deduplication & Short-TTL Cache for GETs ---
type CacheEntry = {
  expiresAt: number;
  data: unknown;
};

const inFlightGets = new Map<string, Promise<unknown>>();
const responseCache = new Map<string, CacheEntry>();

function buildCacheKey(url: string, config?: AxiosRequestConfig): string {
  const params = config?.params ? JSON.stringify(config.params) : "";
  return `${url}::${params}`;
}

/**
 * Deduplicates simultaneous identical GET requests and caches the result for `ttlMs`.
 */
export async function cachedGet<T = unknown>(
  url: string,
  config?: AxiosRequestConfig,
  ttlMs = 30_000,
): Promise<T> {
  const key = buildCacheKey(url, config);
  const now = Date.now();

  const cached = responseCache.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  const existingPromise = inFlightGets.get(key);
  if (existingPromise) {
    return existingPromise as Promise<T>;
  }

  const requestPromise = api
    .get<T>(url, config)
    .then((res) => {
      responseCache.set(key, {
        data: res.data,
        expiresAt: Date.now() + ttlMs,
      });
      return res.data;
    })
    .finally(() => {
      inFlightGets.delete(key);
    });

  inFlightGets.set(key, requestPromise);
  return requestPromise;
}

/** Call on login, logout, or profile update so cached session/user state refreshes immediately */
export function clearApiCache(prefix?: string) {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}

export default api;