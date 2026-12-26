CREATE TYPE "public"."user_role" AS ENUM('owner', 'member');--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "role" "user_role" DEFAULT 'member' NOT NULL;--> statement-breakpoint
-- Until now only the Owner could have an account: it's the one that signed in last.
UPDATE "user" SET "role" = 'owner' WHERE "id" = (
	SELECT "user"."id" FROM "user"
	LEFT JOIN "session" ON "session"."user_id" = "user"."id"
	GROUP BY "user"."id"
	ORDER BY max("session"."created_at") DESC NULLS LAST, "user"."created_at", "user"."id"
	LIMIT 1
);--> statement-breakpoint
CREATE UNIQUE INDEX "user_single_owner" ON "user" USING btree ("role") WHERE "user"."role" = 'owner';--> statement-breakpoint
ALTER TABLE "check" ADD COLUMN "user_id" text;--> statement-breakpoint
UPDATE "check" SET "user_id" = (SELECT "id" FROM "user" WHERE "role" = 'owner');--> statement-breakpoint
-- Fails if there are checks but no accounts, which undoes the whole migration.
ALTER TABLE "check" ALTER COLUMN "user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "check" ADD CONSTRAINT "check_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "check_user_id_idx" ON "check" USING btree ("user_id");
