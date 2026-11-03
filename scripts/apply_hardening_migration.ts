import { SQL } from "bun";
import * as fs from "fs";
import * as path from "path";

const password = process.env.DATABASE_PASSWORD || "On_agencia_2002";
const projectRef = process.env.SUPABASE_PROJECT_ID || "oacupgyopcjnrjncjcra";

const connStr = `postgresql://postgres.${projectRef}:${encodeURIComponent(password)}@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`;

async function applyHardening() {
  const sql = new SQL(connStr);
  const migrationPath = path.resolve(process.cwd(), "supabase", "migrations", "20261103_security_hardening.sql");
  console.log(`Reading migration from: ${migrationPath}`);
  const sqlContent = fs.readFileSync(migrationPath, "utf-8");

  console.log("Applying security hardening migration to Supabase PostgreSQL...");
  await sql.unsafe(sqlContent);
  console.log("SUCCESS! Security hardening migration successfully executed!");
}

applyHardening().catch((err) => {
  console.error("Migration execution failed:", err);
  process.exit(1);
});
