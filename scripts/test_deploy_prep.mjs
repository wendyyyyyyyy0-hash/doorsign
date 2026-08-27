import { execSync, spawn } from "node:child_process";
import { writeFileSync, mkdtempSync, copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

let failures = 0;
function check(name, condition, detail = "") {
  const status = condition ? "PASS" : "FAIL";
  if (!condition) failures += 1;
  console.log(`[${status}] ${name}${detail ? ` - ${detail}` : ""}`);
}

const key = "s17deploykey_" + "k".repeat(40);

// 1. Production build exists and is standalone-runnable
const out = execSync("npm run build", { encoding: "utf-8" });
check("production build succeeds", out.includes("Compiled successfully"));

// 2. Fresh production-shaped database (separate from dev data)
execSync(`docker compose exec -T postgres psql -U doorsign -d postgres -c "drop database if exists doorsign_prodcheck"`, { stdio: "pipe" });
execSync(`docker compose exec -T postgres psql -U doorsign -d postgres -c "create database doorsign_prodcheck"`, { stdio: "pipe" });

try {
  // 3. Migration procedure exactly as documented for Neon (direct string, idempotent twice)
  const prodUrl = "postgres://doorsign:doorsign@localhost:5432/doorsign_prodcheck";
  const m1 = execSync(`DATABASE_URL=${prodUrl} node scripts/migrate.mjs`, { encoding: "utf-8" });
  const m2 = execSync(`DATABASE_URL=${prodUrl} node scripts/migrate.mjs`, { encoding: "utf-8" });
  check("migrations apply on fresh DB (repeatable)", m1.includes("Migrations complete") && m2.includes("Migrations complete"));

  // 4. Run the production server with env-injected secrets only (no .env.local pickup is
  //    approximated by overriding the vars explicitly; Next standalone start reads process env)
  const server = spawn("npm", ["run", "start", "--", "--port", "3102"], {
    env: { ...process.env, DATABASE_URL: prodUrl, DEVICE_INGEST_KEY: key },
    stdio: "ignore",
    detached: true,
  });
  await new Promise((r) => setTimeout(r, 4000));

  try {
    const health = await fetch("http://localhost:3102/api/health");
    const healthJson = await health.json();
    check("production health against fresh DB", health.status === 200 && healthJson.database === "ok", JSON.stringify(healthJson));

    const page = await fetch("http://localhost:3102/");
    check("dashboard renders on production server", page.status === 200 && (await page.text()).includes("Thermal Disturbance Dashboard"));

    const unauthorized = await fetch("http://localhost:3102/api/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    check("ingest rejects unsigned request (401)", unauthorized.status === 401);

    const signed = await fetch("http://localhost:3102/api/ingest", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Device-Key": key },
      body: JSON.stringify({
        schema_version: 1,
        device_id: "indoor-a",
        role: "INDOOR",
        boot_id: "s17-deploy",
        seq: 1,
        captured_at: new Date().toISOString(),
        temperature_c: 24.0,
        humidity_pct: 50,
        pressure_hpa: 1007,
        door_state: "CLOSED",
        rssi_dbm: -50,
        firmware_version: "s17-deploy",
      }),
    });
    const signedJson = await signed.json();
    check("signed ingest accepted on production server", signed.status === 200 && signedJson.ok === true, JSON.stringify(signedJson));

    const latest = await fetch("http://localhost:3102/api/latest");
    const latestJson = await latest.json();
    check("latest reflects ingested row", latestJson.indoor?.device_id === "indoor-a");
  } finally {
    process.kill(-server.pid, "SIGTERM");
    await new Promise((r) => setTimeout(r, 1000));
  }

  // 5. Environment checklist artifacts
  const deployDoc = readFileSync("docs/DEPLOYMENT.md", "utf-8");
  for (const token of ["DATABASE_URL", "DEVICE_INGEST_KEY", "pooled", "migrate", "/api/health", "ROOT_CA_PEM"]) {
    check(`deployment doc covers ${token}`, deployDoc.includes(token));
  }
  const envExample = readFileSync(".env.example", "utf-8");
  check("env example lists required vars", envExample.includes("DATABASE_URL") && envExample.includes("DEVICE_INGEST_KEY"));

  const gitignore = readFileSync(".gitignore", "utf-8");
  check("secrets remain git-ignored", gitignore.includes(".env.local") && gitignore.includes("secrets.h"));

  const { execFileSync } = await import("node:child_process");
  const tracked = execFileSync("git", ["ls-files"], { encoding: "utf-8" });
  check("no secret files tracked in git", !tracked.split("\n").some((f) => f.endsWith(".env.local") || f.endsWith("secrets.h")));
} finally {
  execSync(`docker compose exec -T postgres psql -U doorsign -d postgres -c "drop database if exists doorsign_prodcheck"`, { stdio: "pipe" });
}

if (failures > 0) {
  console.log(`DEPLOY PREP VALIDATION FAILED: ${failures} failure(s)`);
  process.exit(1);
}
console.log("Deployment preparation validation passed (production build, fresh-DB migration, env-injected run, signed ingest, docs checklist).");
