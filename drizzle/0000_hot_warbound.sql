CREATE TYPE "public"."assigned_plan_status" AS ENUM('active', 'paused', 'completed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."equipment" AS ENUM('barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'smith', 'band');--> statement-breakpoint
CREATE TYPE "public"."experience" AS ENUM('beginner', 'intermediate', 'advanced');--> statement-breakpoint
CREATE TYPE "public"."goal" AS ENUM('hypertrophy', 'strength', 'cutting', 'recomp');--> statement-breakpoint
CREATE TYPE "public"."invalidation_reason" AS ENUM('manual_override', 'weight_change_requested', 'coach_reset');--> statement-breakpoint
CREATE TYPE "public"."movement_pattern" AS ENUM('push_h', 'push_v', 'pull_h', 'pull_v', 'squat', 'hinge', 'lunge', 'carry', 'isolation');--> statement-breakpoint
CREATE TYPE "public"."muscle_emphasis" AS ENUM('stretch', 'peak', 'mid_range');--> statement-breakpoint
CREATE TYPE "public"."muscle" AS ENUM('chest', 'back_lats', 'back_upper', 'back_lower', 'quads', 'hamstrings', 'glutes', 'calves', 'shoulders_front', 'shoulders_side', 'shoulders_rear', 'biceps', 'triceps', 'forearms', 'core');--> statement-breakpoint
CREATE TYPE "public"."relation_status" AS ENUM('pending', 'active', 'suspended', 'terminated');--> statement-breakpoint
CREATE TYPE "public"."set_type" AS ENUM('warmup', 'working', 'backoff', 'dropset', 'myorep');--> statement-breakpoint
CREATE TYPE "public"."unit_system" AS ENUM('kg', 'lb');--> statement-breakpoint
CREATE TYPE "public"."video_performer_pref" AS ENUM('same', 'any');--> statement-breakpoint
CREATE TYPE "public"."week_visibility" AS ENUM('current_only', 'current_and_next', 'all');--> statement-breakpoint
CREATE TABLE "athlete_invites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"email" text,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "athlete_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"coach_id" uuid,
	"goal" "goal" DEFAULT 'hypertrophy' NOT NULL,
	"experience_level" "experience" DEFAULT 'intermediate' NOT NULL,
	"unit_system" "unit_system" DEFAULT 'kg' NOT NULL,
	"bodyweight_kg" numeric(5, 2),
	"restrictions" text[] DEFAULT '{}' NOT NULL,
	"video_performer_pref" "video_performer_pref" DEFAULT 'any' NOT NULL,
	"onboarding_completed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_athlete_relations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid NOT NULL,
	"athlete_id" uuid NOT NULL,
	"status" "relation_status" DEFAULT 'pending' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"terminated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "coach_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"bio" text,
	"cref" text,
	"specialties" "muscle"[] DEFAULT '{}' NOT NULL,
	"max_athletes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"family_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"replaced_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exercises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"primary_muscle" "muscle" NOT NULL,
	"secondary_muscles" "muscle"[] DEFAULT '{}' NOT NULL,
	"equipment" "equipment" NOT NULL,
	"movement_pattern" "movement_pattern" NOT NULL,
	"is_unilateral" boolean DEFAULT false NOT NULL,
	"base_exercise_id" uuid,
	"variation_type" text,
	"equipment_detail" text,
	"muscle_emphasis" "muscle_emphasis",
	"difficulty_level" "experience" DEFAULT 'intermediate' NOT NULL,
	"requires_spotter" boolean DEFAULT false NOT NULL,
	"risk_flags" text[] DEFAULT '{}' NOT NULL,
	"owner_coach_id" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assigned_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"athlete_id" uuid NOT NULL,
	"coach_id" uuid,
	"template_id" uuid,
	"name" text NOT NULL,
	"weeks" integer NOT NULL,
	"start_date" date NOT NULL,
	"status" "assigned_plan_status" DEFAULT 'active' NOT NULL,
	"days" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"week_configs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"week_visibility" "week_visibility" DEFAULT 'current_and_next' NOT NULL,
	"coach_notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid NOT NULL,
	"name" text NOT NULL,
	"weeks" integer NOT NULL,
	"target_level" "experience" DEFAULT 'intermediate' NOT NULL,
	"target_goal" "goal" DEFAULT 'hypertrophy' NOT NULL,
	"description" text,
	"days" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "load_history_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"athlete_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"set_log_id" uuid NOT NULL,
	"weight" numeric(6, 2) NOT NULL,
	"reps" integer NOT NULL,
	"rir" integer,
	"set_type" "set_type" NOT NULL,
	"performed_at" timestamp with time zone NOT NULL,
	"invalidated_at" timestamp with time zone,
	"invalidation_reason" "invalidation_reason"
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"athlete_id" uuid NOT NULL,
	"assigned_plan_id" uuid,
	"plan_day_id" uuid,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"bodyweight_kg" numeric(5, 2),
	"perceived_fatigue" integer,
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "set_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"plan_exercise_id" uuid,
	"assigned_plan_id" uuid,
	"set_index" integer NOT NULL,
	"type" "set_type" DEFAULT 'working' NOT NULL,
	"weight" numeric(6, 2) NOT NULL,
	"reps" integer NOT NULL,
	"rir" integer,
	"rest_taken_seconds" integer,
	"completed_at" timestamp with time zone NOT NULL,
	"notes" text,
	"edited_at" timestamp with time zone,
	"original_weight" numeric(6, 2),
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "athlete_invites" ADD CONSTRAINT "athlete_invites_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_invites" ADD CONSTRAINT "athlete_invites_accepted_by_users_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD CONSTRAINT "athlete_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD CONSTRAINT "athlete_profiles_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_athlete_relations" ADD CONSTRAINT "coach_athlete_relations_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_athlete_relations" ADD CONSTRAINT "coach_athlete_relations_athlete_id_athlete_profiles_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athlete_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_profiles" ADD CONSTRAINT "coach_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercises" ADD CONSTRAINT "exercises_owner_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("owner_coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assigned_plans" ADD CONSTRAINT "assigned_plans_athlete_id_athlete_profiles_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athlete_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assigned_plans" ADD CONSTRAINT "assigned_plans_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assigned_plans" ADD CONSTRAINT "assigned_plans_template_id_plan_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."plan_templates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_templates" ADD CONSTRAINT "plan_templates_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "load_history_entries" ADD CONSTRAINT "load_history_entries_athlete_id_athlete_profiles_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athlete_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "load_history_entries" ADD CONSTRAINT "load_history_entries_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "load_history_entries" ADD CONSTRAINT "load_history_entries_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "load_history_entries" ADD CONSTRAINT "load_history_entries_set_log_id_set_logs_id_fk" FOREIGN KEY ("set_log_id") REFERENCES "public"."set_logs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_athlete_id_athlete_profiles_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athlete_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_assigned_plan_id_assigned_plans_id_fk" FOREIGN KEY ("assigned_plan_id") REFERENCES "public"."assigned_plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "set_logs" ADD CONSTRAINT "set_logs_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "set_logs" ADD CONSTRAINT "set_logs_exercise_id_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercises"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "set_logs" ADD CONSTRAINT "set_logs_assigned_plan_id_assigned_plans_id_fk" FOREIGN KEY ("assigned_plan_id") REFERENCES "public"."assigned_plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "athlete_invites_token_unique" ON "athlete_invites" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "athlete_invites_coach_idx" ON "athlete_invites" USING btree ("coach_id");--> statement-breakpoint
CREATE INDEX "athlete_profiles_coach_idx" ON "athlete_profiles" USING btree ("coach_id");--> statement-breakpoint
CREATE UNIQUE INDEX "coach_athlete_relations_pair_unique" ON "coach_athlete_relations" USING btree ("coach_id","athlete_id");--> statement-breakpoint
CREATE INDEX "coach_athlete_relations_coach_idx" ON "coach_athlete_relations" USING btree ("coach_id");--> statement-breakpoint
CREATE UNIQUE INDEX "coach_profiles_slug_unique" ON "coach_profiles" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "refresh_tokens_hash_unique" ON "refresh_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "refresh_tokens_family_idx" ON "refresh_tokens" USING btree ("family_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "exercises_owner_idx" ON "exercises" USING btree ("owner_coach_id");--> statement-breakpoint
CREATE INDEX "exercises_primary_muscle_idx" ON "exercises" USING btree ("primary_muscle");--> statement-breakpoint
CREATE INDEX "assigned_plans_athlete_idx" ON "assigned_plans" USING btree ("athlete_id");--> statement-breakpoint
CREATE INDEX "assigned_plans_coach_idx" ON "assigned_plans" USING btree ("coach_id");--> statement-breakpoint
CREATE INDEX "plan_templates_coach_idx" ON "plan_templates" USING btree ("coach_id");--> statement-breakpoint
CREATE INDEX "load_history_athlete_exercise_idx" ON "load_history_entries" USING btree ("athlete_id","exercise_id","performed_at");--> statement-breakpoint
CREATE INDEX "sessions_athlete_started_idx" ON "sessions" USING btree ("athlete_id","started_at");--> statement-breakpoint
CREATE INDEX "set_logs_session_idx" ON "set_logs" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "set_logs_exercise_idx" ON "set_logs" USING btree ("exercise_id");