CREATE TYPE "public"."performer_gender" AS ENUM('male', 'female', 'all');--> statement-breakpoint
CREATE TYPE "public"."video_source" AS ENUM('upload', 'youtube');--> statement-breakpoint
CREATE TYPE "public"."video_status" AS ENUM('pending', 'processing', 'ready', 'error');--> statement-breakpoint
CREATE TABLE "exercise_demos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exercise_id" uuid NOT NULL,
	"video_id" uuid NOT NULL,
	"coach_id" uuid,
	"is_primary" boolean DEFAULT false NOT NULL,
	"coach_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid,
	"source" "video_source" NOT NULL,
	"title" text NOT NULL,
	"status" "video_status" DEFAULT 'pending' NOT NULL,
	"error_reason" text,
	"youtube_video_id" text,
	"storage_key" text,
	"mime_type" text,
	"size_bytes" integer,
	"duration_seconds" integer,
	"thumbnail_url" text,
	"hls_url" text,
	"gif_url" text,
	"performer_gender" "performer_gender" DEFAULT 'all' NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exercise_demos" ADD CONSTRAINT "exercise_demos_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_demos" ADD CONSTRAINT "exercise_demos_video_id_videos_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."videos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_demos" ADD CONSTRAINT "exercise_demos_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "videos" ADD CONSTRAINT "videos_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "videos" ADD CONSTRAINT "videos_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "exercise_demos_unique" ON "exercise_demos" USING btree ("exercise_id","video_id","coach_id");--> statement-breakpoint
CREATE INDEX "exercise_demos_video_idx" ON "exercise_demos" USING btree ("video_id");--> statement-breakpoint
CREATE INDEX "exercise_demos_owner_idx" ON "exercise_demos" USING btree ("exercise_id","coach_id");--> statement-breakpoint
CREATE INDEX "videos_coach_idx" ON "videos" USING btree ("coach_id");--> statement-breakpoint
CREATE INDEX "videos_status_idx" ON "videos" USING btree ("status");