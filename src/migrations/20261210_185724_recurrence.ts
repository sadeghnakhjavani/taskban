import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_series_kind" AS ENUM('task', 'meeting');
  CREATE TABLE "series" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"kind" "enum_series_kind" NOT NULL,
  	"workspace_id" integer NOT NULL,
  	"project_id" integer,
  	"template" jsonb NOT NULL,
  	"recurrence" jsonb NOT NULL,
  	"anchor" timestamp(3) with time zone NOT NULL,
  	"start_offset_min" numeric,
  	"exceptions" jsonb,
  	"active" boolean DEFAULT true,
  	"next_at" timestamp(3) with time zone,
  	"created_by_id" integer NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "series_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"users_id" integer
  );
  
  ALTER TABLE "tasks" ADD COLUMN "series_id" integer;
  ALTER TABLE "tasks" ADD COLUMN "occurrence_at" timestamp(3) with time zone;
  ALTER TABLE "notes" ADD COLUMN "recurrence" jsonb;
  ALTER TABLE "project_reminders" ADD COLUMN "recurrence" jsonb;
  ALTER TABLE "project_reminders" ADD COLUMN "exceptions" jsonb;
  ALTER TABLE "project_reminders" ADD COLUMN "repeats" boolean DEFAULT false;
  ALTER TABLE "project_reminders" ADD COLUMN "repeat_until" timestamp(3) with time zone;
  ALTER TABLE "meetings" ADD COLUMN "series_id" integer;
  ALTER TABLE "meetings" ADD COLUMN "occurrence_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "series_id" integer;
  ALTER TABLE "series" ADD CONSTRAINT "series_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "series" ADD CONSTRAINT "series_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "series" ADD CONSTRAINT "series_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "series_rels" ADD CONSTRAINT "series_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "series_rels" ADD CONSTRAINT "series_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "series_kind_idx" ON "series" USING btree ("kind");
  CREATE INDEX "series_workspace_idx" ON "series" USING btree ("workspace_id");
  CREATE INDEX "series_project_idx" ON "series" USING btree ("project_id");
  CREATE INDEX "series_active_idx" ON "series" USING btree ("active");
  CREATE INDEX "series_next_at_idx" ON "series" USING btree ("next_at");
  CREATE INDEX "series_created_by_idx" ON "series" USING btree ("created_by_id");
  CREATE INDEX "series_updated_at_idx" ON "series" USING btree ("updated_at");
  CREATE INDEX "series_created_at_idx" ON "series" USING btree ("created_at");
  CREATE INDEX "series_rels_order_idx" ON "series_rels" USING btree ("order");
  CREATE INDEX "series_rels_parent_idx" ON "series_rels" USING btree ("parent_id");
  CREATE INDEX "series_rels_path_idx" ON "series_rels" USING btree ("path");
  CREATE INDEX "series_rels_users_id_idx" ON "series_rels" USING btree ("users_id");
  ALTER TABLE "tasks" ADD CONSTRAINT "tasks_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "meetings" ADD CONSTRAINT "meetings_series_id_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_series_fk" FOREIGN KEY ("series_id") REFERENCES "public"."series"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "tasks_series_idx" ON "tasks" USING btree ("series_id");
  CREATE INDEX "tasks_occurrence_at_idx" ON "tasks" USING btree ("occurrence_at");
  CREATE UNIQUE INDEX "series_occurrenceAt_idx" ON "tasks" USING btree ("series_id","occurrence_at");
  CREATE INDEX "project_reminders_repeats_idx" ON "project_reminders" USING btree ("repeats");
  CREATE INDEX "project_reminders_repeat_until_idx" ON "project_reminders" USING btree ("repeat_until");
  CREATE INDEX "meetings_series_idx" ON "meetings" USING btree ("series_id");
  CREATE INDEX "meetings_occurrence_at_idx" ON "meetings" USING btree ("occurrence_at");
  CREATE UNIQUE INDEX "series_occurrenceAt_1_idx" ON "meetings" USING btree ("series_id","occurrence_at");
  CREATE INDEX "payload_locked_documents_rels_series_id_idx" ON "payload_locked_documents_rels" USING btree ("series_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "series" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "series_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "series" CASCADE;
  DROP TABLE "series_rels" CASCADE;
  ALTER TABLE "tasks" DROP CONSTRAINT "tasks_series_id_series_id_fk";
  
  ALTER TABLE "meetings" DROP CONSTRAINT "meetings_series_id_series_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_series_fk";
  
  DROP INDEX "tasks_series_idx";
  DROP INDEX "tasks_occurrence_at_idx";
  DROP INDEX "series_occurrenceAt_idx";
  DROP INDEX "project_reminders_repeats_idx";
  DROP INDEX "project_reminders_repeat_until_idx";
  DROP INDEX "meetings_series_idx";
  DROP INDEX "meetings_occurrence_at_idx";
  DROP INDEX "series_occurrenceAt_1_idx";
  DROP INDEX "payload_locked_documents_rels_series_id_idx";
  ALTER TABLE "tasks" DROP COLUMN "series_id";
  ALTER TABLE "tasks" DROP COLUMN "occurrence_at";
  ALTER TABLE "notes" DROP COLUMN "recurrence";
  ALTER TABLE "project_reminders" DROP COLUMN "recurrence";
  ALTER TABLE "project_reminders" DROP COLUMN "exceptions";
  ALTER TABLE "project_reminders" DROP COLUMN "repeats";
  ALTER TABLE "project_reminders" DROP COLUMN "repeat_until";
  ALTER TABLE "meetings" DROP COLUMN "series_id";
  ALTER TABLE "meetings" DROP COLUMN "occurrence_at";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "series_id";
  DROP TYPE "public"."enum_series_kind";`)
}
