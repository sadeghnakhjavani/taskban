import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "comments" ALTER COLUMN "body" DROP NOT NULL;
  ALTER TABLE "comments" ADD COLUMN "parent_id" integer;
  ALTER TABLE "comments" ADD COLUMN "attachment_names" jsonb;
  ALTER TABLE "comments_rels" ADD COLUMN "media_id" integer;
  ALTER TABLE "comments" ADD CONSTRAINT "comments_parent_id_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."comments"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "comments_rels" ADD CONSTRAINT "comments_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "comments_parent_idx" ON "comments" USING btree ("parent_id");
  CREATE INDEX "comments_rels_media_id_idx" ON "comments_rels" USING btree ("media_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "comments" DROP CONSTRAINT "comments_parent_id_comments_id_fk";
  
  ALTER TABLE "comments_rels" DROP CONSTRAINT "comments_rels_media_fk";
  
  DROP INDEX "comments_parent_idx";
  DROP INDEX "comments_rels_media_id_idx";
  ALTER TABLE "comments" ALTER COLUMN "body" SET NOT NULL;
  ALTER TABLE "comments" DROP COLUMN "parent_id";
  ALTER TABLE "comments" DROP COLUMN "attachment_names";
  ALTER TABLE "comments_rels" DROP COLUMN "media_id";`)
}
