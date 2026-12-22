-- Starter Ask Us categories and FAQs for companies that existed before Ask Us.
-- New companies get the same set at sign-up (DEFAULT_CATEGORIES and DEFAULT_FAQS in
-- lib/helpdesk-cases.ts); keep the two in step.
-- Only companies with no categories get them, and FAQs only go to a company that has no FAQs and
-- has the category they belong to, so running it twice adds nothing.
-- They are recorded as made by the company's first super admin or HR user, else its first user;
-- a company with no users is skipped.

CREATE TEMP TABLE "_helpdesk_owner" AS
SELECT o."id" AS "orgId",
       (SELECT u."id" FROM "users" u
         WHERE u."orgId" = o."id"
         ORDER BY CASE u."role"::text WHEN 'SUPER_ADMIN' THEN 0 WHEN 'HR_ADMIN' THEN 1 WHEN 'HR_MANAGER' THEN 2 ELSE 3 END, u."createdAt"
         LIMIT 1) AS "userId"
FROM "organizations" o;

INSERT INTO "helpdesk_categories" ("id", "orgId", "name", "description", "icon", "active", "order", "createdById", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, w."orgId", d."name", d."description", d."icon", true, d."order", w."userId", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "_helpdesk_owner" w
CROSS JOIN (VALUES
  ('General Queries', 'Ask us anything about your workplace', 'HelpCircle', 0),
  ('Attendance Rectification', 'Request manual rectification of attendance', 'CalendarClock', 1),
  ('IT Support', 'Hardware, software and access requests', 'Laptop', 2),
  ('Finance & Payroll', 'Salary, reimbursements and tax queries', 'Wallet', 3),
  ('Letter Request', 'Experience, address and other letters', 'FileText', 4)
) AS d("name", "description", "icon", "order")
WHERE w."userId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "helpdesk_categories" c WHERE c."orgId" = w."orgId");

INSERT INTO "helpdesk_faqs" ("id", "orgId", "question", "answer", "categoryId", "published", "order", "createdById", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, w."orgId", d."question", d."answer", c."id", true, d."order", w."userId", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "_helpdesk_owner" w
CROSS JOIN (VALUES
  ('How can I check my attendance for a particular date?',
   'Open the Attendance page from the left menu. In the list view you can see your check-in and check-out for any day, and open a day for its full log.',
   'Attendance Rectification', 0),
  ('How many times can attendance correction be requested?',
   'Attendance correction is available up to twice per employee in a calendar year. Please check your daily check-in and check-out logs before raising a request.',
   'Attendance Rectification', 1),
  ('How do I request an experience or address letter?',
   'Raise a request under "Letter Request" from the Ask Us tab. Mention the letter you need and the address it should be sent to, and HR will share it with you.',
   'Letter Request', 2)
) AS d("question", "answer", "category", "order")
JOIN "helpdesk_categories" c ON c."orgId" = w."orgId" AND c."name" = d."category"
WHERE w."userId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "helpdesk_faqs" f WHERE f."orgId" = w."orgId");

DROP TABLE "_helpdesk_owner";
