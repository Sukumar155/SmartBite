import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { Store, CheckCircle2, XCircle, AlertTriangle, MapPin } from 'lucide-react';

export const RestaurantApprovals: React.FC = () => {
  const [restaurants, setRestaurants] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchRestaurants = async () => {
    try {
      const res: any = await api.get('/admin/restaurants');
      if (res.success) {
        setRestaurants(res.restaurants || []);
      }
    } catch (err) {
      console.error('Failed to load restaurants for admin:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRestaurants();
  }, []);

  const handleApproveToggle = async (restaurantId: string, currentApproved: boolean) => {
    const nextApproved = !currentApproved;
    const reason = prompt(
      `Enter reason for ${nextApproved ? 'approving' : 'suspending'} this storefront:`
    );
    if (reason === null) return;

    try {
      const res: any = await api.put(`/admin/restaurants/${restaurantId}/approve`, {
        isApproved: nextApproved,
        reason: reason || 'Admin compliance check',
      });
      if (res.success) {
        alert(res.message);
        await fetchRestaurants();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update restaurant approval status');
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-slate-400 animate-pulse">
        <p className="font-semibold">Loading storefront onboarding requests...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 animate-fadeIn text-slate-100">
      <div>
        <h1 className="text-2xl font-black flex items-center space-x-2">
          <Store className="w-6 h-6 text-indigo-400" />
          <span>Restaurant Onboarding & Approvals</span>
        </h1>
        <p className="text-xs text-slate-400 font-medium">Verify FSSAI, kitchen details, and grant marketplace selling access (Rule 3 & 9)</p>
      </div>

      <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-700 text-slate-400 font-bold uppercase text-[10px] bg-slate-900/60">
              <tr>
                <th className="p-4">Storefront</th>
                <th className="p-4">Owner Contact</th>
                <th className="p-4">Location</th>
                <th className="p-4">Delivery Radius</th>
                <th className="p-4 text-center">Approval Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50 font-medium text-slate-300">
              {restaurants.map((r) => (
                <tr key={r.id} className="hover:bg-slate-700/30 transition">
                  <td className="p-4">
                    <div className="font-bold text-slate-100 text-sm">{r.name}</div>
                    <p className="text-[11px] text-slate-400">{r.cuisine_types?.join(', ')}</p>
                  </td>
                  <td className="p-4">
                    <div className="text-slate-200">{r.owner_name}</div>
                    <div className="text-[11px] text-slate-400">{r.owner_email} • {r.owner_phone}</div>
                  </td>
                  <td className="p-4">
                    <div>{r.city}</div>
                    <p className="text-[11px] text-slate-400 truncate max-w-xs">{r.address}</p>
                  </td>
                  <td className="p-4 font-bold text-slate-200">{r.delivery_radius_km} km</td>
                  <td className="p-4 text-center">
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                        r.is_approved
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                          : 'bg-amber-950 text-amber-300 border border-amber-700'
                      }`}
                    >
                      {r.is_approved ? 'APPROVED & ACTIVE' : 'PENDING APPROVAL'}
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    <button
                      onClick={() => handleApproveToggle(r.id, r.is_approved)}
                      className={`px-3.5 py-1.5 rounded-xl font-bold text-xs shadow transition ${
                        r.is_approved
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {r.is_approved ? 'Suspend Store' : 'Approve & Go Live'}
                    </button>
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
