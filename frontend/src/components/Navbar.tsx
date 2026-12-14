import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAddresses } from '../context/AddressContext';
import { useCart } from '../context/CartContext';
import {
  ShoppingBag,
  MapPin,
  ChevronDown,
  LogOut,
  Utensils,
  Bike,
  Shield,
  HelpCircle,
  Clock,
  Activity,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const { defaultAddress } = useAddresses();
  const { itemCount } = useCart();
  const navigate = useNavigate();

  const isGuestOrCustomer = !user || user.role === 'CUSTOMER';
  const locationTarget = user?.role === 'CUSTOMER' ? '/addresses' : '/login';

  let locationTitle = 'Indiranagar';
  let locationDetails = 'Indiranagar, Bengaluru';

  if (user?.role === 'CUSTOMER') {
    if (defaultAddress) {
      locationTitle = (defaultAddress.label || 'Home').trim();
      const parts = [
        defaultAddress.address_line1,
        defaultAddress.locality || defaultAddress.landmark,
        defaultAddress.city,
        defaultAddress.state,
        defaultAddress.postal_code,
      ]
        .map((part) => part?.trim())
        .filter((part): part is string => Boolean(part));

      // Keep distinct comma-separated components cleanly in order
      const uniqueParts: string[] = [];
      for (const part of parts) {
        if (!uniqueParts.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
          uniqueParts.push(part);
        }
      }
      locationDetails = uniqueParts.join(', ');
    } else {
      locationTitle = 'Add address';
      locationDetails = 'Set your delivery address';
    }
  }

  return (
    <header className="sticky top-0 z-40 w-full bg-white border-b border-gray-200 shadow-sm">
      <div className="w-full px-4">
        <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-x-4 gap-y-2 min-h-16 py-2">
          {/* Left: Brand Logo + Swiggy/Zomato Style Location Control */}
          <div className="flex items-center gap-4 sm:gap-6 min-w-0 flex-1">
            <Link to="/" className="flex items-center space-x-2 flex-shrink-0">
              <div className="w-10 h-10 bg-orange-500 rounded-xl flex items-center justify-center text-white shadow-md shadow-orange-500/30">
                <Utensils className="w-6 h-6" />
              </div>
              <div className="flex flex-col">
                <span className="text-xl font-black tracking-tight text-gray-900">
                  Smart<span className="text-orange-500">Bite</span>
                </span>
                <span className="text-[10px] text-gray-400 font-semibold tracking-wider -mt-1">
                  FRESH • FAST • LOCAL
                </span>
              </div>
            </Link>

            {isGuestOrCustomer && (
              <Link
                to={locationTarget}
                title={`${locationTitle} — ${locationDetails}`}
                className="order-3 basis-full md:order-none md:basis-auto md:flex-1 min-w-0 px-2.5 py-1.5 rounded-xl hover:bg-gray-50 transition group"
              >
                <div className="flex items-center gap-1 min-w-0">
                  <MapPin className="w-4 h-4 text-orange-500 flex-shrink-0" />
                  <span className="text-xs sm:text-sm font-extrabold text-gray-900 group-hover:text-orange-600 truncate">
                    {locationTitle}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-gray-700 group-hover:text-orange-600 flex-shrink-0" />
                </div>
                <p className="text-[11px] sm:text-xs text-gray-500 font-medium leading-snug truncate xl:whitespace-normal xl:overflow-visible xl:text-clip">
                  {locationDetails}
                </p>
              </Link>
            )}
          </div>

          {/* Right: Role Navigation + User Profile + Logout */}
          <div className="flex items-center space-x-3 sm:space-x-4 flex-shrink-0 ml-auto">
            {user?.role === 'RESTAURANT_OWNER' && (
              <nav className="flex items-center space-x-2 sm:space-x-3 text-sm font-medium whitespace-nowrap">
                <Link to="/restaurant" className="text-gray-700 hover:text-orange-600 px-3 py-1.5 rounded-lg hover:bg-orange-50">
                  Dashboard
                </Link>
                <Link to="/restaurant/queue" className="text-gray-700 hover:text-orange-600 px-3 py-1.5 rounded-lg hover:bg-orange-50">
                  Live Orders
                </Link>
                <Link to="/restaurant/menu" className="text-gray-700 hover:text-orange-600 px-3 py-1.5 rounded-lg hover:bg-orange-50">
                  Menu Manager
                </Link>
              </nav>
            )}

            {user?.role === 'DELIVERY_PARTNER' && (
              <nav className="flex items-center space-x-2 sm:space-x-3 text-sm font-medium whitespace-nowrap">
                <Link to="/delivery" className="text-gray-700 hover:text-emerald-600 px-3 py-1.5 rounded-lg hover:bg-emerald-50 flex items-center space-x-1">
                  <Bike className="w-4 h-4 text-emerald-600" />
                  <span>Feed</span>
                </Link>
                <Link to="/delivery/earnings" className="text-gray-700 hover:text-emerald-600 px-3 py-1.5 rounded-lg hover:bg-emerald-50">
                  Earnings
                </Link>
              </nav>
            )}

            {user?.role === 'ADMIN' && (
              <nav className="flex items-center space-x-2 sm:space-x-3 text-sm font-medium whitespace-nowrap">
                <Link to="/admin" className="text-gray-700 hover:text-indigo-600 px-3 py-1.5 rounded-lg hover:bg-indigo-50 flex items-center space-x-1">
                  <Shield className="w-4 h-4 text-indigo-600" />
                  <span>Analytics</span>
                </Link>
                <Link to="/admin/restaurants" className="text-gray-700 hover:text-indigo-600 px-3 py-1.5 rounded-lg hover:bg-indigo-50">
                  Storefronts
                </Link>
                <Link to="/admin/partners" className="text-gray-700 hover:text-indigo-600 px-3 py-1.5 rounded-lg hover:bg-indigo-50">
                  Partners
                </Link>
                <Link to="/admin/orders" className="text-gray-700 hover:text-indigo-600 px-3 py-1.5 rounded-lg hover:bg-indigo-50">
                  Orders
                </Link>
                <Link to="/admin/coupons" className="text-gray-700 hover:text-indigo-600 px-3 py-1.5 rounded-lg hover:bg-indigo-50">
                  Coupons
                </Link>
                <Link to="/admin/support" className="text-gray-700 hover:text-indigo-600 px-3 py-1.5 rounded-lg hover:bg-indigo-50">
                  Support
                </Link>
              </nav>
            )}

            {/* Customer specific links */}
            {isGuestOrCustomer && (
              <div className="flex items-center space-x-2 sm:space-x-3 whitespace-nowrap">
                <Link
                  to="/fitness"
                  className="fitness-glow-btn flex items-center space-x-1.5 bg-gradient-to-r from-emerald-500 via-teal-500 to-lime-500 hover:from-emerald-400 hover:via-teal-400 hover:to-lime-400 text-white font-extrabold text-xs sm:text-sm px-3 sm:px-4 py-2 rounded-xl transition transform hover:-translate-y-0.5 border border-white/30"
                  title="Smart Fitness Monitor"
                >
                  <Activity className="w-4 h-4 text-white drop-shadow" />
                  <span>Fitness</span>
                </Link>

                <Link
                  to="/orders"
                  className="flex items-center space-x-1 text-gray-700 hover:text-orange-500 font-medium text-sm px-2.5 py-1.5 rounded-lg hover:bg-gray-100 transition"
                >
                  <Clock className="w-4 h-4" />
                  <span className="hidden sm:inline">Orders</span>
                </Link>

                <Link
                  to="/addresses"
                  className="flex items-center space-x-1 text-gray-700 hover:text-orange-500 font-medium text-sm px-2.5 py-1.5 rounded-lg hover:bg-gray-100 transition"
                >
                  <MapPin className="w-4 h-4" />
                  <span className="hidden sm:inline">Addresses</span>
                </Link>

                <Link
                  to="/support"
                  className="flex items-center space-x-1 text-gray-700 hover:text-orange-500 font-medium text-sm px-2.5 py-1.5 rounded-lg hover:bg-gray-100 transition"
                >
                  <HelpCircle className="w-4 h-4" />
                  <span className="hidden sm:inline">Help</span>
                </Link>

                <Link
                  to="/cart"
                  className="relative flex items-center space-x-1 bg-orange-50 text-orange-600 hover:bg-orange-100 px-3 py-2 rounded-xl font-bold text-sm transition"
                >
                  <ShoppingBag className="w-5 h-5" />
                  <span className="hidden sm:inline">Cart</span>
                  {itemCount > 0 && (
                    <span className="bg-orange-600 text-white text-[11px] font-extrabold w-5 h-5 rounded-full flex items-center justify-center">
                      {itemCount}
                    </span>
                  )}
                </Link>
              </div>
            )}

            {/* User Profile / Auth buttons */}
            {user ? (
              <div className="flex items-center space-x-2 pl-2 border-l border-gray-200 whitespace-nowrap">
                <div className="flex flex-col text-right hidden lg:block">
                  <span className="text-xs font-bold text-gray-800">{user.name}</span>
                  <span className="text-[10px] text-gray-400 capitalize">{user.role.toLowerCase().replace('_', ' ')}</span>
                </div>
                <button
                  onClick={async () => {
                    await logout();
                    navigate('/');
                  }}
                  title="Logout"
                  className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center space-x-2 whitespace-nowrap">
                <Link
                  to="/login"
                  className="text-sm font-semibold text-gray-700 hover:text-orange-500 px-3 py-1.5"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  className="text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white px-4 py-1.5 rounded-lg shadow-sm transition"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
