import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection } from '@nestjs/mongoose';
import { createHash, randomUUID } from 'node:crypto';
import mongoose, { Connection, Types } from 'mongoose';
import { InstancePrincipalsAuthenticationDetailsProviderBuilder } from 'oci-common';
import { models, ObjectStorageClient } from 'oci-objectstorage';
const MAX_STORED_IMAGE_BYTES = 2 * 1024 * 1024;

const { GridFSBucket, ObjectId } = mongoose.mongo;

export type MealImageReference = {
  provider: 'gridfs' | 'oci' | 'memory';
  key: string;
  size: number;
  sha256: string;
};

export interface MealImageStore {
  save(image: Buffer, patientId: Types.ObjectId, entryId: Types.ObjectId): Promise<MealImageReference>;
  read(reference: MealImageReference): Promise<Buffer>;
  remove(reference: MealImageReference): Promise<void>;
}

export const MEAL_IMAGE_STORE = Symbol('MEAL_IMAGE_STORE');
export const GRIDFS_MEAL_IMAGE_STORE = Symbol('GRIDFS_MEAL_IMAGE_STORE');

function reference(provider: MealImageReference['provider'], key: string, image: Buffer): MealImageReference {
  return { provider, key, size: image.length, sha256: createHash('sha256').update(image).digest('hex') };
}

@Injectable()
export class GridFsMealImageStore implements MealImageStore {
  constructor(@InjectConnection() private readonly connection: Connection) {}
  private get bucket() { return new GridFSBucket(this.connection.db!, { bucketName: 'PrivateMealImages' }); }

  async save(image: Buffer, patientId: Types.ObjectId, entryId: Types.ObjectId): Promise<MealImageReference> {
    const stream = this.bucket.openUploadStream('meal.webp', {
      metadata: { contentType: 'image/webp', patientId, entryId, createdAt: new Date() },
    });
    await new Promise<void>((resolve, reject) => {
      stream.once('finish', resolve);
      stream.once('error', reject);
      stream.end(image);
    });
    return reference('gridfs', String(stream.id), image);
  }

  async read(item: MealImageReference): Promise<Buffer> {
    if (!Types.ObjectId.isValid(item.key)) throw new Error('Invalid GridFS image key');
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of this.bucket.openDownloadStream(new ObjectId(item.key))) {
      const bytes = Buffer.from(chunk);
      total += bytes.length;
      if (total > MAX_STORED_IMAGE_BYTES) throw new Error('Stored image exceeds limit');
      chunks.push(bytes);
    }
    return Buffer.concat(chunks);
  }

  async remove(item: MealImageReference): Promise<void> {
    if (!Types.ObjectId.isValid(item.key)) return;
    try { await this.bucket.delete(new ObjectId(item.key)); }
    catch (error) {
      if (!String((error as Error).message).includes('FileNotFound')) throw error;
    }
  }
}

export class InMemoryMealImageStore implements MealImageStore {
  private readonly items = new Map<string, Buffer>();

  async save(image: Buffer): Promise<MealImageReference> {
    const key = randomUUID();
    this.items.set(key, Buffer.from(image));
    return reference('memory', key, image);
  }
  async read(item: MealImageReference): Promise<Buffer> {
    const value = this.items.get(item.key);
    if (!value) throw new Error('Image not found');
    return Buffer.from(value);
  }
  async remove(item: MealImageReference): Promise<void> { this.items.delete(item.key); }
}

export class OciMealImageStore implements MealImageStore {
  private constructor(
    private readonly client: ObjectStorageClient,
    private readonly namespaceName: string,
    private readonly bucketName: string,
  ) {}

  static async create(config: ConfigService): Promise<OciMealImageStore> {
    const namespaceName = config.get<string>('OCI_OBJECT_STORAGE_NAMESPACE');
    const bucketName = config.get<string>('OCI_MEAL_IMAGE_BUCKET');
    if (!namespaceName || !bucketName) {
      throw new Error('OCI_OBJECT_STORAGE_NAMESPACE and OCI_MEAL_IMAGE_BUCKET are required');
    }
    const provider = await new InstancePrincipalsAuthenticationDetailsProviderBuilder().build();
    return new OciMealImageStore(new ObjectStorageClient({ authenticationDetailsProvider: provider }), namespaceName, bucketName);
  }

  async save(image: Buffer): Promise<MealImageReference> {
    const key = `meal-images/${randomUUID()}.webp`;
    const item = reference('oci', key, image);
    await this.client.putObject({
      namespaceName: this.namespaceName,
      bucketName: this.bucketName,
      objectName: key,
      contentLength: image.length,
      putObjectBody: image,
      ifNoneMatch: '*',
      contentType: 'image/webp',
      cacheControl: 'private, no-store',
      opcChecksumAlgorithm: models.ChecksumAlgorithm.Sha256,
      opcContentSha256: Buffer.from(item.sha256, 'hex').toString('base64'),
      opcMeta: { sha256: item.sha256 },
    });
    return item;
  }

  async read(item: MealImageReference): Promise<Buffer> {
    const response = await this.client.getObject({
      namespaceName: this.namespaceName, bucketName: this.bucketName, objectName: item.key,
    });
    if (response.contentLength > MAX_STORED_IMAGE_BYTES) throw new Error('Stored image exceeds limit');
    const chunks: Buffer[] = [];
    let total = 0;
    const body = response.value as AsyncIterable<Uint8Array>;
    for await (const chunk of body) {
      const bytes = Buffer.from(chunk);
      total += bytes.length;
      if (total > MAX_STORED_IMAGE_BYTES) throw new Error('Stored image exceeds limit');
      chunks.push(bytes);
    }
    const image = Buffer.concat(chunks);
    if (createHash('sha256').update(image).digest('hex') !== item.sha256) throw new Error('Stored image checksum mismatch');
    return image;
  }

  async remove(item: MealImageReference): Promise<void> {
    try {
      await this.client.deleteObject({
        namespaceName: this.namespaceName, bucketName: this.bucketName, objectName: item.key,
      });
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode !== 404) throw error;
    }
  }
}

export async function createMealImageStore(config: ConfigService, gridfs: MealImageStore): Promise<MealImageStore> {
  const provider = config.get<string>('MEAL_IMAGE_STORE') || 'gridfs';
  if (provider === 'gridfs') return gridfs;
  if (provider === 'oci') return OciMealImageStore.create(config);
  if (provider === 'memory' && config.get<string>('NODE_ENV') !== 'production') return new InMemoryMealImageStore();
  throw new Error(`Unsupported or unsafe MEAL_IMAGE_STORE: ${provider}`);
}
