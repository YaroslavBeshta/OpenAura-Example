import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
dotenv.config({ path: path.join(root, ".env") });

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3001),
  jwtSecret: required("JWT_SECRET", "aurabooks_dev_jwt_secret_change_me"),
  databasePath: path.resolve(
    root,
    process.env.DATABASE_PATH ?? "./data/aurabooks.db",
  ),
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  openaura: {
    url: required("OPENAURA_URL", "http://localhost:8080").replace(/\/$/, ""),
    adminApiKey: required(
      "OPENAURA_ADMIN_API_KEY",
      "oa_admin_dev_bootstrap_change_me",
    ),
    appApiKey: process.env.OPENAURA_APP_API_KEY ?? "",
  },
};
