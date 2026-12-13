import React from 'react';
import { Footprints, Target, TrendingUp, Sparkles } from 'lucide-react';

interface StepProgressProps {
  currentSteps: number | null | undefined;
  targetSteps: number;
  isProvisional?: boolean;
  onLogSteps?: () => void;
}

export const StepProgress: React.FC<StepProgressProps> = ({
  currentSteps,
  targetSteps,
  isProvisional = false,
  onLogSteps,
}) => {
  const steps = currentSteps || 0;
  const percent = Math.min(100, Math.round((steps / (targetSteps || 1)) * 100));
  const isMissing = currentSteps === null || currentSteps === undefined;

  // SVG Circular progress math
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percent / 100) * circumference;

  return (
    <div className="bg-gradient-to-br from-white via-orange-50/30 to-amber-50/20 rounded-3xl border border-orange-100/80 p-6 shadow-sm relative overflow-hidden">
      <div className="flex flex-col sm:flex-row items-center justify-between gap-6">
        {/* Circular Progress Ring */}
        <div className="relative flex items-center justify-center flex-shrink-0">
          <svg className="w-36 h-36 transform -rotate-90" aria-label={`Progress ring showing ${percent}% of step goal`}>
            {/* Background track */}
            <circle
              cx="72"
              cy="72"
              r={radius}
              stroke="currentColor"
              strokeWidth="10"
              className="text-gray-100"
              fill="transparent"
            />
            {/* Progress arc */}
            <circle
              cx="72"
              cy="72"
              r={radius}
              stroke="currentColor"
              strokeWidth="10"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              className="text-orange-500 transition-all duration-1000 ease-out"
              fill="transparent"
            />
          </svg>

          {/* Center Content */}
          <div className="absolute flex flex-col items-center justify-center text-center">
            <Footprints className="w-6 h-6 text-orange-500 mb-0.5" />
            <span className="text-2xl font-black text-gray-900 tracking-tight leading-none">
              {percent}%
            </span>
            <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mt-0.5">
              Goal
            </span>
          </div>
        </div>

        {/* Target Details */}
        <div className="flex-1 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
            <h3 className="text-lg font-black text-gray-900 tracking-tight">Today's Step Progress</h3>
            {isProvisional ? (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> Provisional Goal
              </span>
            ) : (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200 flex items-center gap-1">
                <TrendingUp className="w-3 h-3" /> Personalized Baseline
              </span>
            )}
          </div>

          <p className="text-xs text-gray-500 leading-relaxed max-w-md">
            {isProvisional
              ? 'Derived from your initial onboarding baseline. Target adapts progressively after 5 recorded activity days.'
              : 'Target tailored from your recent activity baseline, without imposing arbitrary 10,000-step requirements.'}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center sm:justify-start gap-4">
            <div className="bg-white px-3.5 py-2 rounded-xl border border-gray-100 shadow-xs">
              <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider block">Completed</span>
              <span className="text-base font-black text-gray-900">
                {isMissing ? '—' : steps.toLocaleString()}
              </span>
              <span className="text-xs text-gray-400 ml-1">steps</span>
            </div>

            <div className="bg-white px-3.5 py-2 rounded-xl border border-gray-100 shadow-xs">
              <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider block">Daily Target</span>
              <span className="text-base font-black text-orange-600 flex items-center gap-1">
                <Target className="w-4 h-4" />
                {targetSteps.toLocaleString()}
              </span>
              <span className="text-xs text-gray-400 ml-1">steps</span>
            </div>

            <div className="bg-white px-3.5 py-2 rounded-xl border border-gray-100 shadow-xs">
              <span className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider block">Remaining</span>
              <span className="text-base font-black text-gray-700">
                {Math.max(0, targetSteps - steps).toLocaleString()}
              </span>
              <span className="text-xs text-gray-400 ml-1">steps</span>
            </div>
          </div>

          {onLogSteps && (
            <div className="mt-4 flex justify-center sm:justify-start">
              <button
                onClick={onLogSteps}
                className="text-xs font-bold px-4 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white shadow-xs transition"
              >
                {isMissing ? '+ Log Steps Today' : 'Update Steps'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
