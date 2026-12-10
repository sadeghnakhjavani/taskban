import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_whiteboards_shares_permission" AS ENUM('view', 'edit');
  CREATE TABLE "whiteboards_shares" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"user_id" integer NOT NULL,
  	"permission" "enum_whiteboards_shares_permission" DEFAULT 'view' NOT NULL
  );
  
  CREATE TABLE "whiteboards" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"owner_id" integer,
  	"project_id" integer,
  	"title" varchar NOT NULL,
  	"scene" jsonb,
  	"preview" varchar,
  	"share_token" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "whiteboard_files" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"board_id" integer NOT NULL,
  	"file_id" varchar NOT NULL,
  	"mime_type" varchar NOT NULL,
  	"data_u_r_l" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "whiteboards_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "whiteboard_files_id" integer;
  ALTER TABLE "whiteboards_shares" ADD CONSTRAINT "whiteboards_shares_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "whiteboards_shares" ADD CONSTRAINT "whiteboards_shares_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."whiteboards"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "whiteboards" ADD CONSTRAINT "whiteboards_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "whiteboards" ADD CONSTRAINT "whiteboards_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "whiteboard_files" ADD CONSTRAINT "whiteboard_files_board_id_whiteboards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."whiteboards"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "whiteboards_shares_order_idx" ON "whiteboards_shares" USING btree ("_order");
  CREATE INDEX "whiteboards_shares_parent_id_idx" ON "whiteboards_shares" USING btree ("_parent_id");
  CREATE INDEX "whiteboards_shares_user_idx" ON "whiteboards_shares" USING btree ("user_id");
  CREATE INDEX "whiteboards_owner_idx" ON "whiteboards" USING btree ("owner_id");
  CREATE INDEX "whiteboards_project_idx" ON "whiteboards" USING btree ("project_id");
  CREATE UNIQUE INDEX "whiteboards_share_token_idx" ON "whiteboards" USING btree ("share_token");
  CREATE INDEX "whiteboards_updated_at_idx" ON "whiteboards" USING btree ("updated_at");
  CREATE INDEX "whiteboards_created_at_idx" ON "whiteboards" USING btree ("created_at");
  CREATE INDEX "whiteboard_files_board_idx" ON "whiteboard_files" USING btree ("board_id");
  CREATE INDEX "whiteboard_files_file_id_idx" ON "whiteboard_files" USING btree ("file_id");
  CREATE INDEX "whiteboard_files_updated_at_idx" ON "whiteboard_files" USING btree ("updated_at");
  CREATE INDEX "whiteboard_files_created_at_idx" ON "whiteboard_files" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_whiteboards_fk" FOREIGN KEY ("whiteboards_id") REFERENCES "public"."whiteboards"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_whiteboard_files_fk" FOREIGN KEY ("whiteboard_files_id") REFERENCES "public"."whiteboard_files"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_whiteboards_id_idx" ON "payload_locked_documents_rels" USING btree ("whiteboards_id");
  CREATE INDEX "payload_locked_documents_rels_whiteboard_files_id_idx" ON "payload_locked_documents_rels" USING btree ("whiteboard_files_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "whiteboards_shares" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "whiteboards" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "whiteboard_files" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "whiteboards_shares" CASCADE;
  DROP TABLE "whiteboards" CASCADE;
  DROP TABLE "whiteboard_files" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_whiteboards_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_whiteboard_files_fk";
  
  DROP INDEX "payload_locked_documents_rels_whiteboards_id_idx";
  DROP INDEX "payload_locked_documents_rels_whiteboard_files_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "whiteboards_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "whiteboard_files_id";
  DROP TYPE "public"."enum_whiteboards_shares_permission";`)
}
