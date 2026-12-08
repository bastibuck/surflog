import type { FastifyInstance } from "fastify";

import type { CreateSessionPayload } from "@surflog/shared/api-schema/sessions/SessionSchema";
import {
  desc,
  eq,
  gt,
  sql,
  type InferInsertModel,
  type InferSelectModel,
} from "drizzle-orm";
import { EntityNotFoundError, withDatabaseResult } from "../../lib/database.ts";
import type { Repository } from "../../lib/types/Repository.ts";
import { brandsTable } from "../gear/models/Brand.model.ts";
import { sailsTable } from "../gear/models/Sail.model.ts";
import { sailsDisplayNameSql } from "../gear/utils/sails.utils.ts";
import { sessionSharesTable } from "../sharing/models/SessionShare.model.ts";
import { spotsTable } from "../spots/models/Spot.model.ts";
import { sessionsTable } from "./models/Session.model.ts";

const createSessionsRepository = (db: FastifyInstance["db"]) => {
  return {
    list: () =>
      withDatabaseResult(() =>
        db
          .select({
            id: sessionsTable.id,
            name: sessionsTable.name,
            startedAt: sessionsTable.startedAt,
            endedAt: sessionsTable.endedAt,
          })
          .from(sessionsTable)
          .orderBy(desc(sessionsTable.startedAt)),
      ),

    findById: (id: string) =>
      withDatabaseResult(async () => {
        const activeShare = db.$with("active_share").as(
          db
            .select({
              sessionId: sessionSharesTable.sessionId,
              tokenPreview: sql<string | null>`
                left(${sessionSharesTable.id}::text, 4)
                || '...'
                || right(${sessionSharesTable.id}::text, 4)
                `.as("token_preview"),
            })
            .from(sessionSharesTable)
            .where(gt(sessionSharesTable.expiresAt, sql`now()`)),
        );

        const [session] = await db
          .with(activeShare)
          .select({
            id: sessionsTable.id,
            name: sessionsTable.name,
            startedAt: sessionsTable.startedAt,
            endedAt: sessionsTable.endedAt,
            rating: sessionsTable.rating,
            notes: sessionsTable.notes,
            spot: spotsTable.name,
            sail: sailsDisplayNameSql,
            shareTokenPreview: activeShare.tokenPreview,
          })
          .from(sessionsTable)
          .where(eq(sessionsTable.id, id))
          .innerJoin(spotsTable, eq(sessionsTable.spotId, spotsTable.id))
          .innerJoin(sailsTable, eq(sessionsTable.sailId, sailsTable.id))
          .innerJoin(brandsTable, eq(sailsTable.brandId, brandsTable.id))
          .leftJoin(activeShare, eq(sessionsTable.id, activeShare.sessionId))
          .limit(1);

        if (session === undefined) {
          throw new EntityNotFoundError("sessions", id);
        }

        return session;
      }),

    create: (session: CreateSessionPayload) =>
      withDatabaseResult(() =>
        db.transaction(async (tx) => {
          let spotId: InferInsertModel<typeof spotsTable>["id"];
          let sailId: InferInsertModel<typeof sailsTable>["id"];

          if (session.sail.action === "create") {
            let brandId: InferInsertModel<typeof brandsTable>["id"];

            if (session.sail.brand.action === "create") {
              brandId = await createBrand(tx, session.sail.brand);
            } else {
              brandId = await resolveBrandId(tx, session.sail.brand.id);
            }

            sailId = await createSail(tx, {
              size: session.sail.size,
              alias: session.sail.alias,
              brandId: brandId,
            });
          } else {
            sailId = await resolveSailId(tx, session.sail.id);
          }

          if (session.spot.action === "create") {
            spotId = await createSpot(tx, session.spot);
          } else {
            spotId = await resolveSpotId(tx, session.spot.id);
          }

          const [newSession] = await tx
            .insert(sessionsTable)
            .values({
              startedAt: new Date(session.startedAt),
              endedAt: new Date(session.endedAt),
              name: session.name,
              rating: session.rating,
              notes: session.notes,
              sailId: sailId,
              spotId: spotId,
            })
            .returning();

          return {
            id: newSession.id,
          };
        }),
      ),

    delete: (id: string) =>
      withDatabaseResult(async () => {
        await db.delete(sessionsTable).where(eq(sessionsTable.id, id));
      }),
  } satisfies Repository;
};

export { createSessionsRepository };

export type SessionsRepository = ReturnType<typeof createSessionsRepository>;

const resolveBrandId = async (
  tx: FastifyInstance["db"],
  brandId: InferSelectModel<typeof brandsTable>["id"],
) => {
  const existingBrand = await tx.query.brands.findFirst({
    columns: { id: true },
    where: {
      id: brandId,
    },
  });

  if (!existingBrand) {
    throw new EntityNotFoundError("brands", brandId);
  }

  return existingBrand.id;
};

const createBrand = async (
  tx: FastifyInstance["db"],
  brand: InferInsertModel<typeof brandsTable>,
) => {
  const [newBrand] = await tx
    .insert(brandsTable)
    .values({
      name: brand.name,
    })
    .returning();

  return newBrand.id;
};

const resolveSailId = async (
  tx: FastifyInstance["db"],
  sailId: InferSelectModel<typeof sailsTable>["id"],
) => {
  const existingSail = await tx.query.sails.findFirst({
    columns: { id: true, brandId: true },
    where: {
      id: sailId,
    },
  });

  if (!existingSail) {
    throw new EntityNotFoundError("sails", sailId);
  }

  return existingSail.id;
};

const createSail = async (
  tx: FastifyInstance["db"],
  sail: InferInsertModel<typeof sailsTable>,
) => {
  const [newSail] = await tx
    .insert(sailsTable)
    .values({
      size: sail.size,
      alias: sail.alias,
      brandId: sail.brandId,
    })
    .returning();

  return newSail.id;
};

const resolveSpotId = async (
  tx: FastifyInstance["db"],
  spotId: InferSelectModel<typeof spotsTable>["id"],
) => {
  const existingSpot = await tx.query.spots.findFirst({
    columns: { id: true },
    where: {
      id: spotId,
    },
  });

  if (!existingSpot) {
    throw new EntityNotFoundError("spots", spotId);
  }

  return existingSpot.id;
};

const createSpot = async (
  tx: FastifyInstance["db"],
  spot: InferInsertModel<typeof spotsTable>,
) => {
  const [newSpot] = await tx
    .insert(spotsTable)
    .values({
      name: spot.name,
    })
    .returning();

  return newSpot.id;
};
