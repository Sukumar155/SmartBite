export interface FriendlyActivityIdea {
  id: string;
  title: string;
  durationMinutes: number;
  estimatedCaloriesBurned: number;
  intensity: 'LIGHT' | 'MODERATE';
  description: string;
  coachExerciseId?: string;
}

export interface ActivitySuggestionEligibility {
  eligible: boolean;
  reasonIfHidden: 'NO_PROFILE' | 'UNDER_18' | 'UNDERWEIGHT' | 'OPTED_OUT' | null;
  bmi: number | null;
}

const MAX_SUGGESTED_ACTIVITY_MINUTES = 30;

export function calculateBmi(weightKg: number, heightCm: number): number | null {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm) || heightCm <= 0 || weightKg <= 0) {
    return null;
  }
  const heightM = heightCm / 100;
  return Number((weightKg / (heightM * heightM)).toFixed(1));
}

export function evaluateActivitySuggestionEligibility(profile: {
  age: number;
  weight: number;
  height: number;
  activitySuggestionsEnabled?: boolean;
} | null): ActivitySuggestionEligibility {
  if (!profile) {
    return { eligible: false, reasonIfHidden: 'NO_PROFILE', bmi: null };
  }
  const bmi = calculateBmi(profile.weight, profile.height);
  if (profile.age < 18) {
    return { eligible: false, reasonIfHidden: 'UNDER_18', bmi };
  }
  if (bmi !== null && bmi < 18.5) {
    return { eligible: false, reasonIfHidden: 'UNDERWEIGHT', bmi };
  }
  if (profile.activitySuggestionsEnabled === false) {
    return { eligible: false, reasonIfHidden: 'OPTED_OUT', bmi };
  }
  return { eligible: true, reasonIfHidden: null, bmi };
}

export function buildFriendlyActivityIdeas(profile: {
  age: number;
  weight: number;
  height: number;
  activitySuggestionsEnabled?: boolean;
  preferredActivities?: string[];
  healthLimitations?: string[];
  limitationsText?: string | null;
} | null): {
  hidden: boolean;
  bmi: number | null;
  bannerText: string | null;
  ideas: FriendlyActivityIdea[];
} {
  const eligibility = evaluateActivitySuggestionEligibility(profile);
  if (!eligibility.eligible || !profile) {
    return {
      hidden: true,
      bmi: eligibility.bmi,
      bannerText: null,
      ideas: [],
    };
  }

  const weightKg = Math.max(40, Math.min(160, profile.weight));
  const weightFactor = weightKg / 68;
  const cautionBlob = [
    ...(profile.healthLimitations || []),
    profile.limitationsText || '',
  ]
    .join(' ')
    .toLowerCase();
  const hasKneeOrBackCaution = /knee|back|spine|joint|sprain|low-impact/i.test(cautionBlob);
  const preferredText = (profile.preferredActivities || []).join(' ').toLowerCase();

  const candidates: FriendlyActivityIdea[] = [
    {
      id: 'stroll',
      title: 'Evening Neighborhood Walk',
      durationMinutes: Math.min(MAX_SUGGESTED_ACTIVITY_MINUTES, 20),
      estimatedCaloriesBurned: Math.round(85 * weightFactor),
      intensity: 'LIGHT',
      description: 'An unhurried walk outdoors after digestion helps ease tension and refreshes your energy.',
      coachExerciseId: 'march',
    },
    {
      id: 'stretch',
      title: 'Gentle Mobility & Stretch Flow',
      durationMinutes: Math.min(MAX_SUGGESTED_ACTIVITY_MINUTES, 15),
      estimatedCaloriesBurned: Math.round(45 * weightFactor),
      intensity: 'LIGHT',
      description: 'Easy breathing and posture stretches that loosen tight shoulders and hips.',
      coachExerciseId: 'stretch',
    },
    {
      id: 'wall_pushup',
      title: 'Guided 3D Light Upper-Body & March',
      durationMinutes: Math.min(MAX_SUGGESTED_ACTIVITY_MINUTES, 15),
      estimatedCaloriesBurned: Math.round(65 * weightFactor),
      intensity: 'MODERATE',
      description: 'Friendly wall push-ups, arm circles, and marching at your own pace with the 3D Coach.',
      coachExerciseId: 'wall_pushup',
    },
  ];

  if (!hasKneeOrBackCaution && (preferredText.includes('cycling') || preferredText.includes('jog') || preferredText.includes('squat'))) {
    candidates.push({
      id: 'moderate_lower',
      title: 'Moderate Bodyweight Squats & Cycling Break',
      durationMinutes: Math.min(MAX_SUGGESTED_ACTIVITY_MINUTES, 25),
      estimatedCaloriesBurned: Math.round(135 * weightFactor),
      intensity: 'MODERATE',
      description: 'Short, enjoyable movement burst — stop whenever you feel comfortable.',
      coachExerciseId: 'squat',
    });
  }

  return {
    hidden: false,
    bmi: eligibility.bmi,
    bannerText:
      'Friendly movement ideas to boost energy when you feel like it — never meant to earn or "burn off" your food. You can switch these off anytime in Settings.',
    ideas: candidates.slice(0, 3).map((idea) => ({
      ...idea,
      durationMinutes: Math.min(MAX_SUGGESTED_ACTIVITY_MINUTES, idea.durationMinutes),
    })),
  };
}
