import { createRequire } from 'node:module';
import { MongoClient } from 'mongodb';

const require = createRequire(import.meta.url);
const { InstancePrincipalsAuthenticationDetailsProviderBuilder } = require('oci-common');
const { ObjectStorageClient } = require('oci-objectstorage');

const uri = process.env.MONGODB_URI;
const namespaceName = process.env.OCI_OBJECT_STORAGE_NAMESPACE;
const bucketName = process.env.OCI_MEAL_IMAGE_BUCKET;
if (!uri || !/\/Ayu(?:\?|$)/.test(uri)) throw new Error('MONGODB_URI must explicitly select Ayu');
if (!namespaceName || !bucketName) throw new Error('OCI object storage configuration is required');

const graceMs = 7 * 24 * 60 * 60 * 1000;
const now = new Date();
const cutoff = new Date(now.getTime() - graceMs);
const mongo = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
const provider = await new InstancePrincipalsAuthenticationDetailsProviderBuilder().build();
const objects = new ObjectStorageClient({ authenticationDetailsProvider: provider });

try {
  await mongo.connect();
  const db = mongo.db('Ayu');
  const maintenance = db.collection('StorageMaintenance');
  await maintenance.createIndex({ provider: 1, key: 1 }, { unique: true });
  const referenced = new Set(await db.collection('FoodEntries').distinct('imageStorage.key', {
    'imageStorage.provider': 'oci',
  }));

  const listed = new Map();
  let start;
  do {
    const response = await objects.listObjects({
      namespaceName, bucketName, prefix: 'meal-images/', start, fields: 'name,timeCreated,size', limit: 1000,
    });
    for (const item of response.listObjects.objects) listed.set(item.name, item);
    start = response.listObjects.nextStartWith;
  } while (start);

  let marked = 0, deleted = 0, restored = 0;
  for (const [key, item] of listed) {
    if (referenced.has(key)) {
      const result = await maintenance.deleteOne({ provider: 'oci', key });
      restored += result.deletedCount;
      continue;
    }
    const first = await maintenance.findOne({ provider: 'oci', key });
    const objectCreated = item.timeCreated ? new Date(item.timeCreated) : now;
    if (!first) {
      await maintenance.insertOne({ provider: 'oci', key, firstSeenAt: now, lastSeenAt: now, objectCreatedAt: objectCreated });
      marked++;
      continue;
    }
    await maintenance.updateOne({ _id: first._id }, { $set: { lastSeenAt: now } });
    if (first.firstSeenAt <= cutoff && objectCreated <= cutoff && deleted < 100) {
      await objects.deleteObject({ namespaceName, bucketName, objectName: key });
      await maintenance.deleteOne({ _id: first._id });
      deleted++;
    }
  }

  const missing = [...referenced].filter(key => !listed.has(key));
  console.log(JSON.stringify({ listed: listed.size, referenced: referenced.size, marked, deleted, restored, missing: missing.length }));
  if (missing.length) process.exitCode = 2;
} finally {
  await mongo.close();
}
