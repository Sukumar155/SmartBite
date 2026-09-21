import React from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { RoleSwitcher } from '../components/RoleSwitcher';
import {
  BarChart3,
  Store,
  Bike,
  PackageCheck,
  Tag,
  HelpCircle,
  FileText,
} from 'lucide-react';

export const AdminLayout: React.FC = () => {
  const location = useLocation();

  const navLinks = [
    { to: '/admin', label: 'Platform KPIs', icon: <BarChart3 className="w-4 h-4" /> },
    { to: '/admin/restaurants', label: 'Storefront Approval', icon: <Store className="w-4 h-4" /> },
    { to: '/admin/partners', label: 'Partner Verification', icon: <Bike className="w-4 h-4" /> },
    { to: '/admin/orders', label: 'Order Moderation', icon: <PackageCheck className="w-4 h-4" /> },
    { to: '/admin/coupons', label: 'Coupons & Promos', icon: <Tag className="w-4 h-4" /> },
    { to: '/admin/support', label: 'Customer Support', icon: <HelpCircle className="w-4 h-4" /> },
    { to: '/admin/audits', label: 'Audit Trail', icon: <FileText className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-900 text-slate-100 font-sans">
      <RoleSwitcher />
      <Navbar />
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex items-center space-x-2 border-b border-slate-800 pb-3 mb-6 overflow-x-auto">
          {navLinks.map((tab) => {
            const isActive = location.pathname === tab.to;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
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
