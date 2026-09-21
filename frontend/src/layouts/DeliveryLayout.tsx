import React from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { RoleSwitcher } from '../components/RoleSwitcher';
import { Bike, DollarSign } from 'lucide-react';

export const DeliveryLayout: React.FC = () => {
  const location = useLocation();

  const navLinks = [
    { to: '/delivery', label: 'Delivery Feed & Orders', icon: <Bike className="w-4 h-4" /> },
    { to: '/delivery/earnings', label: 'Earnings & Trip History', icon: <DollarSign className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-gray-900 font-sans">
      <RoleSwitcher />
      <Navbar />
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex items-center space-x-2 border-b border-gray-200 pb-3 mb-6">
          {navLinks.map((tab) => {
            const isActive = location.pathname === tab.to;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>

        <Outlet />
      </div>
    </div>
  );
};
