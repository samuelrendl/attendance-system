ALTER TABLE "time_entry" ADD COLUMN "clock_in_kiosk_id" uuid;--> statement-breakpoint
ALTER TABLE "time_entry" ADD COLUMN "clock_out_kiosk_id" uuid;--> statement-breakpoint
ALTER TABLE "time_entry" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;