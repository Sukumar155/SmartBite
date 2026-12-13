import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, UserRole } from '../types';
import {
  api,
  ApiError,
  clearStoredAuthTokens,
  getStoredAccessToken,
  getStoredRefreshToken,
  registerAuthHandlers,
  setStoredAuthTokens,
  TOKEN_STORAGE_KEY,
} from '../api/client';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password?: string) => Promise<void>;
  register: (data: any) => Promise<void>;
  logout: () => Promise<void>;
  quickSwitchRole: (role: UserRole) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const IS_DEMO_MODE = Boolean(
  import.meta.env.DEV && !import.meta.env.PROD && import.meta.env.VITE_ENABLE_DEMO_MODE !== 'false'
);

export const DEMO_USERS: Record<UserRole, { email: string; name: string; password: string }> = {
  CUSTOMER: {
    email: 'rahul@gmail.com',
    name: 'Rahul Sharma (Customer)',
    password: 'Password@123',
  },
  RESTAURANT_OWNER: {
    email: 'spice@smartbite.com',
    name: 'Chef Sanjeev (Spice Junction)',
    password: 'Password@123',
  },
  DELIVERY_PARTNER: {
    email: 'rajesh@smartbite.com',
    name: 'Rajesh Kumar (Partner)',
    password: 'Password@123',
  },
  ADMIN: {
    email: 'admin@smartbite.com',
    name: 'Marketplace Admin',
    password: 'Admin@123',
  },
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(getStoredAccessToken());
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const navigate = useNavigate();

  const handleAuthRejected = useCallback(() => {
    setToken(null);
    setUser(null);
    if (window.location.pathname !== '/login') {
      navigate('/login', { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    registerAuthHandlers({
      onTokensRefreshed: (nextToken, nextUser) => {
        setToken(nextToken);
        if (nextUser) {
          setUser(nextUser);
        }
      },
      onAuthRejected: handleAuthRejected,
    });
  }, [handleAuthRejected]);

  const refreshProfile = useCallback(async () => {
    try {
      if (!getStoredAccessToken() && !getStoredRefreshToken()) {
        setUser(null);
        setToken(null);
        return;
      }
      const res: any = await api.get('/auth/me');
      if (res.success) {
        setToken(getStoredAccessToken());
        setUser(res.user);
      }
    } catch (err: any) {
      console.error('Failed to load profile:', err);
      // Clear login only if server rejected auth, not on network errors or 500s
      if (err instanceof ApiError && (err.statusCode === 401 || err.statusCode === 403)) {
        clearStoredAuthTokens();
        setToken(null);
        setUser(null);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  // Keep React auth state aligned if another browser tab logs in, switches roles, refreshes, or logs out
  useEffect(() => {
    const onStorageChange = (event: StorageEvent) => {
      if (event.key !== TOKEN_STORAGE_KEY) return;
      const nextToken = event.newValue;
      setToken(nextToken);
      if (!nextToken) {
        setUser(null);
      } else {
        refreshProfile();
      }
    };
    window.addEventListener('storage', onStorageChange);
    return () => window.removeEventListener('storage', onStorageChange);
  }, [refreshProfile]);

  const login = async (email: string, password = 'Password@123') => {
    setIsLoading(true);
    try {
      const res: any = await api.post('/auth/login', { email, password });
      if (res.success) {
        setStoredAuthTokens(res.token, res.refreshToken ?? null);
        setToken(res.token);
        setUser(res.user);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (data: any) => {
    setIsLoading(true);
    try {
      const res: any = await api.post('/auth/register', data);
      if (res.success) {
        setStoredAuthTokens(res.token, res.refreshToken ?? null);
        setToken(res.token);
        setUser(res.user);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    const currentAccessToken = getStoredAccessToken();
    const currentRefreshToken = getStoredRefreshToken();
    try {
      if (currentAccessToken || currentRefreshToken) {
        await api.post(
          '/auth/logout',
          currentRefreshToken ? { refreshToken: currentRefreshToken } : {},
          {
            skipAuthRefresh: true,
            headers: currentAccessToken ? { Authorization: `Bearer ${currentAccessToken}` } : undefined,
          }
        );
      }
    } catch (err) {
      console.error('Logout request failed:', err);
    } finally {
      clearStoredAuthTokens();
      setToken(null);
      setUser(null);
    }
  };

  const quickSwitchRole = async (role: UserRole) => {
    if (!IS_DEMO_MODE) {
      throw new Error('Demo role switching is disabled in production.');
    }
    const demo = DEMO_USERS[role];
    const prevAccessToken = getStoredAccessToken();
    const prevRefreshToken = getStoredRefreshToken();

    setIsLoading(true);
    // Never retain the previous account's refresh token when switching accounts
    clearStoredAuthTokens();
    setToken(null);

    try {
      if (prevRefreshToken || prevAccessToken) {
        try {
          await api.post(
            '/auth/logout',
            prevRefreshToken ? { refreshToken: prevRefreshToken } : {},
            {
              skipAuthRefresh: true,
              headers: prevAccessToken ? { Authorization: `Bearer ${prevAccessToken}` } : undefined,
            }
          );
        } catch {
          // Best-effort revocation before switching demo accounts
        }
      }

      const res: any = await api.post('/auth/login', {
        email: demo.email,
        password: demo.password,
      });
      if (res.success) {
        setStoredAuthTokens(res.token, res.refreshToken ?? null);
        setToken(res.token);
        setUser(res.user);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        register,
        logout,
        quickSwitchRole,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
