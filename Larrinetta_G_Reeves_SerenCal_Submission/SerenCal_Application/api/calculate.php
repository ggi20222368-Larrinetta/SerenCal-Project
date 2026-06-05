<?php
/**
 * SerenCal — JSON API for BMR / TDEE / target calories.
 * Expects POST with JSON body: gender, age, heightCm, weightKg, activity, goal (optional).
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=UTF-8');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'errors' => ['_global' => 'Method not allowed. Use POST.']]);
    exit;
}

$raw = file_get_contents('php://input');
if ($raw === false || $raw === '') {
    http_response_code(400);
    echo json_encode(['ok' => false, 'errors' => ['_global' => 'Empty request body. Send JSON.']]);
    exit;
}

$data = json_decode($raw, true);
if (!is_array($data)) {
    http_response_code(400);
    echo json_encode(['ok' => false, 'errors' => ['_global' => 'Invalid JSON.']]);
    exit;
}

$errors = [];

$gender = isset($data['gender']) ? (string) $data['gender'] : '';
if ($gender !== 'male' && $gender !== 'female') {
    $errors['gender'] = 'Please select male or female.';
}

$age = $data['age'] ?? null;
if ($age === null || $age === '') {
    $errors['age'] = 'Age is required.';
} else {
    if (!is_numeric($age)) {
        $errors['age'] = 'Age must be a number.';
    } else {
        $ageNum = (float) $age;
        if ($ageNum < 13 || $ageNum > 120) {
            $errors['age'] = 'Age must be between 13 and 120.';
        }
    }
}

$heightCm = $data['heightCm'] ?? null;
if ($heightCm === null || $heightCm === '') {
    $errors['heightCm'] = 'Height is required.';
} elseif (!is_numeric($heightCm)) {
    $errors['heightCm'] = 'Height must be a number (cm).';
} else {
    $h = (float) $heightCm;
    if ($h < 80 || $h > 250) {
        $errors['heightCm'] = 'Height must be between 80 and 250 cm.';
    }
}

$weightKg = $data['weightKg'] ?? null;
if ($weightKg === null || $weightKg === '') {
    $errors['weightKg'] = 'Weight is required.';
} elseif (!is_numeric($weightKg)) {
    $errors['weightKg'] = 'Weight must be a number (kg).';
} else {
    $w = (float) $weightKg;
    if ($w < 25 || $w > 300) {
        $errors['weightKg'] = 'Weight must be between 25 and 300 kg.';
    }
}

$activity = isset($data['activity']) ? (string) $data['activity'] : '';
$activityFactors = [
    'sedentary' => 1.2,
    'light' => 1.375,
    'moderate' => 1.55,
    'active' => 1.725,
    'very_active' => 1.9,
];
if ($activity === '' || !isset($activityFactors[$activity])) {
    $errors['activity'] = 'Please choose a valid activity level.';
}

$goal = isset($data['goal']) ? (string) $data['goal'] : 'maintain';
$goalMultipliers = [
    'maintain' => 1.0,
    'lose_mild' => 0.9,
    'lose_moderate' => 0.8,
    'gain_mild' => 1.1,
    'gain_moderate' => 1.2,
];
if (!isset($goalMultipliers[$goal])) {
    $errors['goal'] = 'Invalid goal selection.';
}

if ($errors !== []) {
    http_response_code(422);
    echo json_encode(['ok' => false, 'errors' => $errors]);
    exit;
}

$ageInt = (int) round((float) $age);
$height = (float) $heightCm;
$weight = (float) $weightKg;
$factor = $activityFactors[$activity];
$goalMul = $goalMultipliers[$goal];

// Mifflin–St Jeor BMR (kcal/day)
if ($gender === 'male') {
    $bmr = 10 * $weight + 6.25 * $height - 5 * $ageInt + 5;
} else {
    $bmr = 10 * $weight + 6.25 * $height - 5 * $ageInt - 161;
}

$tdee = $bmr * $factor;
$targetRaw = $tdee * $goalMul;

$bmrRounded = (int) round($bmr);
$tdeeRounded = (int) round($tdee);
$targetRounded = (int) round($targetRaw);

$activityLabels = [
    'sedentary' => 'Sedentary (factor 1.2)',
    'light' => 'Light (factor 1.375)',
    'moderate' => 'Moderate (factor 1.55)',
    'active' => 'Active (factor 1.725)',
    'very_active' => 'Very active (factor 1.9)',
];

$goalNotes = [
    'maintain' => 'Maintenance: target matches estimated TDEE.',
    'lose_mild' => 'Mild deficit: about 10% below maintenance.',
    'lose_moderate' => 'Moderate deficit: about 20% below maintenance.',
    'gain_mild' => 'Mild surplus: about 10% above maintenance.',
    'gain_moderate' => 'Moderate surplus: about 20% above maintenance.',
];

/**
 * @return array{bmi: float, bmiCategory: string, deltaVersusMaintenance: int, weeklyVersusTdee: int, headline: string, tips: string[]}
 */
function serencal_build_insights(
    string $goal,
    string $activity,
    int $ageInt,
    float $heightCm,
    float $weightKg,
    int $tdeeRounded,
    int $targetRounded
): array {
    $heightM = $heightCm / 100.0;
    $bmi = $heightM > 0 ? $weightKg / ($heightM * $heightM) : 0.0;
    $bmiRounded = round($bmi, 1);

    if ($bmiRounded < 18.5) {
        $bmiCategory = 'Underweight range (BMI scale)';
    } elseif ($bmiRounded < 25) {
        $bmiCategory = 'Healthy weight range (BMI scale)';
    } elseif ($bmiRounded < 30) {
        $bmiCategory = 'Overweight range (BMI scale)';
    } else {
        $bmiCategory = 'Obesity range (BMI scale)';
    }

    $delta = $targetRounded - $tdeeRounded;
    $tips = [];
    $headline = '';

    $isLose = str_starts_with($goal, 'lose_');
    $isGain = str_starts_with($goal, 'gain_');
    $isMaintain = $goal === 'maintain';

    $sedLow = in_array($activity, ['sedentary', 'light'], true);
    $highMove = in_array($activity, ['active', 'very_active'], true);

    if ($isMaintain) {
        $headline = 'Your target hugs maintenance — great for stability and habit-building.';
        $tips[] = 'Aim for mostly whole foods and steady meal timing; small swings day-to-day are normal.';
        $tips[] = 'Rough protein guide for many adults: about ' . (int) round($weightKg * 1.4) . '–' . (int) round($weightKg * 1.8) . ' g protein/day (not a prescription).';
        if ($sedLow) {
            $tips[] = 'You picked a lower activity band — short daily walks or light strength work can support energy and mood without changing your calorie math much.';
        }
    } elseif ($isLose) {
        $pct = $tdeeRounded > 0 ? round((abs($delta) / $tdeeRounded) * 100) : 0;
        $headline = $goal === 'lose_moderate'
            ? "A ~{$pct}% calorie gap versus maintenance — pair it with patience and protein so you feel full."
            : "A gentler ~{$pct}% gap versus maintenance — easier to sustain week after week.";
        $tips[] = 'Prioritize protein at each meal and add vegetables or fruit for volume — helps hunger on a deficit.';
        $tips[] = 'Keep resistance training 2–3 times per week if you can — it helps preserve muscle while the scale moves.';
        if ($highMove && $goal === 'lose_moderate') {
            $tips[] = 'You are very active and chose a stronger deficit — if workouts feel flat or sleep suffers, consider the mild loss preset instead.';
        }
        if ($sedLow) {
            $tips[] = 'Low daily movement? Adding 15–20 minutes of brisk walking most days can boost adherence without a rigid all-or-nothing mindset.';
        }
        if ($bmiRounded < 18.5) {
            $tips[] = 'Your BMI estimate is in the underweight band — intentional weight loss may not be appropriate; consider discussing goals with a clinician.';
        }
    } else {
        $pct = $tdeeRounded > 0 ? round((abs($delta) / $tdeeRounded) * 100) : 0;
        $headline = $goal === 'gain_moderate'
            ? "A ~{$pct}% surplus over maintenance — best when paired with structured strength work."
            : "A modest ~{$pct}% surplus — a steady way to support gradual weight gain.";
        $tips[] = 'Add calories with nutrient-dense extras: nuts, dairy, legumes, olive oil, whole grains — not just sugary drinks.';
        $tips[] = 'Progressive overload in the gym (or bodyweight progressions) helps surplus become strength, not only scale weight.';
        if ($highMove) {
            $tips[] = 'High activity burns more fuel — you may need snacks around training days even if the average target looks high.';
        }
        if ($bmiRounded >= 30 && $goal === 'gain_moderate') {
            $tips[] = 'Large surpluses are not for everyone — if you have metabolic conditions, get personalised advice before pushing calories up.';
        }
    }

    if ($isLose && $bmiRounded >= 25) {
        $tips[] = 'If weight loss is a goal, consistency over 8–12 weeks matters more than perfection in any single week.';
    }

    if ($ageInt >= 55) {
        $tips[] = 'From midlife onward, protein and resistance training become even more valuable for staying strong — same calorie target, smarter food choices.';
    }

    $tips[] = 'SerenCal cannot see medications, thyroid issues, or sport season — treat numbers as a starting conversation, not a rule.';

    return [
        'bmi' => $bmiRounded,
        'bmiCategory' => $bmiCategory,
        'deltaVersusMaintenance' => $delta,
        'weeklyVersusTdee' => (int) round($delta * 7),
        'headline' => $headline,
        'tips' => array_values(array_unique($tips)),
    ];
}

$insights = serencal_build_insights($goal, $activity, $ageInt, $height, $weight, $tdeeRounded, $targetRounded);

echo json_encode([
    'ok' => true,
    'bmr' => $bmrRounded,
    'tdee' => $tdeeRounded,
    'targetCalories' => $targetRounded,
    'activityFactor' => $factor,
    'activityLabel' => $activityLabels[$activity],
    'goal' => $goal,
    'goalNote' => $goalNotes[$goal],
    'insights' => $insights,
    'disclaimer' => 'Estimates only. Not medical advice.',
]);
