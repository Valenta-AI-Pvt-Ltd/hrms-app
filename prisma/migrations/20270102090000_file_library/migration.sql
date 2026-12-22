-- CreateEnum
CREATE TYPE "FileScope" AS ENUM ('MY', 'TEAM', 'ORG');

-- CreateEnum
CREATE TYPE "FileVisibility" AS ENUM ('EVERYONE', 'MANAGERS', 'HR', 'TEAM');

-- CreateEnum
CREATE TYPE "FileUploader" AS ENUM ('HR_ADMINS', 'MANAGERS', 'EVERYONE');

-- CreateTable
CREATE TABLE "file_folders" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "scope" "FileScope" NOT NULL DEFAULT 'ORG',
    "section" TEXT,
    "team" TEXT,
    "ownerId" TEXT,
    "visibility" "FileVisibility" NOT NULL DEFAULT 'EVERYONE',
    "uploader" "FileUploader" NOT NULL DEFAULT 'HR_ADMINS',
    "tone" TEXT,
    "badge" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "file_folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_files" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "folderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "fileUrl" TEXT NOT NULL,
    "contentType" TEXT,
    "fileSize" INTEGER,
    "readRequired" BOOLEAN NOT NULL DEFAULT false,
    "uploadedById" TEXT,
    "uploadedByLabel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "org_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "file_acknowledgements" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "acknowledgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "file_acknowledgements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "file_folders_orgId_scope_idx" ON "file_folders"("orgId", "scope");

-- CreateIndex
CREATE INDEX "file_folders_orgId_ownerId_idx" ON "file_folders"("orgId", "ownerId");

-- CreateIndex
CREATE INDEX "org_files_orgId_folderId_idx" ON "org_files"("orgId", "folderId");

-- CreateIndex
CREATE INDEX "file_acknowledgements_orgId_userId_idx" ON "file_acknowledgements"("orgId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "file_acknowledgements_fileId_userId_key" ON "file_acknowledgements"("fileId", "userId");

-- AddForeignKey
ALTER TABLE "org_files" ADD CONSTRAINT "org_files_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "file_folders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_acknowledgements" ADD CONSTRAINT "file_acknowledgements_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "org_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

