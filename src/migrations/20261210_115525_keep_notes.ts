import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "notes_images" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"image_id" integer NOT NULL
  );
  
  CREATE TABLE "notes_links" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"url" varchar NOT NULL,
  	"title" varchar,
  	"description" varchar,
  	"image" varchar,
  	"site_name" varchar,
  	"hidden" boolean DEFAULT false
  );
  
  CREATE TABLE "notes_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"note_labels_id" integer
  );
  
  CREATE TABLE "note_labels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"owner_id" integer,
  	"name" varchar NOT NULL,
  	"name_key" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "notes_checklist" ALTER COLUMN "text" DROP NOT NULL;
  ALTER TABLE "notes" ALTER COLUMN "color" SET DEFAULT 'default';
  ALTER TABLE "notes" ADD COLUMN "is_list" boolean DEFAULT false;
  ALTER TABLE "notes" ADD COLUMN "reminder_at" timestamp(3) with time zone;
  ALTER TABLE "notes" ADD COLUMN "order" numeric;
  ALTER TABLE "notes" ADD COLUMN "trashed_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "note_labels_id" integer;
  ALTER TABLE "notes_images" ADD CONSTRAINT "notes_images_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "notes_images" ADD CONSTRAINT "notes_images_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "notes_links" ADD CONSTRAINT "notes_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "notes_rels" ADD CONSTRAINT "notes_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "notes_rels" ADD CONSTRAINT "notes_rels_note_labels_fk" FOREIGN KEY ("note_labels_id") REFERENCES "public"."note_labels"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "note_labels" ADD CONSTRAINT "note_labels_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "notes_images_order_idx" ON "notes_images" USING btree ("_order");
  CREATE INDEX "notes_images_parent_id_idx" ON "notes_images" USING btree ("_parent_id");
  CREATE INDEX "notes_images_image_idx" ON "notes_images" USING btree ("image_id");
  CREATE INDEX "notes_links_order_idx" ON "notes_links" USING btree ("_order");
  CREATE INDEX "notes_links_parent_id_idx" ON "notes_links" USING btree ("_parent_id");
  CREATE INDEX "notes_rels_order_idx" ON "notes_rels" USING btree ("order");
  CREATE INDEX "notes_rels_parent_idx" ON "notes_rels" USING btree ("parent_id");
  CREATE INDEX "notes_rels_path_idx" ON "notes_rels" USING btree ("path");
  CREATE INDEX "notes_rels_note_labels_id_idx" ON "notes_rels" USING btree ("note_labels_id");
  CREATE INDEX "note_labels_owner_idx" ON "note_labels" USING btree ("owner_id");
  CREATE INDEX "note_labels_name_key_idx" ON "note_labels" USING btree ("name_key");
  CREATE INDEX "note_labels_updated_at_idx" ON "note_labels" USING btree ("updated_at");
  CREATE INDEX "note_labels_created_at_idx" ON "note_labels" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_note_labels_fk" FOREIGN KEY ("note_labels_id") REFERENCES "public"."note_labels"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "notes_reminder_at_idx" ON "notes" USING btree ("reminder_at");
  CREATE INDEX "notes_order_idx" ON "notes" USING btree ("order");
  CREATE INDEX "notes_trashed_at_idx" ON "notes" USING btree ("trashed_at");
  CREATE INDEX "payload_locked_documents_rels_note_labels_id_idx" ON "payload_locked_documents_rels" USING btree ("note_labels_id");
  UPDATE "notes" SET "order" = floor(extract(epoch from "created_at") * 1000) WHERE "order" IS NULL;
  UPDATE "notes" SET "color" = 'default' WHERE "color" IS NULL OR "color" LIKE '#%';
  UPDATE "notes" SET "is_list" = true WHERE EXISTS (SELECT 1 FROM "notes_checklist" c WHERE c."_parent_id" = "notes"."id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "notes_images" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "notes_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "notes_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "note_labels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "notes_images" CASCADE;
  DROP TABLE "notes_links" CASCADE;
  DROP TABLE "notes_rels" CASCADE;
  DROP TABLE "note_labels" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_note_labels_fk";
  
  DROP INDEX "notes_reminder_at_idx";
  DROP INDEX "notes_order_idx";
  DROP INDEX "notes_trashed_at_idx";
  DROP INDEX "payload_locked_documents_rels_note_labels_id_idx";
  ALTER TABLE "notes_checklist" ALTER COLUMN "text" SET NOT NULL;
  ALTER TABLE "notes" ALTER COLUMN "color" DROP DEFAULT;
  ALTER TABLE "notes" DROP COLUMN "is_list";
  ALTER TABLE "notes" DROP COLUMN "reminder_at";
  ALTER TABLE "notes" DROP COLUMN "order";
  ALTER TABLE "notes" DROP COLUMN "trashed_at";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "note_labels_id";`)
}
