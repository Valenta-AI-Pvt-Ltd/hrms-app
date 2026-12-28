-- The Travel permissions tab was removed: who can add, approve and pay is decided by the approval rules,
-- and nothing reads or writes this table any more. Its saved values had no effect, so they are not kept.
DROP TABLE IF EXISTS "travel_access";
