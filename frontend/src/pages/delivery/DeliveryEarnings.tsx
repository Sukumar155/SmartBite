import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import {
  DollarSign,
  Bike,
  CheckCircle2,
  Calendar,
  MapPin,
  TrendingUp,
} from 'lucide-react';

export const DeliveryEarnings: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const fetchEarnings = async () => {
      try {
        const res: any = await api.get('/delivery/earnings');
        if (res.success) {
          setData(res);
        }
      } catch (err) {
        console.error('Failed to load earnings:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchEarnings();
  }, []);

  if (loading) {
    return (
      <div className="py-20 text-center text-gray-500 animate-pulse">
        <p className="font-semibold">Loading partner earnings & trip log...</p>
      </div>
    );
  }

  const summary = data?.summary || { total_earnings: 0, completed_deliveries: 0, total_distance_km: 0 };
  const history = data?.history || [];

  return (
    <div className="space-y-6 pb-20 animate-fadeIn">
      <div>
        <h1 className="text-2xl font-black text-gray-900">Partner Earnings & Trips</h1>
        <p className="text-xs text-gray-500 font-medium">India-First instant payout calculation (₹40 Base + ₹12/km)</p>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm space-y-1">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Total Payout</span>
          <div className="text-3xl font-black text-emerald-600">₹{Number(summary.total_earnings).toFixed(2)}</div>
          <span className="text-[11px] text-gray-400">Available for direct UPI bank transfer</span>
        </div>

        <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm space-y-1">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Completed Trips</span>
          <div className="text-3xl font-black text-gray-900">{summary.completed_deliveries}</div>
          <span className="text-[11px] text-gray-400">100% On-time fulfillment</span>
        </div>

        <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm space-y-1">
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Total Distance</span>
          <div className="text-3xl font-black text-blue-600">{Number(summary.total_distance_km).toFixed(1)} km</div>
          <span className="text-[11px] text-gray-400">Covered across deliveries</span>
        </div>
      </div>

      {/* Trip Log */}
      <div className="space-y-4">
        <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Trip History</h2>

        <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden divide-y divide-gray-100">
          {history.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-400">No completed delivery trips yet.</div>
          ) : (
            history.map((trip: any) => (
              <div key={trip.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="font-black text-gray-900">{trip.order_number}</span>
                    <span className="text-gray-400">• {trip.restaurant_name}</span>
                  </div>
                  <p className="text-[11px] text-gray-400 mt-0.5">
                    {new Date(trip.created_at).toLocaleDateString()} • {trip.distance_km} km distance
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end space-x-4">
                  <span className="font-black text-sm text-emerald-600">₹{trip.estimated_earnings}</span>
                  <span className="bg-emerald-50 text-emerald-700 font-extrabold text-[10px] px-2.5 py-1 rounded-full uppercase">
                    {trip.status}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
