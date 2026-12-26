CREATE TYPE "public"."notification_status" AS ENUM('pending', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('opened', 'recovered');--> statement-breakpoint
CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"type" "notification_type" NOT NULL,
	"status" "notification_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"error" text,
	"slack_channel_id" text,
	"slack_ts" text,
	CONSTRAINT "notification_sent_with_message" CHECK (num_nonnulls("notification"."sent_at", "notification"."slack_channel_id", "notification"."slack_ts") = case when "notification"."status" = 'sent' then 3 else 0 end),
	CONSTRAINT "notification_failed_with_error" CHECK (("notification"."status" = 'failed') = ("notification"."error" is not null))
);
--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_incident_id_incident_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incident"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_incident_id_type_unique" ON "notification" USING btree ("incident_id","type");