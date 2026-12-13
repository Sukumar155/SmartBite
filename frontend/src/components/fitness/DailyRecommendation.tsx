import React from 'react';
import {
  Footprints,
  Dumbbell,
  HeartPulse,
  Droplets,
  Moon,
  Sparkles,
  CheckCircle2,
  Circle,
  HelpCircle,
} from 'lucide-react';
import { DailyRecommendationBriefing, RecommendationSection } from '../../types/fitness';

interface DailyRecommendationProps {
  briefing: DailyRecommendationBriefing;
  onCompleteSection?: (sectionId: string) => void;
}

export const DailyRecommendation: React.FC<DailyRecommendationProps> = ({
  briefing,
  onCompleteSection,
}) => {
  const getSectionIcon = (type: RecommendationSection['type']) => {
    switch (type) {
      case 'WALKING':
        return <Footprints className="w-5 h-5 text-orange-500" />;
      case 'WORKOUT':
        return <Dumbbell className="w-5 h-5 text-indigo-500" />;
      case 'RECOVERY':
        return <HeartPulse className="w-5 h-5 text-purple-500" />;
      case 'HYDRATION':
        return <Droplets className="w-5 h-5 text-blue-500" />;
      case 'SLEEP':
        return <Moon className="w-5 h-5 text-slate-500" />;
      case 'HABIT':
        return <Sparkles className="w-5 h-5 text-amber-500" />;
      default:
        return <Sparkles className="w-5 h-5 text-gray-500" />;
    }
  };

  const activityLevelLabels: Record<string, { label: string; color: string }> = {
    sedentary: { label: 'Sedentary Baseline', color: 'bg-gray-100 text-gray-700' },
    lightly_active: { label: 'Lightly Active', color: 'bg-blue-50 text-blue-700' },
    moderately_active: { label: 'Moderately Active', color: 'bg-emerald-50 text-emerald-700' },
    highly_active: { label: 'Highly Active', color: 'bg-purple-50 text-purple-700' },
    insufficient_data: { label: 'Awaiting Activity Baseline', color: 'bg-amber-50 text-amber-700' },
  };

  const levelInfo = activityLevelLabels[briefing.activityLevel.level] || {
    label: briefing.activityLevel.level,
    color: 'bg-gray-100 text-gray-700',
  };

  return (
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-6">
      {/* Header with Greeting & Goal Focus */}
      <div className="border-b border-gray-100 pb-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
              {briefing.greeting}
            </h3>
            <p className="text-sm font-semibold text-orange-600 mt-1">
              {briefing.todayGoal}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className={`text-xs font-bold px-3 py-1 rounded-full border border-current/20 ${levelInfo.color}`}>
              {levelInfo.label}
            </span>
          </div>
        </div>

        {briefing.activityLevel.rationale && (
          <p className="text-xs text-gray-500 mt-2 bg-gray-50 p-2.5 rounded-xl">
            <span className="font-semibold text-gray-700">Recent Context: </span>
            {briefing.activityLevel.rationale}
          </p>
        )}
      </div>

      {/* Structured Sections */}
      <div className="space-y-4">
        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
          Personalized Daily Action Plan
        </h4>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {briefing.sections.map((section) => (
            <div
              key={section.id}
              className={`p-4 rounded-2xl border transition-all flex flex-col justify-between ${
                section.completed
                  ? 'bg-emerald-50/40 border-emerald-200'
                  : 'bg-gray-50/50 hover:bg-white border-gray-100 hover:shadow-xs'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-lg bg-white border border-gray-100 shadow-2xs flex items-center justify-center">
                      {getSectionIcon(section.type)}
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                        {section.type}
                      </span>
                      <h5 className="text-sm font-bold text-gray-900 leading-snug">
                        {section.title}
                      </h5>
                    </div>
                  </div>

                  {onCompleteSection && (
                    <button
                      onClick={() => onCompleteSection(section.id)}
                      className={`text-xs p-1 rounded-full transition ${
                        section.completed
                          ? 'text-emerald-600 hover:text-emerald-700'
                          : 'text-gray-300 hover:text-orange-500'
                      }`}
                      title={section.completed ? 'Marked complete' : 'Mark as complete'}
                    >
                      {section.completed ? (
                        <CheckCircle2 className="w-5 h-5 fill-emerald-100" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>
                  )}
                </div>

                <p className="text-xs text-gray-600 leading-relaxed mb-3">
                  {section.description}
                </p>
              </div>

              <div className="pt-2 border-t border-gray-100/80 flex items-center justify-between text-[11px]">
                {section.target ? (
                  <span className="font-semibold text-gray-800 bg-white px-2 py-0.5 rounded-md border border-gray-200/60 shadow-2xs">
                    Target: {section.target}
                  </span>
                ) : (
                  <span className="text-gray-400 italic">General guidance</span>
                )}

                <span className="text-gray-400 text-[10px] flex items-center gap-1" title={section.rationale}>
                  <HelpCircle className="w-3 h-3" />
                  <span className="hidden sm:inline truncate max-w-[150px]">
                    {section.rationale}
                  </span>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
