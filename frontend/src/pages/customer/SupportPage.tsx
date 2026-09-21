import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { SupportTicket, Order } from '../../types';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import {
  HelpCircle,
  MessageSquare,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Plus,
} from 'lucide-react';

export const SupportPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const preselectedOrderId = searchParams.get('orderId') || '';

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(!!preselectedOrderId);

  const [issueType, setIssueType] = useState<string>('ORDER_DELAYED');
  const [orderId, setOrderId] = useState<string>(preselectedOrderId);
  const [subject, setSubject] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const navigate = useNavigate();

  const fetchData = async () => {
    try {
      const [ticketsRes, ordersRes]: any = await Promise.all([
        api.get('/support/my-tickets'),
        api.get('/orders'),
      ]);

      if (ticketsRes.success) setTickets(ticketsRes.tickets || []);
      if (ordersRes.success) setMyOrders(ordersRes.orders || []);
    } catch (err) {
      console.error('Failed to load support tickets:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) {
      navigate('/login');
      return;
    }
    fetchData();
  }, [user]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res: any = await api.post('/support', {
        orderId: orderId || undefined,
        issueType,
        subject,
        description,
        priority: 'MEDIUM',
      });

      if (res.success) {
        setShowCreateModal(false);
        setSubject('');
        setDescription('');
        await fetchData();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to submit ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-200 pb-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 flex items-center space-x-2">
            <HelpCircle className="w-6 h-6 text-orange-500" />
            <span>SmartBite Support Center</span>
          </h1>
          <p className="text-xs text-gray-500 font-medium">Get assistance with order delays, missing items, or refunds</p>
        </div>

        <button
          onClick={() => setShowCreateModal(true)}
          className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-md flex items-center space-x-2 self-start transition"
        >
          <Plus className="w-4 h-4" />
          <span>Raise New Ticket</span>
        </button>
      </div>

      {/* Tickets List */}
      {loading ? (
        <div className="py-20 text-center text-gray-500 animate-pulse">
          <p className="font-semibold">Loading support tickets...</p>
        </div>
      ) : tickets.length === 0 ? (
        <div className="py-16 text-center max-w-md mx-auto bg-white rounded-3xl p-8 border border-gray-200 shadow-sm">
          <MessageSquare className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-gray-800">No active support tickets</h3>
          <p className="text-xs text-gray-500 mt-1">If you have any issues with your orders or payments, we are here to help!</p>
        </div>
      ) : (
        <div className="space-y-4">
          {tickets.map((tkt) => (
            <div
              key={tkt.id}
              className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
                <div className="flex items-center space-x-2">
                  <span className="font-extrabold text-xs text-gray-900 bg-gray-100 px-2 py-0.5 rounded">{tkt.ticket_number}</span>
                  <span className="text-xs font-bold text-gray-600">{tkt.subject}</span>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider self-start sm:self-auto ${
                    tkt.status === 'RESOLVED'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {tkt.status}
                </span>
              </div>

              <p className="text-xs text-gray-600 leading-relaxed font-medium">{tkt.description}</p>

              {tkt.resolution_notes && (
                <div className="bg-emerald-50/60 border border-emerald-100 p-3 rounded-2xl text-xs text-emerald-900">
                  <span className="font-extrabold block text-emerald-800">Admin Resolution Response:</span>
                  <p className="mt-0.5">{tkt.resolution_notes}</p>
                </div>
              )}

              <div className="text-[11px] text-gray-400 font-medium flex items-center justify-between pt-2">
                <span>Issue Type: {tkt.issue_type.replace(/_/g, ' ')}</span>
                <span>Raised on {new Date(tkt.created_at).toLocaleDateString()}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Ticket Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-gray-900">Create Support Ticket</h3>

            <form onSubmit={handleCreateTicket} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Related Order (Optional)</label>
                <select
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                >
                  <option value="">-- None / General Query --</option>
                  {myOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.order_number} ({o.restaurant_name}) - ₹{o.total_amount}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Issue Category</label>
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                >
                  <option value="ORDER_DELAYED">Order Delayed / Slow Delivery</option>
                  <option value="WRONG_ITEMS">Wrong Items Received</option>
                  <option value="MISSING_ITEMS">Missing Items in Package</option>
                  <option value="FOOD_QUALITY">Food Quality / Spillage</option>
                  <option value="PAYMENT_ISSUE">Payment / Refund Issue</option>
                  <option value="OTHER">Other Support Query</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Subject</label>
                <input
                  type="text"
                  required
                  placeholder="Brief summary of issue"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-gray-600 uppercase">Description</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Please describe what went wrong in detail..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="w-1/2 border border-gray-300 text-gray-700 text-xs font-bold py-2.5 rounded-xl hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-1/2 bg-orange-500 text-white text-xs font-bold py-2.5 rounded-xl shadow-md hover:bg-orange-600 disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
