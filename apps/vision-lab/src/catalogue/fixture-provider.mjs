import { readFile } from "node:fs/promises";

export class FixtureCatalogueProvider {
  constructor(records) {
    this.source = "fixture";
    this.records = records;
    this.byKey = new Map(
      records.map((record) => [record.recordType + ":" + record.id, record]),
    );
  }

  static async create(url = new URL("../../fixtures/catalogue.json", import.meta.url)) {
    const records = JSON.parse(await readFile(url, "utf8"));
    return new FixtureCatalogueProvider(
      records.map((record) => ({ ...record, source: "fixture" })),
    );
  }

  async candidates() {
    return this.records;
  }

  async get(recordType, recordId) {
    return this.byKey.get(recordType + ":" + recordId) || null;
  }

  async search(query, limit = 10) {
    const terms = String(query || "")
      .toLowerCase()
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!terms.length) return this.records.slice(0, limit);
    return this.records
      .map((record) => {
        const text = [record.name, ...(record.aliases || [])]
          .join(" ")
          .toLowerCase();
        const score = terms.reduce(
          (total, term) => total + (text.includes(term) ? 1 : 0),
          0,
        );
        return { record, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.record.name.localeCompare(b.record.name))
      .slice(0, limit)
      .map((entry) => entry.record);
  }
}
