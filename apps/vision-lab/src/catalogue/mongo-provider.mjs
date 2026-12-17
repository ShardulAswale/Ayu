import { MongoClient } from "mongodb";
import { normalizeMongoRecord } from "./normalize.mjs";

const PROJECTION = {
  _id: 1,
  name: 1,
  title: 1,
  aliases: 1,
  synonyms: 1,
  alternateNames: 1,
  nutritionPer100g: 1,
  nutritionPerServing: 1,
  nutrition: 1,
  calories: 1,
  protein: 1,
  carbs: 1,
  carbohydrate: 1,
  carbohydrates: 1,
  fat: 1,
  fiber: 1,
  fibre: 1,
  portions: 1,
};

export class MongoCatalogueProvider {
  constructor({ uri, database = "Ayu", clientFactory }) {
    this.source = "mongodb";
    this.uri = uri;
    this.database = database;
    this.clientFactory =
      clientFactory || ((value) => new MongoClient(value, { appName: "ayu-vision-lab-readonly" }));
    this.recordsPromise = null;
  }

  async #records() {
    if (!this.recordsPromise) this.recordsPromise = this.#load();
    return this.recordsPromise;
  }

  async #load() {
    const client = this.clientFactory(this.uri);
    await client.connect();
    try {
      const database = client.db(this.database);
      const [foods, recipes] = await Promise.all([
        database.collection("Foods").find({}, { projection: PROJECTION }).limit(50_000).toArray(),
        database.collection("Recipes").find({}, { projection: PROJECTION }).limit(50_000).toArray(),
      ]);
      return [
        ...foods.map((document) => normalizeMongoRecord(document, "food")),
        ...recipes.map((document) => normalizeMongoRecord(document, "recipe")),
      ].filter(Boolean);
    } finally {
      await client.close();
    }
  }

  async candidates() {
    return this.#records();
  }

  async get(recordType, recordId) {
    const records = await this.#records();
    return (
      records.find(
        (record) => record.recordType === recordType && record.id === recordId,
      ) || null
    );
  }

  async search(query, limit = 10) {
    const normalized = String(query || "").toLowerCase().trim();
    const records = await this.#records();
    if (!normalized) return records.slice(0, limit);
    return records
      .filter((record) =>
        [record.name, ...record.aliases]
          .join(" ")
          .toLowerCase()
          .includes(normalized),
      )
      .slice(0, limit);
  }
}
