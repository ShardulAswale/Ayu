export function newManualItem(index = 0) {
  return {
    observationId: "manual-" + crypto.randomUUID(),
    name: "Unknown food " + (index + 1),
    alternatives: [],
    uncertainty: "high",
    modelScore: null,
    location: null,
    visibleCountHint: null,
    catalogueMatches: [],
    selectedMatch: null,
    portion: { unit: "grams", amount: 100, gramEquivalent: null, portionOptionId: null },
    manual: true,
  };
}

export function withEditableState(item) {
  return {
    ...item,
    selectedMatch: null,
    portion: {
      unit: "grams",
      amount: 100,
      gramEquivalent: null,
      portionOptionId: null,
    },
    manual: false,
  };
}

export function removeItem(items, observationId) {
  return items.filter((item) => item.observationId !== observationId);
}

export function applyAlternative(items, observationId, alternative) {
  return items.map((item) =>
    item.observationId === observationId
      ? { ...item, name: alternative, selectedMatch: null }
      : item,
  );
}

export function buildNutritionRequest(items, catalogueSource) {
  return {
    items: items.map((item) => {
      if (!item.selectedMatch) {
        return { clientItemId: item.observationId };
      }
      return {
        clientItemId: item.observationId,
        source: catalogueSource,
        recordType: item.selectedMatch.recordType,
        recordId: item.selectedMatch.recordId,
        portion: {
          unit: item.portion.unit,
          amount: Number(item.portion.amount),
          portionOptionId: item.portion.portionOptionId || null,
          gramEquivalent: item.portion.gramEquivalent
            ? Number(item.portion.gramEquivalent)
            : null,
        },
      };
    }),
  };
}

export function exportTrialJson({ recognition, items, nutrition }) {
  return {
    exportedAt: new Date().toISOString(),
    recognition: recognition
      ? {
          version: recognition.version,
          provider: recognition.provider,
          durationMs: recognition.durationMs,
          warnings: recognition.warnings,
        }
      : null,
    items: items.map((item) => ({
      observationId: item.observationId,
      name: item.name,
      alternatives: item.alternatives,
      uncertainty: item.uncertainty,
      location: item.location,
      visibleCountHint: item.visibleCountHint,
      manual: item.manual,
      selectedRecord: item.selectedMatch
        ? {
            source: item.selectedMatch.source,
            recordType: item.selectedMatch.recordType,
            recordId: item.selectedMatch.recordId,
            name: item.selectedMatch.name,
          }
        : null,
      portion: item.portion,
    })),
    nutrition,
  };
}
