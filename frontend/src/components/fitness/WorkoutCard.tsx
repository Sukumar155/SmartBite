import React from 'react';
import { Dumbbell, HeartPulse, Clock, ShieldCheck, Flame } from 'lucide-react';

interface WorkoutCardProps {
  type: string;
  title: string;
  description: string;
  target?: string;
  durationMinutes?: number;
  intensityBand?: 'LIGHT' | 'MODERATE' | 'HIGH' | 'EXTREME';
  isRecovery?: boolean;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH';
  safetyLevel?: string;
}

export const WorkoutCard: React.FC<WorkoutCardProps> = ({
  type,
  title,
  description,
  target,
  durationMinutes,
  intensityBand = 'MODERATE',
  isRecovery = false,
  priority = 'MEDIUM',
  safetyLevel = 'SAFE',
}) => {
  const intensityColors = {
    LIGHT: 'bg-blue-50 text-blue-700 border-blue-200',
    MODERATE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    HIGH: 'bg-orange-50 text-orange-700 border-orange-200',
    EXTREME: 'bg-rose-50 text-rose-700 border-rose-200',
  };

  return (
    <div
      className={`rounded-2xl border p-5 transition-shadow hover:shadow-md ${
        isRecovery
          ? 'bg-gradient-to-br from-indigo-50/40 via-purple-50/30 to-white border-indigo-200/80 shadow-xs'
          : 'bg-white border-gray-100 shadow-xs'
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center space-x-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              isRecovery ? 'bg-indigo-100 text-indigo-700' : 'bg-orange-100 text-orange-600'
            }`}
          >
            {isRecovery ? <HeartPulse className="w-5 h-5" /> : <Dumbbell className="w-5 h-5" />}
          </div>
          <div>
            <span className="text-[10px] font-bold tracking-wider uppercase text-gray-400 block">
              {isRecovery ? 'Active Recovery Suggestion' : `Recommended Workout • ${type}`}
            </span>
            <h4 className="text-sm sm:text-base font-black text-gray-900 leading-tight mt-0.5">
              {title}
            </h4>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${intensityColors[intensityBand]}`}>
            {intensityBand}
          </span>
          <span className="text-[10px] text-emerald-600 font-semibold flex items-center gap-0.5">
            <ShieldCheck className="w-3 h-3" /> {safetyLevel}
          </span>
        </div>
      </div>

      <p className="text-xs sm:text-sm text-gray-600 leading-relaxed mt-2 mb-4">
        {description}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-100/80 text-xs">
        <div className="flex items-center space-x-3">
          {durationMinutes && (
            <span className="text-gray-500 font-medium flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-gray-400" />
              {durationMinutes} mins
            </span>
          )}
          {target && (
            <span className="text-gray-700 font-semibold flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-orange-500" />
              {target}
            </span>
          )}
        </div>

        <span className="text-[11px] font-medium text-gray-400">
          Priority: <span className="font-bold text-gray-700">{priority}</span>
        </span>
      </div>
    </div>
  );
};
