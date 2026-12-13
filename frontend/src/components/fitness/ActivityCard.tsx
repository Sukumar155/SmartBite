import React from 'react';
import { LucideIcon } from 'lucide-react';

interface ActivityCardProps {
  title: string;
  value: number | string | null | undefined;
  unit: string;
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
  target?: number | string | null;
  isMissing?: boolean;
  isProvisional?: boolean;
  source?: string;
  onLogClick?: () => void;
}

export const ActivityCard: React.FC<ActivityCardProps> = ({
  title,
  value,
  unit,
  icon: Icon,
  iconColor,
  iconBg,
  target,
  isMissing = false,
  isProvisional = false,
  source = 'MANUAL',
  onLogClick,
}) => {
  const hasValue = value !== null && value !== undefined && !isMissing;
  const isZero = hasValue && (value === 0 || value === '0');

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:shadow-md transition-shadow relative overflow-hidden flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2.5">
            <div className={`w-9 h-9 rounded-xl ${iconBg} ${iconColor} flex items-center justify-center`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-gray-500 tracking-wide uppercase">{title}</h4>
              <span className="text-[10px] text-gray-400 font-medium">Source: {source}</span>
            </div>
          </div>

          {isProvisional && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
              Provisional
            </span>
          )}
        </div>

        <div className="mt-1">
          {hasValue ? (
            <div className="flex items-baseline space-x-1.5">
              <span className="text-2xl sm:text-3xl font-black text-gray-900 tracking-tight">
                {typeof value === 'number' ? value.toLocaleString() : value}
              </span>
              <span className="text-xs font-semibold text-gray-400">{unit}</span>
            </div>
          ) : (
            <div className="py-1">
              <span className="text-sm font-medium text-gray-400 italic">No entry recorded</span>
            </div>
          )}

          {target && hasValue && (
            <div className="text-xs text-gray-500 mt-1 flex items-center gap-1 font-medium">
              <span>Goal: {typeof target === 'number' ? target.toLocaleString() : target} {unit}</span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 pt-2.5 border-t border-gray-50 flex items-center justify-between text-xs">
        {hasValue ? (
          <span className="text-[11px] text-emerald-600 font-medium flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            {isZero ? 'Confirmed 0' : 'Recorded'}
          </span>
        ) : (
          <span className="text-[11px] text-gray-400 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-gray-300"></span>
            Missing data
          </span>
        )}

        {onLogClick && (
          <button
            onClick={onLogClick}
            className="text-[11px] text-orange-600 hover:text-orange-700 font-semibold hover:underline"
          >
            {hasValue ? 'Edit' : '+ Log'}
          </button>
        )}
      </div>
    </div>
  );
};
