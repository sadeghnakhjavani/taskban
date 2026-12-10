import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "meetings" ADD COLUMN "share_token" varchar;
  CREATE UNIQUE INDEX "meetings_share_token_idx" ON "meetings" USING btree ("share_token");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "meetings_share_token_idx";
  ALTER TABLE "meetings" DROP COLUMN "share_token";`)
}
