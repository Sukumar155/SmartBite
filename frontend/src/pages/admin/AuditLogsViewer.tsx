import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { FileText, ShieldCheck, Search } from 'lucide-react';

export const AuditLogsViewer: React.FC = () => {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<string>('');

  const fetchAudits = async () => {
    try {
      const res: any = await api.get('/admin/audits');
      if (res.success) {
        setLogs(res.logs || []);
      }
    } catch (err) {
      console.error('Failed to load audit logs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAudits();
  }, []);

  if (loading) {
    return (
      <div className="py-20 text-center text-slate-400 animate-pulse">
        <p className="font-semibold">Loading cryptographic audit log stream...</p>
      </div>
    );
  }

  const filteredLogs = filter
    ? logs.filter(
        (l) =>
          l.action.toLowerCase().includes(filter.toLowerCase()) ||
          l.entity.toLowerCase().includes(filter.toLowerCase()) ||
          l.reason?.toLowerCase().includes(filter.toLowerCase())
      )
    : logs;

  return (
    <div className="space-y-6 pb-20 animate-fadeIn text-slate-100">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-black flex items-center space-x-2">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <span>Immutable Platform Audit Logs</span>
          </h1>
          <p className="text-xs text-slate-400 font-medium">Compliance Rule 9: Every admin, refund, approval, and moderation action is audited</p>
        </div>

        <div className="relative w-full sm:w-64">
          <input
            type="text"
            placeholder="Filter by action, entity..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-100 font-medium focus:ring-2 focus:ring-indigo-500 placeholder-slate-500"
          />
        </div>
      </div>

      <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-700 text-slate-400 font-bold uppercase text-[10px] bg-slate-900/60">
              <tr>
                <th className="p-4">Timestamp (UTC)</th>
                <th className="p-4">Actor</th>
                <th className="p-4">Action</th>
                <th className="p-4">Target Entity</th>
                <th className="p-4">Reason / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50 font-medium text-slate-300">
              {filteredLogs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-700/30 transition">
                  <td className="p-4 text-slate-400 whitespace-nowrap">
                    {new Date(l.created_at).toLocaleString()}
                  </td>
                  <td className="p-4">
                    <span className="font-bold text-slate-200">{l.actor_name || l.actor_role}</span>
                    <span className="block text-[10px] text-slate-500">{l.actor_email}</span>
                  </td>
                  <td className="p-4">
                    <span className="bg-indigo-950 text-indigo-300 border border-indigo-700 px-2 py-0.5 rounded font-black text-[10px]">
                      {l.action}
                    </span>
                  </td>
                  <td className="p-4">
                    <span className="font-bold text-slate-200">{l.entity}</span>
                    <span className="block text-[10px] text-slate-500">ID: {l.entity_id}</span>
                  </td>
                  <td className="p-4 text-slate-300 max-w-sm">
                    {l.reason || 'Routine administrative operation'}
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
