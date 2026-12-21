CREATE TYPE "public"."check_type" AS ENUM('http');--> statement-breakpoint
CREATE TABLE "check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"type" "check_type" DEFAULT 'http' NOT NULL,
	"config" jsonb NOT NULL,
	"assertions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"interval_seconds" integer NOT NULL,
	"timeout_ms" integer DEFAULT 10000 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "check_name_length" CHECK (char_length(btrim("check"."name")) between 1 and 200),
	CONSTRAINT "check_interval_range" CHECK ("check"."interval_seconds" between 10 and 86400),
	CONSTRAINT "check_timeout_range" CHECK ("check"."timeout_ms" between 1000 and 30000),
	CONSTRAINT "check_timeout_within_interval" CHECK ("check"."timeout_ms" <= "check"."interval_seconds" * 1000)
);
--> statement-breakpoint
DROP TABLE "project" CASCADE;