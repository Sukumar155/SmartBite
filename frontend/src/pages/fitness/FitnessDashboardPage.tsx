import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Footprints,
  Flame,
  Clock,
  Droplets,
  Moon,
  Plus,
  BarChart3,
  UserCheck,
  Bell,
  UtensilsCrossed,
  Move3d,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  FitnessProfile,
  DailyActivity,
  DailyRecommendationBriefing,
  FitnessNotificationItem,
} from '../../types/fitness';
import { FitnessDisclaimer } from '../../components/fitness/FitnessDisclaimer';
import { StepProgress } from '../../components/fitness/StepProgress';
import { ActivityCard } from '../../components/fitness/ActivityCard';
import { DailyRecommendation } from '../../components/fitness/DailyRecommendation';
import { WorkoutCard } from '../../components/fitness/WorkoutCard';
import { FitnessGoal } from '../../components/fitness/FitnessGoal';
import { FitnessNotification } from '../../components/fitness/FitnessNotification';
import { ActivityModal } from '../../components/fitness/ActivityModal';
import { SensorStepCounter } from '../../components/fitness/SensorStepCounter';

export const FitnessDashboardPage: React.FC = () => {
  const navigate = useNavigate();

  const [profile, setProfile] = useState<FitnessProfile | null>(null);
  const [todayActivity, setTodayActivity] = useState<DailyActivity | null>(null);
  const [savedSensorSteps, setSavedSensorSteps] = useState<number | null>(null);
  const [briefing, setBriefing] = useState<DailyRecommendationBriefing | null>(null);
  const [notifications, setNotifications] = useState<FitnessNotificationItem[]>([]);
  const [targetHistory, setTargetHistory] = useState<any[]>([]);
  const [mealIntakeSummary, setMealIntakeSummary] = useState<{
    logs: any[];
    pendingDeliveredOrders: any[];
    activityIdeasHidden: boolean;
    activityBannerText: string | null;
    activityIdeas: any[];
  } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const todayStr = new Date().toISOString().split('T')[0];

  const loadDashboardData = async () => {
    setIsLoading(true);
    setError(null);

    try {
      // 1. Fetch Profile
      try {
        const profileRes = await api.get<{ success: boolean; profile: FitnessProfile }>(
          '/fitness/profile'
        );
        setProfile(profileRes.profile);
      } catch (err: any) {
        if (err.statusCode === 404 || err.data?.needsOnboarding) {
          navigate('/fitness/onboarding');
          return;
        }
        throw err;
      }

      // 2. Fetch Today's Activity (merged without double-counting)
      const actRes = await api.get<{
        success: boolean;
        hasData: boolean;
        activity: DailyActivity | null;
        sensorSteps?: number | null;
      }>(`/fitness/activity?date=${todayStr}`);
      setTodayActivity(actRes.activity);
      setSavedSensorSteps(actRes.sensorSteps ?? null);

      // 3. Fetch Daily Briefing
      const recRes = await api.get<{
        success: boolean;
        briefing: DailyRecommendationBriefing;
      }>(`/fitness/recommendations/daily?date=${todayStr}`);
      setBriefing(recRes.briefing);

      // 4. Fetch Target History
      try {
        const targetRes = await api.get<{ success: boolean; targetHistory: any[] }>(
          '/fitness/step-target'
        );
        setTargetHistory(targetRes.targetHistory || []);
      } catch (e) {
        // non-blocking
      }

      // 5. Fetch Notifications
      try {
        const notifRes = await api.get<{
          success: boolean;
          notifications: FitnessNotificationItem[];
        }>('/fitness/notifications');
        setNotifications(notifRes.notifications || []);
      } catch (e) {
        // non-blocking
      }

      // 6. Fetch Meal Intake Logs & Delivered Orders Check-In Status
      try {
        const mealRes: any = await api.get('/fitness/meal-intake');
        if (mealRes.success) {
          setMealIntakeSummary({
            logs: mealRes.logs || [],
            pendingDeliveredOrders: mealRes.pendingDeliveredOrders || [],
            activityIdeasHidden: Boolean(mealRes.activityIdeasHidden),
            activityBannerText: mealRes.activityBannerText || null,
            activityIdeas: mealRes.activityIdeas || [],
          });
        }
      } catch {
        // non-blocking
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load fitness dashboard data.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  const handleMarkNotificationRead = async (notifId: string) => {
    try {
      await api.put(`/fitness/notifications/${notifId}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notifId ? { ...n, is_read: true } : n))
      );
    } catch (e) {
      console.error(e);
    }
  };

  const handleCompleteSection = async (sectionId: string) => {
    try {
      await api.post(`/fitness/recommendations/${sectionId}/complete`);
      if (briefing) {
        setBriefing({
          ...briefing,
          sections: briefing.sections.map((s) =>
            s.id === sectionId ? { ...s, completed: true } : s
          ),
        });
      }
    } catch (e) {
      console.error(e);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs font-bold text-gray-600 uppercase tracking-wider">
          Syncing Fitness Data...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-2xl mx-auto py-12 px-4 text-center space-y-4">
        <div className="p-6 bg-red-50 border border-red-200 rounded-3xl text-red-700 text-sm">
          {error}
        </div>
        <button
          onClick={loadDashboardData}
          className="px-6 py-2.5 bg-orange-500 text-white font-bold rounded-xl hover:bg-orange-600 transition"
        >
          Retry
        </button>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const targetSteps = briefing?.stepGoal?.targetSteps || profile?.averageDailySteps || 6000;

  return (
    <div className="py-4 sm:py-6">
      <div className="max-w-6xl mx-auto space-y-6 sm:space-y-8">
        {/* Top Header & Actions */}
        <div className="bg-white/80 backdrop-blur-md rounded-3xl border border-white/80 p-5 sm:p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Daily Wellness Assistant
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight mt-0.5">
              Fitness & Activity Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-gray-600 font-medium">
              Personalized for {profile?.name} • {todayStr}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Notifications Toggle */}
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-2.5 rounded-2xl bg-white border border-gray-200 hover:border-emerald-300 text-gray-600 shadow-xs transition"
              title="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-orange-500 text-white text-[10px] font-black rounded-full flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {/* 3D Exercise Coach Link */}
            <Link
              to="/fitness/coach"
              className="px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-bold shadow-xs transition flex items-center gap-1.5"
            >
              <Move3d className="w-4 h-4" /> 3D Coach
            </Link>

            {/* Reports Link */}
            <Link
              to="/fitness/reports"
              className="px-3.5 py-2.5 rounded-2xl bg-white border border-gray-200 hover:border-emerald-300 text-xs font-bold text-gray-700 shadow-xs transition flex items-center gap-1.5"
            >
              <BarChart3 className="w-4 h-4 text-orange-500" /> Reports
            </Link>

            {/* Profile Link */}
            <Link
              to="/fitness/profile"
              className="px-3.5 py-2.5 rounded-2xl bg-white border border-gray-200 hover:border-emerald-300 text-xs font-bold text-gray-700 shadow-xs transition flex items-center gap-1.5"
            >
              <UserCheck className="w-4 h-4 text-indigo-500" /> Profile
            </Link>

            {/* Quick Log Button */}
            <button
              onClick={() => setIsActivityModalOpen(true)}
              className="px-4 sm:px-5 py-2.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-extrabold rounded-2xl shadow-md shadow-orange-500/20 transition flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {todayActivity?.steps ? 'Update Activity' : 'Log Today\'s Activity'}
            </button>
          </div>
        </div>

        {/* Notifications Tray (Conditional) */}
        {showNotifications && (
          <div className="transition-all animate-fade-in">
            <FitnessNotification
              notifications={notifications}
              onMarkRead={handleMarkNotificationRead}
            />
          </div>
        )}

        {/* Persistent Wellness Disclaimer */}
        <FitnessDisclaimer />

        {/* Step Progress Component */}
        <StepProgress
          currentSteps={todayActivity?.steps}
          targetSteps={targetSteps}
          activeMinutes={todayActivity?.activeMinutes}
          targetActiveMinutes={30}
          waterIntake={todayActivity?.waterIntake}
          targetWaterIntake={profile?.waterIntake || 2.5}
          isProvisional={briefing?.stepGoal?.provisional}
          onLogSteps={() => setIsActivityModalOpen(true)}
        />

        {/* Phone Motion Sensor Step Counter (counts only while page open, no double counting) */}
        <SensorStepCounter
          todayStr={todayStr}
          initialSavedSensorSteps={savedSensorSteps}
          onSaved={loadDashboardData}
          onOpenManualEntry={() => setIsActivityModalOpen(true)}
        />

        {/* Daily Metric Cards Grid (Distinct missing, manual, confirmed zero) */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-gray-600">
              Today's Key Health & Movement Indicators
            </h3>
            <span className="text-[11px] text-gray-500 font-medium">
              Source: Manual Entry & Device Readiness
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <ActivityCard
              title="Steps"
              value={todayActivity?.steps}
              unit="steps"
              icon={Footprints}
              iconColor="text-orange-600"
              iconBg="bg-orange-100"
              gradientClass="from-white via-orange-50/40 to-amber-50/40"
              target={targetSteps}
              isMissing={todayActivity?.steps === null || todayActivity?.steps === undefined}
              onLogClick={() => setIsActivityModalOpen(true)}
            />

            <ActivityCard
              title="Calories"
              value={todayActivity?.caloriesBurned}
              unit="kcal"
              icon={Flame}
              iconColor="text-rose-600"
              iconBg="bg-rose-100"
              gradientClass="from-white via-rose-50/40 to-orange-50/30"
              isMissing={
                todayActivity?.caloriesBurned === null || todayActivity?.caloriesBurned === undefined
              }
              onLogClick={() => setIsActivityModalOpen(true)}
            />

            <ActivityCard
              title="Active Time"
              value={todayActivity?.activeMinutes}
              unit="mins"
              icon={Clock}
              iconColor="text-emerald-600"
              iconBg="bg-emerald-100"
              gradientClass="from-white via-emerald-50/50 to-teal-50/40"
              target={30}
              isMissing={
                todayActivity?.activeMinutes === null || todayActivity?.activeMinutes === undefined
              }
              onLogClick={() => setIsActivityModalOpen(true)}
            />

            <ActivityCard
              title="Distance"
              value={todayActivity?.distance}
              unit="km"
              icon={Footprints}
              iconColor="text-indigo-600"
              iconBg="bg-indigo-100"
              gradientClass="from-white via-indigo-50/40 to-sky-50/30"
              isMissing={
                todayActivity?.distance === null || todayActivity?.distance === undefined
              }
              onLogClick={() => setIsActivityModalOpen(true)}
            />

            <ActivityCard
              title="Hydration"
              value={todayActivity?.waterIntake}
              unit="L"
              icon={Droplets}
              iconColor="text-blue-600"
              iconBg="bg-blue-100"
              gradientClass="from-white via-sky-50/50 to-cyan-50/40"
              target={profile?.waterIntake || 2.5}
              isMissing={
                todayActivity?.waterIntake === null || todayActivity?.waterIntake === undefined
              }
              onLogClick={() => setIsActivityModalOpen(true)}
            />

            <ActivityCard
              title="Sleep"
              value={todayActivity?.sleepHours}
              unit="hrs"
              icon={Moon}
              iconColor="text-violet-600"
              iconBg="bg-violet-100"
              gradientClass="from-white via-violet-50/40 to-slate-50/40"
              target={profile?.sleepDuration || 7.5}
              isMissing={
                todayActivity?.sleepHours === null || todayActivity?.sleepHours === undefined
              }
              onLogClick={() => setIsActivityModalOpen(true)}
            />
          </div>
        </div>

        {/* Structured Daily Recommendation Briefing */}
        {briefing && (
          <DailyRecommendation
            briefing={briefing}
            onCompleteSection={handleCompleteSection}
          />
        )}

        {/* Workout or Recovery Suggestions & Goal Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Active Workout Card */}
          {briefing?.sections.find((s) => s.type === 'RECOVERY') ? (
            <WorkoutCard
              type="Active Recovery"
              title="Restorative Recovery & Decompression"
              description="Low impact walking, spinal mobility, and active joint decompression to facilitate muscle fiber repair."
              isRecovery={true}
              intensityBand="LIGHT"
              durationMinutes={20}
              target="20 mins gentle mobility"
              priority="HIGH"
            />
          ) : (
            <WorkoutCard
              type={profile?.workoutType || 'Structured Routine'}
              title={
                profile?.fitnessGoal === 'MUSCLE_BUILDING'
                  ? 'Strength & Hypertrophy Session'
                  : 'Balanced Cardio & Core Circuit'
              }
              description={
                profile?.fitnessGoal === 'MUSCLE_BUILDING'
                  ? 'Focus on controlled eccentric contractions and compound movements with 2–3 repetitions in reserve.'
                  : '30-minute balanced routine combining functional movements, brisk walking, and bodyweight core stabilization.'
              }
              intensityBand={profile?.gymStatus === 'GYM_GOER' ? 'HIGH' : 'MODERATE'}
              durationMinutes={profile?.gymStatus === 'GYM_GOER' ? 45 : 30}
              target={profile?.gymStatus === 'GYM_GOER' ? '45 mins strength' : '30 mins circuit'}
              priority="MEDIUM"
            />
          )}

          {/* Goal & Adaptive Progression Summary */}
          {profile && (
            <FitnessGoal
              goalType={profile.fitnessGoal}
              targetSteps={targetSteps}
              baselineSteps={briefing?.stepGoal?.baselineSteps || profile.averageDailySteps}
              provisional={briefing?.stepGoal?.provisional}
              rationale={briefing?.stepGoal?.rationale}
              history={targetHistory}
            />
          )}
        </div>

        {/* Post-Delivery Meal Intake & Friendly Activity Check-In Summary */}
        {mealIntakeSummary &&
          (mealIntakeSummary.logs.length > 0 || mealIntakeSummary.pendingDeliveredOrders.length > 0) && (
            <div className="bg-white/95 rounded-3xl border border-orange-200/70 shadow-sm p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider flex items-center gap-2">
                  <UtensilsCrossed className="w-4 h-4 text-orange-500" /> Post-Delivery Meal Check-Ins
                </h3>
                <span className="text-xs font-bold text-gray-500">
                  Logged meals & optional friendly movement ideas
                </span>
              </div>

              {mealIntakeSummary.pendingDeliveredOrders.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-orange-50/70 border border-orange-200 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-orange-900">
                    You have {mealIntakeSummary.pendingDeliveredOrders.length} delivered order(s) ready for a quick meal portion check-in!
                  </span>
                  <Link
                    to={`/orders/${mealIntakeSummary.pendingDeliveredOrders[0].id}`}
                    className="px-3.5 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition"
                  >
                    Log Delivered Meal
                  </Link>
                </div>
              )}

              {mealIntakeSummary.logs.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {mealIntakeSummary.logs.slice(0, 4).map((log) => (
                    <Link
                      key={log.id}
                      to={log.orderId ? `/orders/${log.orderId}` : '/orders'}
                      className="p-3.5 rounded-2xl border border-gray-100 bg-gray-50/70 hover:bg-orange-50/40 transition flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-xs font-bold text-gray-900">
                          {log.restaurantName || 'Delivered Meal'}
                        </div>
                        <div className="text-[11px] text-gray-500">
                          {String(log.loggedDate).slice(0, 10)} · {log.orderNumber || ''}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-black">
                        ~{log.totalEstimatedCalories} kcal
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

        {/* Food Recommendations Callout */}
        {briefing?.foodContext?.suggestionsEnabled && (
          <div className="bg-gradient-to-r from-orange-500 via-amber-500 to-orange-600 rounded-3xl p-6 text-white shadow-md flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-left">
              <span className="text-xs font-bold uppercase tracking-wider bg-white/20 px-2.5 py-0.5 rounded-full inline-block">
                SmartBite Nutrition Link
              </span>
              <h4 className="text-xl font-black tracking-tight">
                Recommended For Your Fitness Goal
              </h4>
              <p className="text-xs sm:text-sm text-white/90 max-w-xl">
                {briefing.foodContext.rationale} Discover options in{' '}
                <span className="font-bold underline">
                  {briefing.foodContext.recommendedCategories.join(', ')}
                </span>
                .
              </p>
            </div>

            <Link
              to="/"
              className="px-6 py-2.5 bg-white text-orange-600 font-bold rounded-xl text-xs shadow-sm hover:bg-orange-50 transition flex-shrink-0"
            >
              Explore Menu Items
            </Link>
          </div>
        )}

        {/* Modal for manual activity entry */}
        <ActivityModal
          isOpen={isActivityModalOpen}
          onClose={() => setIsActivityModalOpen(false)}
          onSaved={loadDashboardData}
          initialData={todayActivity}
        />
      </div>
    </div>
  );
};
