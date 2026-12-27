import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { assignedPlans } from './schema/index.js';

/** Deleted plans count too: the athlete's history still names their exercises. */
export function isInPlanAssignedTo(athleteId: string, exerciseId: AnyPgColumn) {
  return sql`${exerciseId} = any(array(
    select (planned_exercise ->> 'exerciseId')::uuid
    from ${assignedPlans},
      jsonb_array_elements(${assignedPlans.days}) as plan_day,
      jsonb_array_elements(plan_day -> 'exercises') as planned_exercise
    where ${assignedPlans.athleteId} = ${athleteId}
  ))`;
}
