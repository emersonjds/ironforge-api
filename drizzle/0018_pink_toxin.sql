CREATE TABLE "assigned_diets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"athlete_id" uuid NOT NULL,
	"coach_id" uuid NOT NULL,
	"template_id" uuid,
	"name" text NOT NULL,
	"content" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "diet_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid NOT NULL,
	"name" text NOT NULL,
	"content" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assigned_diets" ADD CONSTRAINT "assigned_diets_athlete_id_athlete_profiles_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athlete_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assigned_diets" ADD CONSTRAINT "assigned_diets_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assigned_diets" ADD CONSTRAINT "assigned_diets_template_id_diet_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."diet_templates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diet_templates" ADD CONSTRAINT "diet_templates_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assigned_diets_athlete_idx" ON "assigned_diets" USING btree ("athlete_id");--> statement-breakpoint
CREATE INDEX "assigned_diets_coach_idx" ON "assigned_diets" USING btree ("coach_id");--> statement-breakpoint
CREATE INDEX "diet_templates_coach_idx" ON "diet_templates" USING btree ("coach_id");