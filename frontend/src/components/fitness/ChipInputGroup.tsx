import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';

interface ChipInputGroupProps {
  label: string;
  helperText?: string;
  presets: string[];
  values: string[];
  onChange: (nextValues: string[]) => void;
  placeholder?: string;
  accent?: 'orange' | 'red' | 'emerald' | 'indigo';
}

const ACCENT_CLASSES: Record<NonNullable<ChipInputGroupProps['accent']>, { active: string; customBadge: string }> = {
  orange: {
    active: 'bg-orange-500 text-white border-orange-500 shadow-xs',
    customBadge: 'bg-orange-100 text-orange-800 border-orange-200',
  },
  red: {
    active: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    customBadge: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  emerald: {
    active: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    customBadge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  indigo: {
    active: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
    customBadge: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
};

export const ChipInputGroup: React.FC<ChipInputGroupProps> = ({
  label,
  helperText,
  presets,
  values,
  onChange,
  placeholder = 'Add your own...',
  accent = 'orange',
}) => {
  const [customInput, setCustomInput] = useState('');
  const theme = ACCENT_CLASSES[accent];

  const isSelected = (candidate: string) =>
    values.some((v) => v.toLowerCase() === candidate.toLowerCase());

  const toggleItem = (item: string) => {
    const exists = isSelected(item);
    if (exists) {
      onChange(values.filter((v) => v.toLowerCase() !== item.toLowerCase()));
    } else {
      onChange([...values, item]);
    }
  };

  const handleAddCustom = () => {
    const trimmed = customInput.trim();
    if (!trimmed) return;
    if (!isSelected(trimmed)) {
      onChange([...values, trimmed]);
    }
    setCustomInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddCustom();
    }
  };

  const customOnlyValues = values.filter(
    (v) => !presets.some((p) => p.toLowerCase() === v.toLowerCase())
  );

  return (
    <div className="space-y-2.5">
      <div>
        <span className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
          {label}
        </span>
        {helperText && (
          <span className="text-[11px] text-gray-500 block mt-0.5">{helperText}</span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {presets.map((preset) => {
          const active = isSelected(preset);
          return (
            <button
              key={preset}
              type="button"
              onClick={() => toggleItem(preset)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                active
                  ? theme.active
                  : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-gray-300 hover:bg-gray-100'
              }`}
            >
              {active ? `✓ ${preset}` : preset}
            </button>
          );
        })}

        {customOnlyValues.map((custom) => (
          <span
            key={custom}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border ${theme.customBadge}`}
          >
            <span>{custom}</span>
            <button
              type="button"
              onClick={() => toggleItem(custom)}
              aria-label={`Remove ${custom}`}
              className="hover:opacity-75"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={customInput}
          onChange={(e) => setCustomInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="flex-1 px-3.5 py-2 rounded-xl border border-gray-200 text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-orange-500 bg-white"
        />
        <button
          type="button"
          onClick={handleAddCustom}
          className="px-3.5 py-2 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Add your own
        </button>
      </div>
    </div>
  );
};
