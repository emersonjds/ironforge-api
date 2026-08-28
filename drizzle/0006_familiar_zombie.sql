CREATE TYPE "public"."pix_key_type" AS ENUM('cpf', 'cnpj', 'email', 'phone', 'random');--> statement-breakpoint
ALTER TABLE "coach_profiles" ADD COLUMN "pix_key" text;--> statement-breakpoint
ALTER TABLE "coach_profiles" ADD COLUMN "pix_key_type" "pix_key_type";--> statement-breakpoint
ALTER TABLE "coach_profiles" ADD COLUMN "monthly_price_cents" integer;--> statement-breakpoint
ALTER TABLE "coach_profiles" ADD COLUMN "payment_notes" text;--> statement-breakpoint
CREATE INDEX "coach_athlete_relations_athlete_idx" ON "coach_athlete_relations" USING btree ("athlete_id");