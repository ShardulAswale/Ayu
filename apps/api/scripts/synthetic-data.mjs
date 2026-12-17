import { ObjectId } from 'mongodb';

export const SYNTHETIC_DATASET_VERSION = 'ayu-synthetic-e2e-v1';

const sid = (group, index) => new ObjectId(`65${group.toString(16).padStart(2, '0')}${index.toString(16).padStart(20, '0')}`);
const nowFields = now => ({ createdAt: now, updatedAt: now });
const atDay = (now, offset, hour = 12, minute = 0) => {
  const value = new Date(now);
  value.setUTCHours(hour, minute, 0, 0);
  value.setUTCDate(value.getUTCDate() + offset);
  return value;
};

export const syntheticIds = Object.freeze({
  users: {
    admin: sid(1, 1), dietitianAsha: sid(1, 2), dietitianRohan: sid(1, 3),
    patientMaya: sid(1, 11), patientArjun: sid(1, 12), patientNoor: sid(1, 13),
    patientUnassigned: sid(1, 14), patientPending: sid(1, 15),
  },
  tags: {
    grains: sid(2, 1), breads: sid(2, 2), pulses: sid(2, 3), vegetables: sid(2, 4),
    dairy: sid(2, 5), protein: sid(2, 6), breakfast: sid(2, 7), indian: sid(2, 8),
  },
  foods: {
    rice: sid(3, 1), chapati: sid(3, 2), curd: sid(3, 3), salad: sid(3, 4),
    idli: sid(3, 5), paneer: sid(3, 6), banana: sid(3, 7), peanuts: sid(3, 8),
    incomplete: sid(3, 9),
  },
  recipes: {
    dal: sid(4, 1), sabzi: sid(4, 2), palakPaneer: sid(4, 3), chickenCurry: sid(4, 4),
    poha: sid(4, 5), upma: sid(4, 6), sambar: sid(4, 7), dosa: sid(4, 8),
    rajma: sid(4, 9), khichdi: sid(4, 10),
  },
});

export const syntheticUsers = Object.freeze([
  { id: syntheticIds.users.admin, email: 'admin.synthetic@example.test', role: 'admin', active: true },
  { id: syntheticIds.users.dietitianAsha, email: 'asha.dietitian.synthetic@example.test', role: 'dietitian', active: true },
  { id: syntheticIds.users.dietitianRohan, email: 'rohan.dietitian.synthetic@example.test', role: 'dietitian', active: true },
  { id: syntheticIds.users.patientMaya, email: 'maya.patient.synthetic@example.test', role: 'patient', active: true },
  { id: syntheticIds.users.patientArjun, email: 'arjun.patient.synthetic@example.test', role: 'patient', active: true },
  { id: syntheticIds.users.patientNoor, email: 'noor.patient.synthetic@example.test', role: 'patient', active: true },
  { id: syntheticIds.users.patientUnassigned, email: 'unassigned.patient.synthetic@example.test', role: 'patient', active: true },
  { id: syntheticIds.users.patientPending, email: 'pending.patient.synthetic@example.test', role: 'patient', active: false },
]);

const nutrients = (caloriesKcal, proteinG, carbsG, fatG, fiberG) => ({
  caloriesKcal, proteinG, carbsG, fatG, fiberG,
});

function food(_id, name, nutritionPer100g, categoryId, tagIds, extra = {}) {
  return {
    _id, name, canonicalKey: `${SYNTHETIC_DATASET_VERSION}:${String(_id)}`,
    nutritionPer100g, categoryId, tagIds, foodType: 'generic',
    aliases: extra.aliases || [], synonyms: extra.synonyms || [], portions: extra.portions || [],
    allergens: extra.allergens || [], allergenDataComplete: extra.allergenDataComplete !== false,
    source: { dataset: SYNTHETIC_DATASET_VERSION, canonicalFdcId: null },
  };
}

function recipe(_id, name, nutritionPerServing, ingredients, extra = {}) {
  const flat = {
    calories: nutritionPerServing.caloriesKcal, protein: nutritionPerServing.proteinG,
    carbs: nutritionPerServing.carbsG, fat: nutritionPerServing.fatG, fiber: nutritionPerServing.fiberG,
  };
  return {
    _id, name, title: name, ingredients, instructions: extra.instructions || 'Synthetic test recipe instructions.',
    aliases: extra.aliases || [], synonyms: extra.synonyms || [], tags: extra.tags || ['Indian'],
    allergens: extra.allergens || [], allergenDataComplete: extra.allergenDataComplete !== false,
    nutritionPerServing, ...flat, portions: extra.portions || [{ id: 'serving', unit: 'servings', label: '1 serving', amount: 1, servingsPerUnit: 1 }],
    isPublished: extra.isPublished !== false, source: SYNTHETIC_DATASET_VERSION,
  };
}

const nutritionKeys = ['calories', 'protein', 'carbohydrate', 'fat', 'fibre'];
const normalizedNutrition = record => {
  const source = record.nutritionPer100g || record.nutritionPerServing || {};
  return {
    calories: source.caloriesKcal, protein: source.proteinG,
    carbohydrate: source.carbsG, fat: source.fatG, fibre: source.fiberG,
  };
};

export function calculateSyntheticNutrition(components, catalogue) {
  const items = components.map(component => {
    const record = catalogue.get(String(component.recordId));
    if (!record) throw new Error(`Synthetic component has no catalogue record: ${component.recordId}`);
    let multiplier;
    if (component.recordType === 'food' && component.unit === 'grams') multiplier = component.amount / 100;
    else if (component.recordType === 'recipe' && component.unit === 'servings') multiplier = component.amount;
    else {
      const portion = record.portions.find(item => item.id === component.portionId && item.unit === component.unit);
      if (!portion) throw new Error(`Synthetic component has no trusted portion: ${component.portionId}`);
      multiplier = component.recordType === 'food'
        ? component.amount / (portion.amount || 1) * portion.grams / 100
        : component.amount / (portion.amount || 1) * portion.servingsPerUnit;
    }
    const source = normalizedNutrition(record);
    const itemNutrients = {};
    const complete = {};
    for (const key of nutritionKeys) {
      complete[key] = Number.isFinite(source[key]);
      if (complete[key]) itemNutrients[key] = source[key] * multiplier;
    }
    return {
      recordType: component.recordType, recordId: String(component.recordId), name: record.name,
      amount: component.amount, unit: component.unit, portionId: component.portionId || null,
      catalogueUpdatedAt: record.updatedAt || null, nutrients: itemNutrients, complete,
    };
  });
  const totals = Object.fromEntries(nutritionKeys.map(key => [key, items.reduce((sum, item) => sum + (item.nutrients[key] || 0), 0)]));
  const complete = Object.fromEntries(nutritionKeys.map(key => [key, items.every(item => item.complete[key])]));
  const missing = Object.fromEntries(nutritionKeys.map(key => [key, items.filter(item => !item.complete[key]).length]));
  return { items, totals, complete, missing };
}

export function buildSyntheticDataset({ now = new Date(), passwordHash, activationTokenHash }) {
  if (!passwordHash || !activationTokenHash) throw new Error('Synthetic password and activation-token hashes are required');
  const ids = syntheticIds;
  const timestamp = new Date(now);
  const tags = [
    [ids.tags.grains, 'grains', 'Grains'], [ids.tags.breads, 'flatbreads', 'Flatbreads'],
    [ids.tags.pulses, 'pulses', 'Pulses'], [ids.tags.vegetables, 'vegetables', 'Vegetables'],
    [ids.tags.dairy, 'dairy', 'Dairy'], [ids.tags.protein, 'protein', 'Protein'],
    [ids.tags.breakfast, 'breakfast', 'Breakfast'], [ids.tags.indian, 'indian', 'Indian cuisine'],
  ].map((item, index) => ({ _id: item[0], slug: item[1], label: item[2], sortOrder: index, dataset: SYNTHETIC_DATASET_VERSION, ...nowFields(timestamp) }));

  const foods = [
    food(ids.foods.rice, 'Cooked basmati rice', nutrients(130, 2.7, 28.2, 0.3, 0.4), ids.tags.grains, [ids.tags.grains, ids.tags.indian], { aliases: ['rice', 'chawal'], portions: [{ id: 'bowl-150g', unit: 'bowls', label: '1 small bowl', amount: 1, grams: 150, gramsPerUnit: 150 }] }),
    food(ids.foods.chapati, 'Whole wheat chapati', nutrients(297, 9.6, 55.8, 4.1, 9.8), ids.tags.breads, [ids.tags.breads, ids.tags.indian], { aliases: ['roti', 'phulka'], allergens: ['wheat'], portions: [{ id: 'piece-40g', unit: 'pieces', label: '1 medium chapati', amount: 1, grams: 40, gramsPerUnit: 40 }] }),
    food(ids.foods.curd, 'Plain curd', nutrients(61, 3.5, 4.7, 3.3, 0), ids.tags.dairy, [ids.tags.dairy, ids.tags.indian], { aliases: ['dahi', 'yoghurt', 'yogurt'], allergens: ['milk'], portions: [{ id: 'bowl-120g', unit: 'bowls', label: '1 small bowl', amount: 1, grams: 120, gramsPerUnit: 120 }] }),
    food(ids.foods.salad, 'Cucumber tomato salad', nutrients(22, 1, 4.5, 0.2, 1.2), ids.tags.vegetables, [ids.tags.vegetables, ids.tags.indian], { aliases: ['kachumber', 'salad'], portions: [{ id: 'bowl-100g', unit: 'bowls', label: '1 bowl', amount: 1, grams: 100, gramsPerUnit: 100 }] }),
    food(ids.foods.idli, 'Steamed idli', nutrients(146, 4.5, 30.4, 0.7, 1.5), ids.tags.breakfast, [ids.tags.breakfast, ids.tags.indian], { aliases: ['idly'], portions: [{ id: 'piece-45g', unit: 'pieces', label: '1 idli', amount: 1, grams: 45, gramsPerUnit: 45 }] }),
    food(ids.foods.paneer, 'Paneer', nutrients(265, 18.3, 1.2, 20.8, 0), ids.tags.dairy, [ids.tags.dairy, ids.tags.protein], { aliases: ['Indian cottage cheese'], allergens: ['milk'] }),
    food(ids.foods.banana, 'Banana', nutrients(89, 1.1, 22.8, 0.3, 2.6), ids.tags.breakfast, [ids.tags.breakfast], { portions: [{ id: 'piece-118g', unit: 'pieces', label: '1 medium banana', amount: 1, grams: 118, gramsPerUnit: 118 }] }),
    food(ids.foods.peanuts, 'Roasted peanuts', nutrients(585, 24.4, 21.5, 49.7, 8.4), ids.tags.protein, [ids.tags.protein], { aliases: ['groundnuts'], allergens: ['peanut'] }),
    food(ids.foods.incomplete, 'Synthetic seasonal chutney', { caloriesKcal: 45, proteinG: 1.2, carbsG: 8, fatG: 1.1 }, ids.tags.vegetables, [ids.tags.indian], { aliases: ['unknown chutney'], allergenDataComplete: false }),
  ].map(item => ({ ...item, ...nowFields(timestamp) }));

  const recipes = [
    recipe(ids.recipes.dal, 'Yellow moong dal', nutrients(180, 11, 28, 3.5, 8), 'Moong dal, tomato, turmeric and cumin', { aliases: ['dal', 'lentil curry'], tags: ['Indian', 'Pulses'] }),
    recipe(ids.recipes.sabzi, 'Mixed vegetable sabzi', nutrients(145, 4, 20, 6, 6), 'Carrot, beans, peas, cauliflower and spices', { aliases: ['mixed vegetables', 'vegetable curry', 'sabji'] }),
    recipe(ids.recipes.palakPaneer, 'Palak paneer', nutrients(310, 17, 15, 21, 5), 'Spinach, paneer, tomato and spices', { aliases: ['spinach paneer curry'], allergens: ['milk'] }),
    recipe(ids.recipes.chickenCurry, 'Home-style chicken curry', nutrients(285, 29, 10, 14, 2), 'Chicken, onion, tomato and spices', { aliases: ['chicken masala', 'chicken curry'] }),
    recipe(ids.recipes.poha, 'Vegetable poha', nutrients(250, 6, 45, 6, 5), 'Flattened rice, peas, onion and spices', { aliases: ['poha', 'kanda poha'], allergens: ['peanut'] }),
    recipe(ids.recipes.upma, 'Vegetable upma', nutrients(260, 7, 42, 8, 5), 'Semolina, vegetables and spices', { aliases: ['upma'], allergens: ['wheat'] }),
    recipe(ids.recipes.sambar, 'Vegetable sambar', nutrients(150, 7, 24, 3, 7), 'Toor dal, vegetables, tamarind and spices', { aliases: ['sambhar', 'lentil vegetable stew'] }),
    recipe(ids.recipes.dosa, 'Plain dosa', nutrients(190, 5, 32, 5, 2), 'Fermented rice and urad dal batter', { aliases: ['dosai'], portions: [{ id: 'piece', unit: 'pieces', label: '1 dosa', amount: 1, servingsPerUnit: 1 }] }),
    recipe(ids.recipes.rajma, 'Rajma masala', nutrients(240, 13, 39, 5, 11), 'Kidney beans, tomato, onion and spices', { aliases: ['kidney bean curry', 'rajma'] }),
    recipe(ids.recipes.khichdi, 'Moong dal khichdi', nutrients(320, 12, 55, 7, 7), 'Rice, moong dal, vegetables and spices', { aliases: ['khichdi', 'khichri'] }),
  ].map(item => ({ ...item, ...nowFields(timestamp) }));

  const catalogue = new Map([...foods, ...recipes].map(record => [String(record._id), record]));
  const component = (recordType, recordId, amount, unit, portionId) => ({ recordType, recordId, amount, unit, ...(portionId ? { portionId } : {}) });
  const templateSpecs = [
    ['Balanced Indian thali', 'Rice, chapati, dal, sabzi, curd and salad', [component('food', ids.foods.rice, 1, 'bowls', 'bowl-150g'), component('food', ids.foods.chapati, 2, 'pieces', 'piece-40g'), component('recipe', ids.recipes.dal, 1, 'servings'), component('recipe', ids.recipes.sabzi, 1, 'servings'), component('food', ids.foods.curd, 1, 'bowls', 'bowl-120g'), component('food', ids.foods.salad, 1, 'bowls', 'bowl-100g')]],
    ['Idli sambar breakfast', 'Three idlis with sambar', [component('food', ids.foods.idli, 3, 'pieces', 'piece-45g'), component('recipe', ids.recipes.sambar, 1, 'servings')]],
    ['Palak paneer dinner', 'Paneer curry with chapati and salad', [component('recipe', ids.recipes.palakPaneer, 1, 'servings'), component('food', ids.foods.chapati, 2, 'pieces', 'piece-40g'), component('food', ids.foods.salad, 1, 'bowls', 'bowl-100g')]],
    ['Chicken curry meal', 'Chicken curry, rice and salad', [component('recipe', ids.recipes.chickenCurry, 1, 'servings'), component('food', ids.foods.rice, 1, 'bowls', 'bowl-150g'), component('food', ids.foods.salad, 1, 'bowls', 'bowl-100g')]],
    ['Rajma rice lunch', 'Rajma with basmati rice and curd', [component('recipe', ids.recipes.rajma, 1, 'servings'), component('food', ids.foods.rice, 1, 'bowls', 'bowl-150g'), component('food', ids.foods.curd, 1, 'bowls', 'bowl-120g')]],
    ['Simple khichdi meal', 'Khichdi with curd and salad', [component('recipe', ids.recipes.khichdi, 1, 'servings'), component('food', ids.foods.curd, 1, 'bowls', 'bowl-120g'), component('food', ids.foods.salad, 1, 'bowls', 'bowl-100g')]],
  ];
  const mealTemplates = templateSpecs.map((spec, index) => ({
    _id: sid(5, index + 1), name: spec[0], description: spec[1], components: spec[2],
    createdBy: ids.users.dietitianAsha, isApproved: true, approvedBy: ids.users.admin,
    approvedAt: timestamp, __v: 1, ...nowFields(timestamp),
  }));
  mealTemplates.push({
    _id: sid(5, 20), name: 'Incomplete chutney trial', description: 'Draft used to test incomplete nutrition handling',
    components: [component('food', ids.foods.incomplete, 30, 'grams')], createdBy: ids.users.dietitianAsha,
    isApproved: false, __v: 0, ...nowFields(timestamp),
  });

  const planned = (index, patientId, templateIndex, dayOffset, status) => {
    const template = mealTemplates[templateIndex];
    const nutrition = calculateSyntheticNutrition(template.components, catalogue);
    return {
      _id: sid(7, index), patientId, title: template.name, plannedAt: atDay(timestamp, dayOffset, 13), status,
      notes: 'Synthetic plan for end-to-end testing.', components: template.components, nutritionSnapshot: status === 'published'
        ? { ...nutrition, calculationVersion: 'ayu-nutrition-v1', approvedBy: ids.users.dietitianAsha, approvedAt: timestamp }
        : undefined,
      calculationVersion: 'ayu-nutrition-v1', source: `${SYNTHETIC_DATASET_VERSION}:${template._id}`,
      createdBy: ids.users.dietitianAsha, ...(status === 'published' ? { publishedBy: ids.users.dietitianAsha, publishedAt: timestamp } : {}),
      __v: status === 'published' ? 1 : 0, ...nowFields(timestamp),
    };
  };
  const plans = [
    planned(1, ids.users.patientMaya, 0, 1, 'published'), planned(2, ids.users.patientMaya, 1, 2, 'draft'),
    planned(3, ids.users.patientArjun, 3, 1, 'published'), planned(4, ids.users.patientNoor, 4, 3, 'draft'),
  ];

  const nutritionForRecipe = (recipeId, servings) => {
    const record = catalogue.get(String(recipeId));
    const source = normalizedNutrition(record);
    return {
      calories: source.calories * servings, protein: source.protein * servings,
      carbs: source.carbohydrate * servings, fat: source.fat * servings, fiber: source.fibre * servings,
    };
  };
  const entries = [
    [1, ids.users.patientMaya, 'Vegetable poha', -2, 8, 1, 'serving', ids.recipes.poha, 'Breakfast logged from the synthetic catalogue.'],
    [2, ids.users.patientMaya, 'Yellow moong dal', -1, 13, 1, 'serving', ids.recipes.dal, 'Lunch component.'],
    [3, ids.users.patientMaya, 'Unmatched street snack', 0, 6, 1, 'portion', null, 'Unknown-food handling example.'],
    [4, ids.users.patientArjun, 'Home-style chicken curry', -1, 19, 1.5, 'serving', ids.recipes.chickenCurry, 'Synthetic dinner entry.'],
    [5, ids.users.patientNoor, 'Moong dal khichdi', 0, 13, 1, 'serving', ids.recipes.khichdi, 'Synthetic lunch entry.'],
  ].map(([index, patientId, foodName, offset, hour, quantity, unit, recipeId, notes]) => ({
    _id: sid(10, index), patientId, foodName, eatenAt: atDay(timestamp, offset, hour), quantity, unit,
    ...(recipeId ? { recipeId, nutrition: nutritionForRecipe(recipeId, quantity), nutritionAvailable: true } : { nutrition: null, nutritionAvailable: false }),
    notes, ...nowFields(timestamp),
  }));

  const users = syntheticUsers.map(user => ({
    _id: user.id, email: user.email, passwordHash, role: user.role, active: user.active,
    sessionVersion: Math.floor(timestamp.getTime() / 1000), mfaEnabled: false, mfaRecoveryCodeHashes: [], mfaLastCounter: -1,
    ...nowFields(timestamp),
  }));
  const profiles = [
    { _id: sid(9, 1), patientId: ids.users.patientMaya, displayName: 'Maya Synthetic', timezone: 'Asia/Kolkata', allergens: ['peanut'], exclusions: [], targets: { calories: 1900, protein: 70, carbohydrate: 240, fat: 60, fibre: 30, confirmed: true, version: 'ayu-targets-v1', confirmedBy: ids.users.dietitianAsha, confirmedAt: timestamp } },
    { _id: sid(9, 2), patientId: ids.users.patientArjun, displayName: 'Arjun Synthetic', timezone: 'Europe/London', allergens: [], exclusions: ['palak paneer'], targets: { calories: 2300, protein: 95, carbohydrate: 290, fat: 75, fibre: 32, confirmed: true, version: 'ayu-targets-v1', confirmedBy: ids.users.dietitianAsha, confirmedAt: timestamp } },
    { _id: sid(9, 3), patientId: ids.users.patientNoor, displayName: 'Noor Synthetic', timezone: 'Asia/Dubai', allergens: ['milk'], exclusions: [], targets: { calories: 1800, protein: 68, carbohydrate: 220, fat: 58, fibre: 28, confirmed: true, version: 'ayu-targets-v1', confirmedBy: ids.users.dietitianRohan, confirmedAt: timestamp } },
    { _id: sid(9, 4), patientId: ids.users.patientUnassigned, displayName: 'Unassigned Synthetic', timezone: 'UTC', allergens: [], exclusions: [] },
    { _id: sid(9, 5), patientId: ids.users.patientPending, displayName: 'Pending Synthetic', timezone: 'UTC', allergens: [], exclusions: [] },
  ].map(item => ({ ...item, ...nowFields(timestamp) }));
  const assignments = [
    { _id: sid(8, 1), patientId: ids.users.patientMaya, dietitianId: ids.users.dietitianAsha, assignedBy: ids.users.admin },
    { _id: sid(8, 2), patientId: ids.users.patientArjun, dietitianId: ids.users.dietitianAsha, assignedBy: ids.users.admin },
    { _id: sid(8, 3), patientId: ids.users.patientNoor, dietitianId: ids.users.dietitianRohan, assignedBy: ids.users.admin },
  ].map(item => ({ ...item, ...nowFields(timestamp) }));
  const dietPlanTemplates = [
    { _id: sid(6, 1), name: 'Synthetic vegetarian week', createdBy: ids.users.dietitianAsha, items: [
      { title: 'Idli sambar breakfast', weekday: 0, time: '08:00', notes: 'Synthetic template item', recipeId: ids.recipes.sambar },
      { title: 'Rajma rice lunch', weekday: 0, time: '13:00', notes: 'Synthetic template item', recipeId: ids.recipes.rajma },
      { title: 'Khichdi dinner', weekday: 0, time: '19:00', notes: 'Synthetic template item', recipeId: ids.recipes.khichdi },
    ] },
    { _id: sid(6, 2), name: 'Synthetic mixed week', createdBy: ids.users.dietitianRohan, items: [
      { title: 'Vegetable upma', weekday: 1, time: '08:30', notes: 'Synthetic template item', recipeId: ids.recipes.upma },
      { title: 'Chicken curry meal', weekday: 1, time: '19:00', notes: 'Synthetic template item', recipeId: ids.recipes.chickenCurry },
    ] },
  ].map(item => ({ ...item, ...nowFields(timestamp) }));
  const appointments = [
    [1, ids.users.patientMaya, ids.users.dietitianAsha, 2, 10, 'Synthetic nutrition review', 45],
    [2, ids.users.patientArjun, ids.users.dietitianAsha, 4, 15, 'Synthetic meal-plan follow-up', 30],
    [3, ids.users.patientNoor, ids.users.dietitianRohan, 1, 11, 'Synthetic initial consultation', 60],
    [4, ids.users.patientMaya, ids.users.dietitianAsha, -7, 9, 'Synthetic completed consultation', 45],
  ].map(([index, patientId, dietitianId, offset, hour, title, durationMinutes]) => ({
    _id: sid(11, index), patientId, dietitianId, startsAt: atDay(timestamp, offset, hour), title, durationMinutes,
    createdBy: ids.users.admin, ...nowFields(timestamp),
  }));
  const messages = [
    [1, ids.users.patientMaya, ids.users.patientMaya, 'patient', 'Synthetic message: I logged today’s lunch.'],
    [2, ids.users.patientMaya, ids.users.dietitianAsha, 'dietitian', 'Synthetic reply: thank you, I will review it.'],
    [3, ids.users.patientArjun, ids.users.dietitianAsha, 'dietitian', 'Synthetic reminder for the upcoming appointment.'],
    [4, ids.users.patientNoor, ids.users.patientNoor, 'patient', 'Synthetic message about meal-plan preferences.'],
  ].map(([index, patientId, senderId, senderRole, body]) => ({ _id: sid(12, index), patientId, senderId, senderRole, body, createdAt: atDay(timestamp, -index, 14) }));
  const notes = [
    { _id: sid(13, 1), patientId: ids.users.patientMaya, title: 'Synthetic review note', body: 'Fictional clinical note for access-control and display testing only.', authorId: ids.users.dietitianAsha },
    { _id: sid(13, 2), patientId: ids.users.patientArjun, title: 'Synthetic follow-up note', body: 'No real clinical information. Test data only.', authorId: ids.users.dietitianAsha },
    { _id: sid(13, 3), patientId: ids.users.patientNoor, title: 'Synthetic consultation note', body: 'Fictional test note visible to authorised staff only.', authorId: ids.users.dietitianRohan },
  ].map((item, index) => ({ ...item, createdAt: atDay(timestamp, -index - 1, 12), updatedAt: atDay(timestamp, -index - 1, 12) }));
  const progress = [];
  for (let week = 0; week < 6; week++) {
    progress.push({ _id: sid(14, week + 1), patientId: ids.users.patientMaya, measuredAt: atDay(timestamp, -week * 7, 7), metric: 'weight', value: 68.5 + week * 0.25, unit: 'kg', createdAt: timestamp });
    progress.push({ _id: sid(14, week + 20), patientId: ids.users.patientArjun, measuredAt: atDay(timestamp, -week * 7, 7), metric: 'weight', value: 82.2 + week * 0.2, unit: 'kg', createdAt: timestamp });
  }
  const layouts = [
    { _id: sid(15, 1), userId: ids.users.admin, widgets: ['patients', 'dietitians', 'appointments', 'plans', 'activity'] },
    { _id: sid(15, 2), userId: ids.users.dietitianAsha, widgets: ['patients', 'appointments', 'plans', 'reviews'] },
    { _id: sid(15, 3), userId: ids.users.dietitianRohan, widgets: ['patients', 'appointments', 'reviews'] },
  ].map(item => ({ ...item, ...nowFields(timestamp) }));
  const audits = [
    ['synthetic.dataset.seeded', ids.users.admin, null, null],
    ['patient.assigned', ids.users.admin, ids.users.patientMaya, ids.users.dietitianAsha],
    ['plan.published', ids.users.dietitianAsha, ids.users.patientMaya, plans[0]._id],
    ['message.created', ids.users.patientMaya, ids.users.patientMaya, messages[0]._id],
    ['clinical-note.viewed', ids.users.dietitianAsha, ids.users.patientMaya, notes[0]._id],
  ].map((item, index) => ({ _id: sid(16, index + 1), action: item[0], actorId: item[1], ...(item[2] ? { patientId: item[2] } : {}), ...(item[3] ? { resourceId: item[3] } : {}), metadata: { dataset: SYNTHETIC_DATASET_VERSION }, createdAt: atDay(timestamp, -index, 12) }));
  const revisions = [{
    _id: sid(17, 1), planId: plans[0]._id, patientId: ids.users.patientMaya, operation: 'published',
    before: { title: plans[0].title, plannedAt: plans[0].plannedAt, status: 'draft' },
    after: { title: plans[0].title, plannedAt: plans[0].plannedAt, status: 'published' },
    actorId: ids.users.dietitianAsha, createdAt: timestamp, updatedAt: timestamp,
  }];
  const jobs = [
    { _id: sid(18, 1), type: 'meal-recognition', status: 'succeeded', patientId: ids.users.patientMaya, entryId: entries[0]._id, provider: 'synthetic-fixture', model: 'none', result: { version: '2.0', items: [{ name: 'vegetable poha', alternatives: ['poha'], uncertainty: 'low', location: 'centre', catalogueMatches: [{ recordType: 'recipe', recordId: String(ids.recipes.poha), name: 'Vegetable poha', matchScore: 1 }] }] }, expiresAt: atDay(timestamp, 30), deleteAt: atDay(timestamp, 30) },
    { _id: sid(18, 2), type: 'meal-recognition', status: 'failed', patientId: ids.users.patientMaya, entryId: entries[2]._id, provider: 'synthetic-fixture', model: 'none', errorCode: 'UNKNOWN_FOOD', expiresAt: atDay(timestamp, 30), deleteAt: atDay(timestamp, 30) },
  ].map(item => ({ ...item, ...nowFields(timestamp) }));
  const tokens = [{
    _id: sid(19, 1), purpose: 'patient-invite', userId: ids.users.patientPending, tokenHash: activationTokenHash,
    expiresAt: atDay(timestamp, 2), createdBy: ids.users.admin, createdAt: timestamp,
  }];

  return {
    Users: users, Tags: tags, Foods: foods, Recipes: recipes,
    PatientProfiles: profiles, PatientAssignments: assignments,
    MealTemplates: mealTemplates, DietPlanTemplates: dietPlanTemplates,
    DietPlans: plans, DietPlanRevisions: revisions, FoodEntries: entries,
    Appointments: appointments, PatientMessages: messages, ClinicalNotes: notes,
    ProgressEntries: progress, DashboardLayouts: layouts, AuditEvents: audits,
    AccountTokens: tokens, AiJobs: jobs,
  };
}

export function syntheticRecordCounts(dataset) {
  return Object.fromEntries(Object.entries(dataset).map(([collection, records]) => [collection, records.length]));
}
