import { DrizzleQueryError } from "drizzle-orm/errors";
import postgres from "postgres";
import { failure, success, type TypedResult } from "./typed-result.ts";
import type { Constraint, TableName } from "../plugins/database/schema.ts";
import { and, sql } from "drizzle-orm";
import { sessionsTable } from "../modules/sessions/models/Session.model.ts";

type DatabaseError =
  | `DUPLICATE_ENTRY__${TableName}`
  | "DUPLICATE_ENTRY__UNKNOWN"
  | `NOT_FOUND__${TableName}`
  | "NOT_FOUND__UNKNOWN"
  | `CONSTRAINT_VIOLATION__${Constraint}`
  | `CONSTRAINT_VIOLATION__UNKNOWN`;

class EntityNotFoundError extends Error {
  tableName: TableName;

  constructor(table: TableName, identifier: string) {
    super(`${table} > '${identifier}' not found`);

    this.tableName = table;
  }
}

const withDatabaseResult = async <T>(operation: () => Promise<T>) => {
  try {
    return success(await operation());
  } catch (error) {
    return handleDbErrors(error);
  }
};

const handleDbErrors = (error: unknown): TypedResult<never, DatabaseError> => {
  if (error instanceof DrizzleQueryError) {
    if (error.cause instanceof postgres.PostgresError) {
      // DUPLICATION ERROR
      if (error.cause.code === "23505") {
        if (error.cause.table_name) {
          return failure(
            `DUPLICATE_ENTRY__${error.cause.table_name as TableName}` as const,
          );
        }

        return failure("DUPLICATE_ENTRY__UNKNOWN" as const);
      }

      // CHECK CONSTRAINT ERROR
      if (error.cause.code === "23514") {
        if (error.cause.constraint_name) {
          return failure(
            `CONSTRAINT_VIOLATION__${error.cause.constraint_name as Constraint}` as const,
          );
        }

        return failure("CONSTRAINT_VIOLATION__UNKNOWN" as const);
      }
    }
  }

  if (error instanceof EntityNotFoundError) {
    return failure(`NOT_FOUND__${error.tableName}` as const);
  }

  throw error;
};

const filterSessionsByDateRange = ({
  from,
  to,
}: {
  from?: string;
  to?: string;
}) => {
  return and(
    from
      ? sql`${sessionsTable.startedAt} >= (${from}::date::timestamp AT TIME ZONE 'UTC')`
      : undefined,
    to
      ? sql`${sessionsTable.startedAt} < ((${to}::date + 1)::timestamp AT TIME ZONE 'UTC')`
      : undefined,
  );
};

export {
  EntityNotFoundError,
  handleDbErrors,
  withDatabaseResult,
  filterSessionsByDateRange,
};
