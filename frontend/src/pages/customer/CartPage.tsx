import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Tag,
  ArrowRight,
  ShieldCheck,
  Percent,
} from 'lucide-react';

export const CartPage: React.FC = () => {
  const {
    items,
    restaurantName,
    totals,
    updateItemQuantity,
    clearCart,
    couponCode,
    setCouponCode,
    refreshCart,
  } = useCart();

  const [inputCoupon, setInputCoupon] = useState<string>(couponCode || '');
  const [couponError, setCouponError] = useState<string>('');
  const navigate = useNavigate();

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponError('');
    if (!inputCoupon.trim()) return;

    setCouponCode(inputCoupon.trim().toUpperCase());
    await refreshCart();
  };

  const handleRemoveCoupon = async () => {
    setCouponCode('');
    setInputCoupon('');
    await refreshCart();
  };

  if (items.length === 0) {
    return (
      <div className="py-20 text-center max-w-md mx-auto bg-white rounded-3xl p-8 border border-gray-200 shadow-sm animate-fadeIn">
        <div className="w-16 h-16 bg-orange-100 text-orange-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-gray-900">Your cart is empty</h2>
        <p className="text-xs text-gray-500 mt-1 mb-6">
          Explore top restaurants in Indiranagar and add some tasty dishes!
        </p>
        <Link
          to="/"
          className="inline-flex items-center space-x-2 bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm px-6 py-3 rounded-xl shadow-md transition"
        >
          <span>Explore Restaurants</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-fadeIn">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-200 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Your Cart</h1>
          <p className="text-xs text-gray-500 font-medium">Ordering from: <strong className="text-gray-800">{restaurantName}</strong></p>
        </div>
        <button
          onClick={clearCart}
          className="text-xs text-red-500 hover:text-red-700 font-semibold flex items-center space-x-1"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear Cart</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Cart Items */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-4 divide-y divide-gray-100">
            {items.map((it) => (
              <div key={it.id} className="pt-4 first:pt-0 flex items-center justify-between gap-4">
                <div className="flex items-center space-x-3">
                  <div
                    className={`w-3.5 h-3.5 border ${
                      it.is_veg ? 'border-emerald-600' : 'border-rose-700'
                    } flex items-center justify-center p-0.5 rounded-sm flex-shrink-0`}
                  >
                    <div
                      className={`w-1.5 h-1.5 rounded-full ${
                        it.is_veg ? 'bg-emerald-600' : 'bg-rose-700'
                      }`}
                    />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-gray-900">{it.name}</h4>
                    <p className="text-xs text-gray-500 font-semibold">₹{it.price} each</p>
                  </div>
                </div>

                {/* Stepper and Subtotal */}
                <div className="flex items-center space-x-4">
                  <div className="bg-orange-50 text-orange-600 border border-orange-200 font-extrabold text-xs py-1 px-2.5 rounded-lg flex items-center space-x-2">
                    <button
                      onClick={() => updateItemQuantity(it.id, it.quantity - 1)}
                      className="hover:text-orange-800"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span>{it.quantity}</span>
                    <button
                      onClick={() => updateItemQuantity(it.id, it.quantity + 1)}
                      className="hover:text-orange-800"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-sm font-extrabold text-gray-900 w-16 text-right">
                    ₹{(Number(it.price) * it.quantity).toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Coupon Code Section */}
          <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-3">
            <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center space-x-2">
              <Tag className="w-4 h-4 text-orange-500" />
              <span>Apply Coupon / Voucher</span>
            </h3>

            <form onSubmit={handleApplyCoupon} className="flex gap-2">
              <input
                type="text"
                placeholder="Enter promo code (e.g. WELCOME50, TASTY20)"
                value={inputCoupon}
                onChange={(e) => setInputCoupon(e.target.value.toUpperCase())}
                className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              <button
                type="submit"
                className="bg-gray-900 hover:bg-black text-white text-xs font-extrabold px-5 py-2 rounded-xl transition"
              >
                Apply
              </button>
            </form>

            {couponCode && (
              <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2 rounded-xl text-xs font-bold">
                <div className="flex items-center space-x-2">
                  <Percent className="w-4 h-4 text-emerald-600" />
                  <span>Coupon <strong>{couponCode}</strong> applied successfully!</span>
                </div>
                <button
                  onClick={handleRemoveCoupon}
                  className="text-red-500 hover:text-red-700 text-xs font-extrabold"
                >
                  Remove
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right 1 Col: Authoritative Pricing Summary */}
        <div className="space-y-4">
          <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-3">
              Bill Details (Server-Calculated)
            </h3>

            <div className="space-y-2.5 text-xs text-gray-600 font-medium">
              <div className="flex justify-between">
                <span>Item Subtotal</span>
                <span className="text-gray-900 font-bold">₹{totals.itemTotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Restaurant Packaging Fee</span>
                <span className="text-gray-900 font-bold">₹{totals.packagingFee}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery Partner Fee</span>
                <span className="text-gray-900 font-bold">₹{totals.deliveryFee}</span>
              </div>
              <div className="flex justify-between">
                <span>Government Taxes (5% GST)</span>
                <span className="text-gray-900 font-bold">₹{totals.gstAmount}</span>
              </div>

              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-600 font-bold">
                  <span>Coupon Savings</span>
                  <span>- ₹{totals.discountAmount}</span>
                </div>
              )}
            </div>

            <div className="border-t border-gray-200 pt-3 flex justify-between items-center text-base font-black text-gray-900">
              <span>To Pay</span>
              <span className="text-lg text-orange-600">₹{totals.totalAmount}</span>
            </div>

            <button
              onClick={() => navigate('/checkout')}
              className="w-full bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-sm py-3.5 rounded-xl shadow-lg shadow-orange-500/30 flex items-center justify-center space-x-2 transition transform active:scale-95"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center space-x-2 text-[11px] text-gray-400 justify-center">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>100% Safe & Secure Payments • Razorpay Protected</span>
          </div>
        </div>
      </div>
    </div>
  );
};
