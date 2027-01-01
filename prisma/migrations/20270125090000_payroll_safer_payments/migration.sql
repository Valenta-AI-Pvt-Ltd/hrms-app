-- A mark (HMAC) of the whole account and IFSC code of each payment. The last four digits alone do not show every change.
ALTER TABLE "payout_items" ADD COLUMN "accountMark" TEXT;
