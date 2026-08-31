CREATE TYPE "public"."notification_type" AS ENUM('session_completed');--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid NOT NULL,
	"type" "notification_type" NOT NULL,
	"athlete_id" uuid NOT NULL,
	"session_id" uuid,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_athlete_id_athlete_profiles_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athlete_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_coach_read_idx" ON "notifications" USING btree ("coach_id","read_at");--> statement-breakpoint
CREATE INDEX "notifications_coach_created_idx" ON "notifications" USING btree ("coach_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_session_completed_unique" ON "notifications" USING btree ("session_id") WHERE "notifications"."type" = 'session_completed';