import React, { useState, useEffect } from 'react';
import { Coupon } from '../../types';
import { api } from '../../api/client';
import { Tag, Plus, CheckCircle2, XCircle } from 'lucide-react';

export const CouponManager: React.FC = () => {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);

  const [newCoupon, setNewCoupon] = useState({
    code: '',
    discountType: 'PERCENTAGE',
    discountValue: 20,
    minOrderAmount: 200,
    maxDiscountAmount: 100,
    usageLimit: 1000,
    isFirstOrderOnly: false,
  });

  const fetchCoupons = async () => {
    try {
      const res: any = await api.get('/coupons');
      if (res.success) {
        setCoupons(res.coupons || []);
      }
    } catch (err) {
      console.error('Failed to load coupons:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCoupons();
  }, []);

  const handleToggleStatus = async (id: string, currentActive: boolean) => {
    try {
      const res: any = await api.put(`/coupons/${id}/status`, {
        isActive: !currentActive,
      });
      if (res.success) {
        await fetchCoupons();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update coupon status');
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res: any = await api.post('/coupons', {
        ...newCoupon,
        code: newCoupon.code.toUpperCase().trim(),
        discountValue: Number(newCoupon.discountValue),
        minOrderAmount: Number(newCoupon.minOrderAmount),
        maxDiscountAmount: newCoupon.maxDiscountAmount ? Number(newCoupon.maxDiscountAmount) : undefined,
      });

      if (res.success) {
        setShowCreateModal(false);
        setNewCoupon({
          code: '',
          discountType: 'PERCENTAGE',
          discountValue: 20,
          minOrderAmount: 200,
          maxDiscountAmount: 100,
          usageLimit: 1000,
          isFirstOrderOnly: false,
        });
        await fetchCoupons();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to create coupon');
    }
  };

  return (
    <div className="space-y-6 pb-20 animate-fadeIn text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-black flex items-center space-x-2">
            <Tag className="w-6 h-6 text-indigo-400" />
            <span>Marketplace Coupons & Promotions</span>
          </h1>
          <p className="text-xs text-slate-400 font-medium">Create promotional vouchers with atomic concurrency safeguards (Rule 8)</p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md transition flex items-center space-x-1"
        >
          <Plus className="w-4 h-4" />
          <span>Create Coupon</span>
        </button>
      </div>

      <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-700 text-slate-400 font-bold uppercase text-[10px] bg-slate-900/60">
              <tr>
                <th className="p-4">Coupon Code</th>
                <th className="p-4">Discount Rule</th>
                <th className="p-4">Min Order</th>
                <th className="p-4">Max Cap</th>
                <th className="p-4">Usage Count</th>
                <th className="p-4 text-center">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50 font-medium text-slate-300">
              {coupons.map((c) => (
                <tr key={c.id} className="hover:bg-slate-700/30 transition">
                  <td className="p-4">
                    <span className="font-black text-indigo-400 text-sm">{c.code}</span>
                    {c.is_first_order_only && (
                      <span className="block text-[10px] text-amber-400 font-bold">First Order Only</span>
                    )}
                  </td>
                  <td className="p-4 font-bold text-slate-200">
                    {c.discount_type === 'PERCENTAGE' && `${c.discount_value}% OFF`}
                    {c.discount_type === 'FLAT' && `Flat ₹${c.discount_value} OFF`}
                    {c.discount_type === 'FREE_DELIVERY' && `Free Delivery`}
                  </td>
                  <td className="p-4">₹{c.min_order_amount}</td>
                  <td className="p-4">{c.max_discount_amount ? `₹${c.max_discount_amount}` : 'No Cap'}</td>
                  <td className="p-4 font-bold text-slate-200">{c.times_used} / {c.usage_limit}</td>
                  <td className="p-4 text-center">
                    <span
                      className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                        c.is_active
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                          : 'bg-rose-950 text-rose-300 border border-rose-700'
                      }`}
                    >
                      {c.is_active ? 'ACTIVE' : 'DISABLED'}
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    <button
                      onClick={() => handleToggleStatus(c.id, c.is_active)}
                      className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold text-xs rounded-xl transition"
                    >
                      {c.is_active ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Coupon Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-800 text-slate-100 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-slate-700">
            <h3 className="text-base font-bold">Create Marketplace Coupon</h3>

            <form onSubmit={handleCreateCoupon} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase">Coupon Code</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. SUPER50"
                  value={newCoupon.code}
                  onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-bold uppercase focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase">Discount Type</label>
                  <select
                    value={newCoupon.discountType}
                    onChange={(e) => setNewCoupon({ ...newCoupon, discountType: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-medium"
                  >
                    <option value="PERCENTAGE">Percentage (%)</option>
                    <option value="FLAT">Flat Amount (₹)</option>
                    <option value="FREE_DELIVERY">Free Delivery</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase">Discount Value</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={newCoupon.discountValue}
                    onChange={(e) => setNewCoupon({ ...newCoupon, discountValue: parseFloat(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase">Min Order Amount (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={newCoupon.minOrderAmount}
                    onChange={(e) => setNewCoupon({ ...newCoupon, minOrderAmount: parseFloat(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase">Max Discount Cap (₹)</label>
                  <input
                    type="number"
                    min="1"
                    value={newCoupon.maxDiscountAmount}
                    onChange={(e) => setNewCoupon({ ...newCoupon, maxDiscountAmount: parseFloat(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                </div>
              </div>

              <div className="flex items-center space-x-2 pt-2">
                <input
                  type="checkbox"
                  id="firstOrderOnly"
                  checked={newCoupon.isFirstOrderOnly}
                  onChange={(e) => setNewCoupon({ ...newCoupon, isFirstOrderOnly: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />
                <label htmlFor="firstOrderOnly" className="text-xs font-semibold text-slate-300">
                  Restrict to first order only
                </label>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="w-1/2 border border-slate-600 text-slate-300 text-xs font-bold py-2.5 rounded-xl hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="w-1/2 bg-indigo-600 text-white text-xs font-bold py-2.5 rounded-xl shadow-md hover:bg-indigo-700"
                >
                  Save Coupon
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
