-- Students join the waitlist too: audience tells coach from athlete; only a coach
-- lead carries student_range. Existing rows take the default, coach.
-- Down: ALTER TABLE leads DROP CONSTRAINT leads_coach_student_range_check;
-- ALTER TABLE leads DROP CONSTRAINT leads_audience_check; export athlete leads first (DELETE FROM leads WHERE audience = 'athlete' drops consented data);
-- ALTER TABLE leads DROP COLUMN audience; ALTER TABLE leads ALTER COLUMN student_range SET NOT NULL;
ALTER TABLE "leads" ALTER COLUMN "student_range" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "audience" text DEFAULT 'coach' NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_audience_check" CHECK ("leads"."audience" in ('coach', 'athlete'));--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_coach_student_range_check" CHECK (("leads"."audience" = 'coach') = ("leads"."student_range" is not null));