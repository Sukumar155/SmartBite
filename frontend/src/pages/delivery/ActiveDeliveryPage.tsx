import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Order, OrderStatus } from '../../types';
import { api } from '../../api/client';
import { MapView } from '../../components/MapView';
import {
  Store,
  MapPin,
  CheckCircle2,
  Bike,
  Package,
  Navigation,
  Phone,
  ArrowRight,
} from 'lucide-react';

export const ActiveDeliveryPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [simulatingLoc, setSimulatingLoc] = useState<boolean>(false);
  const navigate = useNavigate();

  const fetchOrder = async () => {
    try {
      const res: any = await api.get(`/orders/${id}`);
      if (res.success && res.order) {
        setOrder(res.order);
      }
    } catch (err) {
      console.error('Failed to load active delivery:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();
    const interval = setInterval(fetchOrder, 4000);
    return () => clearInterval(interval);
  }, [id]);

  const handleUpdateStatus = async (nextStatus: OrderStatus) => {
    try {
      const res: any = await api.put(`/delivery/orders/${id}/status`, {
        status: nextStatus,
      });

      if (res.success) {
        await fetchOrder();
        if (nextStatus === 'DELIVERED') {
          alert('Trip Completed! Earnings credited to your wallet.');
          navigate('/delivery/earnings');
        }
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update delivery status');
    }
  };

  const handleBroadcastGps = async () => {
    setSimulatingLoc(true);
    try {
      await api.post(`/delivery/orders/${id}/location`, {
        latitude: 12.9745,
        longitude: 77.6410,
        progressRatio: 0.7,
      });
      alert('Simulated Live GPS Location broadcasted to customer tracking map.');
    } catch (err: any) {
      alert(err.message || 'Failed to broadcast location');
    } finally {
      setSimulatingLoc(false);
    }
  };

  if (loading || !order) {
    return (
      <div className="py-20 text-center text-gray-500 animate-pulse">
        <p className="font-semibold">Loading navigation & delivery dispatch...</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-fadeIn">
      {/* Top Banner */}
      <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold text-gray-400">Order:</span>
          <span className="text-xs font-black text-gray-900 bg-gray-100 px-2 py-0.5 rounded ml-1">{order.order_number}</span>
          <h1 className="text-2xl font-black text-gray-900 mt-1">Live Delivery Navigation</h1>
          <p className="text-xs text-gray-500 font-medium">Payment Mode: <strong>{order.payment_method}</strong> ({order.payment_status})</p>
        </div>

        <button
          disabled={simulatingLoc}
          onClick={handleBroadcastGps}
          className="bg-slate-900 hover:bg-black text-white font-extrabold text-xs px-4 py-2.5 rounded-xl shadow transition flex items-center space-x-1.5 self-start"
        >
          <Navigation className="w-3.5 h-3.5 text-emerald-400" />
          <span>{simulatingLoc ? 'Broadcasting...' : 'Emit Live GPS Ping'}</span>
        </button>
      </div>

      {/* Map View */}
      <MapView
        restaurantName={order.restaurant_name || 'Restaurant'}
        customerAddress={order.delivery_address_snapshot.address_line1}
        deliveryPartnerName="You"
        orderStatus={order.status}
        etaMinutes={order.estimated_delivery_minutes}
      />

      {/* Address & Navigation Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Pickup Location */}
        <div className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-2">
          <div className="flex items-center space-x-2 text-orange-600 font-bold text-xs uppercase tracking-wider">
            <Store className="w-4 h-4" />
            <span>Pickup: {order.restaurant_name}</span>
          </div>
          <p className="text-xs text-gray-600 font-medium">{order.restaurant_address || '100 Feet Road, Indiranagar, Bengaluru'}</p>
        </div>

        {/* Drop-off Location */}
        <div className="bg-white rounded-3xl p-5 border border-gray-200/80 shadow-sm space-y-2">
          <div className="flex items-center space-x-2 text-blue-600 font-bold text-xs uppercase tracking-wider">
            <MapPin className="w-4 h-4" />
            <span>Drop Location (Customer)</span>
          </div>
          <p className="text-xs text-gray-600 font-medium">
            {order.delivery_address_snapshot.address_line1}, {order.delivery_address_snapshot.landmark && `${order.delivery_address_snapshot.landmark}, `}{order.delivery_address_snapshot.city}
          </p>
          {order.special_instructions && (
            <p className="text-[11px] text-orange-600 font-semibold bg-orange-50 p-2 rounded-xl">
              Customer Note: "{order.special_instructions}"
            </p>
          )}
        </div>
      </div>

      {/* Trip Milestone Actions Bar */}
      <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Update Trip Milestone</h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {order.status === 'READY_FOR_PICKUP' || order.status === 'PREPARING' || order.status === 'CONFIRMED' ? (
            <button
              onClick={() => handleUpdateStatus('PICKED_UP')}
              className="bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs py-3.5 px-4 rounded-xl shadow-md transition flex items-center justify-center space-x-2"
            >
              <Package className="w-4 h-4" />
              <span>1. Confirm Food Picked Up</span>
            </button>
          ) : null}

          {order.status === 'PICKED_UP' ? (
            <button
              onClick={() => handleUpdateStatus('OUT_FOR_DELIVERY')}
              className="bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs py-3.5 px-4 rounded-xl shadow-md transition flex items-center justify-center space-x-2"
            >
              <Bike className="w-4 h-4" />
              <span>2. Start Driving (Out for Delivery)</span>
            </button>
          ) : null}

          {order.status === 'OUT_FOR_DELIVERY' ? (
            <button
              onClick={() => handleUpdateStatus('DELIVERED')}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs py-3.5 px-4 rounded-xl shadow-md transition flex items-center justify-center space-x-2 col-span-full"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>3. Mark Order Successfully Delivered</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
