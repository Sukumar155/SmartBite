import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { HelpCircle, CheckCircle2, Clock, MessageSquare } from 'lucide-react';

export const SupportTicketManager: React.FC = () => {
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchTickets = async () => {
    try {
      const res: any = await api.get('/support/admin');
      if (res.success) {
        setTickets(res.tickets || []);
      }
    } catch (err) {
      console.error('Failed to load tickets for admin:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTickets();
  }, []);

  const handleResolveTicket = async (ticketId: string) => {
    const resolutionNotes = prompt('Enter resolution notes for the customer:');
    if (!resolutionNotes) return;

    try {
      const res: any = await api.put(`/support/admin/${ticketId}`, {
        status: 'RESOLVED',
        resolutionNotes,
      });
      if (res.success) {
        alert('Ticket marked as resolved and customer notified.');
        await fetchTickets();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to update ticket');
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-slate-400 animate-pulse">
        <p className="font-semibold">Loading support tickets backlog...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 animate-fadeIn text-slate-100">
      <div>
        <h1 className="text-2xl font-black flex items-center space-x-2">
          <HelpCircle className="w-6 h-6 text-indigo-400" />
          <span>Customer Support Triage & Resolution</span>
        </h1>
        <p className="text-xs text-slate-400 font-medium">Investigate customer disputes, order delays, and provide resolutions (Rule 9)</p>
      </div>

      <div className="bg-slate-800/80 border border-slate-700/80 rounded-3xl shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-700 text-slate-400 font-bold uppercase text-[10px] bg-slate-900/60">
              <tr>
                <th className="p-4">Ticket</th>
                <th className="p-4">Customer</th>
                <th className="p-4">Category</th>
                <th className="p-4">Issue Description</th>
                <th className="p-4 text-center">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50 font-medium text-slate-300">
              {tickets.map((tkt) => (
                <tr key={tkt.id} className="hover:bg-slate-700/30 transition">
                  <td className="p-4">
                    <span className="font-bold text-slate-100">{tkt.ticket_number}</span>
                    {tkt.order_number && <p className="text-[10px] text-slate-400">Order: {tkt.order_number}</p>}
                  </td>
                  <td className="p-4">
                    <div>{tkt.customer_name}</div>
                    <div className="text-[10px] text-slate-400">{tkt.customer_phone}</div>
                  </td>
                  <td className="p-4 font-bold text-slate-200">{tkt.issue_type.replace(/_/g, ' ')}</td>
                  <td className="p-4">
                    <div className="font-bold text-slate-200">{tkt.subject}</div>
                    <p className="text-[11px] text-slate-400 max-w-xs">{tkt.description}</p>
                  </td>
                  <td className="p-4 text-center">
                    <span
                      className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                        tkt.status === 'RESOLVED'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                          : 'bg-amber-950 text-amber-300 border border-amber-700'
                      }`}
                    >
                      {tkt.status}
                    </span>
                  </td>
                  <td className="p-4 text-right">
                    {tkt.status !== 'RESOLVED' ? (
                      <button
                        onClick={() => handleResolveTicket(tkt.id)}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow transition"
                      >
                        Resolve Ticket
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 font-medium">Closed</span>
                    )}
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
