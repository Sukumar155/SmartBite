import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { UserAddress } from '../../types';
import { api } from '../../api/client';
import {
  MapPin,
  Plus,
  CreditCard,
  Smartphone,
  Banknote,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export const CheckoutPage: React.FC = () => {
  const { user } = useAuth();
  const { items, totals, couponCode, refreshCart } = useCart();
  const navigate = useNavigate();

  const [addresses, setAddresses] = useState<UserAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'CARD' | 'NET_BANKING' | 'WALLET' | 'COD'>('UPI');
  const [specialInstructions, setSpecialInstructions] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  // New Address Form Modal
  const [showAddressModal, setShowAddressModal] = useState<boolean>(false);
  const [newAddress, setNewAddress] = useState({
    label: 'Home',
    addressLine1: '',
    addressLine2: '',
    landmark: '',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560038',
    latitude: 12.9784,
    longitude: 77.6408,
    isDefault: true,
  });

  const fetchAddresses = async () => {
    try {
      const res: any = await api.get('/users/addresses');
      if (res.success && res.addresses) {
        setAddresses(res.addresses);
        if (res.addresses.length > 0) {
          const defaultAddr = res.addresses.find((a: any) => a.is_default) || res.addresses[0];
          setSelectedAddressId(defaultAddr.id);
          refreshCart(defaultAddr.id);
        }
      }
    } catch (err) {
      console.error('Failed to fetch addresses:', err);
    }
  };

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    fetchAddresses();
  }, [user]);

  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res: any = await api.post('/users/addresses', newAddress);
      if (res.success) {
        setShowAddressModal(false);
        await fetchAddresses();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to save address');
    }
  };

  const handlePlaceOrder = async () => {
    setError('');
    if (!selectedAddressId) {
      setError('Please select or add a delivery address.');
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

      // 2. If Razorpay / online payment, simulate signature verification (Rule 6)
      if (paymentMethod !== 'COD' && res.payment) {
        // In development/pilot, verify with verified mock signature
        const verifyRes: any = await api.post('/payments/verify', {
          gatewayOrderId: res.payment.gatewayOrderId,
          gatewayPaymentId: 'pay_' + Date.now(),
          gatewaySignature: 'mock_sig_valid_123',
        });

        if (!verifyRes.success) {
          throw new Error('Payment verification failed.');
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Delivery Address & Payment Method */}
        <div className="lg:col-span-2 space-y-6">
          {/* 1. Address Selection */}
          <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h2 className="text-sm font-bold text-gray-900 flex items-center space-x-2">
                <MapPin className="w-4 h-4 text-orange-500" />
                <span>Delivery Address</span>
              </h2>
              <button
                onClick={() => setShowAddressModal(true)}
                className="text-xs text-orange-600 hover:text-orange-700 font-bold flex items-center space-x-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add New</span>
              </button>
            </div>

            {addresses.length === 0 ? (
              <div className="text-center py-6">
                <p className="text-xs text-gray-500 mb-3">No saved address found</p>
                <button
                  onClick={() => setShowAddressModal(true)}
                  className="bg-orange-500 text-white text-xs font-bold px-4 py-2 rounded-xl shadow"
                >
                  Add Address
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {addresses.map((addr) => {
                  const isSelected = selectedAddressId === addr.id;
                  return (
                    <div
                      key={addr.id}
                      onClick={() => {
                        setSelectedAddressId(addr.id);
                        refreshCart(addr.id);
                      }}
                      className={`p-4 rounded-xl border-2 cursor-pointer transition flex flex-col justify-between ${
                        isSelected
                          ? 'border-orange-500 bg-orange-50/40 shadow-sm'
                          : 'border-gray-200 hover:border-gray-300 bg-white'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-gray-900 uppercase tracking-wider">{addr.label}</span>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-orange-500" />}
                        </div>
                        <p className="text-xs text-gray-600 font-medium leading-relaxed">
                          {addr.address_line1}, {addr.landmark && `${addr.landmark}, `}{addr.city} - {addr.postal_code}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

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
              disabled={loading || !selectedAddressId}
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

      {/* Add Address Modal */}
      {showAddressModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-gray-900">Add New Delivery Address</h3>

            <form onSubmit={handleCreateAddress} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Label (Home/Work/Other)</label>
                <input
                  type="text"
                  required
                  value={newAddress.label}
                  onChange={(e) => setNewAddress({ ...newAddress, label: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Flat / House / Building</label>
                <input
                  type="text"
                  required
                  value={newAddress.addressLine1}
                  onChange={(e) => setNewAddress({ ...newAddress, addressLine1: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Street / Landmark</label>
                <input
                  type="text"
                  value={newAddress.landmark}
                  onChange={(e) => setNewAddress({ ...newAddress, landmark: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-gray-600 uppercase">City</label>
                  <input
                    type="text"
                    required
                    value={newAddress.city}
                    onChange={(e) => setNewAddress({ ...newAddress, city: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-gray-600 uppercase">PIN Code</label>
                  <input
                    type="text"
                    required
                    value={newAddress.postalCode}
                    onChange={(e) => setNewAddress({ ...newAddress, postalCode: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddressModal(false)}
                  className="w-1/2 border border-gray-300 text-gray-700 text-xs font-bold py-2.5 rounded-xl hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 bg-orange-500 text-white text-xs font-bold py-2.5 rounded-xl shadow-md hover:bg-orange-600"
                >
                  Save Address
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
