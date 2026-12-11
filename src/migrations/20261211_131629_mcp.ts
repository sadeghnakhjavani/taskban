import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_mcp_oauth_tokens_kind" AS ENUM('code', 'access', 'refresh');
  CREATE TYPE "public"."enum_mcp_calls_kind" AS ENUM('read', 'write', 'delete');
  CREATE TABLE "mcp_connections" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"owner_id" integer NOT NULL,
  	"name" varchar NOT NULL,
  	"enabled" boolean DEFAULT true,
  	"permissions" jsonb DEFAULT '{}'::jsonb,
  	"all_workspaces" boolean DEFAULT false,
  	"limits" jsonb,
  	"expires_at" timestamp(3) with time zone,
  	"api_key_hash" varchar,
  	"api_key_hint" varchar,
  	"last_used_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "mcp_connections_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"workspaces_id" integer
  );
  
  CREATE TABLE "mcp_oauth_clients" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"client_id" varchar NOT NULL,
  	"name" varchar,
  	"redirect_uris" jsonb NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "mcp_oauth_tokens" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"kind" "enum_mcp_oauth_tokens_kind" NOT NULL,
  	"token_hash" varchar NOT NULL,
  	"grant_id" varchar NOT NULL,
  	"client_id" integer NOT NULL,
  	"connection_id" integer NOT NULL,
  	"redirect_uri" varchar,
  	"code_challenge" varchar,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"consumed_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "mcp_calls" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"connection_id" integer NOT NULL,
  	"user_id" integer NOT NULL,
  	"tool" varchar NOT NULL,
  	"kind" "enum_mcp_calls_kind" NOT NULL,
  	"target" varchar,
  	"ok" boolean DEFAULT true,
  	"error" varchar,
  	"duration_ms" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "mcp_connections_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "mcp_oauth_clients_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "mcp_oauth_tokens_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "mcp_calls_id" integer;
  ALTER TABLE "mcp_connections" ADD CONSTRAINT "mcp_connections_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "mcp_connections_rels" ADD CONSTRAINT "mcp_connections_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."mcp_connections"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "mcp_connections_rels" ADD CONSTRAINT "mcp_connections_rels_workspaces_fk" FOREIGN KEY ("workspaces_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "mcp_oauth_tokens" ADD CONSTRAINT "mcp_oauth_tokens_client_id_mcp_oauth_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."mcp_oauth_clients"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "mcp_oauth_tokens" ADD CONSTRAINT "mcp_oauth_tokens_connection_id_mcp_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."mcp_connections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "mcp_calls" ADD CONSTRAINT "mcp_calls_connection_id_mcp_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."mcp_connections"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "mcp_calls" ADD CONSTRAINT "mcp_calls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "mcp_connections_owner_idx" ON "mcp_connections" USING btree ("owner_id");
  CREATE UNIQUE INDEX "mcp_connections_api_key_hash_idx" ON "mcp_connections" USING btree ("api_key_hash");
  CREATE INDEX "mcp_connections_updated_at_idx" ON "mcp_connections" USING btree ("updated_at");
  CREATE INDEX "mcp_connections_created_at_idx" ON "mcp_connections" USING btree ("created_at");
  CREATE INDEX "mcp_connections_rels_order_idx" ON "mcp_connections_rels" USING btree ("order");
  CREATE INDEX "mcp_connections_rels_parent_idx" ON "mcp_connections_rels" USING btree ("parent_id");
  CREATE INDEX "mcp_connections_rels_path_idx" ON "mcp_connections_rels" USING btree ("path");
  CREATE INDEX "mcp_connections_rels_workspaces_id_idx" ON "mcp_connections_rels" USING btree ("workspaces_id");
  CREATE UNIQUE INDEX "mcp_oauth_clients_client_id_idx" ON "mcp_oauth_clients" USING btree ("client_id");
  CREATE INDEX "mcp_oauth_clients_updated_at_idx" ON "mcp_oauth_clients" USING btree ("updated_at");
  CREATE INDEX "mcp_oauth_clients_created_at_idx" ON "mcp_oauth_clients" USING btree ("created_at");
  CREATE UNIQUE INDEX "mcp_oauth_tokens_token_hash_idx" ON "mcp_oauth_tokens" USING btree ("token_hash");
  CREATE INDEX "mcp_oauth_tokens_grant_id_idx" ON "mcp_oauth_tokens" USING btree ("grant_id");
  CREATE INDEX "mcp_oauth_tokens_client_idx" ON "mcp_oauth_tokens" USING btree ("client_id");
  CREATE INDEX "mcp_oauth_tokens_connection_idx" ON "mcp_oauth_tokens" USING btree ("connection_id");
  CREATE INDEX "mcp_oauth_tokens_expires_at_idx" ON "mcp_oauth_tokens" USING btree ("expires_at");
  CREATE INDEX "mcp_oauth_tokens_updated_at_idx" ON "mcp_oauth_tokens" USING btree ("updated_at");
  CREATE INDEX "mcp_oauth_tokens_created_at_idx" ON "mcp_oauth_tokens" USING btree ("created_at");
  CREATE INDEX "mcp_calls_connection_idx" ON "mcp_calls" USING btree ("connection_id");
  CREATE INDEX "mcp_calls_user_idx" ON "mcp_calls" USING btree ("user_id");
  CREATE INDEX "mcp_calls_kind_idx" ON "mcp_calls" USING btree ("kind");
  CREATE INDEX "mcp_calls_updated_at_idx" ON "mcp_calls" USING btree ("updated_at");
  CREATE INDEX "mcp_calls_created_at_idx" ON "mcp_calls" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_mcp_connections_fk" FOREIGN KEY ("mcp_connections_id") REFERENCES "public"."mcp_connections"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_mcp_oauth_clients_fk" FOREIGN KEY ("mcp_oauth_clients_id") REFERENCES "public"."mcp_oauth_clients"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_mcp_oauth_tokens_fk" FOREIGN KEY ("mcp_oauth_tokens_id") REFERENCES "public"."mcp_oauth_tokens"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_mcp_calls_fk" FOREIGN KEY ("mcp_calls_id") REFERENCES "public"."mcp_calls"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_mcp_connections_id_idx" ON "payload_locked_documents_rels" USING btree ("mcp_connections_id");
  CREATE INDEX "payload_locked_documents_rels_mcp_oauth_clients_id_idx" ON "payload_locked_documents_rels" USING btree ("mcp_oauth_clients_id");
  CREATE INDEX "payload_locked_documents_rels_mcp_oauth_tokens_id_idx" ON "payload_locked_documents_rels" USING btree ("mcp_oauth_tokens_id");
  CREATE INDEX "payload_locked_documents_rels_mcp_calls_id_idx" ON "payload_locked_documents_rels" USING btree ("mcp_calls_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "mcp_connections" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "mcp_connections_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "mcp_oauth_clients" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "mcp_oauth_tokens" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "mcp_calls" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "mcp_connections" CASCADE;
  DROP TABLE "mcp_connections_rels" CASCADE;
  DROP TABLE "mcp_oauth_clients" CASCADE;
  DROP TABLE "mcp_oauth_tokens" CASCADE;
  DROP TABLE "mcp_calls" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_mcp_connections_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_mcp_oauth_clients_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_mcp_oauth_tokens_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_mcp_calls_fk";
  
  DROP INDEX "payload_locked_documents_rels_mcp_connections_id_idx";
  DROP INDEX "payload_locked_documents_rels_mcp_oauth_clients_id_idx";
  DROP INDEX "payload_locked_documents_rels_mcp_oauth_tokens_id_idx";
  DROP INDEX "payload_locked_documents_rels_mcp_calls_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "mcp_connections_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "mcp_oauth_clients_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "mcp_oauth_tokens_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "mcp_calls_id";
  DROP TYPE "public"."enum_mcp_oauth_tokens_kind";
  DROP TYPE "public"."enum_mcp_calls_kind";`)
}
