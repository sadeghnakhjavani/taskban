import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "workspaces" DROP CONSTRAINT "workspaces_avatar_id_media_id_fk";
  
  DROP INDEX "workspaces_avatar_idx";
  ALTER TABLE "workspaces" DROP COLUMN "avatar_id";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "workspaces" ADD COLUMN "avatar_id" integer;
  ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_avatar_id_media_id_fk" FOREIGN KEY ("avatar_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "workspaces_avatar_idx" ON "workspaces" USING btree ("avatar_id");`)
}
