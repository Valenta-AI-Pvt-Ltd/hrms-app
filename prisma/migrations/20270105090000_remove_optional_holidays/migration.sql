-- Optional holidays are removed from the app: a holiday that was "optional" is now treated as a normal
-- (non-working) holiday. The "isOptional" column is kept on purpose, so the old marks are not lost and
-- could be brought back. Nothing in the database changes here.
SELECT 1;
