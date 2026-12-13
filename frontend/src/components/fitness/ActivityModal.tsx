import React, { useState, useEffect } from 'react';
import { X, Footprints, Flame, Clock, Droplets, Moon, Dumbbell, Save } from 'lucide-react';
import { api } from '../../api/client';
import { DailyActivity } from '../../types/fitness';

interface ActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  initialData?: DailyActivity | null;
}

export const ActivityModal: React.FC<ActivityModalProps> = ({
  isOpen,
  onClose,
  onSaved,
  initialData,
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const cleanDate = (d?: string | null) => (d ? d.split('T')[0] : todayStr);

  const [date, setDate] = useState(cleanDate(initialData?.date));
  const [steps, setSteps] = useState<string>(initialData?.steps != null ? initialData.steps.toString() : '');
  const [caloriesBurned, setCaloriesBurned] = useState<string>(
    initialData?.caloriesBurned != null ? initialData.caloriesBurned.toString() : ''
  );
  const [activeMinutes, setActiveMinutes] = useState<string>(
    initialData?.activeMinutes != null ? initialData.activeMinutes.toString() : ''
  );
  const [distance, setDistance] = useState<string>(initialData?.distance != null ? initialData.distance.toString() : '');
  const [waterIntake, setWaterIntake] = useState<string>(
    initialData?.waterIntake != null ? initialData.waterIntake.toString() : ''
  );
  const [sleepHours, setSleepHours] = useState<string>(
    initialData?.sleepHours != null ? initialData.sleepHours.toString() : ''
  );
  const [workoutMinutes, setWorkoutMinutes] = useState<string>(
    initialData?.workoutMinutes != null ? initialData.workoutMinutes.toString() : ''
  );
  const [notes, setNotes] = useState<string>(initialData?.notes || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDate(cleanDate(initialData?.date));
      setSteps(initialData?.steps != null ? initialData.steps.toString() : '');
      setCaloriesBurned(initialData?.caloriesBurned != null ? initialData.caloriesBurned.toString() : '');
      setActiveMinutes(initialData?.activeMinutes != null ? initialData.activeMinutes.toString() : '');
      setDistance(initialData?.distance != null ? initialData.distance.toString() : '');
      setWaterIntake(initialData?.waterIntake != null ? initialData.waterIntake.toString() : '');
      setSleepHours(initialData?.sleepHours != null ? initialData.sleepHours.toString() : '');
      setWorkoutMinutes(initialData?.workoutMinutes != null ? initialData.workoutMinutes.toString() : '');
      setNotes(initialData?.notes || '');
      setError(null);
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    try {
      await api.post('/fitness/activity', {
        date,
        steps: steps ? parseInt(steps, 10) : null,
        caloriesBurned: caloriesBurned ? parseFloat(caloriesBurned) : null,
        activeMinutes: activeMinutes ? parseInt(activeMinutes, 10) : null,
        distance: distance ? parseFloat(distance) : null,
        waterIntake: waterIntake ? parseFloat(waterIntake) : null,
        sleepHours: sleepHours ? parseFloat(sleepHours) : null,
        workoutMinutes: workoutMinutes ? parseInt(workoutMinutes, 10) : null,
        source: 'MANUAL',
        isReliable: true,
        notes: notes.trim() || null,
      });

      onSaved();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to record activity. Please check values.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-xl border border-gray-100 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-gray-100">
          <div>
            <h3 className="text-lg font-black text-gray-900 tracking-tight">
              {initialData?.steps !== undefined && initialData?.steps !== null
                ? 'Edit Activity Entry'
                : 'Log Daily Activity'}
            </h3>
            <p className="text-xs text-gray-500">Record your manual fitness & movement metrics</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">
              Date
            </label>
            <input
              type="date"
              value={date}
              max={todayStr}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
                <Footprints className="w-3.5 h-3.5 text-orange-500" /> Steps
              </label>
              <input
                type="number"
                min="0"
                max="150000"
                placeholder="e.g. 6500"
                value={steps}
                onChange={(e) => setSteps(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-rose-500" /> Calories Burned
              </label>
              <input
                type="number"
                min="0"
                placeholder="e.g. 350"
                value={caloriesBurned}
                onChange={(e) => setCaloriesBurned(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-emerald-500" /> Active Minutes
              </label>
              <input
                type="number"
                min="0"
                max="1440"
                placeholder="e.g. 40"
                value={activeMinutes}
                onChange={(e) => setActiveMinutes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
                <Footprints className="w-3.5 h-3.5 text-indigo-500" /> Distance (km)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                placeholder="e.g. 4.5"
                value={distance}
                onChange={(e) => setDistance(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
                <Droplets className="w-3.5 h-3.5 text-blue-500" /> Water (Liters)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="20"
                placeholder="e.g. 2.5"
                value={waterIntake}
                onChange={(e) => setWaterIntake(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
                <Moon className="w-3.5 h-3.5 text-slate-500" /> Sleep (Hours)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="24"
                placeholder="e.g. 7.5"
                value={sleepHours}
                onChange={(e) => setSleepHours(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1 flex items-center gap-1">
              <Dumbbell className="w-3.5 h-3.5 text-purple-500" /> Workout Duration (Minutes)
            </label>
            <input
              type="number"
              min="0"
              placeholder="e.g. 45"
              value={workoutMinutes}
              onChange={(e) => setWorkoutMinutes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Activity Notes (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="e.g. Morning jog in park, feeling energetic"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-hidden focus:ring-2 focus:ring-orange-500"
            />
          </div>

          <div className="pt-3 border-t border-gray-100 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-gray-600 hover:text-gray-800 rounded-xl hover:bg-gray-100 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-bold text-white bg-orange-500 hover:bg-orange-600 rounded-xl shadow-xs transition flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {isSubmitting ? 'Saving...' : 'Save Activity'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
