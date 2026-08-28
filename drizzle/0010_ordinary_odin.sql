CREATE TABLE "coach_payment_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid NOT NULL,
	"changed_by" uuid NOT NULL,
	"previous_pix_key" text,
	"previous_pix_key_type" "pix_key_type",
	"previous_monthly_price_cents" integer,
	"new_pix_key" text,
	"new_pix_key_type" "pix_key_type",
	"new_monthly_price_cents" integer,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "coach_payment_audit" ADD CONSTRAINT "coach_payment_audit_coach_id_coach_profiles_user_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coach_profiles"("user_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_payment_audit" ADD CONSTRAINT "coach_payment_audit_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coach_payment_audit_coach_idx" ON "coach_payment_audit" USING btree ("coach_id","changed_at");