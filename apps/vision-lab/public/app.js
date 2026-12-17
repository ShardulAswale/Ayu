import {
  applyAlternative,
  buildNutritionRequest,
  exportTrialJson,
  newManualItem,
  removeItem,
  withEditableState,
} from "./ui-domain.mjs";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 20_000_000;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const MAX_DIMENSION = 1024;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const state = {
  imageBlob: null,
  previewUrl: null,
  recognition: null,
  items: [],
  nutrition: null,
  catalogueSource: "fixture",
};

const elements = {
  input: document.querySelector("#image-input"),
  preview: document.querySelector("#preview"),
  placeholder: document.querySelector("#preview-placeholder"),
  analyse: document.querySelector("#analyse-button"),
  clear: document.querySelector("#clear-button"),
  add: document.querySelector("#add-item-button"),
  calculate: document.querySelector("#calculate-button"),
  export: document.querySelector("#export-button"),
  status: document.querySelector("#status"),
  items: document.querySelector("#items"),
  nutrition: document.querySelector("#nutrition-output"),
  template: document.querySelector("#item-template"),
};

function setStatus(message, error = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle("error", error);
}

function canvasToBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Image conversion failed."))),
      "image/webp",
      quality,
    );
  });
}

async function sanitiseInBrowser(file) {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error("Choose a JPEG, PNG, or WebP image.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error("The selected file exceeds 5 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > MAX_PIXELS) {
      throw new Error("The selected image exceeds 20 megapixels.");
    }
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.72, 0.62, 0.5]) {
      const blob = await canvasToBlob(canvas, quality);
      if (blob.size <= MAX_OUTPUT_BYTES) return blob;
    }
    throw new Error("The sanitised image could not be reduced below 2 MB.");
  } finally {
    bitmap.close();
  }
}

function clearNutrition() {
  state.nutrition = null;
  elements.export.disabled = !state.recognition && !state.items.length;
  elements.nutrition.innerHTML =
    '<p class="empty">Confirm records and portions to calculate nutrition.</p>';
}

function clearAll() {
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.imageBlob = null;
  state.previewUrl = null;
  state.recognition = null;
  state.items = [];
  state.nutrition = null;
  elements.input.value = "";
  elements.preview.hidden = true;
  elements.preview.removeAttribute("src");
  elements.placeholder.hidden = false;
  elements.analyse.disabled = true;
  elements.clear.disabled = true;
  elements.add.disabled = true;
  elements.calculate.disabled = true;
  elements.export.disabled = true;
  setStatus("No image selected.");
  renderItems();
  clearNutrition();
}

function matchKey(match) {
  return match.source + ":" + match.recordType + ":" + match.recordId;
}

function setDefaultPortion(item) {
  if (!item.selectedMatch) return;
  const recipe = item.selectedMatch.recordType === "recipe";
  item.portion = {
    unit: recipe ? "servings" : "grams",
    amount: recipe ? 1 : 100,
    gramEquivalent: null,
    portionOptionId: null,
  };
}

function renderPortionEditor(container, item) {
  container.replaceChildren();
  if (!item.selectedMatch) {
    const note = document.createElement("p");
    note.className = "match-note wide";
    note.textContent = "Select a trusted catalogue record before confirming a portion.";
    container.append(note);
    return;
  }
  const match = item.selectedMatch;
  const units = new Set([
    match.recordType === "recipe" ? "servings" : "grams",
    ...match.portionOptions.map((option) => option.unit),
  ]);
  const unitLabel = document.createElement("label");
  unitLabel.textContent = "Unit";
  const unitSelect = document.createElement("select");
  for (const unit of units) {
    const option = document.createElement("option");
    option.value = unit;
    option.textContent = unit;
    option.selected = item.portion.unit === unit;
    unitSelect.append(option);
  }
  unitSelect.addEventListener("change", () => {
    item.portion.unit = unitSelect.value;
    item.portion.portionOptionId = null;
    item.portion.gramEquivalent = null;
    clearNutrition();
    renderItems();
  });
  unitLabel.append(unitSelect);

  const amountLabel = document.createElement("label");
  amountLabel.textContent = "Amount";
  const amount = document.createElement("input");
  amount.type = "number";
  amount.min = "0.01";
  amount.step = "0.01";
  amount.value = item.portion.amount;
  amount.addEventListener("change", () => {
    item.portion.amount = Number(amount.value);
    clearNutrition();
  });
  amountLabel.append(amount);
  container.append(unitLabel, amountLabel);

  const options = match.portionOptions.filter(
    (option) => option.unit === item.portion.unit,
  );
  if (options.length) {
    const optionLabel = document.createElement("label");
    optionLabel.className = "wide";
    optionLabel.textContent = "Trusted catalogue conversion";
    const optionSelect = document.createElement("select");
    const blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "Choose a catalogue portion";
    optionSelect.append(blank);
    for (const portion of options) {
      const option = document.createElement("option");
      option.value = portion.id;
      option.textContent = portion.label;
      option.selected = item.portion.portionOptionId === portion.id;
      optionSelect.append(option);
    }
    optionSelect.addEventListener("change", () => {
      item.portion.portionOptionId = optionSelect.value || null;
      item.portion.gramEquivalent = null;
      clearNutrition();
    });
    optionLabel.append(optionSelect);
    container.append(optionLabel);
  } else if (
    match.recordType === "food" &&
    item.portion.unit !== "grams"
  ) {
    const gramLabel = document.createElement("label");
    gramLabel.className = "wide";
    gramLabel.textContent = "Manual gram equivalent (optional)";
    const grams = document.createElement("input");
    grams.type = "number";
    grams.min = "0.01";
    grams.step = "0.01";
    grams.value = item.portion.gramEquivalent || "";
    grams.placeholder = "Leave blank to mark nutrition unavailable";
    grams.addEventListener("change", () => {
      item.portion.gramEquivalent = grams.value ? Number(grams.value) : null;
      clearNutrition();
    });
    gramLabel.append(grams);
    container.append(gramLabel);
  }
}

async function rematch(item) {
  const response = await fetch(
    "/api/v1/catalogue/search?q=" + encodeURIComponent(item.name) + "&limit=10",
  );
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message || "Catalogue search failed.");
  item.catalogueMatches = payload.records.map((record) => ({
    ...record,
    matchScore: null,
    matchReason: "manual-search",
    recommended: false,
  }));
  item.selectedMatch = null;
  clearNutrition();
  renderItems();
}

function renderItems() {
  elements.items.replaceChildren();
  if (!state.items.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = state.recognition
      ? "No foods were detected. Add any missed item manually."
      : "Run analysis to create one card per distinct food.";
    elements.items.append(empty);
    elements.calculate.disabled = state.items.length === 0;
    return;
  }
  state.items.forEach((item, index) => {
    const fragment = elements.template.content.cloneNode(true);
    const card = fragment.querySelector(".food-card");
    fragment.querySelector(".item-number").textContent =
      "Item " + (index + 1);
    const badges = fragment.querySelector(".badges");
    for (const value of [
      item.manual ? "manual" : item.uncertainty + " uncertainty",
      item.location,
      item.visibleCountHint ? "count " + item.visibleCountHint : null,
    ].filter(Boolean)) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = value;
      badges.append(badge);
    }

    const nameInput = fragment.querySelector(".food-name");
    nameInput.value = item.name;
    nameInput.addEventListener("change", () => {
      item.name = nameInput.value.trim() || "unknown";
      item.selectedMatch = null;
      clearNutrition();
    });

    const alternatives = fragment.querySelector(".alternatives");
    for (const alternative of item.alternatives) {
      const button = document.createElement("button");
      button.className = "secondary";
      button.type = "button";
      button.textContent = alternative;
      button.addEventListener("click", () => {
        state.items = applyAlternative(
          state.items,
          item.observationId,
          alternative,
        );
        clearNutrition();
        renderItems();
      });
      alternatives.append(button);
    }

    const matchSelect = fragment.querySelector(".match-select");
    for (const match of item.catalogueMatches) {
      const option = document.createElement("option");
      option.value = matchKey(match);
      const score =
        match.matchScore === null || match.matchScore === undefined
          ? ""
          : " · " + Math.round(match.matchScore * 100) + "%";
      option.textContent =
        (match.recommended ? "Recommended: " : "") +
        match.name +
        " (" +
        match.recordType +
        ")" +
        score;
      option.selected =
        item.selectedMatch && matchKey(item.selectedMatch) === option.value;
      matchSelect.append(option);
    }
    matchSelect.addEventListener("change", () => {
      item.selectedMatch =
        item.catalogueMatches.find(
          (match) => matchKey(match) === matchSelect.value,
        ) || null;
      setDefaultPortion(item);
      clearNutrition();
      renderItems();
    });

    fragment.querySelector(".rematch-button").addEventListener("click", async () => {
      try {
        await rematch(item);
      } catch (error) {
        setStatus(error.message, true);
      }
    });
    fragment.querySelector(".remove-button").addEventListener("click", () => {
      state.items = removeItem(state.items, item.observationId);
      clearNutrition();
      renderItems();
    });
    renderPortionEditor(fragment.querySelector(".portion-editor"), item);
    const note = fragment.querySelector(".match-note");
    const recommended = item.catalogueMatches.find((match) => match.recommended);
    note.textContent = item.selectedMatch
      ? "Confirmed catalogue ID: " + item.selectedMatch.recordId
      : recommended
        ? "Suggested match available; select it to confirm."
        : "No match is confirmed.";
    card.dataset.observationId = item.observationId;
    elements.items.append(fragment);
  });
  elements.calculate.disabled = false;
}

function numberCell(value) {
  return value === null || value === undefined ? "Unavailable" : Number(value).toFixed(1);
}

function renderNutrition() {
  elements.nutrition.replaceChildren();
  if (!state.nutrition) return;
  const coverage = document.createElement("p");
  coverage.className = "coverage";
  coverage.textContent =
    state.nutrition.coverage.uncalculatedItemCount > 0
      ? "Known subtotal · " +
        state.nutrition.coverage.calculatedItemCount +
        " of " +
        state.nutrition.coverage.itemCount +
        " items have calculable portions."
      : "Complete known total for all selected items.";
  elements.nutrition.append(coverage);

  const table = document.createElement("table");
  const header = document.createElement("thead");
  const headerRow = document.createElement("tr");
  for (const text of ["Food", "Calories", "Protein (g)", "Carbs (g)", "Fat (g)", "Fibre (g)"]) {
    const cell = document.createElement("th");
    cell.textContent = text;
    headerRow.append(cell);
  }
  header.append(headerRow);
  table.append(header);
  const body = document.createElement("tbody");
  for (const result of state.nutrition.items) {
    const item = state.items.find(
      (candidate) => candidate.observationId === result.clientItemId,
    );
    const row = document.createElement("tr");
    for (const value of [
      result.record?.name || item?.name || "Unknown",
      numberCell(result.nutrients.calories),
      numberCell(result.nutrients.protein),
      numberCell(result.nutrients.carbs),
      numberCell(result.nutrients.fat),
      numberCell(result.nutrients.fiber),
    ]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      row.append(cell);
    }
    body.append(row);
  }
  table.append(body);
  const footer = document.createElement("tfoot");
  const totalsRow = document.createElement("tr");
  const label = document.createElement("td");
  label.textContent = Object.values(state.nutrition.totals).every((value) => value.complete)
    ? "Total"
    : "Known subtotal";
  totalsRow.append(label);
  for (const nutrient of ["calories", "protein", "carbs", "fat", "fiber"]) {
    const cell = document.createElement("td");
    const total = state.nutrition.totals[nutrient];
    cell.textContent =
      numberCell(total.knownTotal) +
      (total.complete ? "" : " (" + total.missingItemCount + " missing)");
    totalsRow.append(cell);
  }
  footer.append(totalsRow);
  table.append(footer);
  elements.nutrition.append(table);
}

elements.input.addEventListener("change", async () => {
  const file = elements.input.files?.[0];
  if (!file) return;
  try {
    setStatus("Sanitising image locally…");
    const blob = await sanitiseInBrowser(file);
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    state.imageBlob = blob;
    state.previewUrl = URL.createObjectURL(blob);
    state.recognition = null;
    state.items = [];
    state.nutrition = null;
    elements.preview.src = state.previewUrl;
    elements.preview.hidden = false;
    elements.placeholder.hidden = true;
    elements.analyse.disabled = false;
    elements.clear.disabled = false;
    elements.add.disabled = true;
    elements.calculate.disabled = true;
    elements.export.disabled = true;
    setStatus("Sanitised WebP ready (" + Math.ceil(blob.size / 1024) + " KB).");
    renderItems();
    clearNutrition();
  } catch (error) {
    setStatus(error.message, true);
  }
});

elements.analyse.addEventListener("click", async () => {
  if (!state.imageBlob) return;
  elements.analyse.disabled = true;
  setStatus("Running one local inference…");
  try {
    const response = await fetch("/api/v2/recognise", {
      method: "POST",
      headers: { "content-type": "image/webp" },
      body: state.imageBlob,
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error?.message || "Recognition failed.");
    state.recognition = payload;
    state.items = payload.items.map(withEditableState);
    state.nutrition = null;
    elements.add.disabled = false;
    elements.calculate.disabled = state.items.length === 0;
    elements.export.disabled = false;
    setStatus(
      "Detected " +
        state.items.length +
        " distinct item" +
        (state.items.length === 1 ? "" : "s") +
        " in " +
        payload.durationMs +
        " ms.",
    );
    renderItems();
    clearNutrition();
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    elements.analyse.disabled = false;
  }
});

elements.add.addEventListener("click", () => {
  state.items.push(newManualItem(state.items.length));
  clearNutrition();
  renderItems();
});

elements.calculate.addEventListener("click", async () => {
  try {
    setStatus("Calculating from catalogue records…");
    const response = await fetch("/api/v1/nutrition/calculate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        buildNutritionRequest(state.items, state.catalogueSource),
      ),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error?.message || "Calculation failed.");
    state.nutrition = payload;
    elements.export.disabled = false;
    renderNutrition();
    setStatus("Nutrition calculated from reloaded catalogue records.");
  } catch (error) {
    setStatus(error.message, true);
  }
});

elements.export.addEventListener("click", () => {
  const bytes = JSON.stringify(exportTrialJson(state), null, 2);
  const url = URL.createObjectURL(
    new Blob([bytes], { type: "application/json" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "ayu-vision-lab-evaluation.json";
  anchor.click();
  URL.revokeObjectURL(url);
});

elements.clear.addEventListener("click", clearAll);

try {
  const response = await fetch("/health");
  const health = await response.json();
  if (response.ok) state.catalogueSource = health.catalogue;
} catch {
  setStatus("The local Vision Lab server is unavailable.", true);
}
