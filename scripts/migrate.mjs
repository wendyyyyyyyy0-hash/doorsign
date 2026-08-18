import fs from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

const url = process.env.DATABASE_URL ?? "postgres://doorsign:doorsign@localhost:5432/doorsign";
const sql = postgres(url, { max: 1, prepare: false });

try {
  const dir = path.join(process.cwd(), "db", "migrations");
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const source = await fs.readFile(path.join(dir, file), "utf8");
    console.log(`Applying ${file}`);
    await sql.unsafe(source);
  }
  console.log("Migrations complete.");
} finally {
  await sql.end();
}
