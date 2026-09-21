import React from 'react';
import { useCart } from '../context/CartContext';
import { AlertTriangle, Trash2, X } from 'lucide-react';

export const CartConflictModal: React.FC = () => {
  const { pendingConflict, resolveConflict, restaurantName } = useCart();

  if (!pendingConflict) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-100 transform transition-all scale-100">
        <div className="flex items-center space-x-3 text-amber-600 mb-4">
          <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-gray-900">Replace items in cart?</h3>
            <p className="text-xs text-gray-500">Single-restaurant cart policy</p>
          </div>
        </div>

        <p className="text-sm text-gray-600 leading-relaxed mb-6">
          Your cart already contains delicious items from{' '}
          <strong className="text-gray-900 font-semibold">{restaurantName || 'another restaurant'}</strong>.
          SmartBite allows ordering from one restaurant per delivery to ensure food arrives fresh and piping hot.
        </p>

        <div className="flex flex-col sm:flex-row items-center gap-3">
          <button
            onClick={() => resolveConflict(false)}
            className="w-full sm:w-1/2 px-4 py-2.5 border border-gray-300 hover:bg-gray-50 text-gray-700 font-semibold text-sm rounded-xl transition"
          >
            Keep Existing Cart
          </button>
          <button
            onClick={() => resolveConflict(true)}
            className="w-full sm:w-1/2 px-4 py-2.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm rounded-xl shadow-md shadow-orange-500/30 flex items-center justify-center space-x-2 transition"
          >
            <Trash2 className="w-4 h-4" />
            <span>Reset & Add New</span>
          </button>
        </div>
      </div>
    </div>
  );
};
