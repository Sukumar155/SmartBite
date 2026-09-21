import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import {
  BarChart3,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  Store,
  Bike,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';

export const AdminDashboard: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const fetchAnalytics = async () => {
      try {
        const res: any = await api.get('/admin/analytics');
        if (res.success) {
          setData(res);
        }
      } catch (err) {
        console.error('Failed to load admin analytics:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchAnalytics();
  }, []);

  if (loading) {
    return (
      <div className="py-20 text-center text-slate-400 animate-pulse">
        <p className="font-semibold">Loading marketplace analytics & governance telemetry...</p>
      </div>
    );
  }

  const metrics = data?.metrics || {};
  const topRestaurants = data?.topRestaurants || [];
  const audits = data?.recentAudits || [];

  return (
    <div className="space-y-6 pb-20 animate-fadeIn text-slate-100">
      <div>
        <h1 className="text-2xl font-black flex items-center space-x-2">
          <BarChart3 className="w-6 h-6 text-indigo-400" />
          <span>Marketplace Command Center</span>
        </h1>
        <p className="text-xs text-slate-400 font-medium">Platform-wide health, commissions, order volume, and audit logs</p>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl p-5 space-y-2 shadow-lg">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Gross Merchandise Value (GMV)</span>
          <div className="text-2xl font-black text-emerald-400">
            ₹{Number(metrics.gross_merchandise_value || 0).toFixed(2)}
          </div>
          <span className="text-[11px] text-slate-400">Total fulfilled orders</span>
        </div>

        <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl p-5 space-y-2 shadow-lg">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Platform Commission (15%)</span>
          <div className="text-2xl font-black text-indigo-400">
            ₹{Number(metrics.estimated_platform_commission || 0).toFixed(2)}
          </div>
          <span className="text-[11px] text-slate-400">Net platform revenue</span>
        </div>

        <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl p-5 space-y-2 shadow-lg">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Orders</span>
          <div className="text-2xl font-black text-orange-400">
            {metrics.total_orders || 0}
          </div>
          <span className="text-[11px] text-slate-400">
            {metrics.delivered_orders || 0} Delivered • {metrics.cancelled_orders || 0} Cancelled
          </span>
        </div>

        <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl p-5 space-y-2 shadow-lg">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Average Order Value</span>
          <div className="text-2xl font-black text-amber-400">
            ₹{Number(metrics.avg_order_value || 0).toFixed(0)}
          </div>
          <span className="text-[11px] text-slate-400">Across active regions</span>
        </div>
      </div>

      {/* Top Performing Restaurants */}
      <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl p-6 space-y-4 shadow-lg">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200">
          Storefront Performance & Gross Sales
        </h2>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-700 text-slate-400 font-bold uppercase text-[10px]">
              <tr>
                <th className="pb-3">Restaurant</th>
                <th className="pb-3">City</th>
                <th className="pb-3">Rating</th>
                <th className="pb-3">Total Orders</th>
                <th className="pb-3 text-right">Gross Sales (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50 font-medium text-slate-300">
              {topRestaurants.map((r: any) => (
                <tr key={r.id} className="hover:bg-slate-700/30 transition">
                  <td className="py-3 font-bold text-slate-100">{r.name}</td>
                  <td className="py-3 text-slate-400">{r.city}</td>
                  <td className="py-3 text-amber-400 font-bold">★ {r.avg_rating}</td>
                  <td className="py-3">{r.total_orders}</td>
                  <td className="py-3 text-right font-black text-emerald-400">₹{r.total_revenue}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Audit Events Stream (Rule 9) */}
      <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl p-6 space-y-4 shadow-lg">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-200 flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Immutable Audit Trail (Recent Actions)</span>
          </h2>
          <span className="text-[11px] text-slate-400 font-semibold">Rule 9 Compliant</span>
        </div>

        <div className="divide-y divide-slate-700/50 text-xs text-slate-300">
          {audits.slice(0, 5).map((a: any) => (
            <div key={a.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="font-bold text-indigo-400">[{a.action}]</span>{' '}
                <span className="text-slate-100 font-semibold">{a.entity} ({a.entity_id})</span>
                {a.reason && <p className="text-[11px] text-slate-400 mt-0.5">Reason: "{a.reason}"</p>}
              </div>
              <div className="text-[11px] text-slate-500 whitespace-nowrap">
                By {a.actor_name || a.actor_role} • {new Date(a.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
