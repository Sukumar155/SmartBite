import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Calendar, BarChart3, TrendingUp } from 'lucide-react';
import { api } from '../../api/client';
import { WeeklyReport, MonthlyReport } from '../../types/fitness';
import { FitnessDisclaimer } from '../../components/fitness/FitnessDisclaimer';
import { WeeklyProgress } from '../../components/fitness/WeeklyProgress';
import { FitnessChart } from '../../components/fitness/FitnessChart';

export const FitnessReportsPage: React.FC = () => {
  const [weeklyReport, setWeeklyReport] = useState<WeeklyReport | null>(null);
  const [monthlyReport, setMonthlyReport] = useState<MonthlyReport | null>(null);
  const [activeTab, setActiveTab] = useState<'WEEKLY' | 'MONTHLY'>('WEEKLY');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const todayStr = new Date().toISOString().split('T')[0];
  const currentMonth = todayStr.slice(0, 7);

  const loadReports = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const weekRes = await api.get<{ success: boolean; report: WeeklyReport }>(
        `/fitness/reports/weekly?week=${todayStr}`
      );
      setWeeklyReport(weekRes.report);

      const monthRes = await api.get<{
        success: boolean;
        month: string;
        totalSteps: number;
        averageDailySteps: number | null;
        totalWorkouts: number;
        daysRecorded: number;
        stepTrends: any[];
      }>(`/fitness/reports/monthly?month=${currentMonth}`);
      setMonthlyReport(monthRes as any);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch reports.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50/50 flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">
          Aggregating Fitness Trends...
        </p>
      </div>
    );
  }

  // Prepare weekly chart data points from breakdown
  const weeklyChartData =
    weeklyReport?.dailyBreakdown?.map((d) => ({
      date: d.date,
      steps: d.steps,
      activeMinutes: d.active_minutes,
      target: weeklyReport.targetSteps,
    })) || [];

  // Prepare monthly chart data points
  const monthlyChartData =
    monthlyReport?.stepTrends?.map((d) => ({
      date: d.date,
      steps: d.steps,
      activeMinutes: d.activeMinutes,
      target: weeklyReport?.targetSteps || 6000,
    })) || [];

  return (
    <div className="min-h-screen bg-gray-50/50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Navigation & Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <Link
              to="/fitness"
              className="p-2.5 rounded-2xl bg-white border border-gray-200 hover:border-gray-300 text-gray-600 shadow-2xs transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
                Activity Trends & Reports
              </h1>
              <p className="text-xs text-gray-500">
                Transparent weekly and monthly progress overviews
              </p>
            </div>
          </div>

          {/* Tab Selector */}
          <div className="flex items-center bg-gray-200/70 p-1 rounded-2xl">
            <button
              onClick={() => setActiveTab('WEEKLY')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                activeTab === 'WEEKLY'
                  ? 'bg-white text-gray-900 shadow-2xs'
                  : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              Weekly Overview
            </button>
            <button
              onClick={() => setActiveTab('MONTHLY')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                activeTab === 'MONTHLY'
                  ? 'bg-white text-gray-900 shadow-2xs'
                  : 'text-gray-500 hover:text-gray-900'
              }`}
            >
              Monthly Trends
            </button>
          </div>
        </div>

        {/* Persistent Disclaimer */}
        <FitnessDisclaimer />

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Content based on Active Tab */}
        {activeTab === 'WEEKLY' ? (
          <div className="space-y-6">
            {weeklyReport && <WeeklyProgress report={weeklyReport} />}

            <FitnessChart
              title="Past 7 Days Step Trend"
              subtitle="Daily logged movement against your personalized target (missing entries highlighted)"
              data={weeklyChartData}
              targetSteps={weeklyReport?.targetSteps || 6000}
            />
          </div>
        ) : (
          <div className="space-y-6">
            {monthlyReport && (
              <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-6">
                <div className="border-b border-gray-100 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xl font-black text-gray-900 tracking-tight">
                      Monthly Summary • {monthlyReport.month}
                    </h3>
                    <p className="text-xs text-gray-500">
                      Overall activity consistency across this calendar month
                    </p>
                  </div>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-orange-100 text-orange-800">
                    {monthlyReport.daysRecorded} Active Days Logged
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                      Total Month Steps
                    </span>
                    <span className="text-2xl font-black text-gray-900 tracking-tight block mt-0.5">
                      {monthlyReport.totalSteps.toLocaleString()}
                    </span>
                    <span className="text-[11px] text-gray-500 font-medium">
                      Avg: {monthlyReport.averageDailySteps ? monthlyReport.averageDailySteps.toLocaleString() : '—'} /day
                    </span>
                  </div>

                  <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                      Workouts Logged
                    </span>
                    <span className="text-2xl font-black text-indigo-600 tracking-tight block mt-0.5">
                      {monthlyReport.totalWorkouts}
                    </span>
                    <span className="text-[11px] text-gray-500 font-medium">sessions</span>
                  </div>

                  <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                    <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                      Logging Consistency
                    </span>
                    <span className="text-2xl font-black text-emerald-600 tracking-tight block mt-0.5">
                      {Math.round((monthlyReport.daysRecorded / 30) * 100)}%
                    </span>
                    <span className="text-[11px] text-gray-500 font-medium">days recorded</span>
                  </div>
                </div>
              </div>
            )}

            <FitnessChart
              title={`Monthly Daily Steps • ${currentMonth}`}
              subtitle="Daily breakdown for the selected month"
              data={monthlyChartData}
              targetSteps={weeklyReport?.targetSteps || 6000}
            />
          </div>
        )}
      </div>
    </div>
  );
};
