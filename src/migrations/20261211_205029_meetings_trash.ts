import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "meetings" ADD COLUMN "trashed_at" timestamp(3) with time zone;
  CREATE INDEX "meetings_trashed_at_idx" ON "meetings" USING btree ("trashed_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "meetings_trashed_at_idx";
  ALTER TABLE "meetings" DROP COLUMN "trashed_at";`)
}
