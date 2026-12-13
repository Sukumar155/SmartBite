import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { IS_DEMO_MODE, useAuth } from '../../context/AuthContext';
import { UserRole } from '../../types';
import { Utensils, Lock, Mail, ArrowRight, User, Bike, Shield } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { login, quickSwitchRole, isLoading } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('Password@123');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await login(email, password);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Invalid credentials');
    }
  };

  const handleDemoClick = async (role: UserRole) => {
    try {
      await quickSwitchRole(role);
      if (role === 'RESTAURANT_OWNER') navigate('/restaurant');
      else if (role === 'DELIVERY_PARTNER') navigate('/delivery');
      else if (role === 'ADMIN') navigate('/admin');
      else navigate('/');
    } catch (err: any) {
      setError(err.message || 'Demo login failed');
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 animate-fadeIn">
      <div className="max-w-md w-full space-y-8 bg-white p-8 sm:p-10 rounded-3xl shadow-xl border border-gray-100">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-orange-500 text-white rounded-2xl flex items-center justify-center mx-auto shadow-md shadow-orange-500/30">
            <Utensils className="w-6 h-6" />
          </div>
          <h2 className="text-2xl font-black text-gray-900 tracking-tight">Welcome to SmartBite</h2>
          <p className="text-xs text-gray-500 font-medium">Log in to order delicious meals or manage operations</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-bold p-3 rounded-2xl">
            {error}
          </div>
        )}

        {/* 1-Click Demo Logins (Development Only) */}
        {IS_DEMO_MODE && (
          <>
            <div className="space-y-2 pt-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-gray-400 block text-center">
                Quick 1-Click Demo Login
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleDemoClick('CUSTOMER')}
                  className="p-2.5 rounded-xl border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-800 text-xs font-bold flex items-center justify-center space-x-1.5 transition"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Customer Demo</span>
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleDemoClick('RESTAURANT_OWNER')}
                  className="p-2.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold flex items-center justify-center space-x-1.5 transition"
                >
                  <Utensils className="w-3.5 h-3.5" />
                  <span>Restaurant Demo</span>
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleDemoClick('DELIVERY_PARTNER')}
                  className="p-2.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center space-x-1.5 transition"
                >
                  <Bike className="w-3.5 h-3.5" />
                  <span>Rider Demo</span>
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleDemoClick('ADMIN')}
                  className="p-2.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold flex items-center justify-center space-x-1.5 transition"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Admin Demo</span>
                </button>
              </div>
            </div>

            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-200" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white px-2 text-gray-400 font-bold">Or enter credentials</span>
              </div>
            </div>
          </>
        )}

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div>
            <label className="text-[11px] font-bold text-gray-600 uppercase block mb-1">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-gray-900 font-medium focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-bold text-gray-600 uppercase block mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-gray-900 font-medium focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs py-3.5 rounded-xl shadow-lg shadow-orange-500/30 transition flex items-center justify-center space-x-2"
          >
            <span>{isLoading ? 'Signing in...' : 'Sign In'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="text-center pt-2">
          <p className="text-xs text-gray-500">
            Don't have an account?{' '}
            <Link to="/register" className="font-bold text-orange-600 hover:text-orange-700">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
