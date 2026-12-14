import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useAddresses } from '../../context/AddressContext';
import { api } from '../../api/client';
import { AddressManager } from '../../components/AddressManager';
import {
  CreditCard,
  Smartphone,
  Banknote,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export const CheckoutPage: React.FC = () => {
  const { user } = useAuth();
  const { addresses, defaultAddress, refreshAddresses } = useAddresses();
  const { items, restaurantName, totals, deliveryCheck, couponCode, refreshCart, clearCart } = useCart();
  const navigate = useNavigate();

  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'CARD' | 'NET_BANKING' | 'WALLET' | 'COD'>('UPI');
  const [specialInstructions, setSpecialInstructions] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [clearingCart, setClearingCart] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const isOutOfDeliveryRange = Boolean(
    selectedAddressId && deliveryCheck && deliveryCheck.hasAddress && !deliveryCheck.isDeliverable
  );

  const handleClearCartForNewCity = async () => {
    setClearingCart(true);
    try {
      await clearCart();
      navigate('/');
    } finally {
      setClearingCart(false);
    }
  };

  const handleRefreshAddresses = async (preferredSelectedId?: string) => {
    const list = await refreshAddresses();
    if (list.length > 0) {
      const preferred = preferredSelectedId ? list.find((a) => a.id === preferredSelectedId) : undefined;
      const nextSelected = preferred || list.find((a) => a.is_default) || list[0];
      setSelectedAddressId(nextSelected.id);
      refreshCart(nextSelected.id);
    } else {
      setSelectedAddressId('');
      refreshCart();
    }
  };

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    if (addresses.length > 0) {
      const stillExists = addresses.some((a) => a.id === selectedAddressId);
      const nextSelected = stillExists
        ? selectedAddressId
        : (defaultAddress?.id || addresses[0].id);
      if (nextSelected !== selectedAddressId) {
        setSelectedAddressId(nextSelected);
        refreshCart(nextSelected);
      }
    } else if (selectedAddressId) {
      setSelectedAddressId('');
    }
  }, [user, addresses, defaultAddress]);

  const handlePlaceOrder = async () => {
    setError('');
    if (!selectedAddressId) {
      setError('Please select or add a delivery address.');
      return;
    }
    if (isOutOfDeliveryRange && deliveryCheck) {
      setError(
        `${restaurantName || 'This restaurant'} cannot deliver to your selected address (${deliveryCheck.distanceKm} km away; max radius ${deliveryCheck.deliveryRadiusKm} km). Clear your cart to order from restaurants in this city.`
      );
      return;
    }

    setLoading(true);
    try {
      // 1. Create order on backend
      const res: any = await api.post('/orders', {
        addressId: selectedAddressId,
        paymentMethod,
        couponCode: couponCode || undefined,
        specialInstructions,
      });

      if (!res.success) {
        throw new Error(res.message || 'Order creation failed');
      }

      const orderId = res.order.orderId;

      // 2. If Razorpay / online payment: open Razorpay Checkout when configured, else dev mock verify
      if (paymentMethod !== 'COD' && res.payment) {
        if (res.payment.mode === 'razorpay' && typeof (window as any).Razorpay === 'function') {
          await new Promise<void>((resolve, reject) => {
            const rzp = new (window as any).Razorpay({
              key: res.payment.keyId,
              amount: Math.round(Number(res.payment.amount) * 100),
              currency: res.payment.currency || 'INR',
              name: 'SmartBite',
              description: `Order #${res.order.orderNumber}`,
              order_id: res.payment.gatewayOrderId,
              prefill: {
                name: user?.name || '',
                email: user?.email || '',
                contact: user?.phone || '',
              },
              theme: { color: '#f97316' },
              handler: async (rzpResponse: any) => {
                try {
                  const verifyRes: any = await api.post('/payments/verify', {
                    gatewayOrderId: rzpResponse.razorpay_order_id || res.payment.gatewayOrderId,
                    gatewayPaymentId: rzpResponse.razorpay_payment_id,
                    gatewaySignature: rzpResponse.razorpay_signature,
                  });
                  if (!verifyRes.success) {
                    reject(new Error('Payment verification failed.'));
                    return;
                  }
                  resolve();
                } catch (err) {
                  reject(err);
                }
              },
              modal: {
                ondismiss: () => {
                  reject(new Error('Payment popup closed before completion.'));
                },
              },
            });
            rzp.on('payment.failed', (failure: any) => {
              reject(new Error(failure?.error?.description || 'Payment failed at gateway.'));
            });
            rzp.open();
          });
        } else {
          // Local development fallback (requires ALLOW_MOCK_PAYMENTS=true in backend dev)
          const verifyRes: any = await api.post('/payments/verify', {
            gatewayOrderId: res.payment.gatewayOrderId,
            gatewayPaymentId: 'pay_' + Date.now(),
            gatewaySignature: 'mock_sig_valid_123',
          });

          if (!verifyRes.success) {
            throw new Error('Payment verification failed.');
          }
        }
      }

      // 3. Navigate to live tracking page
      navigate(`/orders/${orderId}`);
    } catch (err: any) {
      setError(err.message || 'Failed to place order. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (items.length === 0) {
    navigate('/cart');
    return null;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-fadeIn">
      <div>
        <h1 className="text-2xl font-black text-gray-900">Checkout</h1>
        <p className="text-xs text-gray-500 font-medium">Select delivery address & payment method</p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-2xl text-xs font-bold flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isOutOfDeliveryRange && deliveryCheck && (
        <div className="bg-amber-50 border border-amber-300 text-amber-950 px-5 py-4 rounded-2xl space-y-3 shadow-sm">
          <div className="flex items-start space-x-2.5">
            <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <p className="font-extrabold text-sm">
                This restaurant cannot deliver to your selected address
              </p>
              <p className="font-medium text-amber-900">
                <strong>{restaurantName || 'Your cart restaurant'}</strong>
                {deliveryCheck.restaurantCity ? ` (${deliveryCheck.restaurantCity})` : ''} only delivers within{' '}
                <strong>{deliveryCheck.deliveryRadiusKm} km</strong>, but this address
                {deliveryCheck.addressCity ? ` (${deliveryCheck.addressCity})` : ''} is{' '}
                <strong>{deliveryCheck.distanceKm} km</strong> away.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={clearingCart}
              onClick={handleClearCartForNewCity}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold px-4 py-2 rounded-xl shadow-sm transition disabled:opacity-50"
            >
              {clearingCart ? 'Clearing cart...' : 'Clear Cart & Browse Restaurants Here'}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Delivery Address & Payment Method */}
        <div className="lg:col-span-2 space-y-6">
          {/* 1. Address Selection & Management */}
          <AddressManager
            selectable
            addresses={addresses}
            selectedAddressId={selectedAddressId}
            onSelectAddress={(id) => {
              setSelectedAddressId(id);
              refreshCart(id);
            }}
            onRefreshAddresses={handleRefreshAddresses}
            title="Delivery Address"
          />

          {/* 2. Payment Method Selector */}
          <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-3 flex items-center space-x-2">
              <CreditCard className="w-4 h-4 text-orange-500" />
              <span>Payment Option (India-First Gateway)</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { id: 'UPI', label: 'UPI (GPay / PhonePe / Paytm)', icon: <Smartphone className="w-4 h-4 text-emerald-600" /> },
                { id: 'CARD', label: 'Credit / Debit Card (Razorpay)', icon: <CreditCard className="w-4 h-4 text-blue-600" /> },
                { id: 'COD', label: 'Cash on Delivery (Pay at door)', icon: <Banknote className="w-4 h-4 text-amber-600" /> },
              ].map((pm) => {
                const isSelected = paymentMethod === pm.id;
                return (
                  <div
                    key={pm.id}
                    onClick={() => setPaymentMethod(pm.id as any)}
                    className={`p-4 rounded-xl border-2 cursor-pointer transition flex items-center justify-between ${
                      isSelected
                        ? 'border-orange-500 bg-orange-50/40 shadow-sm'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      {pm.icon}
                      <span className="text-xs font-bold text-gray-900">{pm.label}</span>
                    </div>
                    {isSelected && <CheckCircle2 className="w-4 h-4 text-orange-500" />}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Special Delivery Instructions */}
          <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-2">
            <label className="text-xs font-bold text-gray-700 uppercase tracking-wider block">
              Delivery Notes (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Leave with security, don't ring bell, call on arrival"
              value={specialInstructions}
              onChange={(e) => setSpecialInstructions(e.target.value)}
              className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-xs text-gray-800 font-medium focus:outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>
        </div>

        {/* Right 1 Col: Order Summary & Place Order */}
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-3">
              Order Total ({items.length} {items.length === 1 ? 'item' : 'items'})
            </h3>

            <div className="space-y-2 text-xs text-gray-600 font-medium">
              <div className="flex justify-between">
                <span>Items Subtotal</span>
                <span className="text-gray-900 font-bold">₹{totals.itemTotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Packaging & Delivery</span>
                <span className="text-gray-900 font-bold">₹{totals.packagingFee + totals.deliveryFee}</span>
              </div>
              <div className="flex justify-between">
                <span>GST (5%)</span>
                <span className="text-gray-900 font-bold">₹{totals.gstAmount}</span>
              </div>

              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>Coupon Discount</span>
                  <span>- ₹{totals.discountAmount}</span>
                </div>
              )}
            </div>

            <div className="border-t border-gray-200 pt-3 flex justify-between items-center text-base font-black text-gray-900">
              <span>Final Amount</span>
              <span className="text-xl text-orange-600">₹{totals.totalAmount}</span>
            </div>

            <button
              disabled={loading || !selectedAddressId || isOutOfDeliveryRange}
              onClick={handlePlaceOrder}
              className="w-full bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-sm py-4 rounded-xl shadow-lg shadow-orange-500/30 flex items-center justify-center space-x-2 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? (
                <span className="animate-pulse">Processing Order...</span>
              ) : (
                <span>Pay & Place Order • ₹{totals.totalAmount}</span>
              )}
            </button>
          </div>

          <div className="flex items-center space-x-2 text-[11px] text-gray-400 justify-center">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Backend Authorized • Signature Verified</span>
          </div>
        </div>
      </div>
    </div>
  );
};
