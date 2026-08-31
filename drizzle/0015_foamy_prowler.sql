CREATE TYPE "public"."athlete_gender" AS ENUM('male', 'female');--> statement-breakpoint
ALTER TABLE "athlete_profiles" ADD COLUMN "gender" "athlete_gender";