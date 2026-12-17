import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { scaleNutrients, sumNutrition, type Nutrients, type PlanComponent } from '@ayu/domain';
import { Connection, Model, Types } from 'mongoose';
import { nutritionValues } from '../workspace/catalogue.mapper';
import { ApplyMealTemplateDto, CreateMealTemplateDto } from './meal-template.dto';

type Doc = Record<string, any>;

@Injectable()
export class MealTemplateService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel('MealTemplate') private readonly templates: Model<any>,
    @InjectModel('DietPlan') private readonly plans: Model<any>,
  ) {}

  private id(value: string) {
    if (!Types.ObjectId.isValid(value)) throw new BadRequestException('Invalid ID');
    return new Types.ObjectId(value);
  }

  private async assertStaffAccess(actorId: string, role: string, patientId: string) {
    const patient = this.id(patientId);
    const active = await this.connection.db!.collection('Users').findOne({
      _id: patient, role: 'patient', active: true, deletedAt: { $exists: false },
    }, { projection: { _id: 1 } });
    if (!active) throw new NotFoundException('Patient not found');
    if (role === 'admin') return patient;
    if (role !== 'dietitian') throw new ForbiddenException();
    const assigned = await this.connection.db!.collection('PatientAssignments').findOne({
      patientId: patient, dietitianId: this.id(actorId),
    });
    if (!assigned) throw new ForbiddenException('Patient not assigned');
    return patient;
  }

  async list(actorId: string) {
    return this.templates.find({ $or: [{ createdBy: this.id(actorId) }, { isApproved: true }] })
      .sort({ name: 1 }).limit(200).lean();
  }

  async create(actorId: string, dto: CreateMealTemplateDto) {
    if (!dto.name.trim()) throw new BadRequestException('Template name is required');
    await this.calculate(dto.components);
    const template = await this.templates.create({
      name: dto.name.trim(), description: dto.description?.trim() || '',
      components: dto.components.map(component => ({ ...component, recordId: this.id(component.recordId) })),
      createdBy: this.id(actorId), isApproved: false,
    });
    return { id: String(template._id), version: template.__v };
  }

  async approve(templateId: string, actorId: string, expectedVersion: number) {
    const template = await this.templates.findOne({ _id: this.id(templateId), __v: expectedVersion });
    if (!template) throw new ConflictException('Template changed or does not exist');
    template.isApproved = true;
    template.approvedBy = this.id(actorId);
    template.approvedAt = new Date();
    try { await template.save(); }
    catch (error) {
      if ((error as Error).name === 'VersionError') throw new ConflictException('Template was edited by another user');
      throw error;
    }
    return { id: String(template._id), version: template.__v, approved: true };
  }

  async apply(actor: { id: string; role: string }, dto: ApplyMealTemplateDto) {
    const patientId = await this.assertStaffAccess(actor.id, actor.role, dto.patientId);
    const template = await this.templates.findById(this.id(dto.templateId)).lean() as Doc | null;
    if (!template) throw new NotFoundException('Meal template not found');
    if (!template.isApproved && String(template.createdBy) !== actor.id) throw new ForbiddenException('Template is not approved');
    const calculation = await this.calculate(template.components);
    const plan = await this.plans.create({
      patientId, title: dto.title.trim(), plannedAt: new Date(dto.plannedAt), status: 'draft',
      notes: dto.notes?.trim() || '', components: template.components.map((item: Doc) => ({
        recordType: item.recordType, recordId: item.recordId, amount: item.amount, unit: item.unit,
        ...(item.portionId ? { portionId: item.portionId } : {}),
      })),
      calculationVersion: 'ayu-nutrition-v1', source: `meal-template:${template._id}`, createdBy: this.id(actor.id),
    });
    return { id: String(plan._id), version: plan.__v, status: 'draft', nutrition: calculation };
  }

  async publish(planId: string, actor: { id: string; role: string }, expectedVersion: number) {
    const plan = await this.plans.findOne({ _id: this.id(planId), __v: expectedVersion, status: 'draft' });
    if (!plan) throw new ConflictException('Draft plan changed or does not exist');
    await this.assertStaffAccess(actor.id, actor.role, String(plan.patientId));
    const nutrition = await this.calculate(plan.components);
    plan.nutritionSnapshot = {
      ...nutrition, calculationVersion: 'ayu-nutrition-v1', approvedBy: this.id(actor.id), approvedAt: new Date(),
    };
    plan.status = 'published';
    plan.publishedBy = this.id(actor.id);
    plan.publishedAt = new Date();
    try { await plan.save(); }
    catch (error) {
      if ((error as Error).name === 'VersionError') throw new ConflictException('Plan was edited by another user');
      throw error;
    }
    return { id: String(plan._id), version: plan.__v, status: 'published', nutritionSnapshot: plan.nutritionSnapshot };
  }

  async calculate(components: PlanComponent[]) {
    const foods = components.filter(item => item.recordType === 'food').map(item => this.id(String(item.recordId)));
    const recipes = components.filter(item => item.recordType === 'recipe').map(item => this.id(String(item.recordId)));
    const [foodDocs, recipeDocs] = await Promise.all([
      foods.length ? this.connection.db!.collection('Foods').find({ _id: { $in: foods } }).toArray() : [],
      recipes.length ? this.connection.db!.collection('Recipes').find({ _id: { $in: recipes } }).toArray() : [],
    ]);
    const records = new Map<string, Doc>([...foodDocs, ...recipeDocs].map(record => [String(record._id), record]));
    const items = components.map(component => {
      const record = records.get(String(component.recordId));
      if (!record) throw new BadRequestException(`Catalogue record does not exist: ${component.recordId}`);
      const source = component.recordType === 'food'
        ? nutritionValues(record.nutritionPer100g || record.nutrition || record)
        : nutritionValues(record.nutritionPerServing || record.nutrition || record);
      const nutrients: Nutrients = {
        ...(source.calories !== null ? { calories: source.calories } : {}),
        ...(source.protein !== null ? { protein: source.protein } : {}),
        ...(source.carbs !== null ? { carbohydrate: source.carbs } : {}),
        ...(source.fat !== null ? { fat: source.fat } : {}),
        ...(source.fiber !== null ? { fibre: source.fiber } : {}),
      };
      const multiplier = this.multiplier(component, record);
      const scaled = scaleNutrients(nutrients, multiplier);
      return {
        recordType: component.recordType, recordId: String(component.recordId), name: String(record.name || record.title || ''),
        amount: component.amount, unit: component.unit, portionId: component.portionId || null,
        catalogueUpdatedAt: record.updatedAt || null, nutrients: scaled.nutrients, complete: scaled.complete,
      };
    });
    const total = sumNutrition(items.map(item => ({ nutrients: item.nutrients, complete: item.complete })));
    return { items, totals: total.nutrients, complete: total.complete, missing: total.missing };
  }

  private multiplier(component: PlanComponent, record: Doc): number {
    if (!Number.isFinite(component.amount) || component.amount <= 0) throw new BadRequestException('Invalid portion amount');
    if (component.recordType === 'food' && component.unit === 'grams') return component.amount / 100;
    if (component.recordType === 'recipe' && component.unit === 'servings') return component.amount;
    const portion = (Array.isArray(record.portions) ? record.portions : []).find((item: Doc) =>
      String(item.id || item._id) === component.portionId && String(item.unit || '').toLowerCase() === component.unit);
    if (!portion) throw new BadRequestException('Selected portion has no trusted catalogue conversion');
    const basisAmount = Number(portion.amount || 1);
    if (!Number.isFinite(basisAmount) || basisAmount <= 0) throw new BadRequestException('Invalid catalogue portion');
    if (component.recordType === 'food') {
      const grams = Number(portion.grams ?? portion.gramWeight);
      if (!Number.isFinite(grams) || grams <= 0) throw new BadRequestException('Food portion has no gram conversion');
      return component.amount / basisAmount * grams / 100;
    }
    const servings = Number(portion.servingsPerUnit);
    if (!Number.isFinite(servings) || servings <= 0) throw new BadRequestException('Recipe portion has no serving conversion');
    return component.amount / basisAmount * servings;
  }
}
