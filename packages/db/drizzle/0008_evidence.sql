CREATE TABLE "evidence" (
	"incident_id" uuid NOT NULL,
	"number" smallint NOT NULL,
	"content" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evidence_incident_id_number_pk" PRIMARY KEY("incident_id","number")
);
--> statement-breakpoint
ALTER TABLE "check_run" ADD COLUMN "response_fields" jsonb;--> statement-breakpoint
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_incident_id_incident_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incident"("id") ON DELETE cascade ON UPDATE no action;