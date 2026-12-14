import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Volume2,
  VolumeX,
  Move3d,
} from 'lucide-react';
import { FitnessDisclaimer } from '../../components/fitness/FitnessDisclaimer';
import { FitnessCoachScene } from '../../components/fitness/FitnessCoachScene';
import { COACH_EXERCISES, CoachExerciseId } from '../../constants/exerciseCoachCatalog';

export const FitnessCoachPage: React.FC = () => {
  const [selectedId, setSelectedId] = useState<CoachExerciseId>('squat');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [phase, setPhase] = useState<number>(0);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const lastSpokenCueRef = useRef<string>('');

  const exercise = useMemo(
    () => COACH_EXERCISES.find((ex) => ex.id === selectedId) || COACH_EXERCISES[0],
    [selectedId]
  );

  const activeCue = useMemo(() => {
    return (
      exercise.cues.find((c) => phase >= c.phaseRange[0] && phase < c.phaseRange[1]) ||
      exercise.cues[0]
    );
  }, [exercise, phase]);

  // Cancel speech synthesis when muted, paused, exercise changed, or unmounted
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    lastSpokenCueRef.current = '';
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [selectedId, isMuted]);

  useEffect(() => {
    if (!isPlaying || isMuted) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const cueKey = `${exercise.id}:${activeCue.voiceCue}`;
    if (lastSpokenCueRef.current === cueKey) return;
    lastSpokenCueRef.current = cueKey;

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(activeCue.voiceCue);
      utterance.rate = 0.96;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Speech synthesis gracefully skipped if blocked by browser autoplay policy
    }
  }, [activeCue.voiceCue, exercise.id, isMuted, isPlaying]);

  return (
    <div className="py-4 sm:py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <Link
              to="/fitness"
              className="p-2.5 rounded-2xl bg-white/95 border border-gray-200 hover:border-gray-300 text-gray-600 shadow-2xs transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight flex items-center gap-2">
                <Move3d className="w-7 h-7 text-orange-500" />
                3D Guided Exercise Coach
              </h1>
              <p className="text-xs text-gray-500">
                Lazy-loaded interactive 3D posture preview — drag to rotate 360°, play or pause anytime
              </p>
            </div>
          </div>
        </div>

        <FitnessDisclaimer />

        {/* Exercise Selector Pills */}
        <div className="flex flex-wrap gap-2">
          {COACH_EXERCISES.map((ex) => {
            const active = ex.id === selectedId;
            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => {
                  setSelectedId(ex.id);
                  setIsPlaying(true);
                }}
                className={`px-4 py-2 rounded-2xl text-xs sm:text-sm font-bold border transition ${
                  active
                    ? 'bg-gradient-to-r from-orange-500 to-rose-500 text-white border-orange-500 shadow-md shadow-orange-500/20'
                    : 'bg-white/95 text-gray-700 border-gray-200 hover:bg-orange-50'
                }`}
              >
                {ex.title}
              </button>
            );
          })}
        </div>

        {/* Main Studio Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left: Interactive 3D Viewport + Controls + On-Screen Captions */}
          <div className="lg:col-span-2 bg-white/95 rounded-3xl border border-gray-100 shadow-sm overflow-hidden flex flex-col">
            <div className="relative h-[380px] sm:h-[440px] w-full bg-slate-50">
              <FitnessCoachScene
                exerciseId={exercise.id}
                cycleSeconds={exercise.cycleSeconds}
                isPlaying={isPlaying}
                resetSignal={resetSignal}
                onPhaseChange={setPhase}
              />

              <div className="pointer-events-none absolute top-3 left-3 px-3 py-1 rounded-full bg-white/90 backdrop-blur-xs border border-gray-200 text-[11px] font-bold text-gray-700 shadow-2xs">
                Drag view to rotate · Scroll to zoom
              </div>
            </div>

            {/* Live Voice & Text Caption Bar */}
            <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 to-slate-800 text-white space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
                    On-Screen Coach Cue
                  </span>
                  <p className="text-sm sm:text-base font-bold leading-snug mt-0.5">
                    {activeCue.caption}
                  </p>
                </div>
              </div>

              {/* Playback Controls */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setResetSignal((n) => n + 1);
                    setIsPlaying(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-4 h-4" /> Restart Pose
                </button>

                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                    isMuted
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                      : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                  }`}
                >
                  {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  {isMuted ? 'Voice Muted' : 'Voice Cues On'}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Guidance & Safety Tips */}
          <div className="bg-white/95 rounded-3xl border border-gray-100 shadow-sm p-6 space-y-5">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600 bg-orange-50 px-2.5 py-0.5 rounded-full">
                {exercise.durationHint}
              </span>
              <h2 className="text-xl font-black text-gray-900 mt-2">{exercise.title}</h2>
              <p className="text-xs text-gray-500 mt-0.5">{exercise.subtitle}</p>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-amber-600" /> Safety & Comfort Tips
              </h3>
              <ul className="space-y-2 text-xs text-amber-950/90 leading-relaxed list-disc pl-4">
                {exercise.safetyTips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                Movement Phases
              </h4>
              <div className="space-y-2">
                {exercise.cues.map((cue, idx) => {
                  const isCurrent = cue.caption === activeCue.caption;
                  return (
                    <div
                      key={idx}
                      className={`p-3 rounded-2xl border text-xs transition ${
                        isCurrent
                          ? 'bg-orange-50 border-orange-300 text-orange-950 font-semibold'
                          : 'bg-gray-50/70 border-gray-100 text-gray-600'
                      }`}
                    >
                      {cue.caption}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FitnessCoachPage;
