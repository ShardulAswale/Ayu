import { Schema } from 'mongoose';

const objectId = Schema.Types.ObjectId;
const strict = { strict: 'throw' as const, strictQuery: true, autoIndex: false, timestamps: true };
const nutrition = {
  calories: { type: Number, min: 0 }, protein: { type: Number, min: 0 },
  carbohydrate: { type: Number, min: 0 }, fat: { type: Number, min: 0 }, fibre: { type: Number, min: 0 },
};
const portion = new Schema({
  id: { type: String, required: true }, unit: { type: String, enum: ['grams','pieces','bowls','servings'], required: true },
  label: { type: String, required: true }, gramsPerUnit: { type: Number, min: 0 }, servingsPerUnit: { type: Number, min: 0 },
}, { _id: false, strict: 'throw' });
export const PlanComponentSchema = new Schema({
  recordType: { type: String, enum: ['food','recipe'], required: true },
  recordId: { type: objectId, required: true }, amount: { type: Number, min: 0.000001, required: true },
  unit: { type: String, enum: ['grams','pieces','bowls','servings'], required: true }, portionId: String,
}, { _id: false, strict: 'throw' });

function schema(collection: string, definition: Record<string, unknown>, options: Record<string, unknown> = {}) {
  return new Schema(definition, { collection, ...strict, ...options });
}

export const PatientProfileSchema = schema('PatientProfiles', {
  patientId: { type: objectId, required: true }, displayName: String, timezone: String,
  allergens: [String], exclusions: [String], targets: { type: Schema.Types.Mixed },
});
PatientProfileSchema.index({ patientId: 1 }, { unique: true });

export const PatientAssignmentSchema = schema('PatientAssignments', {
  patientId: { type: objectId, required: true }, dietitianId: { type: objectId, required: true }, assignedBy: objectId,
});
PatientAssignmentSchema.index({ patientId: 1, dietitianId: 1 }, { unique: true });

export const RecipeSchema = schema('Recipes', {
  name: { type: String, required: true }, ingredients: Schema.Types.Mixed, instructions: String,
  aliases: [String], tags: [String], allergens: [String], allergenDataComplete: { type: Boolean, default: false },
  nutritionPerServing: nutrition, portions: [portion], isPublished: { type: Boolean, default: false }, source: String,
  calories: Number, protein: Number, carbs: Number, fat: Number, fiber: Number,
});
RecipeSchema.index({ name: 1 });

export const FoodEntrySchema = schema('FoodEntries', {
  patientId: { type: objectId, required: true }, foodName: { type: String, required: true }, eatenAt: { type: Date, required: true },
  quantity: { type: Number, min: 0.000001, required: true }, unit: { type: String, required: true }, recipeId: objectId,
  notes: String, nutrition: Schema.Types.Mixed, nutritionAvailable: Boolean,
  imageId: objectId, imageStorage: { provider: String, key: String, size: Number, sha256: String },
  imageUpdatedAt: Date, imageOrigin: String,
});
FoodEntrySchema.index({ patientId: 1, eatenAt: -1 });

export const MealTemplateSchema = schema('MealTemplates', {
  name: { type: String, required: true, trim: true }, description: String,
  components: { type: [PlanComponentSchema], validate: [(items: unknown[]) => items.length > 0 && items.length <= 30, 'Invalid component count'] },
  createdBy: { type: objectId, required: true }, isApproved: { type: Boolean, default: false }, approvedBy: objectId, approvedAt: Date,
}, { optimisticConcurrency: true });
MealTemplateSchema.index({ createdBy: 1, createdAt: -1 });
MealTemplateSchema.index({ isApproved: 1, name: 1 });

export const DietPlanSchema = schema('DietPlans', {
  patientId: { type: objectId, required: true }, title: { type: String, required: true }, plannedAt: { type: Date, required: true },
  status: { type: String, enum: ['draft','published'], required: true }, notes: String, recipeId: objectId,
  components: [PlanComponentSchema], nutritionSnapshot: Schema.Types.Mixed, calculationVersion: String,
  source: String, createdBy: objectId, publishedBy: objectId, publishedAt: Date,
}, { optimisticConcurrency: true });
DietPlanSchema.index({ patientId: 1, plannedAt: 1, status: 1 });

export const DietPlanRevisionSchema = schema('DietPlanRevisions', {
  planId: { type: objectId, required: true }, patientId: { type: objectId, required: true }, operation: String,
  before: Schema.Types.Mixed, after: Schema.Types.Mixed, actorId: objectId,
});
DietPlanRevisionSchema.index({ planId: 1, createdAt: -1 });

export const AppointmentSchema = schema('Appointments', {
  patientId: { type: objectId, required: true }, dietitianId: { type: objectId, required: true },
  startsAt: { type: Date, required: true }, title: String, durationMinutes: Number, createdBy: objectId,
});
AppointmentSchema.index({ patientId: 1, startsAt: 1 });

export const PatientMessageSchema = schema('PatientMessages', {
  patientId: { type: objectId, required: true }, senderId: { type: objectId, required: true }, senderRole: String, body: String,
});
PatientMessageSchema.index({ patientId: 1, createdAt: -1 });

export const ClinicalNoteSchema = schema('ClinicalNotes', {
  patientId: { type: objectId, required: true }, title: String, body: String, authorId: objectId, deletedAt: Date,
});
ClinicalNoteSchema.index({ patientId: 1, createdAt: -1 });

export const ProgressEntrySchema = schema('ProgressEntries', {
  patientId: { type: objectId, required: true }, measuredAt: Date, metric: String, value: Number, unit: String,
});
ProgressEntrySchema.index({ patientId: 1, measuredAt: -1 });

export const DashboardLayoutSchema = schema('DashboardLayouts', {
  userId: { type: objectId, required: true }, widgets: [String],
});
DashboardLayoutSchema.index({ userId: 1 }, { unique: true });

export const AuditEventSchema = schema('AuditEvents', {
  action: { type: String, required: true }, actorId: objectId, patientId: objectId, resourceId: objectId,
  metadata: Schema.Types.Mixed,
});
AuditEventSchema.index({ patientId: 1, createdAt: -1 });

export const AccountTokenSchema = schema('AccountTokens', {
  purpose: { type: String, required: true }, userId: { type: objectId, required: true }, tokenHash: { type: String, required: true },
  expiresAt: { type: Date, required: true }, usedAt: Date, createdBy: objectId,
});
AccountTokenSchema.index({ tokenHash: 1 }, { unique: true });
AccountTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiJobSchema = schema('AiJobs', {
  type: { type: String, enum: ['meal-recognition','plan-generation'], required: true },
  status: { type: String, enum: ['queued','claimed','succeeded','failed','expired'], required: true },
  patientId: objectId, entryId: objectId, provider: String, model: String, inputImage: Schema.Types.Mixed,
  result: Schema.Types.Mixed, errorCode: String, claimedBy: String, leaseExpiresAt: Date, expiresAt: Date, deleteAt: Date,
});
AiJobSchema.index({ status: 1, createdAt: 1 });
AiJobSchema.index({ expiresAt: 1 });
AiJobSchema.index({ deleteAt: 1 }, { expireAfterSeconds: 0 });

export const MODEL_DEFINITIONS = [
  ['PatientProfile', PatientProfileSchema], ['PatientAssignment', PatientAssignmentSchema], ['Recipe', RecipeSchema],
  ['FoodEntry', FoodEntrySchema], ['MealTemplate', MealTemplateSchema], ['DietPlan', DietPlanSchema],
  ['DietPlanRevision', DietPlanRevisionSchema], ['Appointment', AppointmentSchema], ['PatientMessage', PatientMessageSchema],
  ['ClinicalNote', ClinicalNoteSchema], ['ProgressEntry', ProgressEntrySchema], ['DashboardLayout', DashboardLayoutSchema],
  ['AuditEvent', AuditEventSchema], ['AccountToken', AccountTokenSchema], ['AiJob', AiJobSchema],
] as const;
