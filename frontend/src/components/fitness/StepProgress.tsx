import React from 'react';
import { Footprints, Target, TrendingUp, Sparkles, Clock, Droplets } from 'lucide-react';

interface StepProgressProps {
  currentSteps: number | null | undefined;
  targetSteps: number;
  activeMinutes?: number | null;
  targetActiveMinutes?: number;
  waterIntake?: number | null;
  targetWaterIntake?: number;
  isProvisional?: boolean;
  onLogSteps?: () => void;
}

interface MiniRingProps {
  label: string;
  valueLabel: string;
  percent: number;
  strokeClass: string;
  icon: React.ReactNode;
}

const MiniRing: React.FC<MiniRingProps> = ({ label, valueLabel, percent, strokeClass, icon }) => {
  const r = 26;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, percent));
  const offset = c - (clamped / 100) * c;

  return (
    <div className="bg-white/80 backdrop-blur-sm rounded-2xl border border-white/80 px-3.5 py-3 shadow-xs flex items-center gap-3">
      <div className="relative w-16 h-16 flex items-center justify-center flex-shrink-0">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64" aria-label={`${label} ${clamped}%`}>
          <circle cx="32" cy="32" r={r} stroke="currentColor" strokeWidth="6" className="text-gray-100" fill="transparent" />
          <circle
            cx="32"
            cy="32"
            r={r}
            stroke="currentColor"
            strokeWidth="6"
            strokeDasharray={c}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className={`${strokeClass} transition-all duration-700 ease-out`}
            fill="transparent"
          />
        </svg>
        <div className="absolute flex items-center justify-center">{icon}</div>
      </div>
      <div className="min-w-0">
        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">{label}</span>
        <span className="text-sm font-black text-gray-900 block truncate">{valueLabel}</span>
        <span className="text-[11px] font-bold text-gray-500">{clamped}%</span>
      </div>
    </div>
  );
};

export const StepProgress: React.FC<StepProgressProps> = ({
  currentSteps,
  targetSteps,
  activeMinutes,
  targetActiveMinutes = 30,
  waterIntake,
  targetWaterIntake = 2.5,
  isProvisional = false,
  onLogSteps,
}) => {
  const steps = currentSteps || 0;
  const percent = Math.min(100, Math.round((steps / (targetSteps || 1)) * 100));
  const isMissing = currentSteps === null || currentSteps === undefined;

  const activePct = activeMinutes ? Math.round((activeMinutes / Math.max(1, targetActiveMinutes)) * 100) : 0;
  const waterPct = waterIntake ? Math.round((waterIntake / Math.max(0.5, targetWaterIntake)) * 100) : 0;

  // Primary SVG Circular progress math
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percent / 100) * circumference;

  return (
    <div className="bg-gradient-to-br from-white/95 via-emerald-50/70 to-amber-50/70 backdrop-blur-md rounded-3xl border border-emerald-200/70 p-5 sm:p-7 shadow-lg shadow-emerald-900/5 relative overflow-hidden">
      <div className="flex flex-col lg:flex-row items-center justify-between gap-6">
        {/* Primary Circular Progress Ring + Secondary Mini Rings */}
        <div className="flex flex-col sm:flex-row items-center gap-5">
          <div className="relative flex items-center justify-center flex-shrink-0 w-40 h-40">
            <svg className="w-40 h-40 transform -rotate-90" viewBox="0 0 160 160" aria-label={`Progress ring showing ${percent}% of step goal`}>
              <defs>
                <linearGradient id="stepRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#10b981" />
                  <stop offset="55%" stopColor="#14b8a6" />
                  <stop offset="100%" stopColor="#f97316" />
                </linearGradient>
              </defs>
              <circle
                cx="80"
                cy="80"
                r={radius}
                stroke="currentColor"
                strokeWidth="12"
                className="text-emerald-100/80"
                fill="transparent"
              />
              <circle
                cx="80"
                cy="80"
                r={radius}
                stroke="url(#stepRingGrad)"
                strokeWidth="12"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                className="transition-all duration-1000 ease-out"
                fill="transparent"
              />
            </svg>

            <div className="absolute flex flex-col items-center justify-center text-center">
              <Footprints className="w-6 h-6 text-emerald-600 mb-0.5" />
              <span className="text-3xl font-black text-gray-900 tracking-tight leading-none">
                {percent}%
              </span>
              <span className="text-[10px] text-gray-500 font-bold uppercase tracking-wider mt-1">
                Daily Steps
              </span>
            </div>
          </div>

          {/* Secondary Metric Rings */}
          <div className="grid grid-cols-2 sm:grid-cols-1 gap-3 w-full sm:w-auto">
            <MiniRing
              label="Active Time"
              valueLabel={activeMinutes != null ? `${activeMinutes}m` : 'No data'}
              percent={activePct}
              strokeClass="text-teal-500"
              icon={<Clock className="w-4 h-4 text-teal-600" />}
            />
            <MiniRing
              label="Hydration"
              valueLabel={waterIntake != null ? `${waterIntake}L` : 'No data'}
              percent={waterPct}
              strokeClass="text-sky-500"
              icon={<Droplets className="w-4 h-4 text-sky-600" />}
            />
          </div>
        </div>

        {/* Target Details */}
        <div className="flex-1 text-center lg:text-left">
          <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 mb-2">
            <h3 className="text-xl font-black text-gray-900 tracking-tight">Today's Wellness Momentum</h3>
            {isProvisional ? (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> Provisional Goal
              </span>
            ) : (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> Personalized Baseline
              </span>
            )}
          </div>

          <p className="text-xs sm:text-sm text-gray-600 leading-relaxed max-w-xl mx-auto lg:mx-0">
            {isProvisional
              ? 'Calibrated from your onboarding baseline. Targets adapt gradually once 5 reliable days are recorded.'
              : 'Tailored gently to your own movement rhythm — never an arbitrary 10,000-step rule.'}
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2.5 sm:gap-3">
            <div className="bg-white/90 backdrop-blur-sm px-3 py-2.5 rounded-2xl border border-white shadow-xs">
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Completed</span>
              <span className="text-base sm:text-lg font-black text-gray-900">
                {isMissing ? '—' : steps.toLocaleString()}
              </span>
              <span className="text-[11px] text-gray-400 ml-1 hidden sm:inline">steps</span>
            </div>

            <div className="bg-white/90 backdrop-blur-sm px-3 py-2.5 rounded-2xl border border-white shadow-xs">
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Target</span>
              <span className="text-base sm:text-lg font-black text-emerald-600 flex items-center justify-center lg:justify-start gap-1">
                <Target className="w-4 h-4 hidden sm:inline" />
                {targetSteps.toLocaleString()}
              </span>
            </div>

            <div className="bg-white/90 backdrop-blur-sm px-3 py-2.5 rounded-2xl border border-white shadow-xs">
              <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Remaining</span>
              <span className="text-base sm:text-lg font-black text-orange-600">
                {Math.max(0, targetSteps - steps).toLocaleString()}
              </span>
            </div>
          </div>

          {onLogSteps && (
            <div className="mt-4 flex justify-center lg:justify-start">
              <button
                onClick={onLogSteps}
                className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold rounded-xl shadow-md shadow-emerald-600/20 transition"
              >
                {isMissing ? '+ Log Today\'s Activity' : 'Update Today\'s Entry'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
