import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { GeneratePlanDto, NutritionTargetsDto, TargetSuggestionDto } from './plan-generator.dto';
import { MealTemplateService } from './meal-template.service';

type Actor = { id: string; role: string };
type Candidate = { template: Record<string, any>; nutrition: Record<string, any>; score?: number };
const normalize = (value: unknown) => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

@Injectable()
export class PlanGeneratorService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel('PatientProfile') private readonly profiles: Model<any>,
    @InjectModel('MealTemplate') private readonly templates: Model<any>,
    @InjectModel('DietPlan') private readonly plans: Model<any>,
    @InjectModel('AiJob') private readonly jobs: Model<any>,
    private readonly mealTemplates: MealTemplateService,
  ) {}

  private oid(value: string) {
    if (!Types.ObjectId.isValid(value)) throw new BadRequestException('Invalid ID');
    return new Types.ObjectId(value);
  }

  private async authorise(actor: Actor, patientId: string) {
    const patient = this.oid(patientId);
    const active = await this.connection.db!.collection('Users').findOne({
      _id: patient, role: 'patient', active: true, deletedAt: { $exists: false },
    });
    if (!active) throw new NotFoundException('Patient not found');
    if (actor.role === 'admin') return patient;
    if (actor.role !== 'dietitian' || !await this.connection.db!.collection('PatientAssignments').findOne({
      patientId: patient, dietitianId: this.oid(actor.id),
    })) throw new ForbiddenException('Patient not assigned');
    return patient;
  }

  suggest(dto: TargetSuggestionDto) {
    if (dto.clinicalExclusion) throw new BadRequestException('Automatic target suggestions are disabled for clinical exclusions');
    const bmr = 10 * dto.weightKg + 6.25 * dto.heightCm - 5 * dto.age + (dto.sex === 'male' ? 5 : -161);
    return {
      version: 'ayu-target-suggestion-v1', adultOnly: true, requiresDietitianConfirmation: true,
      calories: bmr * dto.activityFactor, protein: 0.75 * dto.weightKg, fibre: 30,
      carbohydrate: null, fat: null,
    };
  }

  async confirmTargets(actor: Actor, patientId: string, targets: NutritionTargetsDto) {
    const patient = await this.authorise(actor, patientId);
    await this.profiles.updateOne({ patientId: patient }, { $set: {
      targets: { ...targets, confirmed: true, version: 'ayu-targets-v1', confirmedBy: this.oid(actor.id), confirmedAt: new Date() },
    }, $setOnInsert: { patientId: patient } }, { upsert: true, runValidators: true });
    return { ok: true, version: 'ayu-targets-v1' };
  }

  async generate(actor: Actor, dto: GeneratePlanDto) {
    const patientId = await this.authorise(actor, dto.patientId);
    const profile = await this.profiles.findOne({ patientId }).lean() as Record<string, any> | null;
    if (!profile?.targets?.confirmed) throw new BadRequestException('Dietitian-confirmed nutrition targets are required');
    const start = new Date(dto.startDate);
    if (Number.isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== dto.startDate.slice(0, 10)) {
      throw new BadRequestException('Invalid start date');
    }
    const templates = await this.templates.find({ isApproved: true }).sort({ name: 1, _id: 1 }).limit(200).lean() as Record<string, any>[];
    const eligible: Candidate[] = [];
    for (const template of templates) {
      if (await this.isEligible(template, profile)) {
        const nutrition = await this.mealTemplates.calculate(template.components);
        if (Object.values(nutrition.complete).every(Boolean)) eligible.push({ template, nutrition });
      }
    }
    if (!eligible.length) throw new BadRequestException('No approved, complete and allergen-safe MealTemplates are available');

    const selectedDrafts: Array<{ templateId: string; plannedAt: Date; score: number; document: Record<string, any> }> = [];
    const recentlyUsed: string[] = [];
    const mealHours = [8, 13, 19];
    const generationId = randomUUID();
    for (let day = 0; day < dto.days; day++) {
      const accumulated = { calories: 0, protein: 0, carbohydrate: 0, fat: 0, fibre: 0 };
      const usedToday = new Set<string>();
      for (let meal = 0; meal < dto.mealsPerDay; meal++) {
        const remainingMeals = dto.mealsPerDay - meal;
        const ranked = eligible.map(candidate => ({ ...candidate, score: this.score(
          candidate.nutrition.totals, profile.targets, accumulated, remainingMeals,
          usedToday.has(String(candidate.template._id)) || recentlyUsed.slice(-dto.mealsPerDay * 2).includes(String(candidate.template._id)),
        ) })).sort((a, b) => a.score! - b.score! || String(a.template._id).localeCompare(String(b.template._id)));
        const selected = ranked[0];
        const plannedAt = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + day, mealHours[meal]));
        const document = {
          patientId, title: selected.template.name, plannedAt, status: 'draft', notes: '',
          components: selected.template.components.map((item: Record<string, any>) => ({
            recordType: item.recordType, recordId: item.recordId, amount: item.amount, unit: item.unit,
            ...(item.portionId ? { portionId: item.portionId } : {}),
          })),
          calculationVersion: 'ayu-nutrition-v1', source: `deterministic-generator:${generationId}:${selected.template._id}`,
          createdBy: this.oid(actor.id),
        };
        for (const key of Object.keys(accumulated) as (keyof typeof accumulated)[]) {
          accumulated[key] += selected.nutrition.totals[key] || 0;
        }
        usedToday.add(String(selected.template._id));
        recentlyUsed.push(String(selected.template._id));
        selectedDrafts.push({ templateId: String(selected.template._id), plannedAt, score: selected.score!, document });
      }
    }
    let plans: any[] = [];
    try {
      plans = await this.plans.insertMany(selectedDrafts.map(item => item.document), { ordered: true });
    } catch (error) {
      await this.plans.deleteMany({ source: { $regex: `^deterministic-generator:${generationId}:` } });
      throw error;
    }
    const created = selectedDrafts.map((item, index) => ({
      id: String(plans[index]._id), templateId: item.templateId, plannedAt: item.plannedAt, score: item.score,
    }));
    await this.jobs.create({
      type: 'plan-generation', status: 'succeeded', patientId, provider: 'deterministic-v1',
      result: { planIds: created.map(item => item.id), targetVersion: profile.targets.version },
      deleteAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });
    return { status: 'draft', generator: 'deterministic-v1', created };
  }

  private score(meal: Record<string, number>, target: Record<string, number>, accumulated: Record<string, number>, remainingMeals: number, repeated: boolean) {
    const keys = ['calories','protein','carbohydrate','fat','fibre'];
    let score = repeated ? 0.25 : 0;
    for (const key of keys) {
      const desired = Math.max(1, (target[key] - (accumulated[key] || 0)) / remainingMeals);
      score += Math.abs((meal[key] || 0) - desired) / desired;
    }
    return score;
  }

  private async isEligible(template: Record<string, any>, profile: Record<string, any>) {
    const allergens = new Set((profile.allergens || []).map(normalize).filter(Boolean));
    const exclusions = new Set((profile.exclusions || []).map(normalize).filter(Boolean));
    const grouped = { food: [] as Types.ObjectId[], recipe: [] as Types.ObjectId[] };
    for (const component of template.components) grouped[component.recordType as 'food'|'recipe'].push(component.recordId);
    const [foods, recipes] = await Promise.all([
      grouped.food.length ? this.connection.db!.collection('Foods').find({ _id: { $in: grouped.food } }).toArray() : [],
      grouped.recipe.length ? this.connection.db!.collection('Recipes').find({ _id: { $in: grouped.recipe } }).toArray() : [],
    ]);
    const expectedIds = new Set<string>(template.components.map((component: Record<string, any>) =>
      `${component.recordType}:${String(component.recordId)}`));
    const foundIds = new Set<string>([
      ...foods.map(record => `food:${String(record._id)}`),
      ...recipes.map(record => `recipe:${String(record._id)}`),
    ]);
    if (foundIds.size !== expectedIds.size || [...expectedIds].some(id => !foundIds.has(id))) return false;
    for (const record of [...foods, ...recipes]) {
      if (exclusions.has(normalize(record.name || record.title))) return false;
      if (allergens.size) {
        if (record.allergenDataComplete !== true) return false;
        const recordAllergens = new Set((record.allergens || []).map(normalize));
        if ([...allergens].some(value => recordAllergens.has(value))) return false;
      }
    }
    return true;
  }
}
