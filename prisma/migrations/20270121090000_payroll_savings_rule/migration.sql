-- Tax savings in the old regime. The same row is in lib/payroll/rule-data.ts, and a test compares them.
INSERT INTO "statutory_rules" ("id", "code", "state", "effectiveFrom", "effectiveTo", "value", "sourceName", "sourceUrl", "readOn", "official") VALUES
  ('SAVINGS:2026-27', 'SAVINGS', NULL, '2026-04-01', '2027-03-31', '{"investments":"150000","nps":"50000","health":"25000","healthSenior":"50000","homeLoan":"200000","hra":{"rentAbove":"0.10","rateCities":"0.50","rateOther":"0.40","cities":["Mumbai","Delhi","Kolkata","Chennai","Bengaluru","Hyderabad","Pune","Ahmedabad"]}}',
   'Limits: Taxmann. HRA and home loan: other private websites', 'https://www.taxmann.com/post/blog/deductions-under-income-tax-act', '2026-12-31', false);
