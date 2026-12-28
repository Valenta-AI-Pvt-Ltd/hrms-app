-- 20270110090000_leave_accrual switched every workspace's Annual Leave to every 6 months and Sick Leave to
-- every month. That cut this year's balances for people who had already planned their leave, so existing
-- workspaces go back to once a year. An admin can switch a type in Settings > Leave, where people who have
-- already used or asked for more days are checked first. New workspaces still start with the new rules.
UPDATE "leave_types" SET "accrual" = 'YEARLY', "lapseEachPeriod" = false
WHERE "code" IN ('AL', 'SL') AND "madeByApp" = false AND "accrual" <> 'YEARLY';
