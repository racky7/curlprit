ALTER TABLE "incident" ADD COLUMN "recovered_at" timestamp with time zone;--> statement-breakpoint
-- Incidents that already recovered: the second-latest pass before resolving is the first of the two.
UPDATE "incident" SET "recovered_at" = coalesce((
	SELECT "scheduled_at" FROM "check_run"
	WHERE "check_run"."check_id" = "incident"."check_id"
		AND "check_run"."status" = 'passed'
		AND "check_run"."scheduled_at" BETWEEN "incident"."started_at" AND "incident"."resolved_at"
	ORDER BY "scheduled_at" DESC
	OFFSET 1 LIMIT 1
), "resolved_at") WHERE "resolved_reason" = 'recovered';--> statement-breakpoint
ALTER TABLE "incident" ADD CONSTRAINT "incident_recovered_with_time" CHECK (("incident"."recovered_at" is not null) = ("incident"."resolved_reason" is not distinct from 'recovered'));