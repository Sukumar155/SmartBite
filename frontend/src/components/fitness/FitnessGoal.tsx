import React from 'react';
import { Target, TrendingUp, History, Sparkles } from 'lucide-react';

interface FitnessGoalProps {
  goalType: string;
  targetSteps: number;
  baselineSteps?: number;
  provisional?: boolean;
  rationale?: string;
  history?: any[];
}

export const FitnessGoal: React.FC<FitnessGoalProps> = ({
  goalType,
  targetSteps,
  baselineSteps,
  provisional = false,
  rationale,
  history = [],
}) => {
  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center">
            <Target className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
              Active Fitness Objective
            </span>
            <h4 className="text-base font-black text-gray-900 tracking-tight">
              {goalType.replace(/_/g, ' ')}
            </h4>
          </div>
        </div>

        {provisional ? (
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" /> Provisional
          </span>
        ) : (
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" /> Adaptive Active
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 pt-2">
        <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
          <span className="text-[10px] font-bold text-gray-400 uppercase block">Daily Step Goal</span>
          <span className="text-xl font-black text-orange-600 block mt-0.5">
            {targetSteps.toLocaleString()}
          </span>
          <span className="text-[11px] text-gray-500 font-medium">steps/day</span>
        </div>

        <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
          <span className="text-[10px] font-bold text-gray-400 uppercase block">Reliable Baseline</span>
          <span className="text-xl font-black text-gray-800 block mt-0.5">
            {baselineSteps ? baselineSteps.toLocaleString() : targetSteps.toLocaleString()}
          </span>
          <span className="text-[11px] text-gray-500 font-medium">median recent steps</span>
        </div>
      </div>

      {rationale && (
        <p className="text-xs text-gray-600 bg-orange-50/50 p-3 rounded-2xl border border-orange-100 leading-relaxed">
          <span className="font-bold text-orange-950">Adaptive Target Rationale: </span>
          {rationale}
        </p>
      )}

      {history.length > 0 && (
        <div className="pt-2 border-t border-gray-100">
          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1 mb-2">
            <History className="w-3.5 h-3.5" /> Recent Target Adjustments
          </span>
          <div className="space-y-1.5">
            {history.slice(0, 3).map((h, i) => (
              <div key={i} className="text-xs flex items-center justify-between text-gray-600 bg-gray-50 px-3 py-1.5 rounded-xl">
                <span>{h.effective_date || h.date}: {Number(h.old_target).toLocaleString()} → {Number(h.new_target).toLocaleString()} steps</span>
                <span className="text-[10px] text-gray-400 truncate max-w-[150px]">{h.reason}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
