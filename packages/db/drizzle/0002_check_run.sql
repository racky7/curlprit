CREATE TYPE "public"."check_run_status" AS ENUM('pending', 'running', 'passed', 'failed', 'error');--> statement-breakpoint
CREATE TABLE "check_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"check_id" uuid NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"status" "check_run_status" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "check" ADD COLUMN "next_run_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "check_run" ADD CONSTRAINT "check_run_check_id_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "check_run_check_id_scheduled_at_unique" ON "check_run" USING btree ("check_id","scheduled_at");--> statement-breakpoint
CREATE INDEX "check_run_unfinished_idx" ON "check_run" USING btree ("scheduled_at") WHERE "check_run"."status" in ('pending', 'running');--> statement-breakpoint
CREATE INDEX "check_next_run_at_idx" ON "check" USING btree ("next_run_at") WHERE "check"."is_active";