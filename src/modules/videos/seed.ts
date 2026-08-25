export type PlatformDemo = {
  exerciseName: string;
  youtubeId: string;
  title: string;
  isPrimary?: boolean;
  performerGender?: 'male' | 'female' | 'all';
  coachNote?: string;
};

export const PLATFORM_DEMOS: PlatformDemo[] = [
  { exerciseName: 'Barbell Bench Press', youtubeId: 'rT7DgCr-3pg', title: 'How To: Barbell Bench Press', isPrimary: true },
  { exerciseName: 'Incline Dumbbell Bench Press', youtubeId: 'O1ht_4IZtLs', title: 'How to Incline Dumbbell Bench Press Correctly', isPrimary: true },
  { exerciseName: 'Cable Fly', youtubeId: '8Um35Es-ROE', title: 'How To: Cable Fly (High-To-Low) || 3 GOLDEN RULES', isPrimary: true },
  { exerciseName: 'Push-Up', youtubeId: 'IODxDxX7oi4', title: 'The Perfect Push Up | Do it right!', isPrimary: true },
  { exerciseName: 'Pronated Grip Pull-Up', youtubeId: 'eGo4IYlbE5g', title: 'The Perfect Pull Up - Do it right!', isPrimary: true },
  { exerciseName: 'Lat Pulldown', youtubeId: 'CAwf7n6Luuc', title: 'How To: Lat Pulldown | 3 GOLDEN RULES', isPrimary: true },
  { exerciseName: 'Barbell Bent-Over Row', youtubeId: 'vT2GjY_Umpw', title: 'How To: Bent Over Barbell Row', isPrimary: true },
  { exerciseName: 'Seated Cable Row', youtubeId: '7o2oolbmzeI', title: 'How To: Seated Cable Low-Row || PERFECT FORM', isPrimary: true },
  { exerciseName: 'T-Bar Row', youtubeId: 'j3Igk5nyZE4', title: 'How To: T-Bar Row', isPrimary: true },
  { exerciseName: 'Deadlift', youtubeId: 'NVpwlMFrB3I', title: 'How to Do the Barbell Deadlift | Master Your Form for Strength & Safety', isPrimary: true },
  { exerciseName: 'Deadlift', youtubeId: 'VG64cp5KTNo', title: 'How To Perform The Barbell Deadlift With Proper Form', isPrimary: false },
  { exerciseName: 'Barbell Back Squat', youtubeId: '1oed-UmAxFs', title: 'How To: Barbell Squat', isPrimary: true },
  { exerciseName: 'Leg Press', youtubeId: 'oujca3_Shgw', title: 'How To: Leg Press (Cybex)', isPrimary: true },
  { exerciseName: 'Leg Extension', youtubeId: 'YyvSfVjQeL0', title: 'How To: Leg Extension (Cybex)', isPrimary: true },
  { exerciseName: 'Goblet Squat', youtubeId: 'MeIiIdhvXT4', title: 'How To: Goblet Squat', isPrimary: true },
  { exerciseName: 'Dumbbell Walking Lunge', youtubeId: 'I_rMQRrwseI', title: 'How To Do A DUMBBELL WALKING LUNGE | Exercise Demonstration Video and Guide', isPrimary: true },
  { exerciseName: 'Lying Leg Curl', youtubeId: 'kLJlqfn_bDM', title: 'Lying Leg Curl: How To', isPrimary: true },
  { exerciseName: 'Romanian Deadlift', youtubeId: 'JCXUYuzwNrM', title: 'How To: Romanian Deadlift (Barbell)', isPrimary: true },
  { exerciseName: 'Hip Thrust', youtubeId: 'qFxTNOiQIAU', title: 'HOW TO: Do Hip Thrusts 🍑💥 Best Exercise For Glutes w/ Bret Contreras | Hip Thrust Exercise Demo', isPrimary: true },
  { exerciseName: 'Kettlebell Swing', youtubeId: 'kuZPzr_eldA', title: 'Kettlebell Swings Tutorial - Proper Form and Technique', isPrimary: true },
  { exerciseName: 'Bulgarian Split Squat', youtubeId: 'hPlKPjohFS0', title: 'The PERFECT Bulgarian Split Squat (Avoid These Errors!)', isPrimary: true },
  { exerciseName: 'Standing Calf Raise', youtubeId: '57MFTAzq3sA', title: 'How To: Standing Calf Raise Machine | Amped Fitness', isPrimary: true },
  { exerciseName: 'Overhead Press', youtubeId: 'wuFsq9tOsfs', title: 'How to do a Strict Barbell Overhead Press', isPrimary: true },
  { exerciseName: 'Dumbbell Shoulder Press', youtubeId: 'GFblCmuEE18', title: 'HOW TO: Dumbbell Shoulder Press (BIGGER SHOULDERS & BIGGER BENCH PRESS!) || PERFECT FORM', isPrimary: true },
  { exerciseName: 'Dumbbell Lateral Raise', youtubeId: 'kPKIGokCtrA', title: 'How to: Dumbbell Lateral Raise', isPrimary: true },
  { exerciseName: 'Reverse Pec Deck Fly', youtubeId: 'Y7ZKBP5bMwg', title: 'How To: Reverse Pec Deck Machine Fly', isPrimary: true },
  { exerciseName: 'Face Pull', youtubeId: 'rep-qVOkqgk', title: 'How To: Face Pull', isPrimary: true },
  { exerciseName: 'Barbell Curl', youtubeId: 'JJB8XgKltA8', title: 'BARBELL CURLS | Biceps | How-To Exercise Tutorial', isPrimary: true },
  { exerciseName: 'Hammer Curl', youtubeId: 'lHM12YHyqJ4', title: 'How To: Dumbbell Hammer Curl', isPrimary: true },
  { exerciseName: 'Preacher Curl', youtubeId: 'BPmUhDtdQfw', title: 'How to Do Preacher Curls (Step-by-Step Guide)', isPrimary: true },
  { exerciseName: 'Lying Triceps Extension', youtubeId: 'tj81tVq3wLo', title: 'How to Do Lying Triceps Extension (Skull Crusher) | Proper Form Tutorial', isPrimary: true },
  { exerciseName: 'Triceps Pushdown', youtubeId: '2-LAMcpzODU', title: 'How To: Tricep Pushdown', isPrimary: true },
  { exerciseName: 'Close-Grip Bench Press', youtubeId: 'DYGniLaq-A8', title: 'How to: Close Grip Bench Press', isPrimary: true },
  { exerciseName: 'Plank', youtubeId: 'pSHjTRCQxIw', title: 'How To: Plank', isPrimary: true },
  { exerciseName: 'Hanging Leg Raise', youtubeId: 'Pr1ieGZ5atk', title: 'Hanging Leg Raise | HOW-TO', isPrimary: true },
  { exerciseName: 'Hanging Leg Raise', youtubeId: 'X-ACS9vpRyU', title: 'How To: Hanging Knee / Leg Raise | BUILD A “SCIENCED BASED” 6-PACK!', isPrimary: false },
  { exerciseName: 'Cable Crunch', youtubeId: 'kbwnfTu9p3M', title: 'How To: Cable Crunch', isPrimary: true },
];
