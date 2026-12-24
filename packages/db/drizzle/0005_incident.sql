CREATE TYPE "public"."incident_resolved_reason" AS ENUM('recovered', 'check_paused');--> statement-breakpoint
CREATE TABLE "incident" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"check_id" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_reason" "incident_resolved_reason",
	CONSTRAINT "incident_resolved_with_reason" CHECK (("incident"."resolved_at" is null) = ("incident"."resolved_reason" is null))
);
--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_check_id_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "incident_open_check_id_unique" ON "incident" USING btree ("check_id") WHERE "incident"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "incident_check_id_opened_at_idx" ON "incident" USING btree ("check_id","opened_at");