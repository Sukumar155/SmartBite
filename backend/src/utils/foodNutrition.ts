export type AllergenStatus = 'unknown' | 'known';

const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanuts: ['peanut', 'peanuts', 'groundnut', 'groundnuts'],
  'tree nuts': ['tree nut', 'tree nuts', 'nut', 'nuts', 'cashew', 'almond', 'pistachio', 'walnut'],
  dairy: ['dairy', 'milk', 'paneer', 'cheese', 'ghee', 'butter', 'yogurt', 'curd', 'cream', 'whey'],
  milk: ['dairy', 'milk', 'paneer', 'cheese', 'ghee', 'butter', 'yogurt', 'curd', 'cream'],
  gluten: ['gluten', 'wheat', 'maida', 'naan', 'roti', 'paratha', 'pizza', 'noodles', 'pasta', 'bread', 'bun', 'burger'],
  wheat: ['gluten', 'wheat', 'maida', 'naan', 'roti', 'paratha', 'pizza', 'noodles', 'pasta', 'bread'],
  soy: ['soy', 'soya', 'tofu', 'edamame', 'soy sauce'],
  eggs: ['egg', 'eggs', 'mayo', 'mayonnaise'],
  shellfish: ['shellfish', 'seafood', 'prawn', 'prawns', 'shrimp', 'crab', 'lobster'],
  seafood: ['seafood', 'fish', 'shellfish', 'prawn', 'prawns', 'shrimp', 'crab'],
  sesame: ['sesame', 'tahini', 'til'],
};

function expandAllergyTerms(rawAllergy: string): string[] {
  const lower = rawAllergy.trim().toLowerCase();
  if (!lower) return [];
  const terms = new Set<string>([lower]);
  for (const part of lower.split(/[/,&]+/)) {
    const cleanPart = part.trim();
    if (!cleanPart) continue;
    terms.add(cleanPart);
    const syns = ALLERGEN_SYNONYMS[cleanPart];
    if (syns) {
      for (const s of syns) terms.add(s);
    }
  }
  for (const [key, syns] of Object.entries(ALLERGEN_SYNONYMS)) {
    if (lower.includes(key) || syns.includes(lower)) {
      terms.add(key);
      for (const s of syns) terms.add(s);
    }
  }
  return Array.from(terms);
}

export function normalizeJsonArray(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null;
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x).trim()).filter(Boolean);
      }
    } catch {
      return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return null;
}

export function evaluateFoodAllergenSafety(
  userAllergies: string[],
  rawItemAllergens: unknown
): {
  allergenStatus: AllergenStatus;
  itemAllergens: string[] | null;
  matchedAllergens: string[];
  hasAllergyConflict: boolean;
} {
  const itemAllergens = normalizeJsonArray(rawItemAllergens);
  const allergenStatus: AllergenStatus = itemAllergens === null ? 'unknown' : 'known';

  if (itemAllergens === null || userAllergies.length === 0) {
    return {
      allergenStatus,
      itemAllergens,
      matchedAllergens: [],
      hasAllergyConflict: false,
    };
  }

  const normalizedItemAllergens = itemAllergens.map((a) => a.toLowerCase());
  const matched: string[] = [];

  for (const userAllergy of userAllergies) {
    const expandedTerms = expandAllergyTerms(userAllergy);
    const hit = normalizedItemAllergens.some((itemAllergen) =>
      expandedTerms.some(
        (term) =>
          itemAllergen === term ||
          itemAllergen.includes(term) ||
          term.includes(itemAllergen)
      )
    );
    if (hit) {
      matched.push(userAllergy);
    }
  }

  return {
    allergenStatus,
    itemAllergens,
    matchedAllergens: matched,
    hasAllergyConflict: matched.length > 0,
  };
}

export function matchesDietaryPreference(
  dietaryPreference: string | null | undefined,
  isVeg: boolean,
  ingredients: string[],
  itemAllergens: string[] | null,
  name: string
): boolean {
  if (!dietaryPreference || dietaryPreference === 'NO_PREFERENCE') return true;
  const textBlob = `${name} ${ingredients.join(' ')} ${(itemAllergens || []).join(' ')}`.toLowerCase();

  if (dietaryPreference === 'VEGETARIAN' || dietaryPreference === 'JAIN') {
    if (!isVeg) return false;
    if (dietaryPreference === 'JAIN' && /\b(onion|garlic|potato)\b/i.test(textBlob)) {
      return false;
    }
  }
  if (dietaryPreference === 'VEGAN') {
    if (!isVeg) return false;
    if (/\b(dairy|milk|paneer|cheese|butter|ghee|yogurt|curd|cream|egg|eggs|honey)\b/i.test(textBlob)) {
      return false;
    }
  }
  if (dietaryPreference === 'EGGETARIAN') {
    if (!isVeg && !/\begg\b/i.test(textBlob)) return false;
  }
  return true;
}

export function inferSeedNutritionForFoodItem(
  id: string,
  name: string,
  description: string | null,
  isVeg: boolean
): {
  ingredients: string[];
  allergens: string[] | null;
  approxCalories: number;
} {
  const exactMap: Record<string, { ingredients: string[]; allergens: string[] | null; approxCalories: number }> = {
    'food-01': {
      ingredients: ['Paneer', 'Tomato puree', 'Cream', 'Butter', 'Spices'],
      allergens: ['Dairy'],
      approxCalories: 490,
    },
    'food-02': {
      ingredients: ['Black lentils', 'Cream', 'Butter', 'Ginger', 'Garlic'],
      allergens: ['Dairy'],
      approxCalories: 450,
    },
    'food-03': {
      ingredients: ['Chicken', 'Yogurt', 'Ginger', 'Garlic', 'Indian spices'],
      allergens: ['Dairy'],
      approxCalories: 360,
    },
    'food-04': {
      ingredients: ['Whole wheat', 'White flour', 'Butter', 'Garlic'],
      allergens: ['Gluten', 'Dairy'],
      approxCalories: 280,
    },
    'food-05': {
      ingredients: ['Wheat noodles', 'Cabbage', 'Carrots', 'Bell peppers', 'Soy sauce'],
      // Intentionally keep unknown allergen state on selected menu items so UI/API never treat NULL as 'safe'
      allergens: null,
      approxCalories: 410,
    },
    'food-06': {
      ingredients: ['Refined wheat flour', 'Mozzarella cheese', 'Basil', 'Tomato sauce'],
      allergens: ['Gluten', 'Dairy'],
      approxCalories: 620,
    },
    'food-07': {
      ingredients: ['Fresh greens', 'Steamed rice', 'Vegetables', 'Herbs'],
      allergens: [],
      approxCalories: 320,
    },
    'food-08': {
      ingredients: ['Grilled chicken breast', 'Quinoa', 'Broccoli', 'Edamame', 'Lemon tahini'],
      allergens: ['Sesame', 'Soy'],
      approxCalories: 440,
    },
    'food-09': {
      ingredients: ['Paneer', 'Foxtail millet', 'Bell peppers', 'Mint yogurt dip'],
      allergens: ['Dairy'],
      approxCalories: 430,
    },
    'food-10': {
      ingredients: ['Kale', 'Moong sprouts', 'Cherry tomatoes', 'Cucumber', 'Avocado', 'Olive oil'],
      allergens: [],
      approxCalories: 290,
    },
    'food-11': {
      ingredients: ['Tender coconut water', 'Fresh mint', 'Lime', 'Chia seeds'],
      allergens: [],
      approxCalories: 115,
    },
    'food-12': {
      ingredients: ['Yellow moong dal', 'Brown rice', 'Carrots', 'Peas', 'Bottle gourd'],
      allergens: [],
      approxCalories: 340,
    },
  };

  if (exactMap[id]) return exactMap[id];

  const text = `${name} ${description || ''}`.toLowerCase();
  const ingredients: string[] = [];
  const allergenSet = new Set<string>();

  if (/biryani|rice|pulao|khichdi/.test(text)) ingredients.push('Basmati/cooked rice');
  if (/dosa|idli|uttapam|pongal/.test(text)) ingredients.push('Fermented rice & lentil batter');
  if (/paneer|cheese/.test(text)) {
    ingredients.push('Paneer / cheese');
    allergenSet.add('Dairy');
  }
  if (/butter|ghee|cream|malai|korma|curd|yogurt|lassi|milk/.test(text)) {
    ingredients.push('Ghee / dairy');
    allergenSet.add('Dairy');
  }
  if (/chicken/.test(text)) ingredients.push('Chicken');
  if (/mutton|lamb/.test(text)) ingredients.push('Mutton');
  if (/fish|prawn|seafood/.test(text)) {
    ingredients.push('Seafood / fish');
    allergenSet.add('Seafood');
  }
  if (/egg/.test(text)) {
    ingredients.push('Eggs');
    allergenSet.add('Eggs');
  }
  if (/parotta|naan|roti|wheat|noodles|burger|pizza|sandwich|bread/.test(text)) {
    ingredients.push('Wheat flour / grain');
    allergenSet.add('Gluten');
  }
  if (/peanut|groundnut/.test(text)) {
    ingredients.push('Peanuts');
    allergenSet.add('Peanuts');
  }
  if (/cashew|almond|kaju|badam/.test(text)) {
    ingredients.push('Tree nuts');
    allergenSet.add('Tree nuts');
  }
  if (/soy|manchurian|chilli/.test(text)) {
    ingredients.push('Soy / aromatics');
    allergenSet.add('Soy');
  }
  if (/salad|greens|sprouts|vegetable|veg/.test(text)) ingredients.push('Seasonal vegetables');
  if (/juice|coconut|soda|tea|coffee/.test(text)) ingredients.push('Beverage base');
  if (ingredients.length === 0) {
    ingredients.push(isVeg ? 'Vegetables & house spices' : 'Protein & house spices');
  }

  let approxCalories = 420;
  if (/juice|coconut|coffee|tea|soda/.test(text)) approxCalories = 140;
  else if (/salad|soup|idli/.test(text)) approxCalories = 260;
  else if (/biryani|thali|pizza|combo|meal/.test(text)) approxCalories = 640;
  else if (/grill|tikka|tandoori|bowl/.test(text)) approxCalories = 410;
  else if (/sweet|halwa|payasam|dessert|cake|brownie/.test(text)) approxCalories = 380;

  // Keep selected items without verified allergen metadata (NULL -> 'unknown', NEVER 'safe')
  const leaveUnknown = /special|combo|chef|thali/i.test(text);

  return {
    ingredients,
    allergens: leaveUnknown ? null : Array.from(allergenSet),
    approxCalories,
  };
}
