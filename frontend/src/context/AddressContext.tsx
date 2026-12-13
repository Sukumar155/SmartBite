import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { UserAddress } from '../types';
import { api } from '../api/client';
import { useAuth } from './AuthContext';

export const FALLBACK_COORDINATES = {
  latitude: 12.9784,
  longitude: 77.6408,
};

export function hasValidAddressCoordinates(addr?: UserAddress | null): boolean {
  if (!addr) return false;
  if (addr.latitude === null || addr.latitude === undefined || addr.longitude === null || addr.longitude === undefined) {
    return false;
  }
  const lat = Number(addr.latitude);
  const lng = Number(addr.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function getEffectiveCoordinates(addr?: UserAddress | null): { latitude: number; longitude: number } {
  if (hasValidAddressCoordinates(addr)) {
    return {
      latitude: Number(addr!.latitude),
      longitude: Number(addr!.longitude),
    };
  }
  return FALLBACK_COORDINATES;
}

export function formatShortAddress(addr: UserAddress): string {
  const area = (addr.locality || addr.landmark || '').trim();
  const city = (addr.city || '').trim();
  const parts: string[] = [];

  if (area) parts.push(area);
  if (city && city.toLowerCase() !== area.toLowerCase()) parts.push(city);
  if (parts.length === 0 && addr.address_line1) parts.push(addr.address_line1.trim());

  const locationText = parts.join(', ');
  const label = (addr.label || '').trim();
  return label ? `${label}: ${locationText}` : locationText;
}

interface AddressContextType {
  addresses: UserAddress[];
  defaultAddress: UserAddress | null;
  loading: boolean;
  refreshAddresses: () => Promise<UserAddress[]>;
}

const AddressContext = createContext<AddressContextType | undefined>(undefined);

export const AddressProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, token } = useAuth();
  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const refreshAddresses = useCallback(async (): Promise<UserAddress[]> => {
    if (!user || !token || user.role !== 'CUSTOMER') {
      setAddresses([]);
      return [];
    }

    setLoading(true);
    try {
      const res: any = await api.get('/users/addresses');
      if (res.success && Array.isArray(res.addresses)) {
        setAddresses(res.addresses);
        return res.addresses as UserAddress[];
      }
      return [];
    } catch (err) {
      console.error('Failed to load addresses:', err);
      return [];
    } finally {
      setLoading(false);
    }
  }, [user, token]);

  useEffect(() => {
    refreshAddresses();
  }, [refreshAddresses]);

  const defaultAddress = useMemo(() => {
    if (addresses.length === 0) return null;
    return addresses.find((a) => a.is_default) || addresses[0];
  }, [addresses]);

  return (
    <AddressContext.Provider value={{ addresses, defaultAddress, loading, refreshAddresses }}>
      {children}
    </AddressContext.Provider>
  );
};

export const useAddresses = () => {
  const context = useContext(AddressContext);
  if (!context) {
    throw new Error('useAddresses must be used within an AddressProvider');
  }
  return context;
};
