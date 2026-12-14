import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { CartItem, CartTotals } from '../types';
import { api, ApiError } from '../api/client';
import { useAuth } from './AuthContext';
import { useAddresses, hasValidAddressCoordinates } from './AddressContext';

export interface CartDeliveryCheck {
  hasAddress: boolean;
  isDeliverable: boolean;
  distanceKm: number;
  deliveryRadiusKm: number;
  restaurantCity: string | null;
  addressCity: string | null;
}

interface CartContextType {
  items: CartItem[];
  restaurantId: string | null;
  restaurantName: string | null;
  totals: CartTotals;
  deliveryCheck: CartDeliveryCheck | null;
  itemCount: number;
  isLoading: boolean;
  couponCode: string;
  setCouponCode: (code: string) => void;
  addItem: (restaurantId: string, foodItemId: string, quantity?: number, specialInstructions?: string) => Promise<void>;
  updateItemQuantity: (itemId: string, quantity: number) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: (addressId?: string) => Promise<void>;
  pendingConflict: {
    restaurantId: string;
    foodItemId: string;
    quantity: number;
    specialInstructions?: string;
  } | null;
  resolveConflict: (confirmReplace: boolean) => Promise<void>;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const defaultTotals: CartTotals = {
  itemTotal: 0,
  packagingFee: 0,
  deliveryFee: 0,
  gstAmount: 0,
  discountAmount: 0,
  totalAmount: 0,
};

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { defaultAddress } = useAddresses();
  const [items, setItems] = useState<CartItem[]>([]);
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState<string | null>(null);
  const [totals, setTotals] = useState<CartTotals>(defaultTotals);
  const [deliveryCheck, setDeliveryCheck] = useState<CartDeliveryCheck | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [couponCode, setCouponCode] = useState<string>('');
  const [pendingConflict, setPendingConflict] = useState<{
    restaurantId: string;
    foodItemId: string;
    quantity: number;
    specialInstructions?: string;
  } | null>(null);

  const refreshCart = useCallback(async (addressId?: string) => {
    if (!user || user.role !== 'CUSTOMER') {
      setItems([]);
      setRestaurantId(null);
      setRestaurantName(null);
      setTotals(defaultTotals);
      return;
    }

    try {
      const effectiveAddressId =
        addressId || (hasValidAddressCoordinates(defaultAddress) ? defaultAddress!.id : undefined);
      let query = '';
      const params = new URLSearchParams();
      if (effectiveAddressId) params.append('addressId', effectiveAddressId);
      if (couponCode) params.append('couponCode', couponCode);
      if (params.toString()) query = '?' + params.toString();

      const res: any = await api.get(`/cart${query}`);
      if (res.success && res.cart) {
        setRestaurantId(res.cart.restaurantId);
        setRestaurantName(res.cart.restaurantName);
        setItems(res.items || []);
        setTotals(res.totals || defaultTotals);
        setDeliveryCheck(res.deliveryCheck || null);
      } else {
        setItems([]);
        setRestaurantId(null);
        setRestaurantName(null);
        setTotals(defaultTotals);
        setDeliveryCheck(null);
      }
    } catch (err) {
      console.error('Failed to load cart:', err);
    }
  }, [user, couponCode, defaultAddress]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const addItem = async (
    targetRestaurantId: string,
    foodItemId: string,
    quantity = 1,
    specialInstructions?: string
  ) => {
    setIsLoading(true);
    try {
      const res: any = await api.post('/cart/items', {
        restaurantId: targetRestaurantId,
        foodItemId,
        quantity,
        specialInstructions,
        replaceExisting: false,
      });

      if (res.success) {
        await refreshCart();
      }
    } catch (err: any) {
      if (err instanceof ApiError && err.statusCode === 409) {
        // Conflict: Prompt replace-or-keep modal
        setPendingConflict({
          restaurantId: targetRestaurantId,
          foodItemId,
          quantity,
          specialInstructions,
        });
      } else {
        throw err;
      }
    } finally {
      setIsLoading(false);
    }
  };

  const resolveConflict = async (confirmReplace: boolean) => {
    if (!pendingConflict) return;

    if (confirmReplace) {
      setIsLoading(true);
      try {
        await api.post('/cart/items', {
          ...pendingConflict,
          replaceExisting: true,
        });
        await refreshCart();
      } finally {
        setIsLoading(false);
        setPendingConflict(null);
      }
    } else {
      setPendingConflict(null);
    }
  };

  const updateItemQuantity = async (itemId: string, quantity: number) => {
    setIsLoading(true);
    try {
      await api.put(`/cart/items/${itemId}`, { quantity });
      await refreshCart();
    } finally {
      setIsLoading(false);
    }
  };

  const clearCart = async () => {
    setIsLoading(true);
    try {
      await api.delete('/cart/clear');
      await refreshCart();
    } finally {
      setIsLoading(false);
    }
  };

  const itemCount = items.reduce((acc, it) => acc + it.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        restaurantId,
        restaurantName,
        totals,
        deliveryCheck,
        itemCount,
        isLoading,
        couponCode,
        setCouponCode,
        addItem,
        updateItemQuantity,
        clearCart,
        refreshCart,
        pendingConflict,
        resolveConflict,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
