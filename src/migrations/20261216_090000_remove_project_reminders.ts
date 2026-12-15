import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Reminders are personal now (like personal notes). The old project-level reminders (those still
 * tied to a project) are removed; holidays, which also live in this table, are kept.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "project_reminders_rels" WHERE "parent_id" IN (
     SELECT "id" FROM "project_reminders" WHERE "kind" = 'reminder' AND "project_id" IS NOT NULL);
   DELETE FROM "project_reminders" WHERE "kind" = 'reminder' AND "project_id" IS NOT NULL;`)
}

// The deleted reminders cannot be restored.
export async function down({}: MigrateDownArgs): Promise<void> {}
