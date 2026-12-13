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
    <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <div>
          <h3 className="text-lg font-black text-gray-900 tracking-tight">{title}</h3>
          {subtitle && <p className="text-xs text-gray-500">{subtitle}</p>}
        </div>

        <div className="flex items-center space-x-3 text-xs text-gray-500">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-orange-500"></span> Steps Logged
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-gray-400 border-b border-dashed"></span> Target ({targetSteps.toLocaleString()})
          </span>
        </div>
      </div>

      {/* Accessible visual bar chart */}
      <div className="pt-6 pb-2" role="region" aria-label={title}>
        <div className="h-44 flex items-end justify-between gap-2 border-b border-gray-200 relative pb-1">
          {/* Target reference line */}
          <div
            className="absolute w-full border-b border-dashed border-gray-300 pointer-events-none z-10"
            style={{
              bottom: `${Math.min(100, Math.round((targetSteps / maxSteps) * 100))}%`,
            }}
          >
            <span className="text-[10px] text-gray-400 font-semibold absolute right-0 -top-4 bg-white px-1">
              Target
            </span>
          </div>

          {data.map((item, idx) => {
            const hasData = item.steps !== null && item.steps !== undefined;
            const heightPercent = hasData
              ? Math.min(100, Math.max(4, Math.round(((item.steps || 0) / maxSteps) * 100)))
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
                    className={`w-full max-w-[28px] rounded-t-lg transition-all duration-500 ${
                      isAboveTarget ? 'bg-orange-500 hover:bg-orange-600' : 'bg-orange-300 hover:bg-orange-400'
                    }`}
                    style={{ height: `${heightPercent}%` }}
                    aria-label={`${item.date}: ${item.steps} steps`}
                  ></div>
                ) : (
                  <div
                    className="w-full max-w-[28px] h-1.5 bg-gray-200 rounded-t-xs"
                    title="No entry recorded"
                    aria-label={`${item.date}: No entry recorded`}
                  ></div>
                )}

                {/* X-axis label */}
                <span className="text-[10px] font-medium text-gray-400 mt-2 truncate w-full text-center">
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
