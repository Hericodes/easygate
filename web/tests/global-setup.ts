import fs from "fs";
import path from "path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

/**
 * Starts an in-memory Postgres (PGlite) on 127.0.0.1:54329 and applies every Prisma migration,
 * so the tests run the real SQL (seat holds, advisory locks, rate-limit upserts) without touching
 * the development or production database.
 */
export default async function setup() {
  const db = await PGlite.create();
  const dir = path.resolve(__dirname, "../prisma/migrations");
  const migrations = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort((a, b) => parseInt(a) - parseInt(b));
  for (const m of migrations) await db.exec(fs.readFileSync(path.join(dir, m, "migration.sql"), "utf8"));

  const server = new PGLiteSocketServer({ db, port: 54329, host: "127.0.0.1" });
  await server.start();
  return async () => {
    await server.stop();
    await db.close();
  };
}
