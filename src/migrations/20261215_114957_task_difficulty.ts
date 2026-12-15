import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_tasks_difficulty" AS ENUM('easy', 'medium', 'hard');
  ALTER TABLE "tasks" ADD COLUMN "difficulty" "enum_tasks_difficulty";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "tasks" DROP COLUMN "difficulty";
  DROP TYPE "public"."enum_tasks_difficulty";`)
}
