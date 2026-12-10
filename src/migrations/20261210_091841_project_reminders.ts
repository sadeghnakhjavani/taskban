import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/** `calendar-events` becomes `project-reminders` (data kept) and reminders gain `mentions`. */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  ALTER TYPE "public"."enum_calendar_events_kind" RENAME TO "enum_project_reminders_kind";
  ALTER TYPE "public"."enum_project_reminders_kind" RENAME VALUE 'event' TO 'reminder';
  ALTER TABLE "calendar_events" RENAME TO "project_reminders";
  ALTER TABLE "project_reminders" ALTER COLUMN "kind" SET DEFAULT 'reminder';
  ALTER SEQUENCE "calendar_events_id_seq" RENAME TO "project_reminders_id_seq";
  ALTER TABLE "project_reminders" RENAME CONSTRAINT "calendar_events_pkey" TO "project_reminders_pkey";
  ALTER TABLE "project_reminders" RENAME CONSTRAINT "calendar_events_project_id_projects_id_fk" TO "project_reminders_project_id_projects_id_fk";
  ALTER TABLE "project_reminders" RENAME CONSTRAINT "calendar_events_created_by_id_users_id_fk" TO "project_reminders_created_by_id_users_id_fk";
  ALTER INDEX "calendar_events_project_idx" RENAME TO "project_reminders_project_idx";
  ALTER INDEX "calendar_events_start_idx" RENAME TO "project_reminders_start_idx";
  ALTER INDEX "calendar_events_created_by_idx" RENAME TO "project_reminders_created_by_idx";
  ALTER INDEX "calendar_events_updated_at_idx" RENAME TO "project_reminders_updated_at_idx";
  ALTER INDEX "calendar_events_created_at_idx" RENAME TO "project_reminders_created_at_idx";
  ALTER TABLE "payload_locked_documents_rels" RENAME COLUMN "calendar_events_id" TO "project_reminders_id";
  ALTER TABLE "payload_locked_documents_rels" RENAME CONSTRAINT "payload_locked_documents_rels_calendar_events_fk" TO "payload_locked_documents_rels_project_reminders_fk";
  ALTER INDEX "payload_locked_documents_rels_calendar_events_id_idx" RENAME TO "payload_locked_documents_rels_project_reminders_id_idx";

  CREATE TABLE "project_reminders_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer
  );
  ALTER TABLE "project_reminders_rels" ADD CONSTRAINT "project_reminders_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."project_reminders"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "project_reminders_rels" ADD CONSTRAINT "project_reminders_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "project_reminders_rels_order_idx" ON "project_reminders_rels" USING btree ("order");
  CREATE INDEX "project_reminders_rels_parent_idx" ON "project_reminders_rels" USING btree ("parent_id");
  CREATE INDEX "project_reminders_rels_path_idx" ON "project_reminders_rels" USING btree ("path");
  CREATE INDEX "project_reminders_rels_users_id_idx" ON "project_reminders_rels" USING btree ("users_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DROP TABLE "project_reminders_rels" CASCADE;
  ALTER INDEX "payload_locked_documents_rels_project_reminders_id_idx" RENAME TO "payload_locked_documents_rels_calendar_events_id_idx";
  ALTER TABLE "payload_locked_documents_rels" RENAME CONSTRAINT "payload_locked_documents_rels_project_reminders_fk" TO "payload_locked_documents_rels_calendar_events_fk";
  ALTER TABLE "payload_locked_documents_rels" RENAME COLUMN "project_reminders_id" TO "calendar_events_id";
  ALTER INDEX "project_reminders_created_at_idx" RENAME TO "calendar_events_created_at_idx";
  ALTER INDEX "project_reminders_updated_at_idx" RENAME TO "calendar_events_updated_at_idx";
  ALTER INDEX "project_reminders_created_by_idx" RENAME TO "calendar_events_created_by_idx";
  ALTER INDEX "project_reminders_start_idx" RENAME TO "calendar_events_start_idx";
  ALTER INDEX "project_reminders_project_idx" RENAME TO "calendar_events_project_idx";
  ALTER TABLE "project_reminders" RENAME CONSTRAINT "project_reminders_created_by_id_users_id_fk" TO "calendar_events_created_by_id_users_id_fk";
  ALTER TABLE "project_reminders" RENAME CONSTRAINT "project_reminders_project_id_projects_id_fk" TO "calendar_events_project_id_projects_id_fk";
  ALTER TABLE "project_reminders" RENAME CONSTRAINT "project_reminders_pkey" TO "calendar_events_pkey";
  ALTER SEQUENCE "project_reminders_id_seq" RENAME TO "calendar_events_id_seq";
  ALTER TABLE "project_reminders" ALTER COLUMN "kind" SET DEFAULT 'event';
  ALTER TABLE "project_reminders" RENAME TO "calendar_events";
  ALTER TYPE "public"."enum_project_reminders_kind" RENAME VALUE 'reminder' TO 'event';
  ALTER TYPE "public"."enum_project_reminders_kind" RENAME TO "enum_calendar_events_kind";`)
}
