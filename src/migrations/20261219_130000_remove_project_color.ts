import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/** Projects and workspaces no longer have a colour. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "projects" DROP COLUMN IF EXISTS "color";
   ALTER TABLE "workspaces" DROP COLUMN IF EXISTS "color";`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "projects" ADD COLUMN "color" varchar;
   ALTER TABLE "workspaces" ADD COLUMN "color" varchar;`)
}
