import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "mindmaps" ADD COLUMN "share_token" varchar;
  CREATE UNIQUE INDEX "mindmaps_share_token_idx" ON "mindmaps" USING btree ("share_token");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "mindmaps_share_token_idx";
  ALTER TABLE "mindmaps" DROP COLUMN "share_token";`)
}
