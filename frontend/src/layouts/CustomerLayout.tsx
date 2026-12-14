import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { RoleSwitcher } from '../components/RoleSwitcher';
import { CartConflictModal } from '../components/CartConflictModal';

export const CustomerLayout: React.FC = () => {
  const { pathname } = useLocation();
  const isFitnessRoute = pathname.startsWith('/fitness');

  return (
    <div
      className={`min-h-screen flex flex-col text-gray-900 font-sans relative overflow-x-hidden ${
        isFitnessRoute
          ? 'bg-gradient-to-br from-emerald-50 via-teal-50/70 to-amber-50/70'
          : 'bg-gray-50'
      }`}
    >
      {isFitnessRoute && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden z-0"
        >
          <div className="fitness-aura-orb absolute -top-24 -left-20 w-80 h-80 sm:w-[28rem] sm:h-[28rem] rounded-full bg-gradient-to-br from-emerald-300/35 via-teal-200/30 to-lime-200/25 blur-3xl" />
          <div className="fitness-aura-orb-alt absolute top-1/3 -right-24 w-72 h-72 sm:w-[26rem] sm:h-[26rem] rounded-full bg-gradient-to-bl from-amber-300/30 via-orange-200/25 to-rose-200/20 blur-3xl" />
          <div className="fitness-aura-orb absolute -bottom-24 left-1/3 w-80 h-80 rounded-full bg-gradient-to-tr from-cyan-200/30 via-emerald-200/25 to-transparent blur-3xl" />
        </div>
      )}

      <RoleSwitcher />
      <Navbar />
      <CartConflictModal />
      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Outlet />
      </main>
      <footer className="relative z-10 bg-white/90 backdrop-blur-sm border-t border-gray-200 py-8 text-center text-xs text-gray-500">
        <div className="max-w-7xl mx-auto px-4">
          <p className="font-bold text-gray-700">SmartBite Marketplace © 2026</p>
          <p className="mt-1">India-First Architecture • ₹ INR Currency • Real-Time Order Telemetry</p>
        </div>
      </footer>
    </div>
  );
};
