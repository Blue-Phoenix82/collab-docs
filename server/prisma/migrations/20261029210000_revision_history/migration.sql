-- Phase 3: versioned revision snapshots.
--
-- Existing revisions are backfilled in creation order so the new version
-- column is populated before the unique constraint is added. The document
-- counter is then advanced to the highest backfilled version so the next
-- revision always receives a fresh version.

-- Add the document-scoped revision counter.
ALTER TABLE "documents"
    ADD COLUMN "revision_version" INTEGER NOT NULL DEFAULT 0;

-- Add the new revision columns. Defaults are temporary and are removed after
-- the backfill so application code must supply them explicitly.
ALTER TABLE "document_revisions"
    ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "title" VARCHAR(500) NOT NULL DEFAULT '',
    ADD COLUMN "yjs_state" BYTEA;

-- Backfill versions oldest-first per document and copy the document title at
-- migration time. Existing content remains unchanged; read paths sanitize it.
WITH ranked AS (
    SELECT
        "id",
        ROW_NUMBER() OVER (
            PARTITION BY "document_id"
            ORDER BY "created_at" ASC, "id" ASC
        ) AS "version"
    FROM "document_revisions"
)
UPDATE "document_revisions" AS revision
SET "version" = ranked."version"
FROM ranked
WHERE revision."id" = ranked."id";

UPDATE "document_revisions" AS revision
SET "title" = document."title"
FROM "documents" AS document
WHERE revision."document_id" = document."id";

-- Advance each document's counter to its highest existing revision version.
UPDATE "documents" AS document
SET "revision_version" = COALESCE(
    (
        SELECT MAX(revision."version")
        FROM "document_revisions" AS revision
        WHERE revision."document_id" = document."id"
    ),
    0
);

ALTER TABLE "document_revisions"
    ALTER COLUMN "version" DROP DEFAULT,
    ALTER COLUMN "title" DROP DEFAULT;

-- Enforce one version per document.
CREATE UNIQUE INDEX "document_revisions_document_id_version_key"
    ON "document_revisions"("document_id", "version");
