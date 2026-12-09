import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "tasks" ADD COLUMN "start_date" timestamp(3) with time zone;
  UPDATE "tasks" SET "start_date" = "created_at" WHERE "start_date" IS NULL;
  CREATE INDEX "tasks_start_date_idx" ON "tasks" USING btree ("start_date");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "tasks_start_date_idx";
  ALTER TABLE "tasks" DROP COLUMN "start_date";`)
}
