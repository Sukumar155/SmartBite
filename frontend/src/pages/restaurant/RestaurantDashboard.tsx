import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import {
  DollarSign,
  ShoppingBag,
  Clock,
  Star,
  Power,
  Store,
  MapPin,
  TrendingUp,
} from 'lucide-react';

export const RestaurantDashboard: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [togglingOnline, setTogglingOnline] = useState<boolean>(false);

  const fetchSummary = async () => {
    try {
      const res: any = await api.get('/restaurants/operator/summary');
      if (res.success) {
        setData(res);
      }
    } catch (err) {
      console.error('Failed to load restaurant summary:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const handleToggleOnline = async () => {
    if (!data?.restaurant) return;
    setTogglingOnline(true);
    try {
      const nextStatus = !data.restaurant.is_online;
      const res: any = await api.post('/restaurants/operator/toggle-online', {
        isOnline: nextStatus,
      });
      if (res.success) {
        setData({
          ...data,
          restaurant: { ...data.restaurant, is_online: nextStatus },
        });
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update storefront status');
    } finally {
      setTogglingOnline(false);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-gray-500 animate-pulse">
        <p className="font-semibold">Loading restaurant metrics...</p>
      </div>
    );
  }

  const restaurant = data?.restaurant;
  const summary = data?.summary || {
    gross_revenue: 0,
    completed_orders: 0,
    active_orders: 0,
    avg_order_value: 0,
  };

  return (
    <div className="space-y-6 pb-20 animate-fadeIn">
      {/* Top Banner with Online/Offline Switch */}
      <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-gray-400">Storefront:</span>
            <span className="text-xs font-extrabold text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full">
              {restaurant?.name}
            </span>
            <span className="text-xs text-gray-400">• Approved by Admin</span>
          </div>
          <h1 className="text-2xl font-black text-gray-900">Partner Dashboard</h1>
          <p className="text-xs text-gray-500 font-medium">Manage incoming orders, menu availability, and track earnings</p>
        </div>

        {/* Online / Offline Toggle Button */}
        <div className="flex items-center space-x-3">
          <div className="text-right hidden sm:block">
            <span className="text-xs font-bold text-gray-700 block">
              Store Status: {restaurant?.is_online ? 'ONLINE' : 'OFFLINE'}
            </span>
            <span className="text-[10px] text-gray-400">
              {restaurant?.is_online ? 'Visible to nearby customers' : 'Hidden from discovery'}
            </span>
          </div>

          <button
            disabled={togglingOnline}
            onClick={handleToggleOnline}
            className={`px-5 py-3 rounded-2xl font-extrabold text-xs shadow-md flex items-center space-x-2 transition ${
              restaurant?.is_online
                ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-500/20'
                : 'bg-gray-800 hover:bg-gray-900 text-gray-200'
            }`}
          >
            <Power className="w-4 h-4" />
            <span>{restaurant?.is_online ? 'Accepting Orders' : 'Go Online'}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-gray-400">
            <span className="text-xs font-bold uppercase tracking-wider">Gross Revenue</span>
            <DollarSign className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-gray-900">₹{Number(summary.gross_revenue).toFixed(2)}</div>
          <span className="text-[11px] text-gray-400 font-medium">Delivered order subtotal</span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-gray-400">
            <span className="text-xs font-bold uppercase tracking-wider">Active Orders</span>
            <Clock className="w-5 h-5 text-orange-500" />
          </div>
          <div className="text-2xl font-black text-orange-600">{summary.active_orders}</div>
          <Link to="/restaurant/queue" className="text-[11px] text-orange-600 hover:underline font-bold block">
            View Live Queue →
          </Link>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-gray-400">
            <span className="text-xs font-bold uppercase tracking-wider">Completed Orders</span>
            <ShoppingBag className="w-5 h-5 text-blue-500" />
          </div>
          <div className="text-2xl font-black text-gray-900">{summary.completed_orders}</div>
          <span className="text-[11px] text-gray-400 font-medium">Fulfilled successfully</span>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-gray-200/80 shadow-sm space-y-2">
          <div className="flex items-center justify-between text-gray-400">
            <span className="text-xs font-bold uppercase tracking-wider">Average Order Value</span>
            <TrendingUp className="w-5 h-5 text-purple-500" />
          </div>
          <div className="text-2xl font-black text-gray-900">₹{Number(summary.avg_order_value).toFixed(0)}</div>
          <span className="text-[11px] text-gray-400 font-medium">Avg basket size</span>
        </div>
      </div>

      {/* Quick Action Navigation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link
          to="/restaurant/queue"
          className="bg-white p-6 rounded-3xl border border-gray-200/80 shadow-sm hover:border-orange-300 transition flex items-center justify-between group"
        >
          <div className="space-y-1">
            <h3 className="text-base font-bold text-gray-900 group-hover:text-orange-600">Open Live Order Queue</h3>
            <p className="text-xs text-gray-500 font-medium">Accept incoming orders and progress kitchen status</p>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center font-bold">
            →
          </div>
        </Link>

        <Link
          to="/restaurant/menu"
          className="bg-white p-6 rounded-3xl border border-gray-200/80 shadow-sm hover:border-orange-300 transition flex items-center justify-between group"
        >
          <div className="space-y-1">
            <h3 className="text-base font-bold text-gray-900 group-hover:text-orange-600">Manage Menu & Prices</h3>
            <p className="text-xs text-gray-500 font-medium">Toggle items sold-out or add seasonal specials</p>
          </div>
          <div className="w-10 h-10 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center font-bold">
            →
          </div>
        </Link>
      </div>
    </div>
  );
};
