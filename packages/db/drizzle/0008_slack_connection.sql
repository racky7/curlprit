CREATE TABLE "slack_connection" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"bot_token_encrypted" text NOT NULL,
	"token_hint" text NOT NULL,
	"team_id" text NOT NULL,
	"team_name" text NOT NULL,
	"channel_id" text,
	"channel_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slack_connection_single_row" CHECK ("slack_connection"."id" = 1),
	CONSTRAINT "slack_connection_channel_with_name" CHECK (("slack_connection"."channel_id" is null) = ("slack_connection"."channel_name" is null))
);
--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "slack_team_id" text;