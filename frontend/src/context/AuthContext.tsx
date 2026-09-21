import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, UserRole } from '../types';
import { api } from '../api/client';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password?: string) => Promise<void>;
  register: (data: any) => Promise<void>;
  logout: () => void;
  quickSwitchRole: (role: UserRole) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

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
  const [token, setToken] = useState<string | null>(localStorage.getItem('smartbite_token'));
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshProfile = async () => {
    try {
      if (!localStorage.getItem('smartbite_token')) {
        setUser(null);
        setIsLoading(false);
        return;
      }
      const res: any = await api.get('/auth/me');
      if (res.success) {
        setUser(res.user);
      }
    } catch (err) {
      console.error('Failed to load profile:', err);
      localStorage.removeItem('smartbite_token');
      setToken(null);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshProfile();
  }, []);

  const login = async (email: string, password = 'Password@123') => {
    setIsLoading(true);
    try {
      const res: any = await api.post('/auth/login', { email, password });
      if (res.success) {
        localStorage.setItem('smartbite_token', res.token);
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
        localStorage.setItem('smartbite_token', res.token);
        setToken(res.token);
        setUser(res.user);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('smartbite_token');
    setToken(null);
    setUser(null);
  };

  const quickSwitchRole = async (role: UserRole) => {
    const demo = DEMO_USERS[role];
    await login(demo.email, demo.password);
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
