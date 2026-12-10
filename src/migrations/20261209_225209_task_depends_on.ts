import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "tasks_rels" ADD COLUMN "tasks_id" integer;
  ALTER TABLE "tasks_rels" ADD CONSTRAINT "tasks_rels_tasks_fk" FOREIGN KEY ("tasks_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "tasks_rels_tasks_id_idx" ON "tasks_rels" USING btree ("tasks_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "tasks_rels" DROP CONSTRAINT "tasks_rels_tasks_fk";
  
  DROP INDEX "tasks_rels_tasks_id_idx";
  ALTER TABLE "tasks_rels" DROP COLUMN "tasks_id";`)
}
