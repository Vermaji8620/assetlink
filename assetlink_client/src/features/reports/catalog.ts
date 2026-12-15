export type ReportKey =
  | "register" | "capital-summary" | "additions-disposals" | "by-department" | "carrying-value"
  | "dep-schedule" | "annual-dep" | "accumulated-dep" | "remaining-life"
  | "infra-register" | "condition-assessment" | "preservation"
  | "grant-assets" | "grant-restrictions" | "disposition-restrictions"
  | "capital-note" | "gasb-capital" | "fasb-assets";

export interface ReportDef { key: ReportKey; title: string; group: string; description: string; framework?: "GASB 34" | "FASB ASC 360" }

export const REPORTS: ReportDef[] = [
  { key: "register", group: "Asset Reports", title: "Fixed Asset Register", description: "Every capital asset with cost, accumulated depreciation and net book value." },
  { key: "capital-summary", group: "Asset Reports", title: "Capital Asset Summary", description: "Gross cost, accumulated depreciation and net book value by category." },
  { key: "additions-disposals", group: "Asset Reports", title: "Asset Additions and Disposals", description: "Assets acquired and disposed during the reporting period." },
  { key: "by-department", group: "Asset Reports", title: "Assets by Department", description: "Capital asset balances by responsible department." },
  { key: "carrying-value", group: "Asset Reports", title: "Asset Carrying Value Report", description: "Carrying value and percent of cost remaining for each asset." },
  { key: "dep-schedule", group: "Depreciation Reports", title: "Depreciation Schedule", description: "Depreciation method, life, period expense and accumulated depreciation per asset." },
  { key: "annual-dep", group: "Depreciation Reports", title: "Annual Depreciation Summary", description: "Depreciation expense by month and category for the fiscal year." },
  { key: "accumulated-dep", group: "Depreciation Reports", title: "Accumulated Depreciation Report", description: "Accumulated depreciation rollforward by category." },
  { key: "remaining-life", group: "Depreciation Reports", title: "Remaining Useful Life Report", description: "Remaining useful life and assets nearing full depreciation." },
  { key: "infra-register", group: "Infrastructure Reports", title: "Infrastructure Asset Register", description: "Infrastructure networks and subsystems with accounting approach." },
  { key: "condition-assessment", group: "Infrastructure Reports", title: "Modified Approach Condition Assessment", description: "Assessed vs. target condition for modified-approach infrastructure.", framework: "GASB 34" },
  { key: "preservation", group: "Infrastructure Reports", title: "Preservation Expenditure Report", description: "Actual vs. estimated preservation spending.", framework: "GASB 34" },
  { key: "grant-assets", group: "Grant Reports", title: "Grant-Funded Assets", description: "Assets acquired with grant funds and the grant share of each." },
  { key: "grant-restrictions", group: "Grant Reports", title: "Grant Restrictions Summary", description: "Active restrictions and review dates by grant." },
  { key: "disposition-restrictions", group: "Grant Reports", title: "Asset Disposition Restrictions", description: "Grant-funded assets with disposition conditions." },
  { key: "capital-note", group: "Financial Statement Disclosures", title: "Capital Asset Note Disclosures", description: "Capital asset rollforward in note-disclosure format." },
  { key: "gasb-capital", group: "Financial Statement Disclosures", title: "GASB-oriented Capital Asset Report", description: "Assets not being depreciated, depreciated assets and modified-approach infrastructure.", framework: "GASB 34" },
  { key: "fasb-assets", group: "Financial Statement Disclosures", title: "FASB-oriented Asset Report", description: "Property and equipment, net, in an ASC 360 presentation.", framework: "FASB ASC 360" },
];
