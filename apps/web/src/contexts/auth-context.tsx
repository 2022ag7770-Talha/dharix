'use client';

import { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { applyStoreTheme, resetStoreTheme, type StoreReceiptConfigData } from '@/lib/store-theme';

export interface StoreInfo {
  id: string;
  name: string;
  displayName?: string | null;
  tagline?: string | null;
  logoUrl?: string | null;
  primaryColor?: string;
  accentColor?: string;
  themePreset?: string;
  showPoweredByDharix?: boolean;
  city: string;
  address?: string | null;
  phone?: string | null;
  registerNumber: string;
  receiptConfig?: StoreReceiptConfigData | null;
}

export interface CompanyInfo {
  id: string;
  name: string;
  planTier: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';
  planName?: string;
  isCustom?: boolean;
  customPlanName?: string | null;
  customPricePkr?: number | null;
  customExpiresAt?: string | null;
  featureFlags?: {
    multiBranch: boolean;
    fbrPos: boolean;
    advancedReports: boolean;
    managerPin: boolean;
    serialTracking: boolean;
    expressRegister: boolean;
  };
  subscriptionStatus: 'TRIALING' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED';
  trialEndsAt: string;
  maxStores: number | null;
  maxUsersPerStore: number | null;
  isTrialExpired: boolean;
}

export interface User {
  id: string;
  email: string;
  phoneNumber?: string | null;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
  twoFactorChannel?: string;
  sessionId?: string | null;
  name: string;
  isSuperAdmin?: boolean;
  isDharixManager?: boolean;
  platformRole?: 'SUPER_ADMIN' | 'DHARIX_MANAGER' | null;
  storeStaffCode?: string | null;
  activeBusinessId: string | null;
  activeBusinessName: string | null;
  activeStoreId?: string | null;
  activeStore?: StoreInfo | null;
  company?: CompanyInfo | null;
  storeRole?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';
  stores?: StoreInfo[];
  role: { name: string; permissions: Record<string, boolean> } | null;
  memberships: Array<{
    businessId: string;
    businessName: string;
    role: { name: string; permissions: Record<string, boolean> };
  }>;
}

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isTrialing: boolean;
  isTrialExpired: boolean;
  login: (accessToken: string, refreshToken: string, user: User) => void;
  logout: () => void;
  switchBusiness: (businessId: string) => Promise<void>;
  switchStore: (storeId: string) => Promise<boolean>;
  refetch: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STORAGE_KEYS = {
  accessToken: 'dharix-access-token',
  refreshToken: 'dharix-refresh-token',
  user: 'dharix-user',
  activeStoreId: 'dharix-active-store-id',
};

function syncActiveStoreStorage(userData: User | null) {
  if (typeof window === 'undefined') return;
  const storeId = userData?.activeStoreId || userData?.activeStore?.id || userData?.stores?.[0]?.id;
  if (storeId) {
    window.localStorage.setItem(STORAGE_KEYS.activeStoreId, storeId);
  } else {
    window.localStorage.removeItem(STORAGE_KEYS.activeStoreId);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEYS.accessToken);
      window.localStorage.removeItem(STORAGE_KEYS.refreshToken);
      window.localStorage.removeItem(STORAGE_KEYS.user);
      window.localStorage.removeItem(STORAGE_KEYS.activeStoreId);
    }
    setUser(null);
  }, []);

  const restoreSession = useCallback(async () => {
    if (typeof window === 'undefined') return;

    const accessToken = window.localStorage.getItem(STORAGE_KEYS.accessToken);
    const refreshToken = window.localStorage.getItem(STORAGE_KEYS.refreshToken);

    if (!accessToken || !refreshToken) {
      setIsLoading(false);
      return;
    }

    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (response.ok) {
        const data: User = await response.json();
        syncActiveStoreStorage(data);
        setUser(data);
      } else if (response.status === 401 && refreshToken) {
        const refreshResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });

        if (refreshResponse.ok) {
          const refreshData = await refreshResponse.json();
          window.localStorage.setItem(STORAGE_KEYS.accessToken, refreshData.accessToken);
          window.localStorage.setItem(STORAGE_KEYS.refreshToken, refreshData.refreshToken);
          if (refreshData.user) {
            syncActiveStoreStorage(refreshData.user);
            setUser(refreshData.user);
          }
        } else {
          clearSession();
        }
      } else {
        clearSession();
      }
    } catch {
      clearSession();
    } finally {
      setIsLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  // Dynamically inject active store's white-label theme CSS variables on login or branch switch
  useEffect(() => {
    if (user?.activeStore) {
      applyStoreTheme(user.activeStore);
    } else if (!user) {
      resetStoreTheme();
    }
  }, [user, user?.activeStore]);

  const login = useCallback((accessToken: string, refreshToken: string, userData: User) => {
    window.localStorage.setItem(STORAGE_KEYS.accessToken, accessToken);
    window.localStorage.setItem(STORAGE_KEYS.refreshToken, refreshToken);
    window.localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(userData));
    syncActiveStoreStorage(userData);
    setUser(userData);
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = window.localStorage.getItem(STORAGE_KEYS.refreshToken);
    const accessToken = window.localStorage.getItem(STORAGE_KEYS.accessToken);

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // Fallback direct revoke if Next API route is unreachable
      if (refreshToken && accessToken) {
        await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/logout`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ refreshToken }),
        }).catch(() => {});
      }
    }

    resetStoreTheme();
    clearSession();
  }, [clearSession]);

  const switchBusiness = useCallback(async (businessId: string) => {
    const accessToken = window.localStorage.getItem(STORAGE_KEYS.accessToken);
    const refreshToken = window.localStorage.getItem(STORAGE_KEYS.refreshToken);

    if (!accessToken || !refreshToken) return;

    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/switch-business`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ businessId }),
      });

      if (response.ok) {
        const data = await response.json();
        window.localStorage.setItem(STORAGE_KEYS.accessToken, data.accessToken);
        window.localStorage.setItem(STORAGE_KEYS.refreshToken, data.refreshToken);
        window.localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(data.user));
        syncActiveStoreStorage(data.user);
        setUser(data.user);
      }
    } catch {
      // Ignore switch errors
    }
  }, []);

  const switchStore = useCallback(async (storeId: string): Promise<boolean> => {
    const accessToken = window.localStorage.getItem(STORAGE_KEYS.accessToken);
    if (!accessToken || !storeId) return false;

    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/switch-store`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ storeId }),
      });

      if (response.ok) {
        const data = await response.json();
        window.localStorage.setItem(STORAGE_KEYS.accessToken, data.accessToken);
        window.localStorage.setItem(STORAGE_KEYS.refreshToken, data.refreshToken);
        window.localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(data.user));
        syncActiveStoreStorage(data.user);
        setUser(data.user);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, []);

  const refetch = useCallback(async () => {
    await restoreSession();
  }, [restoreSession]);

  const isTrialExpired = useMemo(() => {
    const company = user?.company;
    if (!company) return false;
    if (company.isTrialExpired || company.subscriptionStatus === 'EXPIRED') return true;
    if (company.planTier === 'TRIAL' && company.trialEndsAt) {
      return Date.now() > new Date(company.trialEndsAt).getTime();
    }
    return false;
  }, [user]);

  const isTrialing = useMemo(() => {
    const company = user?.company;
    if (!company) return false;
    return company.subscriptionStatus === 'TRIALING' && !isTrialExpired;
  }, [user, isTrialExpired]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        isTrialing,
        isTrialExpired,
        login,
        logout,
        switchBusiness,
        switchStore,
        refetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
