# Dev image for the HRMS demo. Runs `next dev` against the dockerized Postgres.
FROM node:20-bookworm-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Prisma engines need OpenSSL.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Install deps first (postinstall runs `prisma generate`, so the schema must be present).
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# App source (node_modules, .next, .env* and local storage are excluded by .dockerignore).
COPY . .

EXPOSE 3000

# Apply migrations, add the demo data (prisma/seed.ts does nothing when the "demo" workspace
# already exists), then start the dev server.
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed && npm run dev -- -H 0.0.0.0 -p 3000"]
