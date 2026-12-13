import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Sparkles, EyeOff } from 'lucide-react';
import { api } from '../../api/client';
import { FitnessFoodRecommendationsResponse } from '../../types/fitness';
import { useAuth } from '../../context/AuthContext';

export const FitnessFoodSection: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<FitnessFoodRecommendationsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isDisabled, setIsDisabled] = useState(false);

  useEffect(() => {
    if (!user || user.role !== 'CUSTOMER') return;

    const fetchRecommendations = async () => {
      setIsLoading(true);
      try {
        const res = await api.get<FitnessFoodRecommendationsResponse>(
          '/fitness/food-recommendations'
        );
        setData(res);
      } catch (e) {
        // If not onboarded or error, gracefully don't show
      } finally {
        setIsLoading(false);
      }
    };

    fetchRecommendations();
  }, [user]);

  const handleDisable = async () => {
    try {
      await api.put('/fitness/food-preference', { enabled: false });
      setIsDisabled(true);
    } catch (e) {
      console.error(e);
    }
  };

  if (!user || user.role !== 'CUSTOMER' || isLoading || !data || !data.enabled || isDisabled || data.items.length === 0) {
    return null;
  }

  return (
    <div className="my-8 bg-gradient-to-br from-orange-50/60 via-amber-50/40 to-white border border-orange-200/80 rounded-3xl p-6 shadow-xs relative overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="p-1.5 rounded-lg bg-orange-100 text-orange-600">
              <Sparkles className="w-4 h-4" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-orange-700">
              Personalized Wellness Nutrition
            </span>
          </div>
          <h3 className="text-xl font-black text-gray-900 tracking-tight mt-1">
            Recommended for Your Fitness Goal
          </h3>
          {data.rationale && (
            <p className="text-xs text-gray-600 max-w-2xl mt-0.5 leading-relaxed">
              {data.rationale}
            </p>
          )}
        </div>

        <button
          onClick={handleDisable}
          className="text-[11px] font-semibold text-gray-400 hover:text-gray-600 flex items-center gap-1 transition self-start sm:self-center cursor-pointer"
          title="Disable fitness food recommendations"
        >
          <EyeOff className="w-3.5 h-3.5" /> Hide recommendations
        </button>
      </div>

      {/* Category Pills */}
      {data.categories && data.categories.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-5">
          {data.categories.map((cat, i) => (
            <span
              key={i}
              className="text-xs font-bold px-3 py-1 rounded-full bg-white border border-orange-200/80 text-orange-900 shadow-2xs"
            >
              {cat}
            </span>
          ))}
        </div>
      )}

      {/* Horizontal scrolling or grid of food items */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {data.items.slice(0, 4).map((item) => (
          <div
            key={item.id}
            className="bg-white rounded-2xl border border-gray-100 shadow-2xs overflow-hidden flex flex-col justify-between hover:shadow-md transition"
          >
            <div>
              {item.imageUrl && (
                <div className="h-32 w-full overflow-hidden relative">
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="w-full h-full object-cover"
                  />
                  <span
                    className={`absolute top-2 left-2 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      item.isVeg ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {item.isVeg ? 'VEG' : 'NON-VEG'}
                  </span>
                </div>
              )}
              <div className="p-3.5">
                <h4 className="text-sm font-bold text-gray-900 line-clamp-1">{item.name}</h4>
                <p className="text-[11px] text-gray-500 line-clamp-2 mt-0.5">
                  {item.description || 'Wholesome nutritious choice'}
                </p>
                <div className="mt-2 text-xs text-gray-400 font-medium">
                  {item.restaurantName}
                </div>
              </div>
            </div>

            <div className="px-3.5 pb-3.5 pt-2 border-t border-gray-50 flex items-center justify-between">
              <span className="text-sm font-black text-gray-900">₹{item.price}</span>
              <Link
                to={`/restaurant/${item.restaurantId}`}
                className="text-xs font-bold text-orange-600 hover:text-orange-700 hover:underline"
              >
                Order Item →
              </Link>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 pt-3 border-t border-orange-100/70 text-[10px] text-gray-400 flex items-center justify-between">
        <span>General nutritional wellness suggestions • Not clinical prescriptions</span>
        <Link to="/fitness" className="font-semibold text-orange-600 hover:underline">
          View Fitness Dashboard →
        </Link>
      </div>
    </div>
  );
};
