import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "users" ADD COLUMN "calendar_prefs" jsonb;
  ALTER TABLE "mindmaps" ADD COLUMN "trashed_at" timestamp(3) with time zone;
  ALTER TABLE "whiteboards" ADD COLUMN "trashed_at" timestamp(3) with time zone;
  CREATE INDEX "mindmaps_trashed_at_idx" ON "mindmaps" USING btree ("trashed_at");
  CREATE INDEX "whiteboards_trashed_at_idx" ON "whiteboards" USING btree ("trashed_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "mindmaps_trashed_at_idx";
  DROP INDEX "whiteboards_trashed_at_idx";
  ALTER TABLE "users" DROP COLUMN "calendar_prefs";
  ALTER TABLE "mindmaps" DROP COLUMN "trashed_at";
  ALTER TABLE "whiteboards" DROP COLUMN "trashed_at";`)
}
