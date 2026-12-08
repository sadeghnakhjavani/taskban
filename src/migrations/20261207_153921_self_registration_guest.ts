import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_users_org_role" ADD VALUE 'guest';
  ALTER TABLE "users" ALTER COLUMN "name" DROP NOT NULL;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  // Guests have no place in the old schema: they lose sign-in rights as plain members would be
  // too much access, so they are deactivated, and nameless accounts get their mobile as name.
  await db.execute(sql`
   UPDATE "users" SET "org_role" = 'member', "active" = false WHERE "org_role" = 'guest';
  UPDATE "users" SET "name" = "mobile" WHERE "name" IS NULL;
  ALTER TABLE "users" ALTER COLUMN "org_role" SET DATA TYPE text;
  ALTER TABLE "users" ALTER COLUMN "org_role" SET DEFAULT 'member'::text;
  DROP TYPE "public"."enum_users_org_role";
  CREATE TYPE "public"."enum_users_org_role" AS ENUM('owner', 'admin', 'member');
  ALTER TABLE "users" ALTER COLUMN "org_role" SET DEFAULT 'member'::"public"."enum_users_org_role";
  ALTER TABLE "users" ALTER COLUMN "org_role" SET DATA TYPE "public"."enum_users_org_role" USING "org_role"::"public"."enum_users_org_role";
  ALTER TABLE "users" ALTER COLUMN "name" SET NOT NULL;`)
}
