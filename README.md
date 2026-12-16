This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Database changes

The database schema is managed with Prisma migrations in `prisma/migrations`. `prisma db push` is no longer used.

- **Changing the schema:** edit `prisma/schema.prisma`, then run `npm run db:migrate -- --name short_description` against a database of your own (a Neon branch or a local PostgreSQL), never the shared one. Commit the new folder under `prisma/migrations` in the same pull request as the code that needs it.
- **Applying migrations:** `npm run db:deploy` applies migrations that have not run yet. `npm run db:status` shows what has run.
- **Environment:** migration commands need `DIRECT_URL`, a connection string that does not go through the Neon pooler (the same host without `-pooler`). The app itself only uses `DATABASE_URL`.
- **Baseline:** `0_init` describes the schema as it was when migrations were introduced. A database that already had those tables is marked as having run it with `npx prisma migrate resolve --applied 0_init`, once per database. Never run `0_init` against a database that already has tables.
- **Tables owned elsewhere:** `auth_users`, `clients`, `document_comments`, `documents`, `partners`, `password_reset_tokens`, `team_members`, `tenders` and `workspaces` are in the schema but not used by this app. Leave them in the schema so Prisma never proposes dropping them.

## Bank and ID details

Bank, PAN, Aadhaar, UAN and PF numbers are encrypted before they are stored. Set `PROFILE_ENCRYPTION_KEY` in the environment (32 random bytes in base64). Without it the app works, but these details are switched off.

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Use a different key for each database, and keep a safe copy: **if the key is lost or changed, the saved numbers cannot be read again.** There is no way yet to change the key and keep the saved numbers.

## Document storage

Employee documents go to the place named in `DOCUMENT_STORAGE`:

| Value | For | Also needed |
|---|---|---|
| `local` | Developers (the default outside production) | Nothing. Files are in `.storage/documents`, or in `DOCUMENT_LOCAL_DIR` |
| `s3` | AWS S3, or a service that works like it | `S3_BUCKET`, `S3_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`. `S3_ENDPOINT` only when it is not AWS |
| `azure` | Azure Blob Storage | `AZURE_STORAGE_CONNECTION_STRING`, `AZURE_STORAGE_CONTAINER` |

- The bucket or container must already exist and be **private**. Files are only served by the app, after it checks who is asking.
- Do not use `local` on a server: most hosts delete those files at the next deploy.
- After a change of place, earlier files still open, as long as the settings of the old place stay.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
