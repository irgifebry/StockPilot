import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import type { ApiResponse } from '@stockpilot/api-contracts';

export class ApiClientError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
  }
}

const baseURL = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || '/api/v1';

export const http = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 30_000,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

async function refreshToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = http
      .post<{ data?: { tokens: { accessToken: string } }; tokens?: { accessToken: string } }>('/auth/refresh', {})
      .then((response) => {
        const token = response.data?.data?.tokens?.accessToken ?? null;
        setAccessToken(token);
        return token;
      })
      .catch(() => {
        setAccessToken(null);
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

http.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    if (error.response?.status === 401 && original && !original._retried && !original.url?.includes('/auth/')) {
      original._retried = true;
      const token = await refreshToken();
      if (token) {
        original.headers.Authorization = `Bearer ${token}`;
        return http.request(original);
      }
    }
    const payload = error.response?.data as ApiResponse<unknown> | undefined;
    if (payload && payload.success === false) {
      return Promise.reject(
        new ApiClientError(payload.error.message, payload.error.code, error.response?.status ?? 0, payload.error.details),
      );
    }
    return Promise.reject(new ApiClientError(error.message, 'NETWORK_ERROR', error.response?.status ?? 0));
  },
);

function unwrap<T>(response: AxiosResponse<ApiResponse<T>>): T {
  const payload = response.data;
  if (!payload || payload.success !== true) {
    throw new ApiClientError('Respons API tidak valid', 'INVALID_RESPONSE', response.status);
  }
  return payload.data;
}

export const api = {
  async get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
    return unwrap(await http.get<ApiResponse<T>>(url, { params }));
  },
  async post<T>(url: string, body?: unknown): Promise<T> {
    return unwrap(await http.post<ApiResponse<T>>(url, body));
  },
  async patch<T>(url: string, body?: unknown): Promise<T> {
    return unwrap(await http.patch<ApiResponse<T>>(url, body));
  },
  async put<T>(url: string, body?: unknown): Promise<T> {
    return unwrap(await http.put<ApiResponse<T>>(url, body));
  },
  async delete<T>(url: string): Promise<T> {
    return unwrap(await http.delete<ApiResponse<T>>(url));
  },
  async upload<T>(url: string, formData: FormData): Promise<T> {
    return unwrap(await http.post<ApiResponse<T>>(url, formData, { headers: { 'Content-Type': 'multipart/form-data' } }));
  },
  async download(url: string, params?: Record<string, unknown>): Promise<Blob> {
    const response = await http.get<Blob>(url, { params, responseType: 'blob' });
    return response.data;
  },
};
