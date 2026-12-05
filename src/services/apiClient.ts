const BACKEND_URL = 'https://supplier-portal-backend-phi.vercel.app';

const resolveApiBaseUrl = (): string => {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (typeof envUrl === 'string' && envUrl.startsWith('http')) {
    return envUrl.replace(/\/+$/, '').replace(/\/api(\/v1)?$/, '');
  }
  return BACKEND_URL;
};

export const API_CONFIG = {
  USE_LIVE_API: true,
  BASE_URL: resolveApiBaseUrl()
};

export const JWT_STORAGE_KEY = 'procura_jwt_token';

export class ApiClientError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiRequestOptions extends RequestInit {
  lang?: 'en' | 'ar' | string;
}

const detectActiveLang = (explicitLang?: string): string => {
  if (explicitLang) {
    return explicitLang.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  }
  if (typeof document !== 'undefined') {
    const htmlLang = document.documentElement.lang;
    if (htmlLang) {
      return htmlLang.toLowerCase().startsWith('ar') ? 'ar' : 'en';
    }
    if (document.documentElement.dir === 'rtl') {
      return 'ar';
    }
  }
  return 'en';
};

export async function apiRequest<T>(endpoint: string, options: ApiRequestOptions = {}): Promise<T> {
  const { lang, headers: customHeaders, ...fetchOptions } = options;
  const token = localStorage.getItem(JWT_STORAGE_KEY);
  const isFormData = fetchOptions.body instanceof FormData;
  const resolvedLang = detectActiveLang(lang);

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    'Accept-Language': resolvedLang,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((customHeaders as Record<string, string>) || {})
  };

  const response = await fetch(`${API_CONFIG.BASE_URL}${endpoint}`, {
    ...fetchOptions,
    headers
  });

  if (response.status === 401) {
    localStorage.removeItem(JWT_STORAGE_KEY);
  }

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as {
      message?: string;
      error?: string;
      detail?: string;
      code?: string;
    };
    throw new ApiClientError(
      errPayload.detail || errPayload.message || errPayload.error || `API Error (${response.status})`,
      response.status,
      errPayload.code
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}
