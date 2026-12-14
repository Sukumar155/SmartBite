import React, { useEffect, useRef, useState } from 'react';
import { Activity, Lock, Play, Save, ShieldCheck, Smartphone, Square, Unlock } from 'lucide-react';
import { api } from '../../api/client';

interface SensorStepCounterProps {
  todayStr: string;
  initialSavedSensorSteps?: number | null;
  onSaved: () => Promise<void> | void;
  onOpenManualEntry: () => void;
}

export const SensorStepCounter: React.FC<SensorStepCounterProps> = ({
  todayStr,
  initialSavedSensorSteps,
  onSaved,
  onOpenManualEntry,
}) => {
  const [savedSensorSteps, setSavedSensorSteps] = useState<number>(initialSavedSensorSteps || 0);
  const [sessionSteps, setSessionSteps] = useState<number>(0);
  const [isTracking, setIsTracking] = useState<boolean>(false);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [permissionState, setPermissionState] = useState<'idle' | 'granted' | 'denied' | 'unsupported'>('idle');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  const wakeLockRef = useRef<any>(null);
  const lastPeakTimeRef = useRef<number>(0);
  const filteredAccelRef = useRef<number>(9.81);
  const wasAboveThresholdRef = useRef<boolean>(false);
  const isTrackingRef = useRef<boolean>(false);

  useEffect(() => {
    setSavedSensorSteps(initialSavedSensorSteps || 0);
  }, [initialSavedSensorSteps]);

  const releaseWakeLock = async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      // Ignore wake lock release errors
    } finally {
      setWakeLockActive(false);
    }
  };

  const acquireWakeLock = async () => {
    try {
      const nav = navigator as any;
      if (nav?.wakeLock?.request) {
        const sentinel = await nav.wakeLock.request('screen');
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener?.('release', () => {
          setWakeLockActive(false);
        });
      }
    } catch {
      setWakeLockActive(false);
    }
  };

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && isTrackingRef.current && !wakeLockRef.current) {
        acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    if (!isTracking) return;

    const handleDeviceMotion = (event: DeviceMotionEvent) => {
      const acc = event.accelerationIncludingGravity || event.acceleration;
      if (!acc) return;
      const x = acc.x ?? 0;
      const y = acc.y ?? 0;
      const z = acc.z ?? 0;
      const magnitude = Math.sqrt(x * x + y * y + z * z);

      // Exponential smoothing baseline to estimate gravity + posture
      const baseline = filteredAccelRef.current;
      filteredAccelRef.current = baseline * 0.88 + magnitude * 0.12;
      const delta = magnitude - filteredAccelRef.current;

      const now = Date.now();
      const threshold = event.accelerationIncludingGravity ? 1.65 : 1.45;
      if (delta > threshold && !wasAboveThresholdRef.current && now - lastPeakTimeRef.current > 330) {
        wasAboveThresholdRef.current = true;
        lastPeakTimeRef.current = now;
        setSessionSteps((prev) => prev + 1);
      } else if (delta < threshold * 0.45) {
        wasAboveThresholdRef.current = false;
      }
    };

    window.addEventListener('devicemotion', handleDeviceMotion);
    return () => {
      window.removeEventListener('devicemotion', handleDeviceMotion);
    };
  }, [isTracking]);

  useEffect(() => {
    return () => {
      isTrackingRef.current = false;
      releaseWakeLock();
    };
  }, []);

  const handleStart = async () => {
    setStatusMessage(null);

    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setPermissionState('unsupported');
      setStatusMessage(
        'Motion sensors are not supported in this browser. Use Manual Entry anytime.'
      );
      return;
    }

    const dmEvent = window.DeviceMotionEvent as any;
    if (typeof dmEvent?.requestPermission === 'function') {
      try {
        const result = await dmEvent.requestPermission();
        if (result !== 'granted') {
          setPermissionState('denied');
          setStatusMessage('Motion sensor permission was declined. Manual entry remains available.');
          return;
        }
      } catch {
        setPermissionState('denied');
        setStatusMessage('Could not obtain motion sensor permission.');
        return;
      }
    }

    setPermissionState('granted');
    isTrackingRef.current = true;
    setIsTracking(true);
    await acquireWakeLock();
    setStatusMessage('Sensor counter active. Keep this page open while walking.');
  };

  const handleStop = async () => {
    isTrackingRef.current = false;
    setIsTracking(false);
    await releaseWakeLock();
    setStatusMessage('Counter paused. Save your estimated session steps below.');
  };

  const totalSensorSteps = savedSensorSteps + sessionSteps;

  const handleSaveSensorSteps = async () => {
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const distanceKm = Number((totalSensorSteps * 0.00075).toFixed(2));
      const estimatedActiveMins = Math.max(1, Math.round(totalSensorSteps / 95));
      const estimatedCals = Math.round(totalSensorSteps * 0.04);

      await api.post('/fitness/activity', {
        date: todayStr,
        steps: totalSensorSteps,
        distance: distanceKm,
        activeMinutes: estimatedActiveMins,
        caloriesBurned: estimatedCals,
        source: 'SENSOR',
        isReliable: true,
        notes: 'Estimated — counted via motion sensor while page open',
      });

      setSavedSensorSteps(totalSensorSteps);
      setSessionSteps(0);
      setStatusMessage(`Saved ${totalSensorSteps.toLocaleString()} estimated sensor steps without double counting.`);
      await onSaved();
    } catch (err: any) {
      setStatusMessage(err.message || 'Failed to save sensor steps.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="bg-white/95 rounded-3xl border border-emerald-200/80 shadow-sm p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              <Smartphone className="w-3.5 h-3.5" /> Motion Sensor Counter
            </span>
            <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
              Estimated — counts only while this page is open
            </span>
          </div>
          <h3 className="text-lg font-black text-gray-900 mt-1.5">
            Live Phone Accelerometer Step Counter
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Uses your device&apos;s motion sensor &amp; keeps screen awake during active sessions. Manual entry remains available and merged safely without double counting.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-xl border ${
              wakeLockActive
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-gray-50 text-gray-500 border-gray-200'
            }`}
          >
            {wakeLockActive ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            {wakeLockActive ? 'Wake Lock Active' : 'Wake Lock Standby'}
          </span>
        </div>
      </div>

      {/* Live & Saved Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200/70">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            Session Steps (Live)
          </span>
          <div className="text-2xl font-black text-emerald-950 mt-0.5 flex items-center gap-2">
            {sessionSteps.toLocaleString()}
            {isTracking && (
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
            )}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80">
          <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
            Saved Sensor Total Today
          </span>
          <div className="text-2xl font-black text-gray-900 mt-0.5">
            {savedSensorSteps.toLocaleString()}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-orange-50/70 border border-orange-200/70">
          <span className="text-[10px] font-bold uppercase tracking-wider text-orange-700">
            Estimated Distance (Sensor)
          </span>
          <div className="text-2xl font-black text-orange-950 mt-0.5">
            {(totalSensorSteps * 0.00075).toFixed(2)} km
          </div>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          {!isTracking ? (
            <button
              type="button"
              onClick={handleStart}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
            >
              <Play className="w-4 h-4" /> Start Counter
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStop}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition"
            >
              <Square className="w-4 h-4" /> Stop Counter
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveSensorSteps}
            disabled={isSaving || sessionSteps === 0}
            className="px-4 py-2.5 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition disabled:opacity-40"
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Saving...' : `Save Sensor Steps (${totalSensorSteps.toLocaleString()})`}
          </button>

          <button
            type="button"
            onClick={onOpenManualEntry}
            className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 text-xs font-bold transition"
          >
            Manual Entry Instead
          </button>
        </div>

        <span className="text-[11px] text-gray-400 inline-flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          Permission: {permissionState}
        </span>
      </div>
    </div>
  );
};
