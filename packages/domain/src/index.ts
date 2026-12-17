export type RecordType = 'food' | 'recipe';
export type PortionUnit = 'grams' | 'pieces' | 'bowls' | 'servings';
export type NutrientKey = 'calories' | 'protein' | 'carbohydrate' | 'fat' | 'fibre';

export type Nutrients = Partial<Record<NutrientKey, number>>;

export type PlanComponent = {
  recordType: RecordType;
  recordId: string;
  amount: number;
  unit: PortionUnit;
  portionId?: string;
};

export type ProviderObservation = {
  name: string;
  alternatives: string[];
  uncertainty: 'low' | 'medium' | 'high';
  modelScore?: number;
  location?: 'top-left' | 'top' | 'top-right' | 'left' | 'centre' | 'right' |
    'bottom-left' | 'bottom' | 'bottom-right';
  visibleCountHint?: number;
};

export type NutritionResult = {
  nutrients: Nutrients;
  complete: Record<NutrientKey, boolean>;
};

export function scaleNutrients(nutrients: Nutrients, multiplier: number): NutritionResult {
  if (!Number.isFinite(multiplier) || multiplier < 0) throw new Error('Multiplier must be a non-negative finite number');
  const keys: NutrientKey[] = ['calories', 'protein', 'carbohydrate', 'fat', 'fibre'];
  const scaled: Nutrients = {};
  const complete = {} as Record<NutrientKey, boolean>;
  for (const key of keys) {
    const value = nutrients[key];
    complete[key] = typeof value === 'number' && Number.isFinite(value) && value >= 0;
    if (complete[key]) scaled[key] = value! * multiplier;
  }
  return { nutrients: scaled, complete };
}

export function sumNutrition(results: NutritionResult[]): NutritionResult & { missing: Record<NutrientKey, number> } {
  const keys: NutrientKey[] = ['calories', 'protein', 'carbohydrate', 'fat', 'fibre'];
  const nutrients: Nutrients = {};
  const complete = {} as Record<NutrientKey, boolean>;
  const missing = {} as Record<NutrientKey, number>;
  for (const key of keys) {
    missing[key] = results.filter(result => !result.complete[key]).length;
    complete[key] = missing[key] === 0;
    const known = results.flatMap(result => result.complete[key] ? [result.nutrients[key]!] : []);
    if (known.length) nutrients[key] = known.reduce((total, value) => total + value, 0);
  }
  return { nutrients, complete, missing };
}
