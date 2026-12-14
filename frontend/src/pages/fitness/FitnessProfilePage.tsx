import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  User,
  Bell,
  Utensils,
  Smartphone,
  Save,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { api } from '../../api/client';
import { FitnessProfile } from '../../types/fitness';
import { FitnessDisclaimer } from '../../components/fitness/FitnessDisclaimer';
import { ChipInputGroup } from '../../components/fitness/ChipInputGroup';
import {
  COMMON_ALLERGIES,
  COMMON_DISLIKED_FOODS,
  COMMON_HEALTH_LIMITATIONS,
  COMMON_LIKED_FOODS,
  COMMON_PREFERRED_ACTIVITIES,
  DIET_TYPE_OPTIONS,
} from '../../constants/fitnessProfileOptions';

export const FitnessProfilePage: React.FC = () => {
  const [profile, setProfile] = useState<FitnessProfile | null>(null);
  const [preferences, setPreferences] = useState<any>({
    inactivityEnabled: true,
    stepProximityEnabled: true,
    workoutReminderEnabled: true,
    hydrationEnabled: true,
    recoveryEnabled: true,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    dailyLimit: 3,
    fitnessFoodSuggestionsEnabled: true,
  });
  const [dataSources, setDataSources] = useState<any>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Editable Profile fields
  const [name, setName] = useState('');
  const [age, setAge] = useState('28');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [fitnessGoal, setFitnessGoal] = useState('');
  const [activityLevelInput, setActivityLevelInput] = useState('');
  const [dietaryPreference, setDietaryPreference] = useState('NO_PREFERENCE');
  const [waterIntake, setWaterIntake] = useState('');
  const [sleepDuration, setSleepDuration] = useState('');
  const [limitationsText, setLimitationsText] = useState('');
  const [healthLimitations, setHealthLimitations] = useState<string[]>([]);
  const [likedFoods, setLikedFoods] = useState<string[]>([]);
  const [dislikedFoods, setDislikedFoods] = useState<string[]>([]);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [preferredActivities, setPreferredActivities] = useState<string[]>([]);
  const [activitySuggestionsEnabled, setActivitySuggestionsEnabled] = useState(true);

  const loadProfileData = async () => {
    setIsLoading(true);
    try {
      const profRes = await api.get<{ success: boolean; profile: FitnessProfile }>(
        '/fitness/profile'
      );
      const p = profRes.profile;
      setProfile(p);
      setName(p.name);
      setAge(p.age.toString());
      setHeight(p.height.toString());
      setWeight(p.weight.toString());
      setFitnessGoal(p.fitnessGoal);
      setActivityLevelInput(p.activityLevelInput);
      setDietaryPreference(p.dietaryPreference || 'NO_PREFERENCE');
      setWaterIntake(p.waterIntake.toString());
      setSleepDuration(p.sleepDuration.toString());
      setLimitationsText(p.limitationsText || '');
      setHealthLimitations(p.healthLimitations || []);
      setLikedFoods(p.likedFoods || []);
      setDislikedFoods(p.dislikedFoods || []);
      setAllergies(p.allergies || []);
      setPreferredActivities(p.preferredActivities || []);
      setActivitySuggestionsEnabled(p.activitySuggestionsEnabled !== false);

      const prefRes = await api.get<{ success: boolean; preferences: any }>(
        '/fitness/preferences'
      );
      setPreferences(prefRes.preferences);

      const dsRes = await api.get<any>('/fitness/data-sources');
      setDataSources(dsRes);
    } catch (err: any) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadProfileData();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setIsSaving(true);
    setMessage(null);

    try {
      await api.put('/fitness/profile', {
        name,
        age: parseInt(age, 10) || profile.age,
        genderOptional: profile.genderOptional,
        height: parseFloat(height),
        weight: parseFloat(weight),
        fitnessGoal,
        activityLevelInput,
        averageDailySteps: profile.averageDailySteps,
        gymStatus: profile.gymStatus,
        workoutType: profile.workoutType,
        workoutFrequency: profile.workoutFrequency,
        preferredWorkoutTime: profile.preferredWorkoutTime,
        dietaryPreference,
        sleepDuration: parseFloat(sleepDuration),
        waterIntake: parseFloat(waterIntake),
        limitationsText: limitationsText.trim() || null,
        healthLimitations,
        likedFoods,
        dislikedFoods,
        allergies,
        preferredActivities,
        fitnessFoodSuggestionsEnabled: preferences.fitnessFoodSuggestionsEnabled,
        activitySuggestionsEnabled,
      });

      // Save notification preferences
      await api.put('/fitness/preferences', preferences);

      // Save food preference toggle
      await api.put('/fitness/food-preference', {
        enabled: preferences.fitnessFoodSuggestionsEnabled,
      });

      setMessage('Profile and preferences updated successfully.');
    } catch (err: any) {
      setMessage(err.message || 'Failed to update profile.');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center space-y-4">
        <div className="w-12 h-12 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">
          Loading Profile...
        </p>
      </div>
    );
  }

  return (
    <div className="py-4 sm:py-6">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Navigation Header */}
        <div className="flex items-center space-x-3">
          <Link
            to="/fitness"
            className="p-2.5 rounded-2xl bg-white border border-gray-200 hover:border-gray-300 text-gray-600 shadow-2xs transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
              Fitness Profile & Settings
            </h1>
            <p className="text-xs text-gray-500">
              Manage your biometric goals, notification rules, and source adapters
            </p>
          </div>
        </div>

        {/* Persistent Disclaimer */}
        <FitnessDisclaimer />

        {message && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs sm:text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {message}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-6">
          {/* Biometric & Goal Information */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <User className="w-4 h-4 text-orange-500" /> Biometrics & Objective
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Primary Fitness Goal
                </label>
                <select
                  value={fitnessGoal}
                  onChange={(e) => setFitnessGoal(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                >
                  <option value="GENERAL_FITNESS">General Fitness</option>
                  <option value="WEIGHT_MANAGEMENT">Weight Management</option>
                  <option value="MUSCLE_BUILDING">Muscle Building</option>
                  <option value="STRENGTH_IMPROVEMENT">Strength Improvement</option>
                  <option value="DAILY_ACTIVITY_IMPROVEMENT">Daily Movement Boost</option>
                  <option value="ENDURANCE">Endurance & Stamina</option>
                  <option value="HEALTHY_LIFESTYLE">Healthy Lifestyle</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Age (Years)</label>
                <input
                  type="number"
                  min="10"
                  max="120"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Activity Level</label>
                <select
                  value={activityLevelInput}
                  onChange={(e) => setActivityLevelInput(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                >
                  <option value="SEDENTARY">Sedentary</option>
                  <option value="LIGHTLY_ACTIVE">Lightly Active</option>
                  <option value="MODERATELY_ACTIVE">Moderately Active</option>
                  <option value="HIGHLY_ACTIVE">Highly Active</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Height (cm)</label>
                <input
                  type="number"
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Weight (kg)</label>
                <input
                  type="number"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Target Daily Water (L)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={waterIntake}
                  onChange={(e) => setWaterIntake(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Target Sleep (Hours)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={sleepDuration}
                  onChange={(e) => setSleepDuration(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Diet Type
                </label>
                <select
                  value={dietaryPreference}
                  onChange={(e) => setDietaryPreference(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                >
                  {DIET_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <ChipInputGroup
                  label="Health Limitations / Cautions"
                  presets={COMMON_HEALTH_LIMITATIONS}
                  values={healthLimitations}
                  onChange={setHealthLimitations}
                  placeholder="Add your own limitation..."
                  accent="orange"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Self-Disclosed Limitations or Notes
                </label>
                <input
                  type="text"
                  value={limitationsText}
                  onChange={(e) => setLimitationsText(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  placeholder="e.g. Mild knee stiffness on stairs"
                />
              </div>
            </div>
          </div>

          {/* Health Profile: Likes, Dislikes, Allergies & Preferred Activities */}
          <div className="bg-white/95 rounded-3xl border border-gray-100 shadow-sm p-6 space-y-5">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <Utensils className="w-4 h-4 text-orange-500" /> Food Preferences, Allergies & Activities
            </h3>

            <ChipInputGroup
              label="Food Allergies"
              helperText="Matched foods are excluded from recommendations and trigger a warning modal before cart."
              presets={COMMON_ALLERGIES}
              values={allergies}
              onChange={setAllergies}
              placeholder="Add your own allergy..."
              accent="red"
            />

            <ChipInputGroup
              label="Liked Foods"
              presets={COMMON_LIKED_FOODS}
              values={likedFoods}
              onChange={setLikedFoods}
              placeholder="Add your own favourite food..."
              accent="emerald"
            />

            <ChipInputGroup
              label="Disliked Foods"
              presets={COMMON_DISLIKED_FOODS}
              values={dislikedFoods}
              onChange={setDislikedFoods}
              placeholder="Add your own dislike..."
              accent="orange"
            />

            <ChipInputGroup
              label="Preferred Activities"
              presets={COMMON_PREFERRED_ACTIVITIES}
              values={preferredActivities}
              onChange={setPreferredActivities}
              placeholder="Add your own activity..."
              accent="indigo"
            />

            <div className="flex items-center justify-between p-4 bg-indigo-50/50 rounded-2xl border border-indigo-100">
              <div>
                <span className="text-sm font-bold text-gray-900 block">
                  Post-Meal Moderate Activity Ideas
                </span>
                <span className="text-xs text-gray-500 block mt-0.5">
                  Show friendly optional movement ideas after delivered meals (automatically hidden for under-18 or underweight users).
                </span>
              </div>
              <input
                type="checkbox"
                checked={activitySuggestionsEnabled}
                onChange={(e) => setActivitySuggestionsEnabled(e.target.checked)}
                className="w-5 h-5 text-orange-500 rounded-md focus:ring-orange-500 border-gray-300"
              />
            </div>

            <p className="text-[11px] text-gray-500 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-600" />
              Your allergies, diet, and health limitations stay private and are never shared with restaurants.
            </p>
          </div>

          {/* Smart Food Suggestions Toggle */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <Utensils className="w-4 h-4 text-orange-500" /> Food & Nutrition Integration
            </h3>

            <div className="flex items-center justify-between p-4 bg-orange-50/40 rounded-2xl border border-orange-100">
              <div>
                <span className="text-sm font-bold text-gray-900 block">
                  Fitness-Based Food Suggestions
                </span>
                <span className="text-xs text-gray-500 block mt-0.5">
                  Show "Recommended for Your Fitness Goal" category sections across food ordering.
                </span>
              </div>
              <input
                type="checkbox"
                checked={preferences.fitnessFoodSuggestionsEnabled}
                onChange={(e) =>
                  setPreferences({
                    ...preferences,
                    fitnessFoodSuggestionsEnabled: e.target.checked,
                  })
                }
                className="w-5 h-5 text-orange-500 rounded-md focus:ring-orange-500 border-gray-300"
              />
            </div>
          </div>

          {/* Notification Preferences */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <Bell className="w-4 h-4 text-orange-500" /> Notification Preferences
            </h3>

            <div className="space-y-3">
              {[
                { key: 'inactivityEnabled', label: 'Inactivity Nudges (gentle movement reminders)' },
                { key: 'stepProximityEnabled', label: 'Step Goal Proximity (alert when near target)' },
                { key: 'workoutReminderEnabled', label: 'Scheduled Workout Reminders' },
                { key: 'hydrationEnabled', label: 'Hydration Reminders' },
                { key: 'recoveryEnabled', label: 'Recovery Day Guidance Notices' },
              ].map((item) => (
                <div key={item.key} className="flex items-center justify-between py-1">
                  <span className="text-xs font-semibold text-gray-700">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={preferences[item.key] ?? true}
                    onChange={(e) =>
                      setPreferences({ ...preferences, [item.key]: e.target.checked })
                    }
                    className="w-4 h-4 text-orange-500 rounded-md focus:ring-orange-500 border-gray-300"
                  />
                </div>
              ))}

              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-gray-100">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Quiet Hours Start
                  </label>
                  <input
                    type="text"
                    value={preferences.quietHoursStart || '22:00'}
                    onChange={(e) =>
                      setPreferences({ ...preferences, quietHoursStart: e.target.value })
                    }
                    className="w-full px-3 py-1.5 rounded-xl border border-gray-200 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Quiet Hours End
                  </label>
                  <input
                    type="text"
                    value={preferences.quietHoursEnd || '07:00'}
                    onChange={(e) =>
                      setPreferences({ ...preferences, quietHoursEnd: e.target.value })
                    }
                    className="w-full px-3 py-1.5 rounded-xl border border-gray-200 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Data Sources Status (Manual=Active, Devices=Planned) */}
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-4">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <Smartphone className="w-4 h-4 text-orange-500" /> Connected Data Sources
            </h3>

            {dataSources && (
              <div className="space-y-3">
                {/* Active Source */}
                <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-500"></div>
                    <div>
                      <span className="text-xs font-bold text-gray-900 block">
                        {dataSources.activeSource.name}
                      </span>
                      <span className="text-[11px] text-gray-500">
                        {dataSources.activeSource.description}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    ACTIVE
                  </span>
                </div>

                {/* Planned Sources */}
                {dataSources.plannedSources.map((ds: any) => (
                  <div
                    key={ds.id}
                    className="p-3 bg-gray-50 border border-gray-100 rounded-2xl flex items-center justify-between opacity-80"
                  >
                    <div className="flex items-center space-x-3">
                      <Lock className="w-4 h-4 text-gray-400" />
                      <div>
                        <span className="text-xs font-semibold text-gray-700 block">
                          {ds.name}
                        </span>
                        <span className="text-[10px] text-gray-400">{ds.description}</span>
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">
                      PLANNED (POST-MVP)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Submit Button */}
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSaving}
              className="px-8 py-3 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-2xl shadow-xs transition flex items-center gap-2 text-sm disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Saving Changes...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
