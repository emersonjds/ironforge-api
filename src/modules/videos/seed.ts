export type PlatformDemo = {
  exerciseName: string;
  youtubeId: string;
  title: string;
  isPrimary?: boolean;
  performerGender?: 'male' | 'female' | 'all';
  coachNote?: string;
};

export const PLATFORM_DEMOS: PlatformDemo[] = [
  { exerciseName: 'Supino reto com barra', youtubeId: 'rT7DgCr-3pg', title: 'How To: Barbell Bench Press', isPrimary: true },
  { exerciseName: 'Supino inclinado com halteres', youtubeId: 'O1ht_4IZtLs', title: 'How to Incline Dumbbell Bench Press Correctly', isPrimary: true },
  { exerciseName: 'Crucifixo no cabo', youtubeId: '8Um35Es-ROE', title: 'How To: Cable Fly (High-To-Low) || 3 GOLDEN RULES', isPrimary: true },
  { exerciseName: 'Flexão de braço', youtubeId: 'IODxDxX7oi4', title: 'The Perfect Push Up | Do it right!', isPrimary: true },
  { exerciseName: 'Barra fixa pronada', youtubeId: 'eGo4IYlbE5g', title: 'The Perfect Pull Up - Do it right!', isPrimary: true },
  { exerciseName: 'Puxada frontal', youtubeId: 'CAwf7n6Luuc', title: 'How To: Lat Pulldown | 3 GOLDEN RULES', isPrimary: true },
  { exerciseName: 'Remada curvada com barra', youtubeId: 'vT2GjY_Umpw', title: 'How To: Bent Over Barbell Row', isPrimary: true },
  { exerciseName: 'Remada sentada na polia', youtubeId: '7o2oolbmzeI', title: 'How To: Seated Cable Low-Row || PERFECT FORM', isPrimary: true },
  { exerciseName: 'Remada cavalinho', youtubeId: 'j3Igk5nyZE4', title: 'How To: T-Bar Row', isPrimary: true },
  { exerciseName: 'Levantamento terra', youtubeId: 'NVpwlMFrB3I', title: 'How to Do the Barbell Deadlift | Master Your Form for Strength & Safety', isPrimary: true },
  { exerciseName: 'Levantamento terra', youtubeId: 'VG64cp5KTNo', title: 'How To Perform The Barbell Deadlift With Proper Form', isPrimary: false },
  { exerciseName: 'Agachamento livre com barra', youtubeId: '1oed-UmAxFs', title: 'How To: Barbell Squat', isPrimary: true },
  { exerciseName: 'Leg press', youtubeId: 'oujca3_Shgw', title: 'How To: Leg Press (Cybex)', isPrimary: true },
  { exerciseName: 'Cadeira extensora', youtubeId: 'YyvSfVjQeL0', title: 'How To: Leg Extension (Cybex)', isPrimary: true },
  { exerciseName: 'Agachamento goblet', youtubeId: 'MeIiIdhvXT4', title: 'How To: Goblet Squat', isPrimary: true },
  { exerciseName: 'Afundo caminhando com halteres', youtubeId: 'I_rMQRrwseI', title: 'How To Do A DUMBBELL WALKING LUNGE | Exercise Demonstration Video and Guide', isPrimary: true },
  { exerciseName: 'Mesa flexora', youtubeId: 'kLJlqfn_bDM', title: 'Lying Leg Curl: How To', isPrimary: true },
  { exerciseName: 'Levantamento terra romeno', youtubeId: 'JCXUYuzwNrM', title: 'How To: Romanian Deadlift (Barbell)', isPrimary: true },
  { exerciseName: 'Elevação pélvica', youtubeId: 'qFxTNOiQIAU', title: 'HOW TO: Do Hip Thrusts 🍑💥 Best Exercise For Glutes w/ Bret Contreras | Hip Thrust Exercise Demo', isPrimary: true },
  { exerciseName: 'Swing com kettlebell', youtubeId: 'kuZPzr_eldA', title: 'Kettlebell Swings Tutorial - Proper Form and Technique', isPrimary: true },
  { exerciseName: 'Agachamento búlgaro', youtubeId: 'hPlKPjohFS0', title: 'The PERFECT Bulgarian Split Squat (Avoid These Errors!)', isPrimary: true },
  { exerciseName: 'Panturrilha em pé', youtubeId: '57MFTAzq3sA', title: 'How To: Standing Calf Raise Machine | Amped Fitness', isPrimary: true },
  { exerciseName: 'Desenvolvimento militar', youtubeId: 'wuFsq9tOsfs', title: 'How to do a Strict Barbell Overhead Press', isPrimary: true },
  { exerciseName: 'Desenvolvimento com halteres', youtubeId: 'GFblCmuEE18', title: 'HOW TO: Dumbbell Shoulder Press (BIGGER SHOULDERS & BIGGER BENCH PRESS!) || PERFECT FORM', isPrimary: true },
  { exerciseName: 'Elevação lateral com halteres', youtubeId: 'kPKIGokCtrA', title: 'How to: Dumbbell Lateral Raise', isPrimary: true },
  { exerciseName: 'Crucifixo inverso na máquina', youtubeId: 'Y7ZKBP5bMwg', title: 'How To: Reverse Pec Deck Machine Fly', isPrimary: true },
  { exerciseName: 'Face pull', youtubeId: 'rep-qVOkqgk', title: 'How To: Face Pull', isPrimary: true },
  { exerciseName: 'Rosca direta com barra', youtubeId: 'JJB8XgKltA8', title: 'BARBELL CURLS | Biceps | How-To Exercise Tutorial', isPrimary: true },
  { exerciseName: 'Rosca martelo', youtubeId: 'lHM12YHyqJ4', title: 'How To: Dumbbell Hammer Curl', isPrimary: true },
  { exerciseName: 'Rosca scott', youtubeId: 'BPmUhDtdQfw', title: 'How to Do Preacher Curls (Step-by-Step Guide)', isPrimary: true },
  { exerciseName: 'Tríceps testa', youtubeId: 'tj81tVq3wLo', title: 'How to Do Lying Triceps Extension (Skull Crusher) | Proper Form Tutorial', isPrimary: true },
  { exerciseName: 'Tríceps na polia', youtubeId: '2-LAMcpzODU', title: 'How To: Tricep Pushdown', isPrimary: true },
  { exerciseName: 'Supino fechado', youtubeId: 'DYGniLaq-A8', title: 'How to: Close Grip Bench Press', isPrimary: true },
  { exerciseName: 'Prancha', youtubeId: 'pSHjTRCQxIw', title: 'How To: Plank', isPrimary: true },
  { exerciseName: 'Elevação de pernas na barra', youtubeId: 'Pr1ieGZ5atk', title: 'Hanging Leg Raise | HOW-TO', isPrimary: true },
  { exerciseName: 'Elevação de pernas na barra', youtubeId: 'X-ACS9vpRyU', title: 'How To: Hanging Knee / Leg Raise | BUILD A “SCIENCED BASED” 6-PACK!', isPrimary: false },
  { exerciseName: 'Abdominal na polia', youtubeId: 'kbwnfTu9p3M', title: 'How To: Cable Crunch', isPrimary: true },
];
