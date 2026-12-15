import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "tasks" ADD COLUMN "cover_id" integer;
  ALTER TABLE "tasks" ADD CONSTRAINT "tasks_cover_id_media_id_fk" FOREIGN KEY ("cover_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "tasks_cover_idx" ON "tasks" USING btree ("cover_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "tasks" DROP CONSTRAINT "tasks_cover_id_media_id_fk";
  
  DROP INDEX "tasks_cover_idx";
  ALTER TABLE "tasks" DROP COLUMN "cover_id";`)
}
