import React from 'react';
import { ShieldAlert, Info } from 'lucide-react';

interface FitnessDisclaimerProps {
  compact?: boolean;
}

export const FitnessDisclaimer: React.FC<FitnessDisclaimerProps> = ({ compact = false }) => {
  if (compact) {
    return (
      <div className="flex items-start space-x-2 p-3 bg-amber-50/80 border border-amber-200/80 rounded-xl text-amber-900 text-xs leading-relaxed">
        <Info className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">General Wellness Notice: </span>
          Smart Fitness Monitor provides general wellness guidance only. It is not medical advice, does not diagnose or treat disease, and is not a substitute for advice from a qualified health professional.
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border border-amber-200/90 rounded-2xl p-4 shadow-sm">
      <div className="flex items-start space-x-3">
        <div className="p-2 bg-amber-100 rounded-xl text-amber-700 flex-shrink-0">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div className="space-y-1 text-xs sm:text-sm text-amber-950">
          <p className="font-bold tracking-tight text-amber-900 flex items-center gap-1.5">
            SmartBite Wellness & Safety Disclaimer
          </p>
          <p className="leading-relaxed text-amber-900/90">
            Smart Fitness Monitor provides general wellness guidance only. It is not medical advice, does not diagnose or treat disease, and is not a substitute for advice from a qualified health professional. Always consult a physician before undertaking new intense exercise or dietary changes.
          </p>
        </div>
      </div>
    </div>
  );
};
