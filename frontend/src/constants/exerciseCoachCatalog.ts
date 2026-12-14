export type CoachExerciseId =
  | 'squat'
  | 'lunge'
  | 'wall_pushup'
  | 'march'
  | 'arm_circles'
  | 'stretch';

export interface CoachCueStep {
  phaseRange: [number, number]; // Normalized 0..1 within loop cycle
  caption: string;
  voiceCue: string;
}

export interface CoachExercise {
  id: CoachExerciseId;
  title: string;
  subtitle: string;
  durationHint: string;
  cycleSeconds: number;
  safetyTips: string[];
  cues: CoachCueStep[];
}

export const COACH_EXERCISES: CoachExercise[] = [
  {
    id: 'squat',
    title: 'Bodyweight Squat',
    subtitle: 'Lower-body & core balance',
    durationHint: '8–12 slow reps',
    cycleSeconds: 3.4,
    safetyTips: [
      'Keep feet shoulder-width apart and heels flat on the floor.',
      'Push your hips back slightly as if sitting into a chair; avoid knees caving inward.',
      'Only bend as deep as feels comfortable — stop immediately on knee or back pain.',
    ],
    cues: [
      {
        phaseRange: [0.0, 0.35],
        caption: 'Inhale and lower smoothly with chest lifted and hips moving back.',
        voiceCue: 'Inhale and sit back smoothly into a comfortable squat.',
      },
      {
        phaseRange: [0.35, 0.6],
        caption: 'Pause briefly at the bottom while keeping your spine neutral.',
        voiceCue: 'Hold steady with your chest tall.',
      },
      {
        phaseRange: [0.6, 1.0],
        caption: 'Exhale and press evenly through your heels to stand tall.',
        voiceCue: 'Exhale and stand up smoothly.',
      },
    ],
  },
  {
    id: 'lunge',
    title: 'Alternating Step Lunge',
    subtitle: 'Leg stability & hip mobility',
    durationHint: '6–10 reps per side',
    cycleSeconds: 4.0,
    safetyTips: [
      'Take a comfortable stride and keep your torso upright.',
      'Hold onto a sturdy chair or wall lightly if you want extra balance.',
      'Stop if you feel sharp knee pressure — shallow split-stance dips work great too.',
    ],
    cues: [
      {
        phaseRange: [0.0, 0.25],
        caption: 'Step forward with your right leg while keeping shoulders relaxed.',
        voiceCue: 'Step forward calmly with one foot.',
      },
      {
        phaseRange: [0.25, 0.55],
        caption: 'Lower gently until both knees form comfortable bends.',
        voiceCue: 'Lower slowly with control, torso upright.',
      },
      {
        phaseRange: [0.55, 1.0],
        caption: 'Push smoothly back to standing, then prepare the next step.',
        voiceCue: 'Press back to standing and switch sides smoothly.',
      },
    ],
  },
  {
    id: 'wall_pushup',
    title: 'Wall Push-Up',
    subtitle: 'Gentle chest, arm & shoulder activation',
    durationHint: '10–15 slow reps',
    cycleSeconds: 3.2,
    safetyTips: [
      'Stand arm-length from a solid wall with palms placed shoulder-height.',
      'Keep elbows tucked comfortably (~45 degrees) rather than flared wide.',
      'Move smoothly without locking your elbows or arching your lower back.',
    ],
    cues: [
      {
        phaseRange: [0.0, 0.45],
        caption: 'Inhale and lean your chest toward the imaginary wall in front of you.',
        voiceCue: 'Lean gently forward toward the wall, keeping your body straight.',
      },
      {
        phaseRange: [0.45, 1.0],
        caption: 'Exhale and press steadily through your palms back to the start.',
        voiceCue: 'Exhale and push smoothly back to upright.',
      },
    ],
  },
  {
    id: 'march',
    title: 'Indoor Easy March',
    subtitle: 'Low-impact step & circulation boost',
    durationHint: '2–5 mins steady pace',
    cycleSeconds: 2.0,
    safetyTips: [
      'Wear cushioned footwear or stand on an even, non-slip mat.',
      'Lift knees only to a comfortable waist-below height and swing arms naturally.',
      'Take water breaks whenever needed — comfortable breathing means you should be able to speak easily.',
    ],
    cues: [
      {
        phaseRange: [0.0, 0.5],
        caption: 'Lift left knee naturally while opposite right arm swings forward.',
        voiceCue: 'March steadily at an easy pace, swinging opposite arms naturally.',
      },
      {
        phaseRange: [0.5, 1.0],
        caption: 'Alternate right knee lift with tall posture and relaxed shoulders.',
        voiceCue: 'Keep posture tall and breathe evenly.',
      },
    ],
  },
  {
    id: 'arm_circles',
    title: 'Shoulder & Arm Circles',
    subtitle: 'Desk break & upper-body release',
    durationHint: '30–45 seconds each direction',
    cycleSeconds: 2.8,
    safetyTips: [
      'Keep your neck long and drop shoulders away from your ears.',
      'Start with small circles and make them slightly wider only if pain-free.',
      'Bend elbows gently if straight-arm circles tire your shoulders.',
    ],
    cues: [
      {
        phaseRange: [0.0, 0.5],
        caption: 'Sweep arms forward and upward smoothly with deep, even breaths.',
        voiceCue: 'Circle both arms forward and up smoothly.',
      },
      {
        phaseRange: [0.5, 1.0],
        caption: 'Open chest wide as arms circle down and back around.',
        voiceCue: 'Open your chest and relax your shoulders as arms lower.',
      },
    ],
  },
  {
    id: 'stretch',
    title: 'Overhead Reach & Side Stretch',
    subtitle: 'Posture decompression & breathing',
    durationHint: '20–30 seconds slow flow',
    cycleSeconds: 4.5,
    safetyTips: [
      'Move gently without bouncing into the stretch.',
      'Keep both feet planted firmly and stop before any pinching sensation.',
      'Let your exhale guide each gentle side bend.',
    ],
    cues: [
      {
        phaseRange: [0.0, 0.35],
        caption: 'Inhale deeply and reach both arms slowly overhead.',
        voiceCue: 'Take a slow breath in and reach smoothly overhead.',
      },
      {
        phaseRange: [0.35, 0.7],
        caption: 'Gently tilt through your upper torso while keeping hips level.',
        voiceCue: 'Gently lengthen through your side without straining.',
      },
      {
        phaseRange: [0.7, 1.0],
        caption: 'Exhale and lower arms comfortably back to your sides.',
        voiceCue: 'Exhale slowly and release back to center.',
      },
    ],
  },
];
