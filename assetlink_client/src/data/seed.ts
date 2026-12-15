/**
 * Demonstration dataset. All organizations, people, and figures are fictional.
 * Accumulated depreciation and net book value are never stored: they are derived from
 * the records below by the depreciation engine so every screen reconciles.
 */
import type {
  AppNotification, Asset, AssetCategory, AssetDocument, AuditEntry, ComplianceItem, Condition, ConditionAssessment,
  DepreciationMethod, DepreciationRun, Disposition, Grant, InfraType, Organization, OrgData, User,
} from "@/types";
import { postedAccumulated, isDepreciable, onBooks } from "@/lib/depreciation";
import { addMonthsEnd, parseDate } from "@/utils/format";

export const DEMO_PASSWORD = "AssetLink@2026";
export const DEMO_EMAIL = "finance@assetlink.app";
export const GOV_ID = "org-brookfield";
export const NP_ID = "org-lakeview";

const GOV_DEPTS = ["Public Works", "Administration", "Transportation", "Parks and Recreation", "Emergency Services", "Water Utilities", "Information Technology"];
const NP_DEPTS = ["Clinical Services", "Administration", "Facilities", "Community Outreach", "Information Technology", "Youth Programs"];
const ALL_CATS: AssetCategory[] = ["Infrastructure", "Buildings and Facilities", "Vehicles", "Machinery and Equipment", "Technology Assets", "Land"];

export const organizations: Organization[] = [
  {
    id: GOV_ID, name: "City of Brookfield", shortName: "Brookfield", department: "Finance Department", type: "government",
    framework: "GASB 34", city: "Brookfield", state: "Ohio", country: "United States", address: "100 Main Street, Brookfield, OH 43000",
    phone: "(614) 555-0142", email: "finance@brookfield.example.gov", currency: "USD", fiscalYearStartMonth: 1,
    capitalizationThreshold: 5000, defaultMethod: "Straight-Line", categories: ALL_CATS, departments: GOV_DEPTS, logoInitials: "CB",
  },
  {
    id: NP_ID, name: "Lakeview Community Services", shortName: "Lakeview", department: "Finance & Operations", type: "nonprofit",
    framework: "FASB ASC 360", city: "Dayton", state: "Ohio", country: "United States", address: "2200 Lakeview Avenue, Dayton, OH 45400",
    phone: "(937) 555-0188", email: "finance@lakeview.example.org", currency: "USD", fiscalYearStartMonth: 7,
    capitalizationThreshold: 2500, defaultMethod: "Straight-Line",
    categories: ["Buildings and Facilities", "Vehicles", "Machinery and Equipment", "Technology Assets", "Land"],
    departments: NP_DEPTS, logoInitials: "LC",
  },
];

export const users: User[] = [
  u("usr-sarah", "Sarah", "Mitchell", DEMO_EMAIL, "Finance Director", "Finance", "Finance Director", "2026-12-11T14:58:00Z", [GOV_ID, NP_ID]),
  u("usr-james", "James", "Anderson", "j.anderson@assetlink.app", "Asset Manager", "Public Works", "Capital Asset Manager", "2026-12-11T13:20:00Z", [GOV_ID]),
  u("usr-emily", "Emily", "Carter", "e.carter@assetlink.app", "Accountant", "Finance", "Senior Fixed Asset Accountant", "2026-12-10T21:42:00Z", [GOV_ID]),
  u("usr-michael", "Michael", "Roberts", "m.roberts@assetlink.app", "Auditor", "External Audit", "Engagement Auditor", "2026-12-09T16:05:00Z", [GOV_ID, NP_ID]),
  u("usr-daniel", "Daniel", "Brooks", "d.brooks@assetlink.app", "Organization Administrator", "Administration", "Systems Administrator", "2026-12-08T19:30:00Z", [GOV_ID]),
  u("usr-priya", "Priya", "Shah", "p.shah@assetlink.app", "Accountant", "Water Utilities", "Utility Accountant", "2026-11-28T15:12:00Z", [GOV_ID]),
  { ...u("usr-marcus", "Marcus", "Lee", "m.lee@assetlink.app", "Asset Manager", "Transportation", "Fleet Coordinator", "2026-12-01T12:00:00Z", [GOV_ID]), status: "Invited" },
  u("usr-angela", "Angela", "Ruiz", "a.ruiz@assetlink.app", "Organization Administrator", "Administration", "Chief Financial Officer", "2026-12-10T18:22:00Z", [NP_ID]),
  u("usr-kevin", "Kevin", "Park", "k.park@assetlink.app", "Accountant", "Finance", "Staff Accountant", "2026-12-07T14:10:00Z", [NP_ID]),
];
function u(id: string, f: string, l: string, email: string, role: User["role"], dept: string, title: string, last: string, orgIds: string[]): User {
  return { id, firstName: f, lastName: l, email, role, department: dept, title, status: "Active", lastActive: last, orgIds };
}

// ---------- Asset builder ----------
type Row = [
  id: string, name: string, category: AssetCategory, dept: string, cost: number, acquired: string,
  life: number | null, method: DepreciationMethod, salvage: number, extra?: Partial<Asset>,
];

const LOC: Record<string, string> = {
  "Public Works": "Public Works Yard, 850 Industrial Pkwy",
  Administration: "City Hall, 100 Main Street",
  Transportation: "Transit Center, 40 Eastgate Blvd",
  "Parks and Recreation": "Parks Operations Center, 12 Maple Ave",
  "Emergency Services": "Fire Station No. 2, 300 Oak Street",
  "Water Utilities": "Water Treatment Plant, 1 River Road",
  "Information Technology": "City Data Center, 100 Main Street (B1)",
  "Clinical Services": "Lakeview Health Center, 2200 Lakeview Ave",
  Facilities: "Lakeview Campus, 2200 Lakeview Ave",
  "Community Outreach": "Outreach Hub, 515 Third Street",
  "Youth Programs": "Youth Center, 88 Wayne Ave",
};
const OWNER: Record<string, string> = {
  "Public Works": "James Anderson", Administration: "Daniel Brooks", Transportation: "Marcus Lee",
  "Parks and Recreation": "Laura Jensen", "Emergency Services": "Chief Ray Ortiz", "Water Utilities": "Priya Shah",
  "Information Technology": "Daniel Brooks", "Clinical Services": "Dr. Nina Patel", Facilities: "Tom Becker",
  "Community Outreach": "Grace Kim", "Youth Programs": "Andre Wallace",
};

function doc(assetId: string, kind: AssetDocument["kind"], name: string, date: string, i: number): AssetDocument {
  return { id: `${assetId}-D${i}`, kind, name, size: 180_000 + ((name.length * 37_000) % 2_400_000), uploadedAt: `${date}T15:00:00Z`, uploadedBy: "James Anderson" };
}

function build(rows: Row[], postedThrough: string, prefixSerial: string): Asset[] {
  return rows.map(([id, name, category, dept, cost, acquired, life, method, salvage, extra = {}], idx) => {
    const inService = extra.inServiceDate ?? acquired;
    const condition: Condition = (extra.condition as Condition) ?? (parseDate(acquired).getFullYear() >= 2022 ? "Excellent" : parseDate(acquired).getFullYear() >= 2016 ? "Good" : "Fair");
    const noDocs = extra.documents !== undefined;
    const documents = noDocs
      ? extra.documents!
      : [
          doc(id, "Purchase Invoice", `${id}_invoice.pdf`, acquired, 1),
          ...(idx % 2 === 0 ? [doc(id, "Asset Photograph", `${id}_photo.jpg`, acquired, 2)] : []),
          ...(category === "Buildings and Facilities" || category === "Infrastructure" ? [doc(id, "Inspection Report", `${id}_inspection.pdf`, inService, 3)] : []),
        ];
    const a: Asset = {
      id, name, category, department: dept,
      description: extra.description ?? `${name} recorded in the ${dept} capital asset inventory.`,
      location: LOC[dept] ?? "Main Campus",
      responsible: OWNER[dept] ?? "Sarah Mitchell",
      serialNumber: `${prefixSerial}-${String(100000 + ((idx * 7919) % 899999))}`,
      condition,
      status: "Active",
      acquisitionDate: acquired,
      inServiceDate: inService,
      acquisitionCost: cost,
      additionalCosts: 0,
      salvageValue: salvage,
      usefulLifeYears: life,
      method,
      fundingSource: "General Fund",
      depreciatedThrough: postedThrough,
      documents,
      createdAt: `${acquired}T14:00:00Z`,
      updatedAt: `${acquired}T14:00:00Z`,
      ...extra,
    };
    if (method === "Declining Balance" && !a.decliningRate) a.decliningRate = 2;
    // nothing posted before the asset was in service
    if (parseDate(a.depreciatedThrough) < parseDate(inService)) a.depreciatedThrough = addMonthsEnd(inService, -1);
    return a;
  });
}

// ---------- City of Brookfield ----------
const GOV_POSTED = "2026-11-30";
const govRows: Row[] = [
  // Example records from the product brief
  ["AST-2024-001", "Municipal Administration Building", "Buildings and Facilities", "Administration", 4_500_000, "2024-02-12", 40, "Straight-Line", 450_000, { condition: "Excellent" }],
  ["AST-2024-002", "Riverside Bridge", "Infrastructure", "Transportation", 3_200_000, "2024-03-15", null, "Modified Approach", 0, { infraType: "Bridges", network: "Bridge Network", subsystem: "Major River Crossings", targetCondition: 70, description: "Two-span concrete girder bridge carrying Riverside Drive over the Brook River. Reconstructed 2024." }],
  ["AST-2024-003", "Public Works Excavator", "Machinery and Equipment", "Public Works", 185_000, "2024-01-22", 10, "Units of Production", 15_000, { totalUnits: 12_000, unitsUsed: 3_150, description: "Hydraulic crawler excavator used for utility trenching and storm repairs. Depreciated on engine hours." }],
  ["AST-2024-004", "Emergency Response Vehicle", "Vehicles", "Emergency Services", 92_000, "2024-04-10", 8, "Straight-Line", 8_000],
  ["AST-2024-005", "City Network Infrastructure", "Technology Assets", "Information Technology", 125_000, "2024-03-04", 7, "Straight-Line", 5_000],
  ["AST-2024-006", "Water Treatment Equipment", "Machinery and Equipment", "Water Utilities", 340_000, "2024-06-03", 15, "Straight-Line", 20_000, { fundingSource: "Grant", grantId: "GR-2025-01", grantAmount: 200_000 }],
  ["AST-2024-007", "Community Recreation Center", "Buildings and Facilities", "Parks and Recreation", 2_750_000, "2024-08-20", 40, "Straight-Line", 275_000, { fundingSource: "Capital Projects Fund" }],
  ["AST-2024-008", "Municipal Park Land", "Land", "Parks and Recreation", 850_000, "2024-05-30", null, "Non-Depreciable", 0],
  ["AST-2024-009", "Sports Court Lighting System", "Machinery and Equipment", "Parks and Recreation", 58_000, "2024-07-15", 15, "Straight-Line", 0],
  // Buildings
  ["AST-2011-001", "Fire Station No. 2", "Buildings and Facilities", "Emergency Services", 1_480_000, "2011-05-02", 40, "Straight-Line", 120_000],
  ["AST-2009-001", "Public Works Operations Facility", "Buildings and Facilities", "Public Works", 1_120_000, "2009-09-14", 40, "Straight-Line", 90_000, { condition: "Fair" }],
  ["AST-2015-001", "Public Library Annex", "Buildings and Facilities", "Administration", 780_000, "2015-04-01", 40, "Straight-Line", 60_000],
  ["AST-2017-001", "Transit Maintenance Garage", "Buildings and Facilities", "Transportation", 640_000, "2017-06-19", 30, "Straight-Line", 40_000, { impairmentFlag: true, condition: "Poor", description: "Bus maintenance garage. Roof structure damaged in the August 2026 windstorm; two of four bays out of service pending engineering review." }],
  ["AST-2019-001", "Salt Storage Dome", "Buildings and Facilities", "Public Works", 285_000, "2019-10-07", 25, "Straight-Line", 0],
  ["AST-2013-001", "City Hall Elevator Modernization", "Buildings and Facilities", "Administration", 340_000, "2013-05-06", 25, "Straight-Line", 0],
  // Land
  ["AST-2005-001", "City Hall Parcel", "Land", "Administration", 620_000, "2005-01-15", null, "Non-Depreciable", 0],
  ["AST-2012-001", "Northside Fire Station Parcel", "Land", "Emergency Services", 310_000, "2012-03-08", null, "Non-Depreciable", 0],
  ["AST-2018-001", "Eastgate Transit Center Parcel", "Land", "Transportation", 455_000, "2018-07-23", null, "Non-Depreciable", 0],
  // Vehicles
  ["AST-2022-001", "Fire Engine — Engine 2", "Vehicles", "Emergency Services", 685_000, "2022-01-18", 15, "Straight-Line", 35_000],
  ["AST-2021-001", "Aerial Ladder Truck", "Vehicles", "Emergency Services", 1_150_000, "2021-06-02", 20, "Straight-Line", 60_000],
  ["AST-2023-001", "Ambulance — Medic 14", "Vehicles", "Emergency Services", 248_000, "2023-03-27", 10, "Declining Balance", 15_000],
  ["AST-2020-001", "Tandem Axle Dump Truck", "Vehicles", "Public Works", 168_000, "2020-11-09", 10, "Straight-Line", 12_000],
  ["AST-2020-002", "Street Sweeper", "Vehicles", "Public Works", 245_000, "2020-04-14", 8, "Declining Balance", 15_000],
  ["AST-2023-002", "Hybrid Transit Bus #41", "Vehicles", "Transportation", 615_000, "2023-09-11", 12, "Straight-Line", 30_000, { fundingSource: "Grant", grantId: "GR-2023-01", grantAmount: 492_000 }],
  ["AST-2023-003", "Hybrid Transit Bus #42", "Vehicles", "Transportation", 615_000, "2023-09-11", 12, "Straight-Line", 30_000, { fundingSource: "Grant", grantId: "GR-2023-01", grantAmount: 492_000 }],
  ["AST-2025-001", "Police Patrol Vehicles (6 units)", "Vehicles", "Emergency Services", 312_000, "2025-02-03", 5, "Straight-Line", 30_000],
  ["AST-2019-002", "Parks Utility Truck", "Vehicles", "Parks and Recreation", 54_000, "2019-05-20", 8, "Straight-Line", 4_000],
  ["AST-2016-001", "Snow Plow Truck 7", "Vehicles", "Public Works", 142_000, "2016-12-05", 10, "Straight-Line", 10_000, { condition: "Fair" }],
  ["AST-2014-001", "Administrative Pool Sedan", "Vehicles", "Administration", 28_500, "2014-03-10", 6, "Straight-Line", 2_500, { condition: "Poor", status: "Pending Disposition" }],
  ["AST-2026-001", "Electric Utility Van", "Vehicles", "Public Works", 61_000, "2026-06-15", 8, "Straight-Line", 5_000],
  // Machinery and equipment
  ["AST-2018-002", "Wheel Loader", "Machinery and Equipment", "Public Works", 210_000, "2018-08-13", 12, "Units of Production", 20_000, { totalUnits: 15_000, unitsUsed: 9_800 }],
  ["AST-2021-002", "Backup Generator — Water Plant", "Machinery and Equipment", "Water Utilities", 128_000, "2021-02-22", 20, "Straight-Line", 8_000],
  ["AST-2022-002", "SCBA Breathing Apparatus Set", "Machinery and Equipment", "Emergency Services", 186_000, "2022-07-05", 10, "Straight-Line", 0, { fundingSource: "Grant", grantId: "GR-2022-01", grantAmount: 167_400 }],
  ["AST-2023-004", "Hydraulic Rescue Tool Set", "Machinery and Equipment", "Emergency Services", 74_000, "2023-11-14", 10, "Straight-Line", 0, { fundingSource: "Grant", grantId: "GR-2022-01", grantAmount: 74_000 }],
  ["AST-2017-002", "Pavement Line Striper", "Machinery and Equipment", "Transportation", 96_000, "2017-04-24", 10, "Declining Balance", 6_000],
  ["AST-2020-003", "Commercial Mower Fleet", "Machinery and Equipment", "Parks and Recreation", 88_000, "2020-03-30", 7, "Straight-Line", 5_000],
  ["AST-2025-002", "UV Disinfection System", "Machinery and Equipment", "Water Utilities", 410_000, "2025-05-19", 20, "Straight-Line", 20_000, { fundingSource: "Grant", grantId: "GR-2025-01", grantAmount: 328_000 }],
  ["AST-2026-002", "Playground Equipment — Maple Park", "Machinery and Equipment", "Parks and Recreation", 132_000, "2026-04-08", 15, "Straight-Line", 0, { fundingSource: "Grant", grantId: "GR-2024-02", grantAmount: 99_000 }],
  ["AST-2026-003", "Portable Message Boards (4)", "Machinery and Equipment", "Transportation", 46_000, "2026-10-20", null, "Straight-Line", 2_000, { status: "Under Review", description: "Trailer-mounted variable message signs for work zones. Useful life not yet assigned." }],
  ["AST-2015-002", "Traffic Signal Controller Cabinets", "Machinery and Equipment", "Transportation", 238_000, "2015-09-01", 15, "Straight-Line", 10_000],
  ["AST-2012-002", "Water Meter Reading Equipment", "Machinery and Equipment", "Water Utilities", 64_000, "2012-06-11", 10, "Straight-Line", 0, { condition: "Poor" }],
  ["AST-2018-003", "Fuel Dispensing System", "Machinery and Equipment", "Public Works", 118_000, "2018-04-02", 15, "Straight-Line", 5_000],
  ["AST-2016-002", "Radio Communication Tower Equipment", "Machinery and Equipment", "Emergency Services", 275_000, "2016-02-29", 15, "Straight-Line", 10_000],
  ["AST-2025-005", "Ice Resurfacing Machine", "Machinery and Equipment", "Parks and Recreation", 105_000, "2025-01-13", 10, "Straight-Line", 8_000, { fundingSource: "Grant", grantId: "GR-2024-02", grantAmount: 84_000 }],
  // Technology
  ["AST-2022-003", "Enterprise Server Cluster", "Technology Assets", "Information Technology", 214_000, "2022-10-17", 5, "Straight-Line", 4_000],
  ["AST-2023-005", "Computer-Aided Dispatch System", "Technology Assets", "Emergency Services", 390_000, "2023-05-08", 7, "Straight-Line", 0, { fundingSource: "Grant", grantId: "GR-2022-01", grantAmount: 312_000 }],
  ["AST-2021-003", "GIS Mapping Platform", "Technology Assets", "Public Works", 156_000, "2021-01-25", 5, "Straight-Line", 0],
  ["AST-2025-003", "Body-Worn Camera System", "Technology Assets", "Emergency Services", 168_000, "2025-08-12", 5, "Straight-Line", 0, { fundingSource: "Grant", grantId: "GR-2022-01", grantAmount: 134_400, documents: [] }],
  ["AST-2025-004", "Council Chamber AV System", "Technology Assets", "Administration", 72_000, "2025-11-03", 7, "Straight-Line", 2_000],
  ["AST-2026-004", "Storage Area Network Expansion", "Technology Assets", "Information Technology", 98_000, "2026-09-14", 5, "Straight-Line", 3_000, { depreciatedThrough: "2026-08-31" }],
  ["AST-2020-004", "Utility Billing System (Capitalized License)", "Technology Assets", "Water Utilities", 145_000, "2020-07-01", 7, "Straight-Line", 0],
  ["AST-2019-003", "Traffic Camera Network", "Technology Assets", "Transportation", 182_000, "2019-09-16", 8, "Straight-Line", 6_000],
  // Disposed — kept in the historical register
  ["AST-2010-001", "Transit Bus #22", "Vehicles", "Transportation", 410_000, "2010-04-05", 12, "Straight-Line", 20_000, { status: "Disposed", condition: "Poor", disposal: { date: "2025-09-30", method: "Sale", proceeds: 18_000, costs: 1_200 } }],
  ["AST-2015-003", "Patrol Vehicle — Unit 9", "Vehicles", "Emergency Services", 38_000, "2015-06-01", 5, "Straight-Line", 3_000, { status: "Disposed", condition: "Poor", disposal: { date: "2024-12-15", method: "Sale", proceeds: 2_500, costs: 300 } }],
  ["AST-2017-003", "Copier Fleet", "Technology Assets", "Administration", 42_000, "2017-01-09", 5, "Straight-Line", 0, { status: "Disposed", condition: "Poor", disposal: { date: "2026-03-31", method: "Retirement", proceeds: 0, costs: 450 } }],
  // Infrastructure (in addition to Riverside Bridge)
  ["AST-2008-001", "Downtown Road Network", "Infrastructure", "Transportation", 2_100_000, "2008-07-01", null, "Modified Approach", 0, { infraType: "Roads and Highways", network: "Street Network", subsystem: "Arterial & Collector Streets", targetCondition: 65 }],
  ["AST-2010-002", "Municipal Water Distribution Network", "Infrastructure", "Water Utilities", 1_850_000, "2010-01-04", 50, "Straight-Line", 0, { infraType: "Water Infrastructure", network: "Water System", subsystem: "Distribution Mains" }],
  ["AST-2011-002", "North District Sewer System", "Infrastructure", "Water Utilities", 1_200_000, "2011-07-01", 50, "Straight-Line", 0, { infraType: "Sewer Systems", network: "Wastewater System", subsystem: "Collection — North District" }],
  ["AST-2014-002", "Residential Streets — Zone A", "Infrastructure", "Transportation", 720_000, "2014-06-02", null, "Modified Approach", 0, { infraType: "Roads and Highways", network: "Street Network", subsystem: "Local Residential Streets", targetCondition: 65 }],
  ["AST-2016-003", "Elm Street Pedestrian Bridge", "Infrastructure", "Transportation", 480_000, "2016-08-15", null, "Modified Approach", 0, { infraType: "Bridges", network: "Bridge Network", subsystem: "Pedestrian Crossings", targetCondition: 70 }],
  ["AST-2019-004", "South Storm Drainage Network", "Infrastructure", "Public Works", 460_000, "2019-05-01", 40, "Straight-Line", 0, { infraType: "Sewer Systems", network: "Stormwater System", subsystem: "South Basin" }],
  ["AST-2013-002", "Water Storage Tower No. 3", "Infrastructure", "Water Utilities", 520_000, "2013-09-03", 50, "Straight-Line", 0, { infraType: "Water Infrastructure", network: "Water System", subsystem: "Storage" }],
  ["AST-2020-005", "Greenway Trail System", "Infrastructure", "Parks and Recreation", 310_000, "2020-06-01", 25, "Straight-Line", 0, { infraType: "Public Parks", network: "Parks & Trails", subsystem: "Multi-use Trails", fundingSource: "Grant", grantId: "GR-2021-01", grantAmount: 186_000 }],
  ["AST-2022-004", "Riverside Park Boardwalk", "Infrastructure", "Parks and Recreation", 240_000, "2022-05-16", 20, "Straight-Line", 0, { infraType: "Public Parks", network: "Parks & Trails", subsystem: "Waterfront Structures", fundingSource: "Grant", grantId: "GR-2021-01", grantAmount: 144_000 }],
  ["AST-2018-004", "Municipal Parking Structure", "Infrastructure", "Transportation", 860_000, "2018-03-01", 40, "Straight-Line", 40_000, { infraType: "Municipal Facilities", network: "Municipal Facilities", subsystem: "Parking" }],
  ["AST-2025-006", "Oak Avenue Culvert Replacement", "Infrastructure", "Public Works", 295_000, "2025-07-21", 50, "Straight-Line", 0, { infraType: "Roads and Highways", network: "Street Network", subsystem: "Drainage Structures", fundingSource: "Grant", grantId: "GR-2024-01", grantAmount: 236_000 }],
];

const govGrants: Grant[] = [
  grant("GR-2024-01", "Municipal Infrastructure Improvement Grant", "State Infrastructure Assistance Office", "Local Infrastructure Program", 1_250_000, "2024-07-01", "2027-06-30", "Active",
    ["Assets must remain in public infrastructure use for their useful life.", "Federal/state share must be repaid if disposed before 2034 without approval."],
    ["Executed grant agreement", "Construction invoices", "Engineer's certification of completion"]),
  grant("GR-2022-01", "Emergency Response Modernization Grant", "Federal Emergency Preparedness Program", "Assistance to Emergency Responders", 900_000, "2022-04-01", "2026-12-31", "Active",
    ["Equipment must be used for emergency response purposes.", "Disposition of items with fair market value over $5,000 requires grantor notice.", "Annual equipment inventory must be certified."],
    ["Award letter", "Procurement documentation", "Annual inventory certification", "Vendor invoices"]),
  grant("GR-2023-01", "Public Transportation Enhancement Grant", "Federal Transit Capital Program", "Bus and Bus Facilities", 1_200_000, "2023-01-15", "2027-01-14", "Active",
    ["Grantor retains a federal interest in vehicles for their useful life (12 years).", "Vehicles may not be transferred without written approval."],
    ["Grant agreement", "Vehicle titles", "Useful-life tracking log"]),
  grant("GR-2024-02", "Community Development Equipment Grant", "Community Development Block Program", "Public Facilities & Improvements", 250_000, "2024-10-01", "2027-09-30", "Active",
    ["Equipment must serve low- and moderate-income areas.", "Program income from disposition must be returned to the program."],
    ["Subrecipient agreement", "Environmental review record", "Invoices"]),
  grant("GR-2025-01", "Clean Water Infrastructure Grant", "State Water Pollution Control Fund", "Drinking Water Improvements", 600_000, "2024-05-01", "2027-04-30", "Active",
    ["Equipment must remain in service at the water treatment plant.", "Disposition requires a state-approved replacement plan."],
    ["Grant agreement", "Engineering plans", "Final inspection report"]),
  grant("GR-2021-01", "Parks and Trails Development Grant", "State Recreation Trails Program", "Trail Development", 400_000, "2020-03-01", "2025-06-30", "Closed",
    ["Trail must remain open for public recreational use for 25 years."],
    ["Project agreement", "Final reimbursement request", "Closeout report"]),
  grant("GR-2026-01", "Bridge Preservation Grant", "State Infrastructure Assistance Office", "Bridge Preservation", 350_000, "2027-01-01", "2028-12-31", "Pending",
    ["Funds restricted to preservation of bridges rated below target condition."],
    ["Application", "Bridge inspection reports"]),
];

function grant(id: string, name: string, funder: string, program: string, award: number, start: string, end: string, status: Grant["status"], restrictions: string[], docs: string[]): Grant {
  return {
    id, name, funder, program, award, startDate: start, endDate: end, status,
    restrictions: restrictions.map((t, i) => ({ id: `${id}-R${i + 1}`, text: t, reviewDate: i === 0 ? addMonthsEnd(end, -6) : undefined })),
    requiredDocs: docs,
    dispositionConditions: "Before disposing of any asset purchased with these funds, obtain written grantor instructions. Proceeds attributable to the grant share may need to be returned or reinvested in the program.",
    documents: [{ id: `${id}-D1`, name: `${id}_award_letter.pdf`, kind: "Grant Document", size: 420_000, uploadedAt: `${start}T15:00:00Z`, uploadedBy: "Emily Carter" }],
    history: [{ date: `${start}T15:00:00Z`, text: "Grant record created", user: "Emily Carter" }],
  };
}

function assessment(assetId: string, date: string, score: number, spend: number, est: number, assessor: string, notes: string): ConditionAssessment {
  const rating: Condition = score >= 85 ? "Excellent" : score >= 70 ? "Good" : score >= 55 ? "Fair" : "Poor";
  return { id: `CA-${assetId.slice(4)}-${date.slice(0, 7)}`, assetId, date, score, rating, assessor, method: assetId === "AST-2024-002" || assetId === "AST-2016-003" ? "Bridge Condition Index (biennial/annual inspection)" : "Pavement Condition Index (PCI) survey", notes, preservationSpend: spend, estimatedPreservation: est };
}

const govAssessments: ConditionAssessment[] = [
  assessment("AST-2024-002", "2024-05-20", 93, 0, 25_000, "Hanson Bridge Engineering", "Post-reconstruction baseline inspection."),
  assessment("AST-2024-002", "2025-05-18", 84, 32_000, 40_000, "Hanson Bridge Engineering", "Minor deck cracking; joint seals replaced."),
  assessment("AST-2024-002", "2026-05-12", 72, 21_000, 95_000, "Hanson Bridge Engineering", "Accelerated scour at pier 1. Condition approaching established target of 70."),
  assessment("AST-2008-001", "2020-04-10", 74, 310_000, 300_000, "City Engineering Division", "Triennial PCI survey, 42 lane-miles."),
  assessment("AST-2008-001", "2023-04-14", 71, 295_000, 320_000, "City Engineering Division", "Mill and overlay on 6 segments."),
  assessment("AST-2008-001", "2026-03-30", 68, 340_000, 345_000, "City Engineering Division", "Condition above target; maintain resurfacing schedule."),
  assessment("AST-2014-002", "2020-04-10", 70, 90_000, 110_000, "City Engineering Division", "Baseline under modified approach."),
  assessment("AST-2014-002", "2023-04-14", 66, 85_000, 125_000, "City Engineering Division", "Preservation spending below estimate."),
  assessment("AST-2014-002", "2026-03-30", 63, 70_000, 140_000, "City Engineering Division", "Assessed condition below established target of 65."),
  assessment("AST-2016-003", "2023-09-12", 81, 12_000, 15_000, "Hanson Bridge Engineering", "Good condition; repaint railings."),
  assessment("AST-2016-003", "2025-09-10", 78, 9_000, 18_000, "Hanson Bridge Engineering", "Next inspection due September 2026."),
];

// ---------- Lakeview Community Services (nonprofit) ----------
const NP_POSTED = "2026-11-30";
const npRows: Row[] = [
  ["LCS-2016-001", "Lakeview Health Center Building", "Buildings and Facilities", "Clinical Services", 2_350_000, "2016-08-01", 40, "Straight-Line", 200_000],
  ["LCS-2016-002", "Health Center Land", "Land", "Facilities", 380_000, "2016-08-01", null, "Non-Depreciable", 0],
  ["LCS-2021-001", "Youth Center Renovation", "Buildings and Facilities", "Youth Programs", 640_000, "2021-09-15", 30, "Straight-Line", 0, { fundingSource: "Grant", grantId: "NG-2021-01", grantAmount: 400_000 }],
  ["LCS-2022-001", "Mobile Health Clinic Van", "Vehicles", "Community Outreach", 285_000, "2022-03-07", 10, "Straight-Line", 20_000, { fundingSource: "Grant", grantId: "NG-2022-01", grantAmount: 228_000 }],
  ["LCS-2023-001", "Wheelchair-Accessible Transport Van", "Vehicles", "Community Outreach", 78_000, "2023-06-12", 7, "Declining Balance", 6_000],
  ["LCS-2020-001", "Digital X-Ray System", "Machinery and Equipment", "Clinical Services", 165_000, "2020-02-18", 10, "Straight-Line", 10_000],
  ["LCS-2024-001", "Dental Operatory Equipment (4 chairs)", "Machinery and Equipment", "Clinical Services", 132_000, "2024-01-29", 10, "Straight-Line", 6_000, { fundingSource: "Donation" }],
  ["LCS-2019-001", "Commercial Kitchen Equipment", "Machinery and Equipment", "Youth Programs", 58_000, "2019-10-21", 12, "Straight-Line", 3_000],
  ["LCS-2023-002", "Electronic Health Record System", "Technology Assets", "Information Technology", 210_000, "2023-01-09", 5, "Straight-Line", 0],
  ["LCS-2025-001", "Network & Wi-Fi Upgrade", "Technology Assets", "Information Technology", 64_000, "2025-08-04", 5, "Straight-Line", 0],
  ["LCS-2018-001", "Building HVAC Replacement", "Buildings and Facilities", "Facilities", 196_000, "2018-05-14", 20, "Straight-Line", 0],
  ["LCS-2026-001", "Telehealth Carts (6)", "Technology Assets", "Clinical Services", 48_000, "2026-08-24", 5, "Straight-Line", 0, { fundingSource: "Grant", grantId: "NG-2022-01", grantAmount: 48_000 }],
  ["LCS-2017-001", "Outreach Hub Parking Lot", "Buildings and Facilities", "Community Outreach", 112_000, "2017-07-10", 15, "Straight-Line", 0],
  ["LCS-2021-002", "Laboratory Analyzer", "Machinery and Equipment", "Clinical Services", 94_000, "2021-11-01", 7, "Straight-Line", 4_000],
];
const npGrants: Grant[] = [
  grant("NG-2021-01", "Youth Facilities Capital Grant", "Miami Valley Community Foundation", "Capital Projects", 450_000, "2021-01-01", "2026-12-31", "Active",
    ["Facility must be used for youth programming for 10 years."], ["Grant agreement", "Construction invoices"]),
  grant("NG-2022-01", "Community Health Access Grant", "Regional Health Equity Fund", "Mobile & Telehealth Services", 320_000, "2022-01-01", "2027-12-31", "Active",
    ["Equipment restricted to serving uninsured and underinsured residents."], ["Award letter", "Quarterly utilization reports"]),
];

// ---------- Audit, compliance, notifications ----------
function govAudit(): AuditEntry[] {
  const e = (id: number, ts: string, user: string, action: AuditEntry["action"], rt: AuditEntry["recordType"], rid: string, desc: string, dept?: string, changes?: AuditEntry["changes"]): AuditEntry =>
    ({ id: `AUD-${String(id).padStart(5, "0")}`, timestamp: ts, user, action, recordType: rt, recordId: rid, description: desc, department: dept, changes });
  return [
    e(10024, "2026-12-11T13:41:00Z", "Sarah Mitchell", "Created", "Asset", "AST-2026-004", "Registered a new asset: Storage Area Network Expansion", "Information Technology", [{ field: "Status", from: "—", to: "Active" }, { field: "Acquisition Cost", from: "—", to: "$98,000" }]),
    e(10023, "2026-12-10T20:15:00Z", "James Anderson", "Updated", "Asset", "AST-2018-002", "Updated meter reading and useful life on Wheel Loader", "Public Works", [{ field: "Units Used (hours)", from: "9,420", to: "9,800" }, { field: "Useful Life", from: "10 years", to: "12 years" }]),
    e(10022, "2026-12-10T16:02:00Z", "Emily Carter", "Reviewed", "Compliance", "CMP-007", "Completed depreciation review for November 2026", "Finance"),
    e(10021, "2026-12-09T19:30:00Z", "Sarah Mitchell", "Approved", "Disposition", "DSP-2026-002", "Approved disposition of Copier Fleet (retirement)", "Administration", [{ field: "Status", from: "Pending Review", to: "Approved" }]),
    e(10020, "2026-12-09T15:12:00Z", "Michael Roberts", "Generated", "Report", "RPT-capital-note-2025", "Generated Capital Asset Note Disclosures (FY 2025)", "Finance"),
    e(10019, "2026-12-08T14:00:00Z", "Emily Carter", "Ran", "Depreciation", "RUN-2026-11", "Posted depreciation for period ending Nov 30, 2026", "Finance"),
    e(10018, "2026-12-05T18:20:00Z", "James Anderson", "Updated", "Asset", "AST-2017-001", "Flagged impairment indicator on Transit Maintenance Garage", "Transportation", [{ field: "Impairment Indicator", from: "No", to: "Yes" }, { field: "Condition", from: "Good", to: "Poor" }]),
    e(10017, "2026-12-03T17:45:00Z", "Priya Shah", "Created", "Asset", "AST-2026-003", "Registered Portable Message Boards (4) as draft for review", "Transportation", [{ field: "Status", from: "—", to: "Under Review" }]),
    e(10016, "2026-11-25T16:10:00Z", "Sarah Mitchell", "Updated", "Grant", "GR-2022-01", "Added restriction: annual equipment inventory certification", "Emergency Services", [{ field: "Restrictions", from: "2 items", to: "3 items" }]),
    e(10015, "2026-11-20T21:05:00Z", "Daniel Brooks", "Invited", "User", "usr-marcus", "Invited Marcus Lee as Asset Manager", "Administration"),
    e(10014, "2026-11-18T15:33:00Z", "James Anderson", "Updated", "Asset", "AST-2024-004", "Assigned Emergency Response Vehicle to Station 2", "Emergency Services", [{ field: "Location", from: "Fleet Services", to: "Fire Station No. 2, 300 Oak Street" }]),
    e(10013, "2026-11-12T14:00:00Z", "Emily Carter", "Ran", "Depreciation", "RUN-2026-10", "Posted depreciation for period ending Oct 31, 2026", "Finance"),
    e(10012, "2026-11-04T19:48:00Z", "Michael Roberts", "Exported", "Report", "RPT-register-2026", "Exported Fixed Asset Register (CSV)", "Finance"),
    e(10011, "2026-10-28T16:25:00Z", "James Anderson", "Created", "Assessment", "CA-2008-001", "Uploaded PCI survey for Downtown Road Network", "Transportation"),
    e(10010, "2026-10-14T13:10:00Z", "Emily Carter", "Ran", "Depreciation", "RUN-2026-09", "Posted depreciation for period ending Sep 30, 2026", "Finance"),
    e(10009, "2026-09-30T20:40:00Z", "Sarah Mitchell", "Completed", "Disposition", "DSP-2025-001", "Completed sale of Transit Bus #22", "Transportation", [{ field: "Status", from: "Approved", to: "Completed" }, { field: "Proceeds", from: "—", to: "$18,000" }]),
    e(10008, "2026-09-02T17:15:00Z", "James Anderson", "Updated", "Asset", "AST-2026-002", "Linked Playground Equipment to Community Development Equipment Grant", "Parks and Recreation", [{ field: "Funding Source", from: "General Fund", to: "Grant" }, { field: "Grant", from: "—", to: "GR-2024-02" }]),
    e(10007, "2026-08-21T15:05:00Z", "Priya Shah", "Updated", "Asset", "AST-2025-002", "Updated salvage value on UV Disinfection System", "Water Utilities", [{ field: "Salvage Value", from: "$15,000", to: "$20,000" }]),
    e(10006, "2026-07-30T18:50:00Z", "Sarah Mitchell", "Updated", "Settings", GOV_ID, "Changed capitalization threshold", "Finance", [{ field: "Capitalization Threshold", from: "$2,500", to: "$5,000" }]),
    e(10005, "2026-06-15T16:30:00Z", "James Anderson", "Created", "Asset", "AST-2026-001", "Registered a new asset: Electric Utility Van", "Public Works"),
    e(10004, "2026-05-12T19:00:00Z", "James Anderson", "Created", "Assessment", "CA-2024-002", "Recorded Riverside Bridge condition assessment (score 72)", "Transportation"),
    e(10003, "2026-04-08T14:20:00Z", "James Anderson", "Created", "Asset", "AST-2026-002", "Registered a new asset: Playground Equipment — Maple Park", "Parks and Recreation"),
    e(10002, "2026-03-31T20:00:00Z", "Sarah Mitchell", "Completed", "Disposition", "DSP-2026-002", "Retired Copier Fleet", "Administration"),
    e(10001, "2026-02-10T15:45:00Z", "Michael Roberts", "Generated", "Report", "RPT-capital-note-2025", "Generated FY 2025 capital asset disclosure for audit fieldwork", "Finance"),
  ];
}

function govCompliance(): ComplianceItem[] {
  const c = (id: string, title: string, category: ComplianceItem["category"], status: ComplianceItem["status"], severity: ComplianceItem["severity"], dept: string, due: string, detail: string, extra: Partial<ComplianceItem> = {}): ComplianceItem =>
    ({ id, title, category, status, severity, department: dept, dueDate: due, detail, notes: [], ...extra });
  return [
    c("CMP-001", "Missing useful life for recently acquired equipment", "Missing useful-life information", "Requires Attention", "High", "Transportation", "2026-12-31", "Portable Message Boards (4) were registered without an estimated useful life, so depreciation cannot be calculated for the open period.", { assetId: "AST-2026-003", reviewer: "Emily Carter" }),
    c("CMP-002", "Infrastructure condition assessment past its review date", "Infrastructure condition assessments", "Requires Attention", "High", "Transportation", "2026-09-30", "Elm Street Pedestrian Bridge was due for inspection in September 2026. Modified-approach reporting relies on current condition assessments.", { assetId: "AST-2016-003", reviewer: "James Anderson" }),
    c("CMP-003", "Grant-funded asset missing supporting documentation", "Supporting documentation", "Requires Attention", "Medium", "Emergency Services", "2027-01-15", "Body-Worn Camera System has no purchase invoice or grant document on file. The grant requires procurement documentation for each equipment purchase.", { assetId: "AST-2025-003", grantId: "GR-2022-01" }),
    c("CMP-004", "Asset impairment indicator requiring financial review", "Impairment review indicators", "Pending Review", "High", "Transportation", "2027-01-31", "Windstorm damage took two of four bays out of service at the Transit Maintenance Garage. Evaluate whether a significant, unexpected decline in service utility has occurred.", { assetId: "AST-2017-001", reviewer: "Sarah Mitchell" }),
    c("CMP-005", "Asset disposal awaiting authorization", "Asset registration completeness", "Pending Review", "Low", "Administration", "2026-12-20", "Disposition request for Administrative Pool Sedan is pending Finance Director approval.", { assetId: "AST-2014-001" }),
    c("CMP-006", "Assessed condition below established target", "Infrastructure condition assessments", "Requires Attention", "High", "Transportation", "2027-03-31", "Residential Streets — Zone A assessed at 63 against an established target of 65. Review whether the modified approach remains supportable for this subsystem and document disclosure considerations.", { assetId: "AST-2014-002" }),
    c("CMP-007", "Monthly depreciation review — November 2026", "Depreciation configuration", "Reviewed", "Low", "Finance", "2026-12-10", "November depreciation run reviewed and reconciled to the general ledger.", { reviewer: "Emily Carter", notes: [{ date: "2026-12-10T16:02:00Z", user: "Emily Carter", text: "Reconciled to GL account 1890. No variances." }] }),
    c("CMP-008", "New asset awaiting first depreciation calculation", "Depreciation configuration", "Pending Review", "Medium", "Information Technology", "2026-12-31", "Storage Area Network Expansion was placed in service in September but depreciation has not been posted.", { assetId: "AST-2026-004" }),
    c("CMP-009", "Federal interest tracking on transit buses", "Grant-funded asset restrictions", "Reviewed", "Medium", "Transportation", "2026-11-30", "Confirmed buses #41 and #42 remain in service and titled with the grantor's interest noted.", { grantId: "GR-2023-01", reviewer: "Sarah Mitchell" }),
    c("CMP-010", "FY 2026 capital asset note disclosure preparation", "Capital asset disclosure preparation", "Pending Review", "Medium", "Finance", "2027-02-28", "Prepare capital asset rollforward and note disclosures for the FY 2026 annual comprehensive financial report.", { reviewer: "Sarah Mitchell" }),
    c("CMP-011", "Annual physical inventory reconciliation", "Asset registration completeness", "Reviewed", "Low", "Public Works", "2026-10-31", "Physical inventory of Public Works assets reconciled to the register.", { reviewer: "James Anderson" }),
    c("CMP-012", "Intangible right-to-use lease assets", "Asset registration completeness", "Not Applicable", "Low", "Finance", "2026-12-31", "No lease arrangements meet the threshold for this reporting period."),
  ];
}

function govNotifications(): AppNotification[] {
  const n = (id: string, title: string, body: string, category: AppNotification["category"], date: string, read: boolean, href?: string): AppNotification => ({ id, title, body, category, date, read, href });
  return [
    n("NTF-1", "Monthly depreciation review is due", "December 2026 depreciation has not been posted. Run depreciation before closing the period.", "Depreciation", "2026-12-11T13:00:00Z", false, "/depreciation"),
    n("NTF-2", "Riverside Bridge condition assessment requires attention", "Latest assessed condition (72) is approaching the established target (70).", "Infrastructure", "2026-12-10T15:00:00Z", false, "/infrastructure/AST-2024-002"),
    n("NTF-3", "New grant-funded asset has been registered", "Playground Equipment — Maple Park was linked to the Community Development Equipment Grant.", "Grants", "2026-12-09T18:00:00Z", false, "/assets/AST-2026-002"),
    n("NTF-4", "Asset disposition request awaits approval", "Administrative Pool Sedan — sale requested by James Anderson.", "Dispositions", "2026-12-08T14:00:00Z", true, "/dispositions"),
    n("NTF-5", "Capital asset report has been generated", "Capital Asset Note Disclosures (FY 2025) generated by Michael Roberts.", "Reports", "2026-12-09T15:12:00Z", true, "/reports"),
    n("NTF-6", "Grant restriction review upcoming", "Emergency Response Modernization Grant ends Dec 31, 2026. Review restrictions before closeout.", "Grants", "2026-12-02T15:00:00Z", true, "/grants/GR-2022-01"),
    n("NTF-7", "Impairment indicator flagged", "Transit Maintenance Garage was flagged for impairment review.", "Compliance", "2026-12-05T18:20:00Z", false, "/compliance"),
  ];
}

// ---------- Depreciation runs (derived) ----------
function deriveRuns(assets: Asset[], lastPeriod: string, count: number, user: string): DepreciationRun[] {
  const runs: DepreciationRun[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const p = addMonthsEnd(lastPeriod, -i);
    const prev = addMonthsEnd(p, -1);
    let amount = 0, n = 0;
    for (const a of assets) {
      if (!isDepreciable(a.method) || !onBooks(a, p) || parseDate(a.depreciatedThrough) < parseDate(p)) continue;
      const d = postedAccumulated(a, p) - postedAccumulated(a, prev);
      if (d > 0) { amount += d; n++; }
    }
    const d = parseDate(p);
    runs.push({
      id: `RUN-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      periodEnd: p, label: d.toLocaleString("en-US", { month: "long", year: "numeric" }),
      runAt: `${addMonthsEnd(p, 1).slice(0, 8)}08T14:00:00Z`, runBy: user, assetCount: n, amount: Math.round(amount * 100) / 100, skipped: 0, scope: "All departments",
    });
  }
  return runs;
}

function govDispositions(): Disposition[] {
  return [
    { id: "DSP-2026-003", assetId: "AST-2014-001", reason: "Vehicle has exceeded its useful life and repair costs exceed value.", method: "Sale", proposedDate: "2026-12-20", proceeds: 3_200, costs: 250, status: "Pending Review", grantReviewAcknowledged: true, requestedBy: "James Anderson", createdAt: "2026-12-08T14:00:00Z",
      history: [{ date: "2026-12-06T14:00:00Z", status: "Draft", user: "James Anderson" }, { date: "2026-12-08T14:00:00Z", status: "Pending Review", user: "James Anderson", note: "Submitted for approval." }] },
    { id: "DSP-2026-002", assetId: "AST-2017-003", reason: "Copier lease program replaced owned copiers.", method: "Retirement", proposedDate: "2026-03-31", proceeds: 0, costs: 450, status: "Completed", grantReviewAcknowledged: true, requestedBy: "Daniel Brooks", createdAt: "2026-03-02T14:00:00Z",
      history: [{ date: "2026-03-02T14:00:00Z", status: "Draft", user: "Daniel Brooks" }, { date: "2026-03-03T14:00:00Z", status: "Pending Review", user: "Daniel Brooks" }, { date: "2026-03-20T14:00:00Z", status: "Approved", user: "Sarah Mitchell" }, { date: "2026-03-31T20:00:00Z", status: "Completed", user: "Sarah Mitchell" }] },
    { id: "DSP-2025-001", assetId: "AST-2010-001", reason: "Bus retired from revenue service after replacement by hybrid fleet.", method: "Sale", proposedDate: "2025-09-30", proceeds: 18_000, costs: 1_200, status: "Completed", grantReviewAcknowledged: true, requestedBy: "Marcus Lee", createdAt: "2025-08-15T14:00:00Z",
      history: [{ date: "2025-08-15T14:00:00Z", status: "Draft", user: "Marcus Lee" }, { date: "2025-08-18T14:00:00Z", status: "Pending Review", user: "Marcus Lee" }, { date: "2025-09-05T14:00:00Z", status: "Approved", user: "Sarah Mitchell" }, { date: "2025-09-30T20:40:00Z", status: "Completed", user: "Sarah Mitchell" }] },
    { id: "DSP-2024-001", assetId: "AST-2015-003", reason: "End of patrol service life.", method: "Sale", proposedDate: "2024-12-15", proceeds: 2_500, costs: 300, status: "Completed", grantReviewAcknowledged: true, requestedBy: "James Anderson", createdAt: "2024-11-20T14:00:00Z",
      history: [{ date: "2024-11-20T14:00:00Z", status: "Pending Review", user: "James Anderson" }, { date: "2024-12-01T14:00:00Z", status: "Approved", user: "Sarah Mitchell" }, { date: "2024-12-15T14:00:00Z", status: "Completed", user: "Sarah Mitchell" }] },
  ].map((d) => withSnapshot(d as Disposition));
}

let snapshotAssets: Asset[] = [];
function withSnapshot(d: Disposition): Disposition {
  const a = snapshotAssets.find((x) => x.id === d.assetId);
  if (!a || d.status !== "Completed") return d;
  const cost = a.acquisitionCost + a.additionalCosts;
  const acc = postedAccumulated(a, a.disposal?.date ?? d.proposedDate);
  const nbv = cost - acc;
  return { ...d, snapshot: { cost, accumulated: acc, nbv, gainLoss: d.proceeds - d.costs - nbv } };
}

export function buildGovData(): OrgData {
  const assets = build(govRows, GOV_POSTED, "CB");
  // Disposed assets stop depreciating at disposal.
  for (const a of assets) if (a.disposal) a.depreciatedThrough = addMonthsEnd(a.disposal.date, 0);
  snapshotAssets = assets;
  return {
    org: organizations[0], assets, assessments: govAssessments, grants: govGrants, dispositions: govDispositions(),
    runs: deriveRuns(assets, GOV_POSTED, 12, "Emily Carter"), compliance: govCompliance(), audit: govAudit(),
    notifications: govNotifications(), reports: [
      { id: "GEN-1", reportKey: "capital-note", title: "Capital Asset Note Disclosures", fiscalYear: 2025, generatedAt: "2026-12-09T15:12:00Z", generatedBy: "Michael Roberts" },
      { id: "GEN-2", reportKey: "register", title: "Fixed Asset Register", fiscalYear: 2026, generatedAt: "2026-11-04T19:48:00Z", generatedBy: "Michael Roberts" },
    ],
  };
}

export function buildNpData(): OrgData {
  const assets = build(npRows, NP_POSTED, "LC");
  return {
    org: organizations[1], assets, assessments: [], grants: npGrants, dispositions: [],
    runs: deriveRuns(assets, NP_POSTED, 12, "Kevin Park"),
    compliance: [
      { id: "NCM-001", title: "Donated equipment fair value documentation", category: "Supporting documentation", status: "Requires Attention", severity: "Medium", department: "Clinical Services", dueDate: "2026-12-31", detail: "Dental Operatory Equipment was contributed; retain documentation supporting its recorded fair value at contribution.", assetId: "LCS-2024-001", notes: [] },
      { id: "NCM-002", title: "Long-lived asset impairment screening (ASC 360)", category: "Impairment review indicators", status: "Pending Review", severity: "Low", department: "Facilities", dueDate: "2027-06-30", detail: "Annual screening for events or changes in circumstances indicating carrying amounts may not be recoverable.", notes: [] },
      { id: "NCM-003", title: "Youth Facilities grant restriction period", category: "Grant-funded asset restrictions", status: "Reviewed", severity: "Low", department: "Youth Programs", dueDate: "2026-10-31", detail: "Facility continues to be used for youth programming.", grantId: "NG-2021-01", reviewer: "Angela Ruiz", notes: [] },
    ],
    audit: [
      { id: "AUD-20003", timestamp: "2026-12-08T15:00:00Z", user: "Kevin Park", action: "Ran", recordType: "Depreciation", recordId: "RUN-2026-11", description: "Posted depreciation for period ending Nov 30, 2026", department: "Finance" },
      { id: "AUD-20002", timestamp: "2026-08-24T15:00:00Z", user: "Angela Ruiz", action: "Created", recordType: "Asset", recordId: "LCS-2026-001", description: "Registered a new asset: Telehealth Carts (6)", department: "Clinical Services" },
      { id: "AUD-20001", timestamp: "2026-07-01T15:00:00Z", user: "Angela Ruiz", action: "Updated", recordType: "Settings", recordId: NP_ID, description: "Opened fiscal year 2026–27", department: "Finance" },
    ],
    notifications: [
      { id: "NNT-1", title: "Monthly depreciation review is due", body: "December 2026 depreciation has not been posted.", category: "Depreciation", date: "2026-12-11T13:00:00Z", read: false, href: "/depreciation" },
    ],
    reports: [],
  };
}

export function emptyOrgData(org: Organization): OrgData {
  return { org, assets: [], assessments: [], grants: [], dispositions: [], runs: [], compliance: [], audit: [], notifications: [], reports: [] };
}

export const infraTypes: InfraType[] = ["Roads and Highways", "Bridges", "Water Infrastructure", "Sewer Systems", "Public Parks", "Municipal Facilities"];
