import React from 'react';
import { LucideIcon } from 'lucide-react';

interface ActivityCardProps {
  title: string;
  value: number | string | null | undefined;
  unit: string;
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
  gradientClass?: string;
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
  gradientClass = 'from-white via-white to-gray-50/80',
  target,
  isMissing = false,
  isProvisional = false,
  source = 'MANUAL',
  onLogClick,
}) => {
  const hasValue = value !== null && value !== undefined && !isMissing;
  const isZero = hasValue && (value === 0 || value === '0');
  const numericVal = hasValue ? Number(value) : 0;
  const numericTarget = target ? Number(target) : 0;
  const progressPct =
    hasValue && numericTarget > 0 && Number.isFinite(numericVal)
      ? Math.min(100, Math.round((numericVal / numericTarget) * 100))
      : null;

  return (
    <div
      className={`bg-gradient-to-br ${gradientClass} backdrop-blur-sm rounded-2xl border border-white/90 shadow-sm p-4 hover:shadow-md transition-all relative overflow-hidden flex flex-col justify-between`}
    >
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className={`w-9 h-9 rounded-xl ${iconBg} ${iconColor} flex items-center justify-center flex-shrink-0 shadow-xs`}>
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-gray-600 tracking-wide uppercase truncate">{title}</h4>
              <span className="text-[10px] text-gray-400 font-semibold">{source}</span>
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
              <span className="text-xs font-semibold text-gray-500">{unit}</span>
            </div>
          ) : (
            <div className="py-1">
              <span className="text-sm font-medium text-gray-400 italic">No entry</span>
            </div>
          )}

          {target && hasValue && (
            <div className="mt-2 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-gray-500 font-semibold">
                <span>Goal: {typeof target === 'number' ? target.toLocaleString() : target} {unit}</span>
                {progressPct !== null && <span>{progressPct}%</span>}
              </div>
              {progressPct !== null && (
                <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 pt-2.5 border-t border-gray-100/80 flex items-center justify-between text-xs">
        {hasValue ? (
          <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            {isZero ? 'Confirmed 0' : 'Recorded'}
          </span>
        ) : (
          <span className="text-[11px] text-gray-400 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-gray-300"></span>
            Not logged
          </span>
        )}

        {onLogClick && (
          <button
            onClick={onLogClick}
            className="text-[11px] text-orange-600 hover:text-orange-700 font-bold hover:underline"
          >
            {hasValue ? 'Edit' : '+ Log'}
          </button>
        )}
      </div>
    </div>
  );
};
