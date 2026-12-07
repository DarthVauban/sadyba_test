import "server-only";

import postgres from "postgres";

let sql: ReturnType<typeof postgres> | undefined;

export function getDatabase() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const options = {
    connect_timeout: 5,
    idle_timeout: 20,
    max: 1,
    // Support Supabase's shared transaction pooler.
    max_pipeline: 1,
    prepare: false,
  };
  return (sql ??= postgres(databaseUrl, options));
}
