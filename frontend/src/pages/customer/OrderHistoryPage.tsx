import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Order } from '../../types';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import {
  Clock,
  RotateCcw,
  Navigation,
  HelpCircle,
  ShoppingBag,
  CheckCircle2,
  XCircle,
  AlertCircle,
} from 'lucide-react';

export const OrderHistoryPage: React.FC = () => {
  const { user } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }

    const fetchOrders = async () => {
      try {
        const res: any = await api.get('/orders');
        if (res.success && res.orders) {
          setOrders(res.orders);
        }
      } catch (err) {
        console.error('Failed to load orders:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchOrders();
  }, [user]);

  const handleReorder = async (orderId: string) => {
    try {
      const res: any = await api.post(`/orders/${orderId}/reorder`);
      if (res.success) {
        navigate('/cart');
      }
    } catch (err: any) {
      alert(err.message || 'Failed to reorder');
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-gray-500 animate-pulse">
        <p className="font-semibold">Loading your order history...</p>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="py-20 text-center max-w-md mx-auto bg-white rounded-3xl p-8 border border-gray-200 shadow-sm animate-fadeIn">
        <ShoppingBag className="w-12 h-12 text-gray-300 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-gray-900">No orders placed yet</h2>
        <p className="text-xs text-gray-500 mt-1 mb-6">Explore our curated restaurants to place your first order.</p>
        <Link
          to="/"
          className="bg-orange-500 text-white font-bold text-xs px-6 py-3 rounded-xl shadow-md hover:bg-orange-600 transition"
        >
          Explore Restaurants
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-fadeIn">
      <div>
        <h1 className="text-2xl font-black text-gray-900">Past Orders</h1>
        <p className="text-xs text-gray-500 font-medium">Track previous meals, reorder favorites, and rate your delivery</p>
      </div>

      <div className="space-y-4">
        {orders.map((order) => {
          const isDelivered = order.status === 'DELIVERED';
          const isCancelled = order.status === 'CANCELLED' || order.status === 'REFUNDED';

          return (
            <div
              key={order.id}
              className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm hover:shadow-md transition space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-4">
                <div>
                  <div className="flex items-center space-x-2">
                    <h3 className="text-base font-black text-gray-900">{order.restaurant_name}</h3>
                    <span className="text-xs text-gray-400 font-medium">• {order.order_number}</span>
                  </div>
                  <p className="text-xs text-gray-400 font-medium">
                    {new Date(order.created_at).toLocaleDateString()} at{' '}
                    {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <span
                    className={`px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider flex items-center space-x-1 ${
                      isDelivered
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : isCancelled
                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                        : 'bg-orange-50 text-orange-700 border border-orange-200 animate-pulse'
                    }`}
                  >
                    {isDelivered && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {isCancelled && <XCircle className="w-3.5 h-3.5" />}
                    {!isDelivered && !isCancelled && <Clock className="w-3.5 h-3.5" />}
                    <span>{order.status.replace(/_/g, ' ')}</span>
                  </span>
                </div>
              </div>

              {/* Items Summary */}
              <div className="text-xs text-gray-600 font-medium">
                {order.items?.map((it) => `${it.quantity}x ${it.item_name_snapshot}`).join(', ') || 'Delicious food items'}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="text-sm font-black text-gray-900">
                  Total: <span className="text-orange-600">₹{order.total_amount}</span>
                  <span className="text-xs text-gray-400 font-normal ml-1">({order.payment_method})</span>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handleReorder(order.id)}
                    className="px-3.5 py-2 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 font-bold text-xs transition flex items-center space-x-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reorder</span>
                  </button>

                  <Link
                    to={`/orders/${order.id}`}
                    className="px-3.5 py-2 rounded-xl bg-gray-900 hover:bg-black text-white font-bold text-xs transition flex items-center space-x-1 shadow-sm"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>Track / View</span>
                  </Link>

                  <Link
                    to={`/support?orderId=${order.id}`}
                    className="p-2 rounded-xl hover:bg-gray-100 text-gray-500 hover:text-gray-800 transition"
                    title="Get Help with Order"
                  >
                    <HelpCircle className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
