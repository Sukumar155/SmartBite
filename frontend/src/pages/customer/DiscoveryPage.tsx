import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Restaurant } from '../../types';
import { api } from '../../api/client';
import { useAddresses, getEffectiveCoordinates } from '../../context/AddressContext';
import { Search, Star, Clock, MapPin, Sparkles, Filter, Activity, ArrowRight } from 'lucide-react';
import { FitnessFoodSection } from '../../components/fitness/FitnessFoodSection';

export const DiscoveryPage: React.FC = () => {
  const { defaultAddress } = useAddresses();
  const { latitude, longitude } = getEffectiveCoordinates(defaultAddress);
  const activeCity = defaultAddress?.city?.trim() || 'Bengaluru';
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [selectedCuisine, setSelectedCuisine] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('rating');

  const cuisines = ['All', 'Biryani', 'South Indian', 'North Indian', 'Healthy Bowls', 'Chettinad', 'Breakfast'];

  useEffect(() => {
    const fetchRestaurants = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.append('lat', String(latitude));
        params.append('lng', String(longitude));
        params.append('city', activeCity);
        if (search) params.append('search', search);
        if (selectedCuisine && selectedCuisine !== 'All') params.append('cuisine', selectedCuisine);
        params.append('sortBy', sortBy);

        const res: any = await api.get(`/restaurants/discover?${params.toString()}`);
        if (res.success) {
          setRestaurants(res.restaurants || []);
        }
      } catch (err) {
        console.error('Failed to load restaurants:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchRestaurants();
  }, [search, selectedCuisine, sortBy, latitude, longitude, activeCity]);

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Hero Banner with India-first tagline */}
      <div className="relative rounded-3xl bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500 p-8 sm:p-12 text-white overflow-hidden shadow-xl shadow-orange-500/20">
        <div className="relative z-10 max-w-2xl space-y-4">
          <div className="inline-flex items-center space-x-2 bg-white/20 backdrop-blur-md px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-4 h-4 text-amber-200" />
            <span>Superfast Meal Delivery in {activeCity}</span>
          </div>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
            Crave it? Get it hot at your doorstep.
          </h1>
          <p className="text-orange-100 text-sm sm:text-base font-medium">
            Authentic Biryanis, sizzling Kebabs, crispy Dosas, and homestyle curries delivered in minutes.
          </p>

          {/* Search Bar inside Hero */}
          <div className="relative pt-2">
            <div className="flex items-center bg-white rounded-2xl shadow-lg p-2 text-gray-800">
              <Search className="w-5 h-5 text-gray-400 ml-3 mr-2" />
              <input
                type="text"
                placeholder="Search restaurants, cuisines, or dishes..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-transparent px-2 py-2 text-sm sm:text-base font-medium focus:outline-none placeholder-gray-400"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="px-3 text-xs text-gray-400 hover:text-gray-600 font-bold"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Decorative Background Blob */}
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-white/10 rounded-l-full transform translate-x-12 hidden lg:block" />
      </div>

      {/* Smart Fitness Monitor Hero Callout Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 p-6 sm:p-7 text-white shadow-lg shadow-emerald-600/20 border border-emerald-400/30 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center space-x-2 bg-white/20 backdrop-blur-sm px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider">
            <Activity className="w-3.5 h-3.5 text-lime-200" />
            <span>Smart Fitness Monitor</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">
            Pair Delicious Meals with Everyday Wellness
          </h2>
          <p className="text-xs sm:text-sm text-emerald-50 font-medium leading-relaxed">
            Set gentle daily step goals, track hydration and sleep, get allergy-aware dish matches, and follow interactive wellness check-ins at your own pace.
          </p>
        </div>

        <Link
          to="/fitness"
          className="inline-flex items-center justify-center space-x-2 bg-white hover:bg-emerald-50 text-emerald-700 font-extrabold text-xs sm:text-sm px-5 py-3 rounded-2xl shadow-md transition flex-shrink-0"
        >
          <Activity className="w-4 h-4 text-emerald-600" />
          <span>Open Smart Fitness</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Goal-aligned Fitness Food Recommendations (conditionally shown for customers) */}
      <FitnessFoodSection />

      {/* Filter & Sort Controls */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        {/* Cuisine Pills */}
        <div className="flex items-center space-x-2 overflow-x-auto pb-2 sm:pb-0 w-full sm:w-auto">
          {cuisines.map((c) => {
            const isSelected = selectedCuisine === c || (!selectedCuisine && c === 'All');
            return (
              <button
                key={c}
                onClick={() => setSelectedCuisine(c === 'All' ? '' : c)}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition ${
                  isSelected
                    ? 'bg-orange-500 text-white shadow-md shadow-orange-500/30'
                    : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>

        {/* Sort selector & Veg Filter */}
        <div className="flex items-center space-x-3 self-end sm:self-auto">
          <div className="flex items-center space-x-2 bg-white border border-gray-200 px-3 py-1.5 rounded-xl text-xs font-semibold text-gray-700">
            <Filter className="w-3.5 h-3.5 text-gray-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="rating">Top Rated (Default)</option>
              <option value="distance">Nearest Distance</option>
              <option value="delivery_time">Fastest Delivery</option>
            </select>
          </div>
        </div>
      </div>

      {/* Restaurant Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm animate-pulse space-y-3">
              <div className="h-44 bg-gray-200 rounded-xl" />
              <div className="h-5 bg-gray-200 rounded w-2/3" />
              <div className="h-4 bg-gray-100 rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : restaurants.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-3xl border border-gray-200 p-8 space-y-3">
          <MapPin className="w-12 h-12 text-orange-300 mx-auto" />
          {!search && (!selectedCuisine || selectedCuisine === 'All') ? (
            <>
              <h3 className="text-lg font-bold text-gray-900">We don&apos;t deliver here yet</h3>
              <p className="text-sm text-gray-500 max-w-md mx-auto">
                No SmartBite partner kitchens are available for <strong>{activeCity}</strong> yet.
                Switch or add another saved address to explore nearby restaurants.
              </p>
              <div>
                <Link
                  to="/addresses"
                  className="inline-flex items-center space-x-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow transition"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Change Delivery Address</span>
                </Link>
              </div>
            </>
          ) : (
            <>
              <h3 className="text-lg font-bold text-gray-800">No restaurants match your filter</h3>
              <p className="text-sm text-gray-500 mt-1">
                Try searching for a different cuisine or resetting your filters.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {restaurants.map((rest) => (
            <Link
              key={rest.id}
              to={`/restaurant/${rest.id}`}
              className="group bg-white rounded-2xl overflow-hidden border border-gray-200/80 shadow-sm hover:shadow-xl hover:border-orange-200 transition duration-300 flex flex-col"
            >
              {/* Image & Badges */}
              <div className="relative h-48 overflow-hidden bg-gray-100">
                <img
                  src={rest.image_url || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=600&auto=format&fit=crop'}
                  alt={rest.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />

                {/* Serviceability & ETA badge */}
                <div className="absolute top-3 right-3 flex items-center space-x-1.5">
                  {rest.isCurrentlyOrderable ? (
                    <span className="bg-emerald-500 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-full shadow-md flex items-center space-x-1">
                      <Clock className="w-3 h-3" />
                      <span>{rest.etaMinutes || 25} MINS</span>
                    </span>
                  ) : (
                    <span className="bg-red-500 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-full shadow-md">
                      CLOSED / OUT OF RADIUS
                    </span>
                  )}
                </div>

                {/* Rating Badge */}
                <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-md px-2.5 py-1 rounded-lg flex items-center space-x-1 shadow-sm text-gray-900 font-extrabold text-xs">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  <span>{rest.avg_rating}</span>
                  <span className="text-gray-400 font-medium">({rest.rating_count})</span>
                </div>
              </div>

              {/* Content */}
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-base font-bold text-gray-900 group-hover:text-orange-600 transition">
                    {rest.name}
                  </h3>
                  <p className="text-xs text-gray-500 font-medium truncate mt-0.5">
                    {rest.cuisine_types?.join(', ') || 'Multi-cuisine'}
                  </p>
                </div>

                <div className="pt-4 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500 font-medium mt-3">
                  <div className="flex items-center space-x-1">
                    <MapPin className="w-3.5 h-3.5 text-gray-400" />
                    <span>{rest.distanceKm} km • {rest.city}</span>
                  </div>
                  <span className="font-semibold text-gray-700">Min ₹{rest.min_order_amount}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

const UtensilsIcon = (props: any) => (
  <svg {...props} fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
  </svg>
);
