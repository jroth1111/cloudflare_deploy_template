import { drizzle } from "drizzle-orm/d1";

export type DbEnv = {
	DB: D1Database;
};

export type DbClient = ReturnType<typeof drizzle>;

export function createDb(env: DbEnv): DbClient {
	return drizzle(env.DB);
}
