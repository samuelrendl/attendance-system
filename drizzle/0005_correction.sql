CREATE TABLE "correction" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"time_entry_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"previous_clock_in" timestamp with time zone,
	"previous_clock_out" timestamp with time zone,
	"new_clock_in" timestamp with time zone NOT NULL,
	"new_clock_out" timestamp with time zone,
	"reason" text NOT NULL,
	"admin_id" text NOT NULL,
	"admin_email" text NOT NULL,
	"made_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "time_entry" ADD COLUMN "voided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "correction" ADD CONSTRAINT "correction_time_entry_id_time_entry_id_fk" FOREIGN KEY ("time_entry_id") REFERENCES "public"."time_entry"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "correction_time_entry_idx" ON "correction" USING btree ("time_entry_id","made_at");