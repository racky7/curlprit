ALTER TABLE "check_run" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "check_run" ADD COLUMN "finished_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "check_run" ADD COLUMN "duration_ms" integer;--> statement-breakpoint
ALTER TABLE "check_run" ADD COLUMN "error_type" text;--> statement-breakpoint
ALTER TABLE "check_run" ADD COLUMN "error_message" text;--> statement-breakpoint
ALTER TABLE "check_run" ADD COLUMN "response_status" integer;--> statement-breakpoint
ALTER TABLE "check_run" ADD COLUMN "response_headers" jsonb;--> statement-breakpoint
ALTER TABLE "check_run" ADD COLUMN "response_body" text;--> statement-breakpoint
ALTER TABLE "check_run" ADD COLUMN "assertion_results" jsonb;