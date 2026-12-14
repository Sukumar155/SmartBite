export interface RawDailyActivityRow {
  id: string;
  user_id: string;
  date: string | Date;
  steps: number | null;
  calories_burned: string | number | null;
  active_minutes: number | null;
  distance: string | number | null;
  water_intake: string | number | null;
  sleep_hours: string | number | null;
  workout_minutes: number | null;
  source: string;
  source_record_id?: string | null;
  is_reliable: boolean;
  notes?: string | null;
  updated_at?: string | Date;
}

export interface MergedDailyActivityRow {
  id: string;
  user_id: string;
  date: string;
  steps: number | null;
  calories_burned: number | null;
  active_minutes: number | null;
  distance: number | null;
  water_intake: number | null;
  sleep_hours: number | null;
  workout_minutes: number | null;
  source: string;
  sources: string[];
  manual_steps: number | null;
  sensor_steps: number | null;
  is_reliable: boolean;
  notes: string | null;
  updated_at?: string | Date;
}

function toIsoDate(val: string | Date): string {
  if (val instanceof Date) {
    return val.toISOString().split('T')[0];
  }
  return String(val).split('T')[0];
}

function pickMaxNullable(values: Array<string | number | null | undefined>): number | null {
  const nums = values
    .filter((v) => v !== null && v !== undefined)
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));
  if (nums.length === 0) return null;
  return Math.max(...nums);
}

function pickManualFirstNullable(
  rows: RawDailyActivityRow[],
  selector: (row: RawDailyActivityRow) => string | number | null | undefined
): number | null {
  const manualRow = rows.find((r) => r.source === 'MANUAL' && selector(r) !== null && selector(r) !== undefined);
  if (manualRow) return Number(selector(manualRow));
  for (const r of rows) {
    const val = selector(r);
    if (val !== null && val !== undefined) return Number(val);
  }
  return null;
}

/**
 * Merges multi-source `daily_activity` rows (e.g. 'MANUAL' and 'SENSOR') by date
 * without double-counting steps/distance/active minutes while preserving NULL vs 0.
 */
export function mergeDailyActivityRowsByDate(rows: RawDailyActivityRow[]): MergedDailyActivityRow[] {
  const byDate = new Map<string, RawDailyActivityRow[]>();

  for (const row of rows) {
    const d = toIsoDate(row.date);
    const list = byDate.get(d);
    if (list) {
      list.push(row);
    } else {
      byDate.set(d, [row]);
    }
  }

  const merged: MergedDailyActivityRow[] = [];

  for (const [dateStr, group] of byDate.entries()) {
    const manualRow = group.find((r) => r.source === 'MANUAL');
    const sensorRow = group.find((r) => r.source === 'SENSOR');
    const primary = manualRow || group[0];

    const steps = pickMaxNullable(group.map((r) => r.steps));
    const caloriesBurned = pickMaxNullable(group.map((r) => r.calories_burned));
    const activeMinutes = pickMaxNullable(group.map((r) => r.active_minutes));
    const distance = pickMaxNullable(group.map((r) => r.distance));
    const waterIntake = pickManualFirstNullable(group, (r) => r.water_intake);
    const sleepHours = pickManualFirstNullable(group, (r) => r.sleep_hours);
    const workoutMinutes = pickManualFirstNullable(group, (r) => r.workout_minutes);

    merged.push({
      id: primary.id,
      user_id: primary.user_id,
      date: dateStr,
      steps: steps !== null ? Math.round(steps) : null,
      calories_burned: caloriesBurned,
      active_minutes: activeMinutes !== null ? Math.round(activeMinutes) : null,
      distance,
      water_intake: waterIntake,
      sleep_hours: sleepHours,
      workout_minutes: workoutMinutes !== null ? Math.round(workoutMinutes) : null,
      source: group.length > 1 ? 'MERGED' : primary.source,
      sources: group.map((r) => r.source),
      manual_steps: manualRow && manualRow.steps !== null ? Number(manualRow.steps) : null,
      sensor_steps: sensorRow && sensorRow.steps !== null ? Number(sensorRow.steps) : null,
      is_reliable: group.some((r) => r.is_reliable !== false),
      notes: manualRow?.notes || primary.notes || null,
      updated_at: primary.updated_at,
    });
  }

  merged.sort((a, b) => a.date.localeCompare(b.date));
  return merged;
}
