import { avg, count, desc, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { z } from "zod";

import {
  filterSessionsByDateRange,
  withDatabaseResult,
} from "../../../lib/database.ts";
import type { Repository } from "../../../lib/types/Repository.ts";
import { sessionsTable } from "../../sessions/models/Session.model.ts";
import {
  GetBestSessionFilterSchema,
  GetSessionsAverageRatingFilterSchema,
  GetSessionsCountFilterSchema,
} from "@surflog/shared/api-schema/stats/StatsSchema";
import { spotsTable } from "../../spots/models/Spot.model.ts";

const createSessionsStatsRepository = (db: FastifyInstance["db"]) => {
  return {
    getCount: (filters: z.infer<typeof GetSessionsCountFilterSchema> = {}) =>
      withDatabaseResult(async () => {
        const [result] = await db
          .select({ count: count(sessionsTable.id) })
          .from(sessionsTable)
          .where(filterSessionsByDateRange(filters));

        return result.count;
      }),

    getAverageRating: (
      filters: z.infer<typeof GetSessionsAverageRatingFilterSchema> = {},
    ) =>
      withDatabaseResult(async () => {
        const [result] = await db
          .select({ average: avg(sessionsTable.rating).mapWith(Number) })
          .from(sessionsTable)
          .where(filterSessionsByDateRange(filters));

        return result.average;
      }),

    getBestSession: (
      filters: z.infer<typeof GetBestSessionFilterSchema> = {},
    ) =>
      withDatabaseResult(async () => {
        const [session] = await db
          .select({
            id: sessionsTable.id,
            name: sessionsTable.name,
            startedAt: sessionsTable.startedAt,
            endedAt: sessionsTable.endedAt,
            rating: sessionsTable.rating,
            spot: spotsTable.name,
          })
          .from(sessionsTable)
          .where(filterSessionsByDateRange(filters))
          .innerJoin(spotsTable, eq(sessionsTable.spotId, spotsTable.id))
          .orderBy(desc(sessionsTable.rating))
          .limit(1);

        if (session === undefined) {
          return null;
        }

        return session;
      }),

    getDaysSinceLastSession: () =>
      withDatabaseResult(async () => {
        const [result] = await db
          .select({
            daysSinceLastSession: sql`CEIL (
                  EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - MAX(${sessionsTable.endedAt})))
                  / 86400
                )`.mapWith((days) => {
              return days === null ? null : Number(days);
            }),
          })
          .from(sessionsTable);

        return result.daysSinceLastSession;
      }),
  } satisfies Repository;
};

export { createSessionsStatsRepository };

export type SessionsStatsRepository = ReturnType<
  typeof createSessionsStatsRepository
>;
