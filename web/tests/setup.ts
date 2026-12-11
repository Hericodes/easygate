import { afterAll } from "vitest";
import { prisma } from "@/lib/db";

// Belt and braces: refuse to run against anything but the local test database.
if (!process.env.DATABASE_URL?.includes("127.0.0.1:54329")) {
  throw new Error("Tests must run against the PGlite test database (see vitest.config.ts)");
}

afterAll(async () => {
  await prisma.$disconnect();
});
