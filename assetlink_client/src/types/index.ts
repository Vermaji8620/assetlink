// AssetLink business entities. These mirror the shapes a future REST API would return.

export type OrgType = "government" | "nonprofit";
export type Framework = "GASB 34" | "FASB ASC 360";

export interface Organization {
  id: string;
  name: string;
  shortName: string;
  department: string;
  type: OrgType;
  framework: Framework;
  city: string;
  state: string;
  country: string;
  address: string;
  phone: string;
  email: string;
  currency: "USD";
  fiscalYearStartMonth: number; // 1-12
  capitalizationThreshold: number;
  defaultMethod: DepreciationMethod;
  categories: AssetCategory[];
  departments: string[];
  logoInitials: string;
  logoUrl?: string | null;
  settingsRevision?: number;
  financialSettingsLocked?: boolean;
}

export type Role =
  | "Organization Administrator"
  | "Finance Director"
  | "Asset Manager"
  | "Accountant"
  | "Auditor";

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  department: string;
  title: string;
  status: "Active" | "Invited" | "Deactivated";
  lastActive: string; // ISO
  orgIds: string[];
}

export type AssetCategory =
  | "Infrastructure"
  | "Buildings and Facilities"
  | "Vehicles"
  | "Machinery and Equipment"
  | "Technology Assets"
  | "Land";

export type DepreciationMethod =
  | "Straight-Line"
  | "Declining Balance"
  | "Units of Production"
  | "Modified Approach"
  | "Non-Depreciable";

export type AssetStatus = "Active" | "Under Review" | "Pending Disposition" | "Disposed" | "Draft";
export type Condition = "Excellent" | "Good" | "Fair" | "Poor";

export interface AssetDocument {
  id: string;
  name: string;
  kind: "Purchase Invoice" | "Asset Photograph" | "Acquisition Agreement" | "Inspection Report" | "Grant Document" | "Other";
  size: number; // bytes
  uploadedAt: string;
  uploadedBy: string;
  file?: File;
}

export interface Asset {
  id: string;
  name: string;
  description: string;
  category: AssetCategory;
  department: string;
  location: string;
  responsible: string;
  serialNumber: string;
  condition: Condition;
  status: AssetStatus;
  acquisitionDate: string; // yyyy-mm-dd
  inServiceDate: string;
  acquisitionCost: number;
  additionalCosts: number;
  salvageValue: number;
  usefulLifeYears: number | null; // null = missing (compliance issue)
  method: DepreciationMethod;
  decliningRate?: number; // multiple of straight-line rate, e.g. 2 = double declining
  totalUnits?: number;
  unitsUsed?: number;
  fundingSource: "General Fund" | "Grant" | "Capital Projects Fund" | "Enterprise Fund" | "Donation";
  grantId?: string;
  grantAmount?: number;
  restrictions?: string;
  dispositionRequirements?: string;
  depreciatedThrough: string; // yyyy-mm-dd, last posted depreciation period end
  depreciationEntries?: { periodEnd: string; cents: number; units?: number }[];
  documents: AssetDocument[];
  disposal?: { date: string; method: DispositionMethod; proceeds: number; costs: number };
  // Infrastructure-specific
  network?: string;
  subsystem?: string;
  infraType?: InfraType;
  targetCondition?: number; // e.g. 70 on a 100 point index
  impairmentFlag?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type InfraType =
  | "Roads and Highways"
  | "Bridges"
  | "Water Infrastructure"
  | "Sewer Systems"
  | "Public Parks"
  | "Municipal Facilities";

export interface ConditionAssessment {
  id: string;
  recordedAt?: string;
  assetId: string;
  date: string;
  score: number; // 0-100 condition index
  rating: Condition;
  assessor: string;
  method: string;
  notes: string;
  preservationSpend: number; // actual spend in the period
  estimatedPreservation: number; // estimate needed to maintain target
}

export type GrantStatus = "Active" | "Closed" | "Pending";
export interface Grant {
  id: string;
  updatedAt?: string;
  allocated?: number;
  name: string;
  funder: string;
  program: string;
  award: number;
  startDate: string;
  endDate: string;
  status: GrantStatus;
  restrictions: { id: string; text: string; reviewDate?: string }[];
  requiredDocs: string[];
  dispositionConditions: string;
  documents: AssetDocument[];
  history: { date: string; text: string; user: string }[];
}

export type DispositionMethod = "Sale" | "Retirement" | "Donation" | "Transfer" | "Scrap";
export type DispositionStatus = "Draft" | "Pending Review" | "Approved" | "Completed" | "Rejected";

export interface Disposition {
  id: string;
  reference?: string;
  assetId: string;
  reason: string;
  method: DispositionMethod;
  proposedDate: string;
  proceeds: number;
  costs: number;
  status: DispositionStatus;
  originalStatus?: "Active" | "Under Review";
  grantReviewAcknowledged: boolean;
  requestedBy: string;
  createdAt: string;
  history: { date: string; status: DispositionStatus; user: string; note?: string }[];
  // snapshot at completion
  snapshot?: { cost: number; accumulated: number; nbv: number; gainLoss: number };
}

export interface DepreciationRun {
  id: string;
  periodEnd: string; // yyyy-mm-dd
  label: string;
  runAt: string;
  runBy: string;
  assetCount: number;
  amount: number;
  skipped: number;
  scope: string;
}

export type ReviewStatus = "Reviewed" | "Requires Attention" | "Pending Review" | "Not Applicable";
export type ComplianceCategory =
  | "Asset registration completeness"
  | "Depreciation configuration"
  | "Missing useful-life information"
  | "Supporting documentation"
  | "Infrastructure condition assessments"
  | "Grant-funded asset restrictions"
  | "Impairment review indicators"
  | "Capital asset disclosure preparation";

export interface ComplianceItem {
  id: string;
  updatedAt?: string;
  title: string;
  category: ComplianceCategory;
  status: ReviewStatus;
  severity: "High" | "Medium" | "Low";
  assetId?: string;
  grantId?: string;
  department: string;
  dueDate: string;
  reviewer?: string;
  reviewerId?: string;
  detail: string;
  notes: { date: string; user: string; text: string }[];
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  user: string;
  action: "Created" | "Updated" | "Deleted" | "Approved" | "Generated" | "Completed" | "Reviewed" | "Invited" | "Ran" | "Signed In" | "Exported";
  recordType: "Asset" | "Grant" | "Disposition" | "Depreciation" | "Report" | "Compliance" | "User" | "Settings" | "Assessment" | "Session";
  recordId: string;
  description: string;
  department?: string;
  changes?: { field: string; from: string; to: string }[];
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: "Depreciation" | "Infrastructure" | "Grants" | "Dispositions" | "Reports" | "Compliance";
  date: string;
  read: boolean;
  href?: string;
}

export interface NotificationPrefs {
  depreciation: boolean;
  compliance: boolean;
  grants: boolean;
  reports: boolean;
  email: boolean;
}

export interface GeneratedReport {
  id: string;
  reportKey: string;
  title: string;
  fiscalYear: number;
  generatedAt: string;
  generatedBy: string;
}

export interface OrgData {
  registerAsOf?: string;
  org: Organization;
  assets: Asset[];
  assessments: ConditionAssessment[];
  grants: Grant[];
  dispositions: Disposition[];
  runs: DepreciationRun[];
  compliance: ComplianceItem[];
  audit: AuditEntry[];
  notifications: AppNotification[];
  reports: GeneratedReport[];
}

export interface Session {
  userId: string;
  orgId: string;
  role: Role; // "view as" role preview
  remember: boolean;
  signedInAt: string;
}
