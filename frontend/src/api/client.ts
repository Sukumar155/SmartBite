const BASE_URL = '/api';

export const TOKEN_STORAGE_KEY = 'smartbite_token';
export const REFRESH_TOKEN_STORAGE_KEY = 'smartbite_refresh_token';
const REFRESH_LOCK_NAME = 'smartbite_auth_refresh_lock';

const SKIP_REFRESH_ENDPOINTS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/send-otp',
  '/auth/verify-otp',
]);

export interface ApiRequestOptions extends RequestInit {
  skipAuthRefresh?: boolean;
}

export interface AuthLifecycleHandlers {
  onTokensRefreshed?: (token: string, user?: any) => void;
  onAuthRejected?: () => void;
}

let authHandlers: AuthLifecycleHandlers = {};
let inFlightRefreshPromise: Promise<string> | null = null;

export function registerAuthHandlers(handlers: AuthLifecycleHandlers): void {
  authHandlers = handlers;
}

export function getStoredAccessToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function getStoredRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY);
}

export function setStoredAuthTokens(token: string, refreshToken?: string | null): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  if (refreshToken) {
    localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken);
  } else {
    localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
  }
}

export function clearStoredAuthTokens(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY);
}

export class ApiError extends Error {
  statusCode: number;
  data: any;

  constructor(message: string, statusCode: number, data?: any) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.data = data;
  }
}

function shouldSkipRefresh(endpoint: string, options?: ApiRequestOptions): boolean {
  if (options?.skipAuthRefresh) return true;
  const pathOnly = endpoint.split('?')[0];
  return SKIP_REFRESH_ENDPOINTS.has(pathOnly);
}

async function withCrossTabLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
    return navigator.locks.request(REFRESH_LOCK_NAME, fn);
  }
  return fn();
}

async function parseJsonSafe(response: Response): Promise<any> {
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    return response.json();
  }
  return null;
}

async function refreshSessionToken(
  usedAccessToken: string | null,
  usedRefreshTokenSnapshot: string | null
): Promise<string> {
  if (inFlightRefreshPromise) {
    return inFlightRefreshPromise;
  }

  inFlightRefreshPromise = withCrossTabLock(async () => {
    // Re-read storage inside the lock so another tab's refresh is respected before hitting /auth/refresh
    const latestAccessToken = getStoredAccessToken();
    const latestRefreshToken = getStoredRefreshToken();

    if (
      latestAccessToken &&
      ((usedAccessToken && latestAccessToken !== usedAccessToken) ||
        (usedRefreshTokenSnapshot && latestRefreshToken && latestRefreshToken !== usedRefreshTokenSnapshot))
    ) {
      authHandlers.onTokensRefreshed?.(latestAccessToken);
      return latestAccessToken;
    }

    if (!latestRefreshToken) {
      // If another tab already cleared the session on server rejection, ensure this tab aligns cleanly
      clearStoredAuthTokens();
      authHandlers.onAuthRejected?.();
      throw new ApiError('Session expired. Please log in again.', 401);
    }

    let refreshResponse: Response;
    try {
      refreshResponse = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: latestRefreshToken }),
      });
    } catch {
      // Network error: keep stored login intact so user is not logged out while offline
      throw new ApiError('Network error while renewing session. Please try again.', 0);
    }

    const refreshData = await parseJsonSafe(refreshResponse);

    // Server 5xx error: keep stored login intact
    if (refreshResponse.status >= 500) {
      throw new ApiError(
        refreshData?.message || 'Server error while renewing session. Please try again.',
        refreshResponse.status,
        refreshData
      );
    }

    // Server explicitly rejected the refresh token (400 / 401 / 403): clear login & redirect
    if (!refreshResponse.ok || !refreshData?.token) {
      clearStoredAuthTokens();
      authHandlers.onAuthRejected?.();
      throw new ApiError(
        refreshData?.message || 'Session expired. Please log in again.',
        refreshResponse.status || 401,
        refreshData
      );
    }

    setStoredAuthTokens(refreshData.token, refreshData.refreshToken ?? null);
    authHandlers.onTokensRefreshed?.(refreshData.token, refreshData.user);
    return refreshData.token as string;
  }).finally(() => {
    inFlightRefreshPromise = null;
  });

  return inFlightRefreshPromise;
}

async function request<T>(
  endpoint: string,
  options: ApiRequestOptions = {},
  hasRetried = false
): Promise<T> {
  const { skipAuthRefresh, ...fetchOptions } = options;
  const usedToken = getStoredAccessToken();
  const refreshSnapshot = getStoredRefreshToken();

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(usedToken && { Authorization: `Bearer ${usedToken}` }),
    ...fetchOptions.headers,
  };

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${endpoint}`, {
      ...fetchOptions,
      headers,
    });
  } catch {
    throw new ApiError('Network error. Please check your connection and try again.', 0);
  }

  if (response.status === 401 && !hasRetried && !shouldSkipRefresh(endpoint, options)) {
    if (refreshSnapshot) {
      const nextToken = await refreshSessionToken(usedToken, refreshSnapshot);
      return request<T>(
        endpoint,
        {
          ...options,
          headers: {
            ...fetchOptions.headers,
            Authorization: `Bearer ${nextToken}`,
          },
        },
        true
      );
    }

    // No refresh token available and server rejected access token with 401
    if (usedToken) {
      clearStoredAuthTokens();
      authHandlers.onAuthRejected?.();
    }
  }

  const data = await parseJsonSafe(response);

  if (!response.ok) {
    if (response.status === 401 && hasRetried) {
      clearStoredAuthTokens();
      authHandlers.onAuthRejected?.();
    }
    const errorMsg =
      data?.message || (data?.errors && data.errors[0]?.message) || response.statusText || 'An error occurred';
    throw new ApiError(errorMsg, response.status, data);
  }

  return data as T;
}

export const api = {
  get: <T>(endpoint: string, options?: ApiRequestOptions) =>
    request<T>(endpoint, { ...options, method: 'GET' }),

  post: <T>(endpoint: string, body?: any, options?: ApiRequestOptions) =>
    request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  put: <T>(endpoint: string, body?: any, options?: ApiRequestOptions) =>
    request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  patch: <T>(endpoint: string, body?: any, options?: ApiRequestOptions) =>
    request<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  delete: <T>(endpoint: string, options?: ApiRequestOptions) =>
    request<T>(endpoint, { ...options, method: 'DELETE' }),
};
