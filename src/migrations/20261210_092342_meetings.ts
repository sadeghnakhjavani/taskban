import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "meetings_attendees" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"user_id" integer NOT NULL,
  	"present" boolean DEFAULT false
  );
  
  CREATE TABLE "meetings_guests" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL
  );
  
  CREATE TABLE "meetings_action_items" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"text" varchar NOT NULL,
  	"assignee_id" integer,
  	"due_date" timestamp(3) with time zone,
  	"done" boolean DEFAULT false,
  	"task_id" integer
  );
  
  CREATE TABLE "meetings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"workspace_id" integer NOT NULL,
  	"project_id" integer,
  	"title" varchar NOT NULL,
  	"start" timestamp(3) with time zone NOT NULL,
  	"end" timestamp(3) with time zone,
  	"location" varchar,
  	"agenda" varchar,
  	"minutes" varchar,
  	"created_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "meetings_id" integer;
  ALTER TABLE "meetings_attendees" ADD CONSTRAINT "meetings_attendees_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "meetings_attendees" ADD CONSTRAINT "meetings_attendees_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "meetings_guests" ADD CONSTRAINT "meetings_guests_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "meetings_action_items" ADD CONSTRAINT "meetings_action_items_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "meetings_action_items" ADD CONSTRAINT "meetings_action_items_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "meetings_action_items" ADD CONSTRAINT "meetings_action_items_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "meetings" ADD CONSTRAINT "meetings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "meetings" ADD CONSTRAINT "meetings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "meetings" ADD CONSTRAINT "meetings_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "meetings_attendees_order_idx" ON "meetings_attendees" USING btree ("_order");
  CREATE INDEX "meetings_attendees_parent_id_idx" ON "meetings_attendees" USING btree ("_parent_id");
  CREATE INDEX "meetings_attendees_user_idx" ON "meetings_attendees" USING btree ("user_id");
  CREATE INDEX "meetings_guests_order_idx" ON "meetings_guests" USING btree ("_order");
  CREATE INDEX "meetings_guests_parent_id_idx" ON "meetings_guests" USING btree ("_parent_id");
  CREATE INDEX "meetings_action_items_order_idx" ON "meetings_action_items" USING btree ("_order");
  CREATE INDEX "meetings_action_items_parent_id_idx" ON "meetings_action_items" USING btree ("_parent_id");
  CREATE INDEX "meetings_action_items_assignee_idx" ON "meetings_action_items" USING btree ("assignee_id");
  CREATE INDEX "meetings_action_items_task_idx" ON "meetings_action_items" USING btree ("task_id");
  CREATE INDEX "meetings_workspace_idx" ON "meetings" USING btree ("workspace_id");
  CREATE INDEX "meetings_project_idx" ON "meetings" USING btree ("project_id");
  CREATE INDEX "meetings_start_idx" ON "meetings" USING btree ("start");
  CREATE INDEX "meetings_created_by_idx" ON "meetings" USING btree ("created_by_id");
  CREATE INDEX "meetings_updated_at_idx" ON "meetings" USING btree ("updated_at");
  CREATE INDEX "meetings_created_at_idx" ON "meetings" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_meetings_fk" FOREIGN KEY ("meetings_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_meetings_id_idx" ON "payload_locked_documents_rels" USING btree ("meetings_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "meetings_attendees" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "meetings_guests" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "meetings_action_items" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "meetings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "meetings_attendees" CASCADE;
  DROP TABLE "meetings_guests" CASCADE;
  DROP TABLE "meetings_action_items" CASCADE;
  DROP TABLE "meetings" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_meetings_fk";
  
  DROP INDEX "payload_locked_documents_rels_meetings_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "meetings_id";`)
}
