import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Order, OrderStatus } from '../../types';
import { api } from '../../api/client';
import { MapView } from '../../components/MapView';
import {
  CheckCircle2,
  Clock,
  Bike,
  Store,
  MapPin,
  Star,
  Phone,
  HelpCircle,
  XCircle,
  MessageSquare,
} from 'lucide-react';

const ORDER_STEPS: { status: OrderStatus; label: string; desc: string }[] = [
  { status: 'PLACED', label: 'Order Placed', desc: 'Waiting for restaurant confirmation' },
  { status: 'CONFIRMED', label: 'Confirmed', desc: 'Restaurant accepted your order' },
  { status: 'PREPARING', label: 'Kitchen Preparing', desc: 'Chef is cooking your fresh meal' },
  { status: 'READY_FOR_PICKUP', label: 'Food Ready', desc: 'Packed and waiting for rider pickup' },
  { status: 'PICKED_UP', label: 'Picked Up', desc: 'Delivery partner has collected food' },
  { status: 'OUT_FOR_DELIVERY', label: 'Out for Delivery', desc: 'Rider is on the way to your address' },
  { status: 'DELIVERED', label: 'Delivered', desc: 'Enjoy your delicious meal!' },
];

export const OrderTrackingPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [showReviewModal, setShowReviewModal] = useState<boolean>(false);
  const [restRating, setRestRating] = useState<number>(5);
  const [restReview, setRestReview] = useState<string>('');
  const [riderRating, setRiderRating] = useState<number>(5);
  const [riderReview, setRiderReview] = useState<string>('');
  const [submittingReview, setSubmittingReview] = useState<boolean>(false);
  const [reviewSubmitted, setReviewSubmitted] = useState<boolean>(false);
  const navigate = useNavigate();

  const fetchOrder = async () => {
    try {
      const res: any = await api.get(`/orders/${id}`);
      if (res.success && res.order) {
        setOrder(res.order);
      }
    } catch (err) {
      console.error('Failed to load order:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrder();
    // Poll for live status & telemetry
    const interval = setInterval(fetchOrder, 4000);
    return () => clearInterval(interval);
  }, [id]);

  const handleCancelOrder = async () => {
    const reason = prompt('Please provide reason for cancellation:');
    if (!reason) return;

    try {
      const res: any = await api.post(`/orders/${id}/cancel`, { reason });
      if (res.success) {
        alert('Order has been cancelled.');
        fetchOrder();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to cancel order');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReview(true);
    try {
      const res: any = await api.post('/reviews', {
        orderId: id,
        restaurantRating: restRating,
        restaurantReview: restReview,
        deliveryRating: riderRating,
        deliveryReview: riderReview,
      });

      if (res.success) {
        setReviewSubmitted(true);
        setShowReviewModal(false);
        fetchOrder();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to submit review');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading || !order) {
    return (
      <div className="py-20 text-center text-gray-500 animate-pulse">
        <p className="font-semibold">Loading live order tracking & telemetry...</p>
      </div>
    );
  }

  const currentStepIndex = ORDER_STEPS.findIndex((s) => s.status === order.status);
  const isDelivered = order.status === 'DELIVERED';
  const isCancelled = order.status === 'CANCELLED' || order.status === 'FAILED' || order.status === 'REFUNDED';
  const canCancel = ['PLACED', 'CONFIRMED'].includes(order.status);

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-fadeIn">
      {/* Top Header */}
      <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-gray-400">Order ID:</span>
            <span className="text-xs font-black text-gray-900 bg-gray-100 px-2 py-0.5 rounded">{order.order_number}</span>
            <span className="text-xs text-gray-400">• {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          <h1 className="text-2xl font-black text-gray-900 mt-1">{order.restaurant_name}</h1>
          <p className="text-xs text-gray-500 font-medium">{order.delivery_address_snapshot.address_line1}, {order.delivery_address_snapshot.city}</p>
        </div>

        <div className="flex items-center space-x-3">
          {canCancel && (
            <button
              onClick={handleCancelOrder}
              className="text-xs font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 px-3.5 py-2 rounded-xl transition"
            >
              Cancel Order
            </button>
          )}

          <Link
            to={`/support?orderId=${order.id}`}
            className="text-xs font-bold text-gray-700 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3.5 py-2 rounded-xl transition flex items-center space-x-1"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Need Help?</span>
          </Link>
        </div>
      </div>

      {/* Map Telemetry View (when active or delivered) */}
      {!isCancelled && (
        <MapView
          restaurantName={order.restaurant_name || 'Restaurant'}
          customerAddress={order.delivery_address_snapshot.address_line1}
          deliveryPartnerName={order.delivery_partner_name || 'Assigned Partner'}
          orderStatus={order.status}
          etaMinutes={order.estimated_delivery_minutes}
        />
      )}

      {/* Status Timeline */}
      <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm space-y-6">
        <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider">Live Delivery Status</h2>

        {isCancelled ? (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 p-4 rounded-2xl flex items-center space-x-3">
            <XCircle className="w-6 h-6 text-rose-600 flex-shrink-0" />
            <div>
              <div className="font-bold text-sm">Order Status: {order.status}</div>
              <p className="text-xs mt-0.5">{order.cancellation_reason || 'This order was cancelled.'}</p>
            </div>
          </div>
        ) : (
          <div className="relative">
            {/* Step Pipeline */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {ORDER_STEPS.map((step, idx) => {
                const isPassed = currentStepIndex >= idx;
                const isCurrent = currentStepIndex === idx;

                return (
                  <div
                    key={step.status}
                    className={`p-3 rounded-2xl border transition flex flex-col justify-between ${
                      isCurrent
                        ? 'border-orange-500 bg-orange-50/50 shadow-md ring-2 ring-orange-400/30'
                        : isPassed
                        ? 'border-emerald-200 bg-emerald-50/30 text-emerald-800'
                        : 'border-gray-100 bg-gray-50 text-gray-400 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider">Step {idx + 1}</span>
                      {isPassed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-gray-300" />
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-gray-900">{step.label}</div>
                      <p className="text-[10px] text-gray-500 mt-0.5 leading-tight">{step.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Delivered Banner & Rating CTA */}
      {isDelivered && (
        <div className="bg-gradient-to-r from-emerald-500 to-teal-600 text-white rounded-3xl p-6 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <h3 className="text-lg font-black">Food Delivered! Hope you loved it 😋</h3>
            <p className="text-xs text-emerald-100 font-medium">Rate the restaurant and delivery partner to help our community.</p>
          </div>
          <button
            onClick={() => setShowReviewModal(true)}
            className="bg-white text-emerald-800 hover:bg-emerald-50 font-black text-xs px-6 py-3 rounded-xl shadow-md transition flex items-center space-x-2"
          >
            <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
            <span>{order.review ? 'Update Feedback' : 'Rate Order'}</span>
          </button>
        </div>
      )}

      {/* Order Item Details Card */}
      <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-gray-900 border-b border-gray-100 pb-3">
          Ordered Items & Immutable Bill
        </h3>

        <div className="space-y-3 divide-y divide-gray-100">
          {order.items?.map((it) => (
            <div key={it.id} className="pt-3 first:pt-0 flex items-center justify-between text-xs">
              <div className="flex items-center space-x-2">
                <div
                  className={`w-3 h-3 border ${
                    it.is_veg_snapshot ? 'border-emerald-600' : 'border-rose-700'
                  } flex items-center justify-center p-0.5 rounded-sm`}
                >
                  <div className={`w-1 h-1 rounded-full ${it.is_veg_snapshot ? 'bg-emerald-600' : 'bg-rose-700'}`} />
                </div>
                <span className="font-bold text-gray-900">{it.item_name_snapshot}</span>
                <span className="text-gray-400">× {it.quantity}</span>
              </div>
              <span className="font-bold text-gray-900">₹{it.subtotal}</span>
            </div>
          ))}
        </div>

        <div className="border-t border-gray-200 pt-3 space-y-1.5 text-xs text-gray-600">
          <div className="flex justify-between">
            <span>Payment Method</span>
            <span className="font-bold text-gray-900">{order.payment_method} ({order.payment_status})</span>
          </div>
          <div className="flex justify-between font-black text-sm text-gray-900 pt-1 border-t border-gray-100">
            <span>Total Paid</span>
            <span className="text-orange-600">₹{order.total_amount}</span>
          </div>
        </div>
      </div>

      {/* Post-Delivery Rating Modal */}
      {showReviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-gray-900">Rate Your Experience</h3>

            <form onSubmit={handleSubmitReview} className="space-y-4">
              {/* Restaurant Rating */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700">Restaurant Food Quality (1-5 Stars)</label>
                <div className="flex items-center space-x-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setRestRating(star)}
                      className="p-1 hover:scale-110 transition"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          star <= restRating ? 'fill-amber-400 text-amber-400' : 'text-gray-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  placeholder="Share feedback on taste, packing, quantity..."
                  value={restReview}
                  onChange={(e) => setRestReview(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                />
              </div>

              {/* Delivery Partner Rating */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-gray-700">Delivery Partner Service (1-5 Stars)</label>
                <div className="flex items-center space-x-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setRiderRating(star)}
                      className="p-1 hover:scale-110 transition"
                    >
                      <Star
                        className={`w-6 h-6 ${
                          star <= riderRating ? 'fill-amber-400 text-amber-400' : 'text-gray-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  placeholder="Politeness, speed, contactless delivery..."
                  value={riderReview}
                  onChange={(e) => setRiderReview(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-medium"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowReviewModal(false)}
                  className="w-1/2 border border-gray-300 text-gray-700 text-xs font-bold py-2.5 rounded-xl hover:bg-gray-50"
                >
                  Skip
                </button>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="w-1/2 bg-orange-500 text-white text-xs font-bold py-2.5 rounded-xl shadow-md hover:bg-orange-600 disabled:opacity-50"
                >
                  {submittingReview ? 'Submitting...' : 'Submit Ratings'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
