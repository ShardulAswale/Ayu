import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'node:crypto';
import { Connection, Model, Types } from 'mongoose';
import { MealImageService } from '../workspace/meal-image.service';
import { User } from '../auth/user.schema';
import { WorkerResultDto } from './ai-job.dto';

const LEASE_MS = 2 * 60 * 1000;
const JOB_TTL_MS = 30 * 60 * 1000;
const normalized = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class AiJobService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel('AiJob') private readonly jobs: Model<any>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly images: MealImageService,
  ) {}

  private id(value: string) {
    if (!Types.ObjectId.isValid(value)) throw new BadRequestException('Invalid ID');
    return new Types.ObjectId(value);
  }

  private async entryForUser(entryId: string, userId: string) {
    const entry = await this.connection.db!.collection('FoodEntries').findOne({ _id: this.id(entryId) });
    if (!entry) throw new NotFoundException('Entry not found');
    const caller = await this.users.findById(userId).select('role').lean();
    if (!caller) throw new ForbiddenException();
    const patientId = String(entry.patientId);
    if (caller.role === 'patient' && String(caller._id) !== patientId) throw new ForbiddenException();
    if (caller.role === 'dietitian' && !await this.connection.db!.collection('PatientAssignments').findOne({
      patientId: entry.patientId, dietitianId: caller._id,
    })) throw new ForbiddenException('Patient not assigned');
    return { entry, caller, patientId };
  }

  async createRecognition(entryId: string, userId: string) {
    const { entry, caller, patientId } = await this.entryForUser(entryId, userId);
    if (caller.role !== 'patient') throw new ForbiddenException('Only patients can request meal recognition');
    const inputImage = this.images.referenceForEntry(entry);
    if (!inputImage) throw new BadRequestException('Upload an image before recognition');
    const job = await this.jobs.create({
      type: 'meal-recognition', status: 'queued', patientId: this.id(patientId), entryId: entry._id,
      provider: 'local-vlm', inputImage, expiresAt: new Date(Date.now() + JOB_TTL_MS),
      deleteAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });
    return { jobId: String(job._id), status: job.status };
  }

  async publicStatus(jobId: string, userId: string) {
    let job = await this.jobs.findById(this.id(jobId)).lean() as Record<string, any> | null;
    if (!job) throw new NotFoundException('Job not found');
    await this.entryForUser(String(job.entryId), userId);
    if (['queued', 'claimed'].includes(job.status) && job.expiresAt && new Date(job.expiresAt) <= new Date()) {
      const expired = await this.jobs.findOneAndUpdate(
        { _id: job._id, status: { $in: ['queued', 'claimed'] } },
        { $set: { status: 'expired', errorCode: 'manual-entry-required' }, $unset: { inputImage: 1, leaseExpiresAt: 1 } },
        { new: true },
      ).lean() as Record<string, any> | null;
      if (expired) job = expired;
    }
    return {
      jobId: String(job._id), status: job.status,
      ...(job.status === 'succeeded' ? { result: job.result } : {}),
      ...(job.status === 'failed' || job.status === 'expired' ? { errorCode: job.errorCode || 'manual-entry-required' } : {}),
    };
  }

  async claim(workerId: string) {
    const now = new Date();
    const job = await this.jobs.findOneAndUpdate({
      type: 'meal-recognition', expiresAt: { $gt: now },
      $or: [{ status: 'queued' }, { status: 'claimed', leaseExpiresAt: { $lt: now } }],
    }, { $set: { status: 'claimed', claimedBy: workerId, leaseExpiresAt: new Date(now.getTime() + LEASE_MS) } },
    { new: true, sort: { createdAt: 1 } }).lean() as Record<string, any> | null;
    if (!job) return { job: null };
    return { job: { id: String(job._id), type: job.type, inputUrl: `/internal/ai-jobs/${job._id}/input` } };
  }

  async input(jobId: string, workerId: string) {
    const job = await this.jobs.findOne({
      _id: this.id(jobId), status: 'claimed', claimedBy: workerId, leaseExpiresAt: { $gt: new Date() },
    }).lean() as Record<string, any> | null;
    if (!job) throw new NotFoundException('Claimed job not found');
    return this.images.read(job.inputImage);
  }

  async complete(jobId: string, workerId: string, dto: WorkerResultDto) {
    const job = await this.jobs.findOne({
      _id: this.id(jobId), status: 'claimed', claimedBy: workerId, leaseExpiresAt: { $gt: new Date() },
    });
    if (!job) throw new NotFoundException('Claimed job not found');
    const items = [];
    for (const observation of dto.observations) {
      items.push({
        observationId: randomUUID(), name: observation.name.trim(),
        alternatives: observation.alternatives.map(value => value.trim()).filter(Boolean),
        uncertainty: observation.uncertainty, modelScore: observation.modelScore ?? null,
        location: observation.location ?? null, visibleCountHint: observation.visibleCountHint ?? null,
        catalogueMatches: await this.matches([observation.name, ...observation.alternatives]),
      });
    }
    job.status = 'succeeded';
    job.model = dto.model;
    job.result = { version: '2.0', provider: { id: 'local-vlm', model: dto.model }, items, warnings: [] };
    job.inputImage = undefined;
    await job.save();
    return { ok: true };
  }

  private async matches(names: string[]) {
    const queries = [...new Set(names.map(normalized).filter(Boolean))].slice(0, 4);
    if (!queries.length) return [];
    const exact = queries.map(value => new RegExp(`^${escaped(value)}$`, 'i'));
    const projection = { name: 1, title: 1, aliases: 1, synonyms: 1, nutritionPer100g: 1, nutritionPerServing: 1 };
    const [foods, recipes] = await Promise.all([
      this.connection.db!.collection('Foods').find({ $or: [{ name: { $in: exact } }, { aliases: { $in: exact } }, { synonyms: { $in: exact } }] }, { projection }).limit(5).toArray(),
      this.connection.db!.collection('Recipes').find({ $or: [{ name: { $in: exact } }, { title: { $in: exact } }, { aliases: { $in: exact } }, { synonyms: { $in: exact } }] }, { projection }).limit(5).toArray(),
    ]);
    return [...recipes.map(record => ({ record, recordType: 'recipe' })), ...foods.map(record => ({ record, recordType: 'food' }))]
      .map(({ record, recordType }) => ({
        source: 'mongodb', recordType, recordId: String(record._id), name: String(record.name || record.title),
        matchScore: queries.includes(normalized(String(record.name || record.title))) ? 1 : 0.94,
        matchReason: 'name-or-alias-exact',
      })).sort((a, b) => b.matchScore - a.matchScore).slice(0, 5);
  }
}
