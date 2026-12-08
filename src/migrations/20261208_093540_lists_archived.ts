import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "lists" ADD COLUMN "archived" boolean DEFAULT false;
  CREATE INDEX "lists_archived_idx" ON "lists" USING btree ("archived");`)

  // Every board keeps at least one active list: give existing projects without one a "To-do".
  await db.execute(sql`
   INSERT INTO "lists" ("project_id", "title", "order", "archived", "updated_at", "created_at")
   SELECT p."id", 'برای انجام', 'a0', false, now(), now()
     FROM "projects" p
    WHERE NOT EXISTS (
      SELECT 1 FROM "lists" l WHERE l."project_id" = p."id" AND l."archived" IS NOT TRUE
    );`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP INDEX "lists_archived_idx";
  ALTER TABLE "lists" DROP COLUMN "archived";`)
}
