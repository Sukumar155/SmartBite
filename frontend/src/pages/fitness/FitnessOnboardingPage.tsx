import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Heart,
  Target,
  Activity,
  Dumbbell,
  ShieldCheck,
  ArrowRight,
  Info,
  Clock,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api/client';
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
import { FitnessGoal } from '../../types/fitness';

export const FitnessOnboardingPage: React.FC = () => {
  const navigate = useNavigate();

  // Form State
  const [name, setName] = useState('');
  const [age, setAge] = useState<string>('28');
  const [genderOptional, setGenderOptional] = useState('');
  const [height, setHeight] = useState<string>('172');
  const [weight, setWeight] = useState<string>('68');
  const [fitnessGoal, setFitnessGoal] = useState<FitnessGoal>('GENERAL_FITNESS');
  const [activityLevelInput, setActivityLevelInput] = useState('MODERATELY_ACTIVE');
  const [averageDailySteps, setAverageDailySteps] = useState<string>('5500');
  const [gymStatus, setGymStatus] = useState('HOME_WORKOUT');
  const [workoutType, setWorkoutType] = useState('Brisk Walking & Light Cardio');
  const [workoutFrequency, setWorkoutFrequency] = useState<string>('3');
  const [preferredWorkoutTime, setPreferredWorkoutTime] = useState('MORNING');
  const [dietaryPreference, setDietaryPreference] = useState('NO_PREFERENCE');
  const [sleepDuration, setSleepDuration] = useState<string>('7.5');
  const [waterIntake, setWaterIntake] = useState<string>('2.5');
  const [limitationsText, setLimitationsText] = useState('');
  const [healthLimitations, setHealthLimitations] = useState<string[]>([]);
  const [likedFoods, setLikedFoods] = useState<string[]>([]);
  const [dislikedFoods, setDislikedFoods] = useState<string[]>([]);
  const [allergies, setAllergies] = useState<string[]>([]);
  const [preferredActivities, setPreferredActivities] = useState<string[]>(['Brisk walking']);
  const [fitnessFoodSuggestionsEnabled, setFitnessFoodSuggestionsEnabled] = useState(true);
  const [activitySuggestionsEnabled, setActivitySuggestionsEnabled] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const goalsList: { value: FitnessGoal; title: string; desc: string }[] = [
    {
      value: 'GENERAL_FITNESS',
      title: 'General Fitness',
      desc: 'Balanced everyday movement, endurance, and cardiovascular health.',
    },
    {
      value: 'WEIGHT_MANAGEMENT',
      title: 'Weight Management',
      desc: 'Support healthy activity patterns and lighter meal options.',
    },
    {
      value: 'MUSCLE_BUILDING',
      title: 'Muscle Building',
      desc: 'Hypertrophy training paired with protein-rich food categories.',
    },
    {
      value: 'STRENGTH_IMPROVEMENT',
      title: 'Strength Improvement',
      desc: 'Progressive resistance training and structured recovery cycles.',
    },
    {
      value: 'DAILY_ACTIVITY_IMPROVEMENT',
      title: 'Daily Movement Boost',
      desc: 'Overcoming sedentary desk habits through gradual step progression.',
    },
    {
      value: 'ENDURANCE',
      title: 'Endurance & Stamina',
      desc: 'Aerobic base conditioning and steady-state cardiovascular focus.',
    },
    {
      value: 'HEALTHY_LIFESTYLE',
      title: 'Healthy Lifestyle',
      desc: 'Holistic focus on sleep regularity, hydration, and mindful routines.',
    },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      await api.post('/fitness/profile', {
        name: name.trim() || 'SmartBite Member',
        age: parseInt(age, 10),
        genderOptional: genderOptional || null,
        height: parseFloat(height),
        weight: parseFloat(weight),
        fitnessGoal,
        activityLevelInput,
        averageDailySteps: parseInt(averageDailySteps, 10),
        gymStatus,
        workoutType: workoutType || null,
        workoutFrequency: parseInt(workoutFrequency, 10),
        preferredWorkoutTime,
        dietaryPreference,
        sleepDuration: parseFloat(sleepDuration),
        waterIntake: parseFloat(waterIntake),
        limitationsText: limitationsText.trim() || null,
        healthLimitations,
        likedFoods,
        dislikedFoods,
        allergies,
        preferredActivities,
        fitnessFoodSuggestionsEnabled,
        activitySuggestionsEnabled,
      });

      navigate('/fitness');
    } catch (err: any) {
      setError(err.message || 'Failed to complete fitness onboarding.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="py-6 sm:py-8">
      <div className="max-w-3xl mx-auto space-y-8">
        {/* Banner Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-orange-100 text-orange-700 text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-4 h-4" /> Smart Fitness Monitor
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-gray-900 tracking-tight">
            Personalize Your Daily Wellness Journey
          </h1>
          <p className="text-sm sm:text-base text-gray-600 max-w-xl mx-auto">
            SmartBite's wellness assistant tailors daily movement goals, rest days, and relevant food recommendations to your authentic routine — never arbitrary requirements.
          </p>
        </div>

        {/* Persistent Disclaimer */}
        <FitnessDisclaimer />

        {error && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-xs sm:text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Main Onboarding Form */}
        <form onSubmit={handleSubmit} className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 sm:p-8 space-y-8">
          {/* Section 1: Basic Identity & Biometrics */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <Heart className="w-4 h-4 text-orange-500" /> 1. Basic Profile & Biometrics
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Your Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Rahul Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Age (Years)
                </label>
                <input
                  type="number"
                  min="12"
                  max="100"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Height (cm)
                </label>
                <input
                  type="number"
                  min="60"
                  max="250"
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Weight (kg)
                </label>
                <input
                  type="number"
                  min="25"
                  max="300"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  required
                />
              </div>
            </div>
          </div>

          {/* Section 2: Fitness Goal */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <Target className="w-4 h-4 text-orange-500" /> 2. Primary Fitness Goal
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {goalsList.map((g) => (
                <div
                  key={g.value}
                  onClick={() => setFitnessGoal(g.value)}
                  className={`p-4 rounded-2xl border-2 cursor-pointer transition-all ${
                    fitnessGoal === g.value
                      ? 'border-orange-500 bg-orange-50/40 shadow-xs'
                      : 'border-gray-100 hover:border-gray-200 bg-gray-50/30'
                  }`}
                >
                  <span className="text-xs font-bold text-gray-900 block">{g.title}</span>
                  <span className="text-[11px] text-gray-500 leading-relaxed block mt-1">
                    {g.desc}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Section 3: Baseline Activity & Routine */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <Activity className="w-4 h-4 text-orange-500" /> 3. Current Baseline & Movement
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Estimated Average Daily Steps
                </label>
                <input
                  type="number"
                  min="500"
                  max="50000"
                  step="500"
                  value={averageDailySteps}
                  onChange={(e) => setAverageDailySteps(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                  required
                />
                <span className="text-[10px] text-gray-400 mt-1 block">
                  Used as your provisional baseline until 5 daily logs are recorded.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Daily Activity Level
                </label>
                <select
                  value={activityLevelInput}
                  onChange={(e) => setActivityLevelInput(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                >
                  <option value="SEDENTARY">Sedentary (mostly sitting)</option>
                  <option value="LIGHTLY_ACTIVE">Lightly Active (everyday chores, short walks)</option>
                  <option value="MODERATELY_ACTIVE">Moderately Active (exercise 2-3x/week)</option>
                  <option value="HIGHLY_ACTIVE">Highly Active (intense training or physical job)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Workout Environment
                </label>
                <select
                  value={gymStatus}
                  onChange={(e) => setGymStatus(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                >
                  <option value="HOME_WORKOUT">Home Workouts (mat, bodyweight, dumbbells)</option>
                  <option value="GYM_GOER">Commercial Gym (barbells, machines)</option>
                  <option value="OUTDOOR">Outdoor (running, cycling, parks)</option>
                  <option value="NON_GYM">Non-Gym (daily walking and active mobility)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Weekly Workout Days
                </label>
                <input
                  type="number"
                  min="0"
                  max="7"
                  value={workoutFrequency}
                  onChange={(e) => setWorkoutFrequency(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Rest, Recovery & Hydration */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <Clock className="w-4 h-4 text-orange-500" /> 4. Hydration & Sleep Routine
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Target Sleep (Hours/Night)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="4"
                  max="12"
                  value={sleepDuration}
                  onChange={(e) => setSleepDuration(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Target Daily Water (Liters)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="10"
                  value={waterIntake}
                  onChange={(e) => setWaterIntake(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Diet Type
                </label>
                <select
                  value={dietaryPreference}
                  onChange={(e) => setDietaryPreference(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-orange-500"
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
                  label="Health Limitations / Movement Cautions (Optional)"
                  helperText="Choose common movement or dietary cautions, or add your own."
                  presets={COMMON_HEALTH_LIMITATIONS}
                  values={healthLimitations}
                  onChange={setHealthLimitations}
                  placeholder="Add your own limitation (e.g. Ankle sprain recovery)..."
                  accent="orange"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
                  Additional Limitation Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Mild lower-back sensitivity, avoid heavy spine loading"
                  value={limitationsText}
                  onChange={(e) => setLimitationsText(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500"
                />
                <span className="text-[10px] text-gray-400 mt-1 block">
                  Optional self-disclosure to ensure conservative low-impact guidance. Not a clinical assessment.
                </span>
              </div>
            </div>
          </div>

          {/* Section 5: Food Likes, Dislikes, Allergies & Preferred Activities */}
          <div className="space-y-5">
            <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b pb-2">
              <Dumbbell className="w-4 h-4 text-orange-500" /> 5. Food Preferences, Allergies & Activities
            </h3>

            <ChipInputGroup
              label="Food Allergies & Intolerances"
              helperText="Items matching any selected allergy are never recommended and trigger a pre-cart alert."
              presets={COMMON_ALLERGIES}
              values={allergies}
              onChange={setAllergies}
              placeholder="Add your own allergy (e.g. Mustard, Cashews)..."
              accent="red"
            />

            <ChipInputGroup
              label="Foods You Like"
              presets={COMMON_LIKED_FOODS}
              values={likedFoods}
              onChange={setLikedFoods}
              placeholder="Add your own favourite food..."
              accent="emerald"
            />

            <ChipInputGroup
              label="Foods You Dislike / Prefer Less Often"
              presets={COMMON_DISLIKED_FOODS}
              values={dislikedFoods}
              onChange={setDislikedFoods}
              placeholder="Add your own dislike..."
              accent="orange"
            />

            <ChipInputGroup
              label="Preferred Movement & Activities"
              presets={COMMON_PREFERRED_ACTIVITIES}
              values={preferredActivities}
              onChange={setPreferredActivities}
              placeholder="Add your own activity (e.g. Badminton, Dance)..."
              accent="indigo"
            />
          </div>

          {/* Section 6: Preferences & Smart Food Suggestions */}
          <div className="p-4 bg-orange-50/40 rounded-2xl border border-orange-100 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-gray-900 block">
                  Fitness-Based Food Suggestions
                </span>
                <span className="text-[11px] text-gray-600 block mt-0.5">
                  Display "Recommended for you" categories on restaurants (respecting diet & allergies).
                </span>
              </div>
              <input
                type="checkbox"
                checked={fitnessFoodSuggestionsEnabled}
                onChange={(e) => setFitnessFoodSuggestionsEnabled(e.target.checked)}
                className="w-5 h-5 text-orange-500 rounded-md focus:ring-orange-500 border-gray-300"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-orange-100/80">
              <div>
                <span className="text-xs font-bold text-gray-900 block">
                  Post-Meal Moderate Activity Ideas
                </span>
                <span className="text-[11px] text-gray-600 block mt-0.5">
                  Optional friendly activity ideas after meals (adults 18+ healthy BMI only; turn off anytime).
                </span>
              </div>
              <input
                type="checkbox"
                checked={activitySuggestionsEnabled}
                onChange={(e) => setActivitySuggestionsEnabled(e.target.checked)}
                className="w-5 h-5 text-orange-500 rounded-md focus:ring-orange-500 border-gray-300"
              />
            </div>

            <span className="text-[10px] text-gray-400 block border-t border-orange-100/80 pt-2">
              🔒 Privacy Guaranteed: Your private health profile and allergies are never shared with restaurants.
            </span>
          </div>

          {/* Submit Button */}
          <div className="pt-4 flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-8 py-3.5 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-2xl shadow-md shadow-orange-500/20 transition flex items-center justify-center gap-2 disabled:opacity-50 text-sm tracking-wide"
            >
              {isSubmitting ? 'Personalizing Profile...' : 'Complete Setup & Open Dashboard'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
