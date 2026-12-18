import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "tasks" ADD COLUMN "pinned" boolean DEFAULT false;
  CREATE INDEX "tasks_pinned_idx" ON "tasks" USING btree ("pinned");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "tasks_pinned_idx";
  ALTER TABLE "tasks" DROP COLUMN "pinned";`)
}
