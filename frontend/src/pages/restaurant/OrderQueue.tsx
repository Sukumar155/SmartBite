import React, { useState, useEffect } from 'react';
import { Order, OrderStatus } from '../../types';
import { api } from '../../api/client';
import {
  Clock,
  CheckCircle2,
  ChefHat,
  Package,
  Bike,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

export const OrderQueue: React.FC = () => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchOrders = async () => {
    try {
      const res: any = await api.get('/restaurants/operator/orders');
      if (res.success && res.orders) {
        setOrders(res.orders);
      }
    } catch (err) {
      console.error('Failed to load restaurant orders:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    const interval = setInterval(fetchOrders, 4000);
    return () => clearInterval(interval);
  }, []);

  const handleUpdateStatus = async (orderId: string, nextStatus: OrderStatus) => {
    setUpdatingId(orderId);
    try {
      const res: any = await api.put(`/restaurants/operator/orders/${orderId}/status`, {
        status: nextStatus,
      });
      if (res.success) {
        await fetchOrders();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update order status');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleRejectOrder = async (orderId: string) => {
    const reason = prompt('Reason for rejecting order (e.g. Kitchen overloaded / items out of stock):');
    if (!reason) return;

    setUpdatingId(orderId);
    try {
      const res: any = await api.put(`/restaurants/operator/orders/${orderId}/status`, {
        status: 'CANCELLED',
        reason,
      });
      if (res.success) {
        await fetchOrders();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to reject order');
    } finally {
      setUpdatingId(null);
    }
  };

  const activeOrders = orders.filter(
    (o) => !['DELIVERED', 'CANCELLED', 'FAILED', 'REFUNDED'].includes(o.status)
  );

  const pastOrders = orders.filter((o) =>
    ['DELIVERED', 'CANCELLED', 'FAILED', 'REFUNDED'].includes(o.status)
  );

  return (
    <div className="space-y-6 pb-20 animate-fadeIn">
      <div className="flex items-center justify-between border-b border-gray-200 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 flex items-center space-x-2">
            <ChefHat className="w-6 h-6 text-orange-500" />
            <span>Kitchen Order Queue</span>
          </h1>
          <p className="text-xs text-gray-500 font-medium">Real-time incoming orders and kitchen lifecycle progression</p>
        </div>

        <button
          onClick={fetchOrders}
          className="p-2 bg-white border border-gray-200 rounded-xl text-gray-600 hover:text-orange-500 hover:bg-gray-50 transition"
          title="Refresh orders"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Active Orders Section */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center space-x-2">
          <Clock className="w-4 h-4 text-orange-500" />
          <span>Active In-Progress Orders ({activeOrders.length})</span>
        </h2>

        {activeOrders.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 text-center border border-gray-200/80 shadow-sm">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-gray-800">All caught up!</h3>
            <p className="text-xs text-gray-400 mt-0.5">No active orders in the queue right now.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeOrders.map((order) => {
              const isUpdating = updatingId === order.id;

              return (
                <div
                  key={order.id}
                  className="bg-white rounded-3xl p-6 border-2 border-orange-100 shadow-md space-y-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                      <div>
                        <span className="text-sm font-black text-gray-900">{order.order_number}</span>
                        <p className="text-[11px] text-gray-400 font-medium">
                          Placed at {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>

                      <span className="bg-orange-500 text-white text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full shadow-sm">
                        {order.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    {/* Customer Info */}
                    <div className="text-xs text-gray-600 bg-gray-50 p-2.5 rounded-xl space-y-0.5">
                      <p><strong>Customer:</strong> {order.delivery_address_snapshot.label || 'Home'}</p>
                      {order.special_instructions && (
                        <p className="text-orange-600 font-semibold">Note: "{order.special_instructions}"</p>
                      )}
                    </div>

                    {/* Items List */}
                    <div className="space-y-2 text-xs">
                      {order.items?.map((it) => (
                        <div key={it.id} className="flex justify-between items-center font-medium">
                          <div className="flex items-center space-x-2">
                            <span className="font-black text-gray-900 bg-orange-100 text-orange-800 px-1.5 py-0.5 rounded text-[11px]">
                              {it.quantity}x
                            </span>
                            <span className="text-gray-800 font-bold">{it.item_name_snapshot}</span>
                          </div>
                          <span className="text-gray-500">₹{it.subtotal}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Action Transition Buttons */}
                  <div className="pt-3 border-t border-gray-100 flex items-center gap-2">
                    {order.status === 'CONFIRMED' || order.status === 'PLACED' ? (
                      <>
                        <button
                          disabled={isUpdating}
                          onClick={() => handleUpdateStatus(order.id, 'PREPARING')}
                          className="flex-1 bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs py-2.5 rounded-xl shadow-md transition flex items-center justify-center space-x-1"
                        >
                          <ChefHat className="w-3.5 h-3.5" />
                          <span>Start Cooking (Preparing)</span>
                        </button>
                        <button
                          disabled={isUpdating}
                          onClick={() => handleRejectOrder(order.id)}
                          className="px-3 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 font-bold text-xs rounded-xl transition"
                        >
                          Reject
                        </button>
                      </>
                    ) : order.status === 'PREPARING' ? (
                      <button
                        disabled={isUpdating}
                        onClick={() => handleUpdateStatus(order.id, 'READY_FOR_PICKUP')}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs py-3 rounded-xl shadow-md transition flex items-center justify-center space-x-1.5"
                      >
                        <Package className="w-4 h-4" />
                        <span>Food Packed (Ready for Pickup)</span>
                      </button>
                    ) : order.status === 'READY_FOR_PICKUP' ? (
                      <div className="w-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold p-3 rounded-xl flex items-center justify-center space-x-2">
                        <Bike className="w-4 h-4 text-amber-600 animate-pulse" />
                        <span>Waiting for delivery partner to pickup</span>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Past Completed / Cancelled Orders */}
      <div className="space-y-4 pt-6 border-t border-gray-200">
        <h2 className="text-sm font-bold text-gray-700 uppercase tracking-wider">
          Completed & Past Orders ({pastOrders.length})
        </h2>

        <div className="bg-white rounded-3xl border border-gray-200 overflow-hidden shadow-sm">
          <div className="divide-y divide-gray-100 text-xs">
            {pastOrders.slice(0, 10).map((o) => (
              <div key={o.id} className="p-4 flex items-center justify-between">
                <div>
                  <span className="font-bold text-gray-900">{o.order_number}</span>
                  <p className="text-[11px] text-gray-400">
                    {new Date(o.created_at).toLocaleDateString()} • {o.items?.length || 0} items
                  </p>
                </div>
                <div className="flex items-center space-x-4">
                  <span className="font-black text-gray-900">₹{o.total_amount}</span>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                      o.status === 'DELIVERED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {o.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
