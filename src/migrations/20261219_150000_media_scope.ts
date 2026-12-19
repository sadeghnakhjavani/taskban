import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * Media are private by default: `uploaded_by` and `scope` (private | profile | public).
 * Existing files get an uploader from what uses them (the card's creator, the comment's author,
 * the note's owner, the user, the workspace owner); avatars and logos become `profile`.
 */
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_media_scope" AS ENUM('private', 'profile', 'public');
   ALTER TABLE "media" ADD COLUMN "uploaded_by_id" integer;
   ALTER TABLE "media" ADD COLUMN "scope" "enum_media_scope" DEFAULT 'private';
   ALTER TABLE "media" ADD CONSTRAINT "media_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
   CREATE INDEX "media_uploaded_by_idx" ON "media" USING btree ("uploaded_by_id");
   CREATE INDEX "media_scope_idx" ON "media" USING btree ("scope");

   UPDATE "media" m SET "uploaded_by_id" = u."id" FROM "users" u WHERE u."avatar_id" = m."id" AND m."uploaded_by_id" IS NULL;
   UPDATE "media" m SET "uploaded_by_id" = w."owner_id" FROM "workspaces" w WHERE w."logo_id" = m."id" AND m."uploaded_by_id" IS NULL;
   UPDATE "media" m SET "uploaded_by_id" = w."owner_id" FROM "projects" p JOIN "workspaces" w ON w."id" = p."workspace_id" WHERE p."avatar_id" = m."id" AND m."uploaded_by_id" IS NULL;
   UPDATE "media" m SET "uploaded_by_id" = c."author_id" FROM "comments_rels" r JOIN "comments" c ON c."id" = r."parent_id" WHERE r."path" = 'attachments' AND r."media_id" = m."id" AND m."uploaded_by_id" IS NULL;
   UPDATE "media" m SET "uploaded_by_id" = t."created_by_id" FROM "tasks_rels" r JOIN "tasks" t ON t."id" = r."parent_id" WHERE r."path" = 'attachments' AND r."media_id" = m."id" AND m."uploaded_by_id" IS NULL;
   UPDATE "media" m SET "uploaded_by_id" = n."owner_id" FROM "notes_images" i JOIN "notes" n ON n."id" = i."_parent_id" WHERE i."image_id" = m."id" AND m."uploaded_by_id" IS NULL;
   UPDATE "media" SET "scope" = 'profile' WHERE "id" IN (
     SELECT "avatar_id" FROM "users" WHERE "avatar_id" IS NOT NULL
     UNION SELECT "avatar_id" FROM "projects" WHERE "avatar_id" IS NOT NULL
     UNION SELECT "logo_id" FROM "workspaces" WHERE "logo_id" IS NOT NULL);`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "media" DROP CONSTRAINT "media_uploaded_by_id_users_id_fk";
   DROP INDEX "media_uploaded_by_idx";
   DROP INDEX "media_scope_idx";
   ALTER TABLE "media" DROP COLUMN "uploaded_by_id";
   ALTER TABLE "media" DROP COLUMN "scope";
   DROP TYPE "public"."enum_media_scope";`)
}
