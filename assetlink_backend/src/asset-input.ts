import type { Organization } from "./auth-data.ts";
import { AuthError } from "./auth-security.ts";

const categories = ["Infrastructure", "Buildings and Facilities", "Vehicles", "Machinery and Equipment", "Technology Assets", "Land"] as const;
const methods = ["Straight-Line", "Declining Balance", "Units of Production", "Modified Approach", "Non-Depreciable"] as const;
const conditions = ["Excellent", "Good", "Fair", "Poor"] as const;
const fundingSources = ["General Fund", "Capital Projects Fund", "Enterprise Fund", "Donation"] as const;
const infrastructureTypes = ["Roads and Highways", "Bridges", "Water Infrastructure", "Sewer Systems", "Public Parks", "Municipal Facilities"] as const;

export const invalidAsset = (message: string) => new AuthError(422, "INVALID_ASSET", message);
export const conflictingAsset = (message: string) => new AuthError(409, "ASSET_CONFLICT", message);

export function objectValue(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalidAsset("Send a valid object.");
  return value as Record<string, unknown>;
}

export function textValue(value: unknown, label: string, max: number, min = 0) {
  const text = value == null ? "" : typeof value === "string" ? value.trim() : undefined;
  if (text === undefined || text.length > max || text.length < min) {
    throw invalidAsset(min ? label + " must be " + min + "–" + max + " characters." : label + " must be at most " + max + " characters.");
  }
  return text;
}

function option<T extends string>(value: unknown, choices: readonly T[], label: string): T {
  const selected = choices.find(choice => choice === value);
  if (!selected) throw invalidAsset("Choose a valid " + label + ".");
  return selected;
}

function numberValue(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw invalidAsset(label + " must be between " + min + " and " + max + ".");
  }
  return value;
}

export function money(value: unknown, label: string, min = 0) {
  const amount = numberValue(value ?? 0, label, min, 1_000_000_000_000);
  const cents = Math.round(amount * 100);
  if (cents / 100 !== amount) throw invalidAsset(label + " must have no more than two decimal places.");
  return cents;
}

export function dateValue(value: unknown, label: string) {
  const date = textValue(value, label, 10, 10);
  const parsed = new Date(date + "T00:00:00Z");
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw invalidAsset("Enter a valid " + label + " in YYYY-MM-DD format.");
  }
  return date;
}

export function previousMonthEnd(day: string) {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
}

export function assetFields(value: unknown, org: Organization, importing = false) {
  const input = objectValue(value);
  const draft = !importing && input.status === "Draft";
  if (!importing && input.status !== "Draft" && input.status !== "Active" && input.status !== "Under Review" && input.status !== "Pending Disposition") {
    throw invalidAsset("Choose a valid asset status.");
  }
  const name = textValue(input.name, "Asset name", 160, importing ? 1 : 3);
  const category = option(input.category, categories, "asset category");
  if (!org.categories.includes(category)) throw invalidAsset("Choose a category configured in this workspace.");
  const department = textValue(input.department, "Department", 80);
  if (!org.departments.includes(department)) throw invalidAsset("Choose a department configured in this workspace.");
  const method = option(input.method, methods, "depreciation method");
  const depreciates = method !== "Modified Approach" && method !== "Non-Depreciable";
  const today = new Date().toISOString().slice(0, 10);
  const acquisitionDate = dateValue(draft && !input.acquisitionDate ? today : input.acquisitionDate, "acquisition date");
  const inServiceDate = dateValue(draft && !input.inServiceDate ? acquisitionDate : input.inServiceDate, "in-service date");
  if (inServiceDate < acquisitionDate) throw invalidAsset("In-service date cannot be before acquisition.");
  const acquisitionCents = money(input.acquisitionCost, "Acquisition cost", draft ? 0 : importing ? 0.01 : 1);
  const additionalCents = money(input.additionalCosts, "Additional cost");
  const salvageCents = money(input.salvageValue, "Salvage value");
  if (salvageCents > acquisitionCents + additionalCents || (!draft && depreciates && salvageCents === acquisitionCents + additionalCents)) {
    throw invalidAsset("Salvage value must be less than the total cost for depreciable assets.");
  }
  const usefulLifeYears = depreciates && input.usefulLifeYears != null
    ? numberValue(input.usefulLifeYears, "Useful life", 1, 100) : null;
  if (usefulLifeYears !== null && !Number.isInteger(usefulLifeYears)) throw invalidAsset("Useful life must be a whole number of years.");
  if (!draft && !importing && depreciates && usefulLifeYears === null) throw invalidAsset("Useful life is required for this method.");
  const totalUnits = method === "Units of Production" && (!draft || input.totalUnits != null)
    ? numberValue(input.totalUnits, "Lifetime production units", 0.000001, 1e12) : null;
  const unitsUsed = method === "Units of Production" ? numberValue(input.unitsUsed ?? 0, "Units used", 0, totalUnits ?? 1e12) : null;
  if (method === "Modified Approach" && (category !== "Infrastructure" || org.framework !== "GASB 34")) {
    throw invalidAsset("Modified Approach requires an infrastructure asset in a GASB 34 workspace.");
  }
  const targetCondition = method === "Modified Approach" && (!draft || input.targetCondition != null)
    ? numberValue(input.targetCondition, "Target condition", 1, 100) : null;
  return {
    name, category, department, acquisitionDate, inServiceDate, acquisitionCents, additionalCents, salvageCents,
    status: draft ? "Draft" as const : importing && depreciates && !usefulLifeYears ? "Under Review" as const : "Active" as const,
    method, usefulLifeYears, totalUnits, unitsUsed, targetCondition,
    decliningRate: method === "Declining Balance" ? numberValue(input.decliningRate ?? 2, "Declining balance multiplier", 0.01, 10) : null,
    condition: option(input.condition ?? "Good", conditions, "condition"),
    fundingSource: option(input.fundingSource ?? "General Fund", fundingSources, "funding source"),
    location: textValue(input.location, "Location", 200, draft || importing ? 0 : 2),
    responsible: textValue(input.responsible, "Responsible person", 160, draft || importing ? 0 : 2),
    description: textValue(input.description, "Description", 3000),
    serialNumber: textValue(input.serialNumber, "Serial number", 120),
    network: category === "Infrastructure" ? textValue(input.network, "Network", 160) : "",
    subsystem: category === "Infrastructure" ? textValue(input.subsystem, "Subsystem", 160) : "",
    infraType: category === "Infrastructure" && input.infraType ? option(input.infraType, infrastructureTypes, "infrastructure type") : null,
  };
}

export type AssetFields = ReturnType<typeof assetFields>;

function csvNumber(value: string) {
  if (!value) return null;
  if (!/^\d+(?:\.\d+)?$/.test(value)) throw invalidAsset("Cost, salvage and useful life must be numbers.");
  return Number(value);
}

export function csvFields(value: unknown, org: Organization, actor: string) {
  if (!Array.isArray(value) || value.length !== 9) throw invalidAsset("Expected 9 CSV columns.");
  const [name, category, department, date, cost, salvage, life, method, location] = value.map(
    (cell: unknown) => textValue(cell, "CSV cell", 250),
  );
  return assetFields({
    name, category, department, acquisitionDate: date, inServiceDate: date, acquisitionCost: csvNumber(cost),
    salvageValue: csvNumber(salvage), usefulLifeYears: csvNumber(life), method, location,
    description: "Imported from CSV.", responsible: actor,
  }, org, true);
}
