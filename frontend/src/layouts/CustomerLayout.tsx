import React from 'react';
import { Outlet } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { RoleSwitcher } from '../components/RoleSwitcher';
import { CartConflictModal } from '../components/CartConflictModal';

export const CustomerLayout: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col bg-gray-50 text-gray-900 font-sans">
      <RoleSwitcher />
      <Navbar />
      <CartConflictModal />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Outlet />
      </main>
      <footer className="bg-white border-t border-gray-200 py-8 text-center text-xs text-gray-500">
        <div className="max-w-7xl mx-auto px-4">
          <p className="font-bold text-gray-700">SmartBite Marketplace © 2026</p>
          <p className="mt-1">India-First Architecture • ₹ INR Currency • Real-Time Order Telemetry</p>
        </div>
      </footer>
    </div>
  );
};
