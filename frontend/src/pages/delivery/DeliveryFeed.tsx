import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import {
  Bike,
  MapPin,
  Store,
  DollarSign,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Navigation,
} from 'lucide-react';

export const DeliveryFeed: React.FC = () => {
  const { user } = useAuth();
  const [feed, setFeed] = useState<any[]>([]);
  const [activeOrder, setActiveOrder] = useState<any | null>(null);
  const [isVerified, setIsVerified] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const navigate = useNavigate();

  const fetchFeed = async () => {
    try {
      const res: any = await api.get('/delivery/feed');
      if (res.success) {
        setIsVerified(res.isVerified);
        setActiveOrder(res.activeOrder);
        setFeed(res.feed || []);
      }
    } catch (err: any) {
      if (err.statusCode === 403) {
        setIsVerified(false);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFeed();
    const interval = setInterval(fetchFeed, 4000);
    return () => clearInterval(interval);
  }, []);

  const handleAcceptAssignment = async (assignmentId: string) => {
    setAcceptingId(assignmentId);
    try {
      const res: any = await api.post(`/delivery/accept/${assignmentId}`);
      if (res.success) {
        await fetchFeed();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to accept assignment');
    } finally {
      setAcceptingId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-gray-500 animate-pulse">
        <p className="font-semibold">Loading delivery partner assignments...</p>
      </div>
    );
  }

  // Verification Gate Check
  if (!isVerified) {
    return (
      <div className="max-w-2xl mx-auto bg-white rounded-3xl p-8 border border-amber-200 shadow-sm text-center space-y-4 animate-fadeIn">
        <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-gray-900">Partner Verification Required</h2>
        <p className="text-xs text-gray-600 leading-relaxed max-w-md mx-auto">
          Your delivery partner account is currently pending administrative vehicle and driving license verification.
          Once approved by admin, you will receive real-time delivery assignments here.
        </p>
        <div className="bg-amber-50 text-amber-800 text-xs font-bold py-2 px-4 rounded-xl inline-block">
          KYC & Vehicle Check In Progress
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 animate-fadeIn">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-gray-200 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 flex items-center space-x-2">
            <Bike className="w-6 h-6 text-emerald-600" />
            <span>Delivery Request Feed</span>
          </h1>
          <p className="text-xs text-gray-500 font-medium">Accept high-paying delivery trips in your area</p>
        </div>

        <button
          onClick={fetchFeed}
          className="p-2 bg-white border border-gray-200 rounded-xl text-gray-600 hover:text-emerald-600 transition"
          title="Refresh Feed"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Active In-Progress Assignment Banner */}
      {activeOrder && (
        <div className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-3xl p-6 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-500/40 pb-3">
            <div>
              <span className="bg-white/20 text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full">
                Active Assignment: {activeOrder.status.replace(/_/g, ' ')}
              </span>
              <h2 className="text-xl font-black mt-1">Order {activeOrder.order_number}</h2>
            </div>
            <div className="text-right">
              <span className="text-xs text-emerald-200 font-medium">Estimated Payout</span>
              <div className="text-2xl font-black">₹{activeOrder.estimated_earnings}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-emerald-100">
            <div className="flex items-center space-x-2">
              <Store className="w-4 h-4 text-emerald-300" />
              <span><strong>Pickup:</strong> {activeOrder.restaurant_name} ({activeOrder.restaurant_address})</span>
            </div>
            <div className="flex items-center space-x-2">
              <MapPin className="w-4 h-4 text-emerald-300" />
              <span><strong>Drop:</strong> {activeOrder.delivery_address_snapshot?.address_line1 || 'Customer Address'}</span>
            </div>
          </div>

          <div className="flex items-center space-x-3 pt-2">
            <Link
              to={`/delivery/orders/${activeOrder.id}`}
              className="w-full bg-white text-emerald-800 hover:bg-emerald-50 font-black text-xs py-3 rounded-xl shadow-md transition text-center flex items-center justify-center space-x-2"
            >
              <Navigation className="w-4 h-4" />
              <span>Open Navigation & Update Status →</span>
            </Link>
          </div>
        </div>
      )}

      {/* Available Requests Grid */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
          Available Delivery Requests ({feed.length})
        </h2>

        {feed.length === 0 ? (
          <div className="bg-white rounded-3xl p-10 text-center border border-gray-200/80 shadow-sm">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-gray-800">No open requests right now</h3>
            <p className="text-xs text-gray-400 mt-0.5">New orders in your radius will pop up automatically.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {feed.map((req) => {
              const isAccepting = acceptingId === req.assignment_id;

              return (
                <div
                  key={req.assignment_id}
                  className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm hover:shadow-md transition flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                      <div>
                        <span className="text-xs font-black text-gray-900">{req.order_number}</span>
                        <p className="text-[11px] text-gray-400 font-medium">Trip: ~{req.distance_km} km</p>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] text-gray-400 uppercase font-extrabold block">Your Payout</span>
                        <span className="text-lg font-black text-emerald-600">₹{req.estimated_earnings}</span>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs text-gray-600 font-medium">
                      <div className="flex items-center space-x-2">
                        <Store className="w-4 h-4 text-orange-500 flex-shrink-0" />
                        <span className="truncate"><strong>Pickup:</strong> {req.restaurant_name}</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <MapPin className="w-4 h-4 text-blue-500 flex-shrink-0" />
                        <span className="truncate"><strong>Drop:</strong> {req.customer_landmark || req.customer_city || 'Indiranagar'}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    disabled={isAccepting || !!activeOrder}
                    onClick={() => handleAcceptAssignment(req.assignment_id)}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs py-3 rounded-xl shadow-md transition flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Bike className="w-4 h-4" />
                    <span>{isAccepting ? 'Accepting...' : activeOrder ? 'Complete Current Delivery First' : `Accept Trip • ₹${req.estimated_earnings}`}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
