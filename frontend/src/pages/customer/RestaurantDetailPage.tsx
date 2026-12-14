import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Restaurant, FoodItem, Category, Coupon } from '../../types';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useAddresses, getEffectiveCoordinates } from '../../context/AddressContext';
import {
  Star,
  Clock,
  MapPin,
  Tag,
  Plus,
  Minus,
  ShoppingBag,
  Info,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Flame,
  ShieldAlert,
  X,
} from 'lucide-react';

interface ItemSafetyMeta {
  allergenStatus: 'unknown' | 'known';
  allergens: string[] | null;
  matchedAllergens: string[];
  hasAllergyConflict: boolean;
  warningMessage: string | null;
}

export const RestaurantDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { defaultAddress } = useAddresses();
  const { latitude, longitude } = getEffectiveCoordinates(defaultAddress);
  const { items, addItem, updateItemQuantity, itemCount, totals } = useCart();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<FoodItem[]>([]);
  const [offers, setOffers] = useState<Coupon[]>([]);
  const [recommendedItems, setRecommendedItems] = useState<FoodItem[]>([]);
  const [itemSafetyMap, setItemSafetyMap] = useState<Record<string, ItemSafetyMeta>>({});
  const [userAllergies, setUserAllergies] = useState<string[]>([]);
  const [hasFitnessProfile, setHasFitnessProfile] = useState<boolean>(false);
  const [suggestionsEnabled, setSuggestionsEnabled] = useState<boolean>(false);
  const [pendingAllergyConfirm, setPendingAllergyConfirm] = useState<{
    item: FoodItem;
    reason: string;
    nextQty: number;
    existingCartItemId?: string;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  useEffect(() => {
    const fetchDetail = async () => {
      setLoading(true);
      try {
        const res: any = await api.get(`/restaurants/${id}?lat=${latitude}&lng=${longitude}`);
        if (res.success) {
          setRestaurant(res.restaurant);
          setCategories(res.categories || []);
          setMenuItems(res.menuItems || []);
          setOffers(res.offers || []);
        }

        if (user?.role === 'CUSTOMER') {
          try {
            const recRes: any = await api.get(`/fitness/restaurants/${id}/recommendations`);
            if (recRes.success) {
              setHasFitnessProfile(Boolean(recRes.hasProfile));
              setSuggestionsEnabled(Boolean(recRes.suggestionsEnabled));
              setRecommendedItems(recRes.recommendedItems || []);
              setItemSafetyMap(recRes.itemSafetyMap || {});
              setUserAllergies(recRes.userAllergies || []);
            }
          } catch {
            // Silent fallback if customer profile not initialized yet
          }
        } else {
          setRecommendedItems([]);
          setItemSafetyMap({});
          setUserAllergies([]);
        }
      } catch (err) {
        console.error('Failed to load restaurant details:', err);
      } finally {
        setLoading(false);
      }
    };

    if (id) fetchDetail();
  }, [id, latitude, longitude, user?.id, user?.role]);

  if (loading || !restaurant) {
    return (
      <div className="py-20 text-center text-gray-500 animate-pulse">
        <div className="h-64 bg-gray-200 rounded-3xl mb-6 max-w-4xl mx-auto" />
        <p className="font-semibold">Loading menu & freshest deals...</p>
      </div>
    );
  }

  const getItemQuantity = (foodId: string) => {
    const it = items.find((c) => c.food_item_id === foodId);
    return it ? it.quantity : 0;
  };

  const getSafetyFor = (item: FoodItem): ItemSafetyMeta => {
    const meta = itemSafetyMap[item.id];
    if (meta) return meta;
    const isUnknown = item.allergens === null || item.allergens === undefined || item.allergen_status === 'unknown';
    return {
      allergenStatus: isUnknown ? 'unknown' : 'known',
      allergens: isUnknown ? null : item.allergens || [],
      matchedAllergens: [],
      hasAllergyConflict: false,
      warningMessage:
        isUnknown && userAllergies.length > 0
          ? 'Allergen information for this dish is unknown — confirm directly with the restaurant.'
          : null,
    };
  };

  const handleSafeAdd = (item: FoodItem, existingCartItemId?: string, nextQty = 1) => {
    if (!restaurant) return;
    const safety = getSafetyFor(item);
    const shouldWarn =
      safety.hasAllergyConflict ||
      (userAllergies.length > 0 && safety.allergenStatus === 'unknown');

    if (shouldWarn) {
      const reason = safety.hasAllergyConflict
        ? `This item lists ${safety.matchedAllergens.join(', ')}, which matches your saved allergy profile.`
        : 'Allergen data for this dish is unknown (not verified). Never assume an unlisted dish is allergen-free.';
      setPendingAllergyConfirm({ item, reason, nextQty, existingCartItemId });
      return;
    }

    if (existingCartItemId) {
      updateItemQuantity(existingCartItemId, nextQty);
    } else {
      addItem(restaurant.id, item.id, 1);
    }
  };

  const renderFoodCard = (item: FoodItem, isRecommendedCard = false) => {
    if (!restaurant) return null;
    const qty = getItemQuantity(item.id);
    const safety = getSafetyFor(item);
    const ingredients = item.ingredients || [];

    return (
      <div
        key={`${isRecommendedCard ? 'rec-' : ''}${item.id}`}
        className={`rounded-2xl p-4 sm:p-5 border shadow-sm hover:shadow-md transition flex justify-between gap-4 ${
          safety.hasAllergyConflict
            ? 'bg-rose-50/40 border-rose-200'
            : isRecommendedCard
            ? 'bg-gradient-to-br from-emerald-50/60 via-white to-orange-50/30 border-emerald-200'
            : 'bg-white border-gray-200/80'
        }`}
      >
        {/* Left Details */}
        <div className="flex-1 space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {/* Veg / Non-Veg Indicator Icon */}
            <div
              className={`w-4 h-4 border ${
                item.is_veg ? 'border-emerald-600' : 'border-rose-700'
              } flex items-center justify-center p-0.5 rounded-sm`}
            >
              <div
                className={`w-2 h-2 rounded-full ${
                  item.is_veg ? 'bg-emerald-600' : 'bg-rose-700'
                }`}
              />
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
              {item.is_veg ? 'Pure Veg' : 'Non-Veg'}
            </span>
            {typeof item.approx_calories === 'number' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                <Flame className="w-3 h-3 text-amber-600" />~{item.approx_calories} kcal
              </span>
            )}
            {isRecommendedCard && item.recommendationReason && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                <Sparkles className="w-3 h-3" /> {item.recommendationReason}
              </span>
            )}
          </div>

          <h3 className="text-base font-bold text-gray-900">{item.name}</h3>
          <div className="text-sm font-extrabold text-gray-900">₹{item.price}</div>
          {item.description && (
            <p className="text-xs text-gray-500 font-medium line-clamp-2 leading-relaxed">
              {item.description}
            </p>
          )}

          {ingredients.length > 0 && (
            <p className="text-[11px] text-gray-500">
              <span className="font-semibold text-gray-600">Ingredients:</span>{' '}
              {ingredients.join(', ')}
            </p>
          )}

          {/* Allergen Badge (Unknown vs Known; NEVER label unknown as safe) */}
          <div>
            {safety.allergenStatus === 'unknown' ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                <AlertTriangle className="w-3 h-3 text-amber-700" />
                Allergens: Unknown — confirm with restaurant
              </span>
            ) : safety.hasAllergyConflict ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                <ShieldAlert className="w-3 h-3 text-rose-600" />
                Allergy alert: matches {safety.matchedAllergens.join(', ')}
              </span>
            ) : safety.allergens && safety.allergens.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 border border-gray-200">
                <Info className="w-3 h-3 text-gray-500" />
                Contains: {safety.allergens.join(', ')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                No common listed allergens (confirm if sensitive)
              </span>
            )}
          </div>
        </div>

        {/* Right Image & Add to Cart Stepper */}
        <div className="relative flex flex-col items-center justify-between w-28 sm:w-32 flex-shrink-0">
          <div className="w-full h-24 sm:h-28 rounded-xl overflow-hidden bg-gray-100">
            <img
              src={item.image_url || 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&auto=format&fit=crop'}
              alt={item.name}
              className="w-full h-full object-cover"
            />
          </div>

          {/* Add / Quantity Stepper Button */}
          <div className="absolute -bottom-2 w-24">
            {qty === 0 ? (
              <button
                disabled={!item.is_available || !restaurant.isCurrentlyOrderable}
                onClick={() => handleSafeAdd(item)}
                className="w-full bg-white hover:bg-orange-50 text-orange-600 border border-orange-200 font-extrabold text-xs py-1.5 px-3 rounded-lg shadow-md hover:shadow-lg transition flex items-center justify-center space-x-1 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{item.is_available ? 'ADD' : 'SOLD OUT'}</span>
              </button>
            ) : (
              <div className="w-full bg-orange-500 text-white font-extrabold text-xs py-1 px-2 rounded-lg shadow-md flex items-center justify-between">
                <button
                  onClick={() => {
                    const cartItem = items.find((c) => c.food_item_id === item.id);
                    if (cartItem) updateItemQuantity(cartItem.id, qty - 1);
                  }}
                  className="p-1 hover:bg-orange-600 rounded"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span>{qty}</span>
                <button
                  onClick={() => {
                    const cartItem = items.find((c) => c.food_item_id === item.id);
                    if (cartItem) handleSafeAdd(item, cartItem.id, qty + 1);
                  }}
                  className="p-1 hover:bg-orange-600 rounded"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const filteredItems = selectedCategory === 'ALL'
    ? menuItems
    : menuItems.filter((it) => it.category_id === selectedCategory);

  return (
    <div className="space-y-8 pb-24 animate-fadeIn">
      {/* Restaurant Header Card */}
      <div className="bg-white rounded-3xl overflow-hidden border border-gray-200 shadow-sm">
        <div className="relative h-64 sm:h-72 bg-gray-900">
          <img
            src={restaurant.image_url || 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1000&auto=format&fit=crop'}
            alt={restaurant.name}
            className="w-full h-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

          <div className="absolute bottom-6 left-6 right-6 text-white space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bg-emerald-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow">
                {restaurant.isCurrentlyOrderable ? 'OPEN FOR ORDERS' : 'UNAVAILABLE'}
              </span>
              <span className="bg-white/20 backdrop-blur-md text-white text-xs font-semibold px-3 py-1 rounded-full">
                {restaurant.cuisine_types.join(' • ')}
              </span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-black">{restaurant.name}</h1>
            <p className="text-xs sm:text-sm text-gray-200">{restaurant.description}</p>
          </div>
        </div>

        {/* Quick Stats Bar */}
        <div className="p-4 sm:p-6 bg-white border-t border-gray-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-center divide-x divide-gray-100">
          <div>
            <div className="flex items-center justify-center space-x-1 text-gray-900 font-extrabold text-sm sm:text-base">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <span>{restaurant.avg_rating}</span>
            </div>
            <span className="text-[11px] text-gray-400 font-medium">({restaurant.rating_count} reviews)</span>
          </div>

          <div>
            <div className="flex items-center justify-center space-x-1 text-gray-900 font-extrabold text-sm sm:text-base">
              <Clock className="w-4 h-4 text-orange-500" />
              <span>{restaurant.etaMinutes || 25} Mins</span>
            </div>
            <span className="text-[11px] text-gray-400 font-medium">Estimated Delivery</span>
          </div>

          <div>
            <div className="flex items-center justify-center space-x-1 text-gray-900 font-extrabold text-sm sm:text-base">
              <MapPin className="w-4 h-4 text-blue-500" />
              <span>{restaurant.distanceKm} km</span>
            </div>
            <span className="text-[11px] text-gray-400 font-medium">{restaurant.address}</span>
          </div>

          <div>
            <div className="text-gray-900 font-extrabold text-sm sm:text-base">₹{restaurant.min_order_amount}</div>
            <span className="text-[11px] text-gray-400 font-medium">Min Order Amount</span>
          </div>
        </div>
      </div>

      {/* Available Coupon Offers Carousel */}
      {offers.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-gray-800 uppercase tracking-wider flex items-center space-x-2">
            <Tag className="w-4 h-4 text-orange-500" />
            <span>Available Deals & Coupons</span>
          </h3>

          <div className="flex items-center space-x-3 overflow-x-auto pb-2">
            {offers.map((coupon) => (
              <div
                key={coupon.code}
                className="flex-shrink-0 bg-gradient-to-r from-orange-50 to-amber-50 border border-orange-200/80 rounded-2xl p-3.5 flex items-center space-x-3 shadow-sm"
              >
                <div className="w-9 h-9 rounded-xl bg-orange-500 text-white flex items-center justify-center font-black text-xs">
                  %
                </div>
                <div>
                  <div className="font-extrabold text-xs text-orange-700 uppercase tracking-wider">{coupon.code}</div>
                  <p className="text-[11px] text-gray-600 font-medium">
                    {coupon.discount_type === 'PERCENTAGE' && `${coupon.discount_value}% OFF up to ₹${coupon.max_discount_amount || 100}`}
                    {coupon.discount_type === 'FLAT' && `Flat ₹${coupon.discount_value} OFF`}
                    {coupon.discount_type === 'FREE_DELIVERY' && `FREE Delivery on ₹${coupon.min_order_amount}+`}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recommended for You Section (Privacy-safe, customer-only, strictly excludes allergy conflicts) */}
      {user?.role === 'CUSTOMER' && hasFitnessProfile && suggestionsEnabled && (
        <div className="bg-gradient-to-br from-emerald-50/70 via-white to-orange-50/40 rounded-3xl p-5 sm:p-6 border border-emerald-200/80 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg sm:text-xl font-black text-gray-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-600" />
                Recommended for you
              </h2>
              <p className="text-xs text-gray-600 mt-0.5">
                Tailored privately to your fitness goal & diet. Items matching your allergies or unknown allergens are excluded. Restaurants never see your health profile.
              </p>
            </div>
            <Link
              to="/fitness/profile"
              className="text-xs font-bold text-emerald-700 hover:underline"
            >
              Manage allergies & preferences →
            </Link>
          </div>

          {recommendedItems.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {recommendedItems.map((item) => renderFoodCard(item, true))}
            </div>
          ) : (
            <p className="text-xs text-gray-600 bg-white/80 rounded-2xl p-3 border border-emerald-100">
              No dishes matched all of your current dietary, preference, and allergen filters. Browse the full menu below and confirm allergens with the restaurant if needed.
            </p>
          )}
        </div>
      )}

      {/* Categories Filter Tabs & Full Menu */}
      <div className="space-y-3">
        <h2 className="text-lg font-black text-gray-900">Full Menu</h2>
        <div className="sticky top-16 z-20 bg-gray-50/95 backdrop-blur-md py-3 flex items-center space-x-2 overflow-x-auto">
          <button
            onClick={() => setSelectedCategory('ALL')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition ${
              selectedCategory === 'ALL'
                ? 'bg-gray-900 text-white shadow-md'
                : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            All Items ({menuItems.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition ${
                selectedCategory === cat.id
                  ? 'bg-gray-900 text-white shadow-md'
                  : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Food Items List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredItems.map((item) => renderFoodCard(item, false))}
      </div>

      {/* Allergen Warning & Confirmation Modal */}
      {pendingAllergyConfirm && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 text-rose-700">
                <ShieldAlert className="w-6 h-6 shrink-0" />
                <h3 className="text-base font-black text-gray-900">
                  Allergy & Ingredient Check
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingAllergyConfirm(null)}
                className="p-1 text-gray-400 hover:text-gray-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-1.5 text-xs text-rose-900">
              <p className="font-bold">{pendingAllergyConfirm.item.name}</p>
              <p>{pendingAllergyConfirm.reason}</p>
              <p className="font-bold pt-1">
                Please confirm directly with the restaurant regarding ingredients, cross-contact, and preparation before eating.
              </p>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingAllergyConfirm(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const pending = pendingAllergyConfirm;
                  setPendingAllergyConfirm(null);
                  if (pending.existingCartItemId) {
                    updateItemQuantity(pending.existingCartItemId, pending.nextQty);
                  } else {
                    addItem(restaurant.id, pending.item.id, 1);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs"
              >
                I Understand, Add Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Bottom Cart Bar when items are present */}
      {itemCount > 0 && (
        <div className="fixed bottom-4 left-4 right-4 max-w-2xl mx-auto z-40 animate-slideUp">
          <Link
            to="/cart"
            className="bg-emerald-600 hover:bg-emerald-700 text-white p-4 rounded-2xl shadow-2xl flex items-center justify-between border border-emerald-500/30 transition transform hover:-translate-y-0.5"
          >
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-700 flex items-center justify-center font-black text-sm">
                {itemCount}
              </div>
              <div>
                <div className="text-xs uppercase font-bold tracking-wider text-emerald-200">
                  {itemCount} {itemCount === 1 ? 'Item' : 'Items'} added
                </div>
                <div className="text-base font-black">₹{totals.totalAmount} (incl. taxes & fees)</div>
              </div>
            </div>

            <div className="flex items-center space-x-1.5 font-bold text-sm bg-white text-emerald-700 px-4 py-2 rounded-xl shadow-sm">
              <ShoppingBag className="w-4 h-4" />
              <span>View Cart</span>
            </div>
          </Link>
        </div>
      )}
    </div>
  );
};
