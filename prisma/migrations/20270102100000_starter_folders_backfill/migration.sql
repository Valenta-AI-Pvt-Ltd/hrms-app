-- Give companies that already existed (and so missed the signup seeding) the same starter folders.
-- Only organisations that have no file folders at all are touched, so this is safe to re-run.
INSERT INTO "file_folders" ("id", "orgId", "name", "description", "section", "tone", "badge", "pinned", "order", "createdById", "updatedAt")
SELECT
  md5(random()::text || clock_timestamp()::text || o."id" || t.ord::text),
  o."id", t.name, t.description, t.section, t.tone, t.badge, t.pinned, t.ord, o.uid, now()
FROM (
  SELECT org."id" AS "id",
    (SELECT u."id" FROM "users" u
       WHERE u."orgId" = org."id"
       ORDER BY CASE u."role" WHEN 'SUPER_ADMIN' THEN 0 WHEN 'HR_ADMIN' THEN 1 WHEN 'HR_MANAGER' THEN 2 ELSE 3 END
       LIMIT 1) AS uid
  FROM "organizations" org
  WHERE NOT EXISTS (SELECT 1 FROM "file_folders" f WHERE f."orgId" = org."id")
) o
CROSS JOIN (VALUES
  ('HR Policies', 'Handbook, conduct and benefits', 'Policies', 'slate', NULL::text, true, 0),
  ('Leave Policies', 'Leave types and rules', 'Policies', 'teal', NULL::text, true, 1),
  ('Public Holidays', 'Holiday list for this year', 'Holidays', 'amber', 'Current', true, 2),
  ('Brand & logos', 'Logos and backgrounds', 'Brand & backgrounds', 'violet', NULL::text, false, 3)
) AS t(name, description, section, tone, badge, pinned, ord)
WHERE o.uid IS NOT NULL;
