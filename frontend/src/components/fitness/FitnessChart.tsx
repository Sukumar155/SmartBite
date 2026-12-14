import React from 'react';

interface ChartDataPoint {
  date: string;
  steps: number | null;
  activeMinutes?: number | null;
  target?: number;
}

interface FitnessChartProps {
  title: string;
  subtitle?: string;
  data: ChartDataPoint[];
  targetSteps?: number;
}

export const FitnessChart: React.FC<FitnessChartProps> = ({
  title,
  subtitle,
  data,
  targetSteps = 6000,
}) => {
  const maxSteps = Math.max(
    targetSteps * 1.2,
    ...data.map((d) => d.steps || 0),
    1000
  );

  return (
    <div className="bg-white/90 backdrop-blur-md rounded-3xl border border-white/80 shadow-md shadow-emerald-900/5 p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-black text-gray-900 tracking-tight">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600 font-semibold">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-gradient-to-t from-emerald-500 to-teal-400"></span> Goal Met
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-gradient-to-t from-orange-400 to-amber-300"></span> Logged
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-gray-400 border-b border-dashed"></span> Target ({targetSteps.toLocaleString()})
          </span>
        </div>
      </div>

      {/* Accessible visual bar chart */}
      <div className="pt-6 pb-2 overflow-x-auto" role="region" aria-label={title}>
        <div className="min-w-[280px] h-44 flex items-end justify-between gap-1.5 sm:gap-2 border-b border-gray-200 relative pb-1">
          {/* Target reference line */}
          <div
            className="absolute w-full border-b border-dashed border-emerald-400/70 pointer-events-none z-10"
            style={{
              bottom: `${Math.min(100, Math.round((targetSteps / maxSteps) * 100))}%`,
            }}
          >
            <span className="text-[10px] text-emerald-700 font-bold absolute right-0 -top-4 bg-white/90 px-1.5 rounded">
              Target
            </span>
          </div>

          {data.map((item, idx) => {
            const hasData = item.steps !== null && item.steps !== undefined;
            const heightPercent = hasData
              ? Math.min(100, Math.max(6, Math.round(((item.steps || 0) / maxSteps) * 100)))
              : 0;
            const isAboveTarget = (item.steps || 0) >= targetSteps;

            const dayLabel = item.date.slice(5); // MM-DD

            return (
              <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end group relative">
                {/* Tooltip */}
                <div className="absolute -top-10 opacity-0 group-hover:opacity-100 transition-opacity bg-gray-900 text-white text-[10px] font-semibold py-1 px-2 rounded-lg pointer-events-none whitespace-nowrap z-20 shadow-md">
                  {item.date}: {hasData ? `${item.steps?.toLocaleString()} steps` : 'No data'}
                </div>

                {/* Bar */}
                {hasData ? (
                  <div
                    className={`w-full max-w-[30px] rounded-t-xl transition-all duration-500 shadow-xs ${
                      isAboveTarget
                        ? 'bg-gradient-to-t from-emerald-600 to-teal-400 hover:from-emerald-500 hover:to-teal-300'
                        : 'bg-gradient-to-t from-orange-500 to-amber-300 hover:from-orange-400 hover:to-amber-200'
                    }`}
                    style={{ height: `${heightPercent}%` }}
                    aria-label={`${item.date}: ${item.steps} steps`}
                  ></div>
                ) : (
                  <div
                    className="w-full max-w-[30px] h-1.5 bg-gray-200 rounded-t-xs"
                    title="No entry recorded"
                    aria-label={`${item.date}: No entry recorded`}
                  ></div>
                )}

                {/* X-axis label */}
                <span className="text-[10px] font-semibold text-gray-500 mt-2 truncate w-full text-center">
                  {dayLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Accessible Text Summary Table for Screen Readers */}
      <div className="sr-only">
        <table>
          <caption>{title} data table</caption>
          <thead>
            <tr>
              <th>Date</th>
              <th>Steps</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d, i) => (
              <tr key={i}>
                <td>{d.date}</td>
                <td>{d.steps !== null ? d.steps : 'Missing'}</td>
                <td>{d.steps && d.steps >= targetSteps ? 'Target Met' : 'Below Target'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
