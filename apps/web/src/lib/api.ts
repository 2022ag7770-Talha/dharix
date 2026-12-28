import { createPublicConfig } from '@dharx/config';
import type { AxiosInstance, AxiosError } from 'axios';
import axios from 'axios';
import { emitAccessDeniedAlert } from './permissions';

const API_URL = createPublicConfig({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
}).apiUrl;

export function formatApiErrorMessage(err: unknown, fallback = 'Request failed.'): string {
  const e = err as { response?: { data?: { message?: string | string[] } }; message?: string };
  const raw = e?.response?.data?.message;
  if (Array.isArray(raw)) {
    const joined = raw.filter(Boolean).join(', ');
    if (joined) return joined;
  }
  if (typeof raw === 'string' && raw.trim()) return raw;
  if (typeof e?.message === 'string' && e.message.trim()) return e.message;
  return fallback;
}

export const api: AxiosInstance = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = window.localStorage.getItem('dharix-access-token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const activeStoreId = window.localStorage.getItem('dharix-active-store-id');
    if (activeStoreId) {
      config.headers['x-store-id'] = activeStoreId;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    // Normalize NestJS ValidationPipe array error messages globally so UI never concatenates them without spaces
    const respData = error.response?.data as { message?: string | string[]; code?: string } | undefined;
    if (respData && Array.isArray(respData.message)) {
      respData.message = respData.message.filter(Boolean).join(', ');
    }
    if (error.response?.status === 401) {
      if (typeof window !== 'undefined') {
        const data = error.response.data as { code?: string; message?: string } | undefined;
        const isSessionReplaced = data?.code === 'SESSION_REPLACED';
        const isIpMismatch = data?.code === 'IP_MISMATCH';
        // Clear ONLY auth tokens & stale user cache — NEVER touch IndexedDB / Dexie offline POS queue
        window.localStorage.removeItem('dharix-access-token');
        window.localStorage.removeItem('dharix-refresh-token');
        window.localStorage.removeItem('dharix-user');
        window.localStorage.removeItem('dharix-active-store-id');
        void fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
        const target = isIpMismatch
          ? '/login?reason=ip_mismatch'
          : isSessionReplaced
            ? '/login?reason=session_replaced'
            : '/login';
        const needsReasonNav =
          (isIpMismatch && !window.location.search.includes('ip_mismatch')) ||
          (isSessionReplaced && !window.location.search.includes('session_replaced'));
        if (window.location.pathname !== '/login' || needsReasonNav) {
          window.location.href = target;
        }
      }
    } else if (error.response?.status === 402) {
      if (
        typeof window !== 'undefined' &&
        window.location.pathname !== '/subscription' &&
        window.location.pathname !== '/settings/subscription'
      ) {
        window.location.href = '/subscription';
      }
    } else if (error.response?.status === 403) {
      const data = error.response.data as { code?: string; message?: string } | undefined;
      emitAccessDeniedAlert(
        data?.message ||
          'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      );
    }
    return Promise.reject(error);
  },
);
