import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { Bike, CheckCircle2, XCircle, ShieldCheck } from 'lucide-react';

export const PartnerVerifications: React.FC = () => {
  const [partners, setPartners] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchPartners = async () => {
    try {
      const res: any = await api.get('/admin/partners');
      if (res.success) {
        setPartners(res.partners || []);
      }
    } catch (err) {
      console.error('Failed to load partners:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPartners();
  }, []);

  const handleVerifyToggle = async (partnerId: string, currentVerified: boolean) => {
    const nextVerified = !currentVerified;
    const reason = prompt(
      `Enter verification audit reason for ${nextVerified ? 'verifying' : 'unverifying'} partner:`
    );
    if (reason === null) return;

    try {
      const res: any = await api.put(`/admin/partners/${partnerId}/verify`, {
        isVerified: nextVerified,
        reason: reason || 'Admin KYC check complete',
      });
      if (res.success) {
        alert(res.message);
        await fetchPartners();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update partner verification status');
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-slate-400 animate-pulse">
        <p className="font-semibold">Loading delivery partner profiles...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 animate-fadeIn text-slate-100">
      <div>
        <h1 className="text-2xl font-black flex items-center space-x-2">
          <Bike className="w-6 h-6 text-indigo-400" />
          <span>Delivery Partner Verification Gate</span>
        </h1>
        <p className="text-xs text-slate-400 font-medium">Verify driver licenses, vehicle registration, and background checks</p>
      </div>

      <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-700 text-slate-400 font-bold uppercase text-[10px] bg-slate-900/60">
              <tr>
                <th className="p-4">Partner Name</th>
                <th className="p-4">Email & Phone</th>
                <th className="p-4">Trips Completed</th>
                <th className="p-4">Total Earnings (₹)</th>
                <th className="p-4 text-center">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50 font-medium text-slate-300">
              {partners.map((p) => (
                <tr key={p.id} className="hover:bg-slate-700/30 transition">
                  <td className="p-4 font-bold text-slate-100 text-sm">{p.name}</td>
                  <td className="p-4">
                    <div>{p.email}</div>
                    <div className="text-[11px] text-slate-400">{p.phone}</div>
                  </td>
                  <td className="p-4 font-bold text-slate-200">{p.completed_deliveries || 0}</td>
                  <td className="p-4 font-black text-emerald-400">₹{Number(p.total_earnings || 0).toFixed(2)}</td>
                  <td className="p-4 text-center">
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                        p.is_verified
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                          : 'bg-amber-950 text-amber-300 border border-amber-700'
                      }`}
                    >
                      {p.is_verified ? 'VERIFIED PARTNER' : 'UNVERIFIED (GATED)'}
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    <button
                      onClick={() => handleVerifyToggle(p.id, p.is_verified)}
                      className={`px-3.5 py-1.5 rounded-xl font-bold text-xs shadow transition ${
                        p.is_verified
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      {p.is_verified ? 'Revoke Verification' : 'Verify & Enable Payouts'}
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
