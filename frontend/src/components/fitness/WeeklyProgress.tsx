import React from 'react';
import { Award, Zap, Moon, Droplets, Calendar, Sparkles } from 'lucide-react';
import { WeeklyReport } from '../../types/fitness';

interface WeeklyProgressProps {
  report: WeeklyReport;
}

export const WeeklyProgress: React.FC<WeeklyProgressProps> = ({ report }) => {
  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-4">
        <div>
          <h3 className="text-xl font-black text-gray-900 tracking-tight">Weekly Activity Summary</h3>
          <p className="text-xs text-gray-500 font-medium">
            7-day rolling performance ending {report.weekEnding}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-orange-100 text-orange-800">
            {report.goalCompletionPercent}% Goal Adherence
          </span>
        </div>
      </div>

      {/* Generated Insight Banner */}
      {report.insight && (
        <div className="bg-gradient-to-r from-orange-50/80 via-amber-50/60 to-orange-50/80 p-4 rounded-2xl border border-orange-200/70 flex items-start space-x-3">
          <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center flex-shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <span className="text-xs font-bold text-orange-950 block">Weekly Wellness Insight</span>
            <p className="text-xs sm:text-sm text-orange-900/90 leading-relaxed mt-0.5">
              {report.insight}
            </p>
            {report.insightComparison && (
              <span className="text-[11px] font-semibold text-orange-800/80 mt-1 block">
                {report.insightComparison}
              </span>
            )}
          </div>
        </div>
      )}

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-gray-50/70 p-3.5 rounded-2xl border border-gray-100">
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Total Steps</span>
          <span className="text-xl font-black text-gray-900 tracking-tight block mt-0.5">
            {report.totalSteps.toLocaleString()}
          </span>
          <span className="text-[11px] text-gray-500 font-medium">
            Avg: {report.averageDailySteps ? report.averageDailySteps.toLocaleString() : '—'}/day
          </span>
        </div>

        <div className="bg-gray-50/70 p-3.5 rounded-2xl border border-gray-100">
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Workouts Logged</span>
          <span className="text-xl font-black text-indigo-600 tracking-tight block mt-0.5">
            {report.totalWorkouts}
          </span>
          <span className="text-[11px] text-gray-500 font-medium">
            {report.totalActiveMinutes} active mins
          </span>
        </div>

        <div className="bg-gray-50/70 p-3.5 rounded-2xl border border-gray-100">
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Avg Sleep</span>
          <span className="text-xl font-black text-slate-700 tracking-tight block mt-0.5">
            {report.averageSleepHours !== null ? `${report.averageSleepHours}h` : '—'}
          </span>
          <span className="text-[11px] text-gray-500 font-medium">per night</span>
        </div>

        <div className="bg-gray-50/70 p-3.5 rounded-2xl border border-gray-100">
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Total Hydration</span>
          <span className="text-xl font-black text-blue-600 tracking-tight block mt-0.5">
            {report.totalWaterLiters}L
          </span>
          <span className="text-[11px] text-gray-500 font-medium">past 7 days</span>
        </div>
      </div>

      {/* Activity Extremes & Missing Days Callout */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
        <div className="p-3 bg-white border border-gray-100 rounded-2xl flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Award className="w-5 h-5 text-amber-500" />
            <div>
              <span className="text-[10px] font-bold text-gray-400 uppercase block">Most Active Day</span>
              <span className="text-xs font-bold text-gray-800">
                {report.mostActiveDay ? `${report.mostActiveDay.date}: ${report.mostActiveDay.steps.toLocaleString()} steps` : 'No activity logged'}
              </span>
            </div>
          </div>
        </div>

        <div className="p-3 bg-white border border-gray-100 rounded-2xl flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <Calendar className="w-5 h-5 text-gray-400" />
            <div>
              <span className="text-[10px] font-bold text-gray-400 uppercase block">Data Completeness</span>
              <span className="text-xs font-semibold text-gray-700">
                {report.daysLoggedCount} logged, {report.missingDaysCount} unrecorded
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
