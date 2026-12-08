import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "labels" ADD COLUMN "name_key" varchar;
  ALTER TABLE "labels" ADD COLUMN "created_by_id" integer;
  ALTER TABLE "labels" ADD CONSTRAINT "labels_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "labels_created_by_idx" ON "labels" USING btree ("created_by_id");

  -- Backfill the case-insensitive name key and normalise names/colors.
  UPDATE "labels" SET "name" = btrim("name"), "color" = lower(btrim("color"));
  UPDATE "labels" SET "name_key" = lower("name");
  UPDATE "labels" SET "color" = '#64748b' WHERE "color" !~ '^#[0-9a-f]{6}$';

  -- Merge duplicate names within a project into the oldest label.
  CREATE TEMP TABLE "label_dupes" AS
    SELECT "id", min("id") OVER (PARTITION BY "project_id", "name_key") AS "keep" FROM "labels";
  DELETE FROM "label_dupes" WHERE "id" = "keep";
  UPDATE "tasks_rels" r SET "labels_id" = d."keep" FROM "label_dupes" d WHERE r."labels_id" = d."id";
  DELETE FROM "tasks_rels" r USING "tasks_rels" o
    WHERE r."labels_id" IS NOT NULL AND r."labels_id" = o."labels_id"
      AND r."parent_id" = o."parent_id" AND r."path" = o."path" AND r."id" > o."id";
  DELETE FROM "labels" WHERE "id" IN (SELECT "id" FROM "label_dupes");
  DROP TABLE "label_dupes";

  CREATE UNIQUE INDEX "project_nameKey_idx" ON "labels" USING btree ("project_id","name_key");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "labels" DROP CONSTRAINT "labels_created_by_id_users_id_fk";
  
  DROP INDEX "labels_created_by_idx";
  DROP INDEX "project_nameKey_idx";
  ALTER TABLE "labels" DROP COLUMN "name_key";
  ALTER TABLE "labels" DROP COLUMN "created_by_id";`)
}
