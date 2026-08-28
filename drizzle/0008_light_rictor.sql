CREATE TYPE "public"."photo_angle" AS ENUM('front', 'back', 'side');--> statement-breakpoint
CREATE TYPE "public"."photo_upload_status" AS ENUM('pending', 'ready');--> statement-breakpoint
CREATE TABLE "body_measurements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"athlete_id" uuid NOT NULL,
	"recorded_by" uuid NOT NULL,
	"measured_at" timestamp with time zone NOT NULL,
	"weight_kg" numeric(5, 2),
	"body_fat_percent" numeric(4, 1),
	"chest_cm" numeric(5, 1),
	"waist_cm" numeric(5, 1),
	"hip_cm" numeric(5, 1),
	"right_arm_cm" numeric(5, 1),
	"left_arm_cm" numeric(5, 1),
	"right_thigh_cm" numeric(5, 1),
	"left_thigh_cm" numeric(5, 1),
	"calf_cm" numeric(5, 1),
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "progress_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"athlete_id" uuid NOT NULL,
	"measurement_id" uuid,
	"storage_key" text NOT NULL,
	"angle" "photo_angle" NOT NULL,
	"status" "photo_upload_status" DEFAULT 'pending' NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"taken_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "body_measurements" ADD CONSTRAINT "body_measurements_athlete_id_athlete_profiles_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athlete_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "body_measurements" ADD CONSTRAINT "body_measurements_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_photos" ADD CONSTRAINT "progress_photos_athlete_id_athlete_profiles_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athlete_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "progress_photos" ADD CONSTRAINT "progress_photos_measurement_id_body_measurements_id_fk" FOREIGN KEY ("measurement_id") REFERENCES "public"."body_measurements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "body_measurements_athlete_measured_idx" ON "body_measurements" USING btree ("athlete_id","measured_at");--> statement-breakpoint
CREATE INDEX "progress_photos_athlete_idx" ON "progress_photos" USING btree ("athlete_id");--> statement-breakpoint
CREATE INDEX "progress_photos_measurement_idx" ON "progress_photos" USING btree ("measurement_id");