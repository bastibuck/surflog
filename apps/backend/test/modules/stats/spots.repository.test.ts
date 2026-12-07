import * as assert from "node:assert";
import { afterEach, beforeEach, describe, test } from "node:test";

import { setupTestDatabase, type TestDb } from "../../helper.ts";

import { brandsTable } from "../../../src/modules/gear/models/Brand.model.ts";
import { sailsTable } from "../../../src/modules/gear/models/Sail.model.ts";
import { createSpotsStatsRepository } from "../../../src/modules/stats/spots/repository.ts";
import { sessionsTable } from "../../../src/modules/sessions/models/Session.model.ts";
import { spotsTable } from "../../../src/modules/spots/models/Spot.model.ts";

const BRANDS = [
  { id: "62e976d2-56df-4a23-983f-121b1344d233", name: "Gaastra" },
];

const SAILS = [
  {
    id: "5a217ca1-7d92-4403-a33f-fa3dc5f5b0e0",
    size: 9,
    brandId: BRANDS[0].id,
    alias: null,
  },
];

const SPOTS = [
  { id: "c862b734-626b-4029-b2bf-b600d4f7959f", name: "Kloster" },
  { id: "b5611ef0-9783-4f20-9e99-79096ee474ac", name: "Hanstholm" },
  { id: "362d6516-08bc-4fa9-8be3-7d0f0fb4dc73", name: "Tarifa" },
  { id: "3d20e5f8-f05c-4405-a61c-442be8824dd3", name: "Zandvoort" },
];

let currentSessionCount = 0; // used to generate unique session names
const createSessionForSpot = async (
  testDb: TestDb,
  spotId: string,
  {
    date = "2026-10-12",
    rating = 10,
  }: {
    date?: string;
    rating?: number;
  } = {},
) => {
  await testDb.insert(sessionsTable).values([
    {
      startedAt: new Date(`${date}T10:00:00Z`),
      endedAt: new Date(`${date}T11:00:00Z`),
      spotId,
      sailId: SAILS[0].id,
      name: `Session ${currentSessionCount++}`,
      rating,
    },
  ]);
};

describe("Module: stats", () => {
  const { getTestDb } = setupTestDatabase();

  beforeEach(async () => {
    const testDb = getTestDb();

    await testDb.insert(brandsTable).values(BRANDS);
    await testDb.insert(sailsTable).values(SAILS);
    await testDb.insert(spotsTable).values(SPOTS);
  });

  afterEach(async () => {
    const testDb = getTestDb();

    await testDb.delete(sessionsTable);
    await testDb.delete(sailsTable);
    await testDb.delete(brandsTable);
    await testDb.delete(spotsTable);
  });

  describe("repository", () => {
    describe("Most visited spots", () => {
      test("should return an empty array if there are no sessions", async () => {
        const testDb = getTestDb();

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getMostVisited();

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, []);
      });

      test("should return an empty array if there are no spots", async () => {
        const testDb = getTestDb();

        await testDb.delete(spotsTable);

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getMostVisited();

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, []);
      });

      test("should return correct top-three order", async () => {
        const testDb = getTestDb();

        await createSessionForSpot(testDb, SPOTS[0].id);
        await createSessionForSpot(testDb, SPOTS[0].id);
        await createSessionForSpot(testDb, SPOTS[0].id);

        await createSessionForSpot(testDb, SPOTS[1].id);
        await createSessionForSpot(testDb, SPOTS[1].id);

        await createSessionForSpot(testDb, SPOTS[2].id);

        await createSessionForSpot(testDb, SPOTS[3].id);
        await createSessionForSpot(testDb, SPOTS[3].id);
        await createSessionForSpot(testDb, SPOTS[3].id);
        await createSessionForSpot(testDb, SPOTS[3].id);
        await createSessionForSpot(testDb, SPOTS[3].id);

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getMostVisited();

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, [
          {
            id: SPOTS[3].id,
            name: "Zandvoort",
            count: 5,
          },
          {
            id: SPOTS[0].id,
            name: "Kloster",
            count: 3,
          },
          {
            id: SPOTS[1].id,
            name: "Hanstholm",
            count: 2,
          },
        ]);
      });

      test("should ignore spots with zero sessions", async () => {
        const testDb = getTestDb();

        await createSessionForSpot(testDb, SPOTS[1].id);
        await createSessionForSpot(testDb, SPOTS[1].id);
        await createSessionForSpot(testDb, SPOTS[1].id);

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getMostVisited();

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, [
          {
            id: SPOTS[1].id,
            name: "Hanstholm",
            count: 3,
          },
        ]);
      });

      test("should sort by name ASC as the tie-breaker", async () => {
        const testDb = getTestDb();

        await createSessionForSpot(testDb, SPOTS[0].id);
        await createSessionForSpot(testDb, SPOTS[0].id);

        await createSessionForSpot(testDb, SPOTS[1].id);
        await createSessionForSpot(testDb, SPOTS[1].id);

        await createSessionForSpot(testDb, SPOTS[2].id);
        await createSessionForSpot(testDb, SPOTS[2].id);

        await createSessionForSpot(testDb, SPOTS[3].id);
        await createSessionForSpot(testDb, SPOTS[3].id);

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getMostVisited();

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, [
          {
            id: SPOTS[1].id,
            name: "Hanstholm",
            count: 2,
          },
          {
            id: SPOTS[0].id,
            name: "Kloster",
            count: 2,
          },
          {
            id: SPOTS[2].id,
            name: "Tarifa",
            count: 2,
          },
        ]);
      });

      test("should filter most visited spots by date correctly", async () => {
        const testDb = getTestDb();

        await createSessionForSpot(testDb, SPOTS[1].id, { date: "2026-10-10" });
        await createSessionForSpot(testDb, SPOTS[1].id, { date: "2026-10-11" });
        await createSessionForSpot(testDb, SPOTS[0].id, { date: "2026-10-12" });
        await createSessionForSpot(testDb, SPOTS[0].id, { date: "2026-10-13" });
        await createSessionForSpot(testDb, SPOTS[1].id, { date: "2026-10-14" });
        await createSessionForSpot(testDb, SPOTS[1].id, { date: "2026-10-15" });

        const repo = createSpotsStatsRepository(testDb);

        const notFiltered = await repo.getMostVisited();
        assert.strictEqual(notFiltered.success, true);
        assert.deepStrictEqual(notFiltered.data, [
          {
            id: SPOTS[1].id,
            name: "Hanstholm",
            count: 4,
          },
          {
            id: SPOTS[0].id,
            name: "Kloster",
            count: 2,
          },
        ]);

        const filteredFrom = await repo.getMostVisited({ from: "2026-10-13" });
        assert.strictEqual(filteredFrom.success, true);
        assert.deepStrictEqual(filteredFrom.data, [
          {
            id: SPOTS[1].id,
            name: "Hanstholm",
            count: 2,
          },
          {
            id: SPOTS[0].id,
            name: "Kloster",
            count: 1,
          },
        ]);

        const filteredTo = await repo.getMostVisited({ to: "2026-10-13" });
        assert.strictEqual(filteredTo.success, true);
        assert.deepStrictEqual(filteredTo.data, [
          {
            id: SPOTS[1].id,
            name: "Hanstholm",
            count: 2,
          },
          {
            id: SPOTS[0].id,
            name: "Kloster",
            count: 2,
          },
        ]);

        const filteredFromAndTo = await repo.getMostVisited({
          from: "2026-10-13",
          to: "2026-10-14",
        });
        assert.strictEqual(filteredFromAndTo.success, true);
        assert.deepStrictEqual(filteredFromAndTo.data, [
          {
            id: SPOTS[1].id,
            name: "Hanstholm",
            count: 1,
          },
          {
            id: SPOTS[0].id,
            name: "Kloster",
            count: 1,
          },
        ]);
      });
    });

    describe("Top three spots by session ratings", () => {
      test("should return empty array if there are no sessions", async () => {
        const testDb = getTestDb();

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getBestSpots();

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, []);
      });

      test("should return empty array if there are no spots", async () => {
        const testDb = getTestDb();

        await testDb.delete(spotsTable);

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getBestSpots();

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, []);
      });

      test("should return best spots based on session ratings", async () => {
        const testDb = getTestDb();

        await createSessionForSpot(testDb, SPOTS[0].id, { rating: 4 });
        await createSessionForSpot(testDb, SPOTS[0].id, { rating: 5 });

        await createSessionForSpot(testDb, SPOTS[1].id, { rating: 5 });
        await createSessionForSpot(testDb, SPOTS[1].id, { rating: 10 });

        await createSessionForSpot(testDb, SPOTS[2].id, { rating: 6 });
        await createSessionForSpot(testDb, SPOTS[2].id, { rating: 1 });
        await createSessionForSpot(testDb, SPOTS[2].id, { rating: 2 });
        await createSessionForSpot(testDb, SPOTS[2].id, { rating: 3 });

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getBestSpots();

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, [
          {
            id: SPOTS[1].id,
            name: SPOTS[1].name,
            averageRating: 7.5,
            sessionCount: 2,
          },
          {
            id: SPOTS[0].id,
            name: SPOTS[0].name,
            averageRating: 4.5,
            sessionCount: 2,
          },
          {
            id: SPOTS[2].id,
            name: SPOTS[2].name,
            averageRating: 3,
            sessionCount: 4,
          },
        ]);
      });

      test("should use spot name as tie-breaker on same rating", async () => {
        const testDb = getTestDb();

        await createSessionForSpot(testDb, SPOTS[3].id, { rating: 10 });
        await createSessionForSpot(testDb, SPOTS[2].id, { rating: 10 });
        await createSessionForSpot(testDb, SPOTS[0].id, { rating: 10 });
        await createSessionForSpot(testDb, SPOTS[1].id, { rating: 10 });

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getBestSpots();

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, [
          {
            id: SPOTS[1].id,
            name: SPOTS[1].name,
            averageRating: 10,
            sessionCount: 1,
          },
          {
            id: SPOTS[0].id,
            name: SPOTS[0].name,
            averageRating: 10,
            sessionCount: 1,
          },
          {
            id: SPOTS[2].id,
            name: SPOTS[2].name,
            averageRating: 10,
            sessionCount: 1,
          },
        ]);
      });

      test("should filter by date correctly", async () => {
        const testDb = getTestDb();

        await createSessionForSpot(testDb, SPOTS[1].id, {
          date: "2026-10-10",
          rating: 10,
        });
        await createSessionForSpot(testDb, SPOTS[1].id, {
          date: "2026-10-11",
          rating: 8,
        });
        await createSessionForSpot(testDb, SPOTS[0].id, {
          date: "2026-10-12",
          rating: 6,
        });
        await createSessionForSpot(testDb, SPOTS[0].id, {
          date: "2026-10-13",
          rating: 10,
        });
        await createSessionForSpot(testDb, SPOTS[1].id, {
          date: "2026-10-14",
          rating: 2,
        });
        await createSessionForSpot(testDb, SPOTS[1].id, {
          date: "2026-10-15",
          rating: 2,
        });

        const repo = createSpotsStatsRepository(testDb);

        const notFiltered = await repo.getBestSpots();
        assert.strictEqual(notFiltered.success, true);
        assert.deepStrictEqual(notFiltered.data, [
          {
            id: SPOTS[0].id,
            name: SPOTS[0].name,
            averageRating: 8,
            sessionCount: 2,
          },
          {
            id: SPOTS[1].id,
            name: SPOTS[1].name,
            averageRating: 5.5,
            sessionCount: 4,
          },
        ]);

        const filteredFrom = await repo.getBestSpots({ from: "2026-10-13" });
        assert.strictEqual(filteredFrom.success, true);
        assert.deepStrictEqual(filteredFrom.data, [
          {
            id: SPOTS[0].id,
            name: SPOTS[0].name,
            averageRating: 10,
            sessionCount: 1,
          },
          {
            id: SPOTS[1].id,
            name: SPOTS[1].name,
            averageRating: 2,
            sessionCount: 2,
          },
        ]);

        const filteredTo = await repo.getBestSpots({ to: "2026-10-13" });
        assert.strictEqual(filteredTo.success, true);
        assert.deepStrictEqual(filteredTo.data, [
          {
            id: SPOTS[1].id,
            name: SPOTS[1].name,
            averageRating: 9,
            sessionCount: 2,
          },
          {
            id: SPOTS[0].id,
            name: SPOTS[0].name,
            averageRating: 8,
            sessionCount: 2,
          },
        ]);

        const filteredFromAndTo = await repo.getBestSpots({
          from: "2026-10-13",
          to: "2026-10-14",
        });
        assert.strictEqual(filteredFromAndTo.success, true);
        assert.deepStrictEqual(filteredFromAndTo.data, [
          {
            id: SPOTS[0].id,
            name: SPOTS[0].name,
            averageRating: 10,
            sessionCount: 1,
          },
          {
            id: SPOTS[1].id,
            name: SPOTS[1].name,
            averageRating: 2,
            sessionCount: 1,
          },
        ]);
      });
    });

    describe("Average spot rating", () => {
      test("Should return null for spot without sessions", async () => {
        const testDb = getTestDb();

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getAverageSpotRating(SPOTS[2].id);

        assert.strictEqual(result.success, true);
        assert.deepStrictEqual(result.data, null);
      });

      test("Should return entity not found error for unknown spot", async () => {
        const testDb = getTestDb();

        const repo = createSpotsStatsRepository(testDb);

        const result = await repo.getAverageSpotRating(
          "756a54fd-c0e3-4a1d-8056-210b6c0d34c2", // unknown UUID
        );

        assert.strictEqual(result.success, false);
        assert.deepStrictEqual(result.error, "NOT_FOUND__spots");
      });

      test("Should return correct average spot rating", async () => {
        const testDb = getTestDb();

        await createSessionForSpot(testDb, SPOTS[0].id, { rating: 5 });
        await createSessionForSpot(testDb, SPOTS[0].id, { rating: 10 });
        await createSessionForSpot(testDb, SPOTS[1].id, { rating: 1 });

        const repo = createSpotsStatsRepository(testDb);

        const spotZero = await repo.getAverageSpotRating(SPOTS[0].id);

        assert.strictEqual(spotZero.success, true);
        assert.deepStrictEqual(spotZero.data, 7.5);

        const spotOne = await repo.getAverageSpotRating(SPOTS[1].id);

        assert.strictEqual(spotOne.success, true);
        assert.deepStrictEqual(spotOne.data, 1);
      });
    });
  });
});
