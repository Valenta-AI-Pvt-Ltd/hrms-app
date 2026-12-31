import type { RuleCode, RuleValue } from "./rules"

// The legal rules we ship. The migration payroll_rules has the same rows, and a test compares them.
// A new rate is a new row in a new migration: never change a row that somebody may have used.
type Row = { [C in RuleCode]: { id: string; code: C; state: string | null; from: string; to: string | null; value: RuleValue<C>; sourceName: string; sourceUrl: string; official: boolean } }[RuleCode]
export const READ_ON = "2026-12-31"

const epf = { employeeRate: "0.12", employerRate: "0.12", pensionRate: "0.0833", insuranceRate: "0.005", adminRate: "0.005" }
const surcharge = [{ above: "5000000", rate: "0.10" }, { above: "10000000", rate: "0.15" }, { above: "20000000", rate: "0.25" }]

export const RULE_DATA: Row[] = [
  {
    // Older months were not researched, so there is no rule for them
    id: "EPF:2026-04-01", code: "EPF", state: null, from: "2026-04-01", to: "2026-09-16", value: { ceiling: "15000", ...epf }, official: false,
    sourceName: "Ceiling before the gazette S.O. 5109(E). Rates: IndianHRM", sourceUrl: "https://www.indianhrm.com/payroll-compliance-updates/sc-epfo-pf-ceiling",
  },
  {
    id: "EPF:2026-09-17", code: "EPF", state: null, from: "2026-09-17", to: null, value: { ceiling: "25000", ...epf }, official: false,
    sourceName: "Ceiling: gazette S.O. 5109(E), read in a copy on a private website. Rates: IndianHRM", sourceUrl: "https://lexbuddy.com/admin/attachments/documents/PF_Wage_Ceiling_25000_Gazette_Notification.pdf",
  },
  {
    id: "ESI:2026-04-01", code: "ESI", state: null, from: "2026-04-01", to: null, official: false,
    value: { employeeRate: "0.0075", employerRate: "0.0325", wageLimit: "21000", wageLimitDisability: "25000", noEmployeeShareUpToDaily: "176" },
    sourceName: "Rates and daily limit: ESIC. Wage limits: Incorpx, not official", sourceUrl: "https://www.esic.gov.in/contribution",
  },
  {
    id: "PT:MH:2023-04-01", code: "PT", state: "MH", from: "2023-04-01", to: null, official: true,
    value: {
      male: [{ upTo: "7500", amount: "0" }, { upTo: "10000", amount: "175" }, { upTo: null, amount: "200", february: "300" }],
      female: [{ upTo: "25000", amount: "0" }, { upTo: null, amount: "200", february: "300" }],
    },
    sourceName: "Maharashtra GST department, rate schedule from 1 April 2023", sourceUrl: "https://www.mahagst.gov.in/public/uploads/mvatservices/1761635685PT%20Rate%20Schedule%20updated_0%20(01.04.2023)_0.pdf",
  },
  {
    // One tax year only: the next budget can change it
    id: "TDS:2026-27", code: "TDS", state: null, from: "2026-04-01", to: "2027-03-31", official: false,
    value: {
      new: {
        slabs: [{ upTo: "400000", rate: "0" }, { upTo: "800000", rate: "0.05" }, { upTo: "1200000", rate: "0.10" }, { upTo: "1600000", rate: "0.15" }, { upTo: "2000000", rate: "0.20" }, { upTo: "2400000", rate: "0.25" }, { upTo: null, rate: "0.30" }],
        standardDeduction: "75000", rebate: { incomeUpTo: "1200000", most: "60000", nearLimit: true }, surcharge,
      },
      old: {
        slabs: [{ upTo: "250000", rate: "0" }, { upTo: "500000", rate: "0.05" }, { upTo: "1000000", rate: "0.20" }, { upTo: null, rate: "0.30" }],
        standardDeduction: "50000", rebate: { incomeUpTo: "500000", most: "12500", nearLimit: false }, surcharge: [...surcharge, { above: "50000000", rate: "0.37" }], underAge: 60,
      },
      cess: "0.04",
    },
    sourceName: "Income Tax portal, page for the year before. No change in 2026-27: not official", sourceUrl: "https://www.incometax.gov.in/iec/foportal/help/individual/return-applicable-1",
  },
  {
    // One tax year only, as the income tax
    id: "SAVINGS:2026-27", code: "SAVINGS", state: null, from: "2026-04-01", to: "2027-03-31", official: false,
    value: {
      investments: "150000", nps: "50000", health: "25000", healthSenior: "50000", homeLoan: "200000",
      hra: { rentAbove: "0.10", rateCities: "0.50", rateOther: "0.40", cities: ["Mumbai", "Delhi", "Kolkata", "Chennai", "Bengaluru", "Hyderabad", "Pune", "Ahmedabad"] },
    },
    sourceName: "Limits: Taxmann. HRA and home loan: other private websites", sourceUrl: "https://www.taxmann.com/post/blog/deductions-under-income-tax-act",
  },
  {
    id: "GRATUITY:2025-11-21", code: "GRATUITY", state: null, from: "2025-11-21", to: null, official: false,
    value: { daysPerYear: "15", monthDays: "26", minYears: 5, fixedTermYears: 1, roundUpMonths: 6, limit: "2000000" },
    sourceName: "Private website on the labour codes. Part years: as in the earlier law, not checked", sourceUrl: "https://caakhilesh.in/blog/new-labour-codes-salary-gratuity-leave-overtime-what-changed/",
  },
]
