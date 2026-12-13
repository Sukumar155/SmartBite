import React from 'react';
import { IS_DEMO_MODE, useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import { Shield, Utensils, Bike, User } from 'lucide-react';

export const RoleSwitcher: React.FC = () => {
  const { user, quickSwitchRole, isLoading } = useAuth();

  if (!IS_DEMO_MODE) {
    return null;
  }

  const roles: { role: UserRole; label: string; icon: React.ReactNode; color: string }[] = [
    { role: 'CUSTOMER', label: 'Customer', icon: <User className="w-3.5 h-3.5" />, color: 'bg-orange-500 text-white' },
    { role: 'RESTAURANT_OWNER', label: 'Restaurant', icon: <Utensils className="w-3.5 h-3.5" />, color: 'bg-amber-600 text-white' },
    { role: 'DELIVERY_PARTNER', label: 'Delivery', icon: <Bike className="w-3.5 h-3.5" />, color: 'bg-emerald-600 text-white' },
    { role: 'ADMIN', label: 'Admin', icon: <Shield className="w-3.5 h-3.5" />, color: 'bg-indigo-600 text-white' },
  ];

  return (
    <div className="bg-slate-900 text-slate-100 text-xs py-1.5 px-4 shadow-md flex items-center justify-between border-b border-slate-800">
      <div className="flex items-center space-x-2">
        <span className="font-semibold text-slate-300">Demo Role Switcher:</span>
        <span className="text-slate-400 hidden sm:inline">Active Role:</span>
        <span className="font-bold text-orange-400">{user ? user.role : 'Guest'}</span>
        {user && <span className="text-slate-400">({user.name})</span>}
      </div>

      <div className="flex items-center space-x-1.5">
        {roles.map((r) => {
          const isActive = user?.role === r.role;
          return (
            <button
              key={r.role}
              disabled={isLoading || isActive}
              onClick={() => quickSwitchRole(r.role)}
              className={`flex items-center space-x-1 px-2.5 py-1 rounded transition-all font-medium text-xs ${
                isActive
                  ? `${r.color} shadow ring-2 ring-white/30 font-bold`
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              } ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {r.icon}
              <span className="hidden md:inline">{r.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
