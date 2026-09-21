import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { PackageCheck, Search, DollarSign, RotateCcw, AlertTriangle } from 'lucide-react';

export const OrdersModeration: React.FC = () => {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');

  const fetchOrders = async () => {
    try {
      const params = new URLSearchParams();
      if (search) params.append('search', search);

      const res: any = await api.get(`/admin/orders?${params.toString()}`);
      if (res.success) {
        setOrders(res.orders || []);
      }
    } catch (err) {
      console.error('Failed to load admin orders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [search]);

  const handleIssueRefund = async (orderId: string, currentStatus: string) => {
    const reason = prompt('Enter audit reason for processing full refund (e.g. Missing items / Quality dispute):');
    if (!reason) return;

    try {
      const res: any = await api.post('/payments/refund', {
        orderId,
        reason,
      });
      if (res.success) {
        alert(res.message);
        await fetchOrders();
      }
    } catch (err: any) {
      alert(err.message || 'Refund failed');
    }
  };

  return (
    <div className="space-y-6 pb-20 animate-fadeIn text-slate-100">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-black flex items-center space-x-2">
            <PackageCheck className="w-6 h-6 text-indigo-400" />
            <span>Order Moderation & Disputes</span>
          </h1>
          <p className="text-xs text-slate-400 font-medium">Inspect all transactions, order statuses, and execute admin refunds (Rule 9)</p>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <input
            type="text"
            placeholder="Search by order ID, customer, store..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-100 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder-slate-500"
          />
        </div>
      </div>

      <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-700 text-slate-400 font-bold uppercase text-[10px] bg-slate-900/60">
              <tr>
                <th className="p-4">Order ID</th>
                <th className="p-4">Customer</th>
                <th className="p-4">Storefront</th>
                <th className="p-4">Total (₹)</th>
                <th className="p-4">Payment</th>
                <th className="p-4 text-center">Lifecycle Status</th>
                <th className="p-4 text-right">Refund Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50 font-medium text-slate-300">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-700/30 transition">
                  <td className="p-4">
                    <span className="font-bold text-slate-100">{o.order_number}</span>
                    <p className="text-[10px] text-slate-400">{new Date(o.created_at).toLocaleDateString()}</p>
                  </td>
                  <td className="p-4">
                    <div>{o.customer_name}</div>
                    <div className="text-[10px] text-slate-400">{o.customer_phone}</div>
                  </td>
                  <td className="p-4 font-semibold text-slate-200">{o.restaurant_name}</td>
                  <td className="p-4 font-black text-slate-100 text-sm">₹{o.total_amount}</td>
                  <td className="p-4">
                    <span className="font-bold text-slate-300">{o.payment_method}</span>
                    <span className="block text-[10px] text-emerald-400 font-bold">{o.payment_status}</span>
                  </td>
                  <td className="p-4 text-center">
                    <span
                      className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                        o.status === 'DELIVERED'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                          : o.status === 'REFUNDED'
                          ? 'bg-purple-950 text-purple-300 border border-purple-700'
                          : o.status === 'CANCELLED'
                          ? 'bg-rose-950 text-rose-300 border border-rose-700'
                          : 'bg-amber-950 text-amber-300 border border-amber-700'
                      }`}
                    >
                      {o.status}
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    {o.payment_status === 'PAID' && o.status !== 'REFUNDED' ? (
                      <button
                        onClick={() => handleIssueRefund(o.id, o.status)}
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow transition"
                      >
                        Issue Refund
                      </button>
                    ) : o.status === 'REFUNDED' ? (
                      <span className="text-[11px] text-purple-400 font-bold">Refunded</span>
                    ) : (
                      <span className="text-[11px] text-slate-500 font-medium">Unpaid/COD</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
