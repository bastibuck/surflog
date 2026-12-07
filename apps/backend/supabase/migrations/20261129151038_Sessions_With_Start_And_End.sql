DROP INDEX "public"."sessions_name_date_unique";

ALTER TABLE "public"."sessions"
  ADD COLUMN "started_at" timestamp(0) WITH time zone;

ALTER TABLE "public"."sessions"
  ADD COLUMN "ended_at" timestamp(0) WITH time zone;

UPDATE public.sessions
SET
  started_at = (date + TIME '12:00') AT TIME ZONE 'UTC',
  ended_at = (date + TIME '12:01') AT TIME ZONE 'UTC';

ALTER TABLE public.sessions
  ALTER COLUMN started_at SET NOT NULL,
  ALTER COLUMN ended_at SET NOT NULL;

ALTER TABLE "public"."sessions"
  DROP COLUMN "date";

CREATE UNIQUE INDEX sessions_name_unique ON public.sessions USING btree (lower((name)::text), started_at, ended_at);

ALTER TABLE "public"."sessions"
  ADD CONSTRAINT "sessions_start_before_end_check" CHECK ((started_at < ended_at));
