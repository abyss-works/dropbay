import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function listSrcFiles(dir = "src"): string[] {
  const fullDir = path.join(ROOT, dir);
  if (!fs.existsSync(fullDir)) {
    return [];
  }

  const results: string[] = [];
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listSrcFiles(rel));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts")
    ) {
      results.push(rel);
    }
  }
  return results;
}

function isAllowedDbImportFile(file: string): boolean {
  return (
    file.startsWith("src/server/db/") ||
    file.startsWith("src/server/data/") ||
    file === "src/jobs/migrate.ts"
  );
}

function isAllowedPgImportFile(file: string): boolean {
  return isAllowedDbImportFile(file) || file === "src/server/realtime/eventBus.ts";
}

function hasDrizzleValueImport(content: string): boolean {
  const valueFromRegex =
    /^\s*import\s+(?!type\b)(?:(?!\bfrom\b)[\s\S])*?\bfrom\s+["']drizzle-orm(?:\/[^"']*)?["']/gm;
  const sideEffectRegex = /^\s*import\s+["']drizzle-orm(?:\/[^"']*)?["']/m;
  const dynamicOrRequireRegex =
    /\b(?:import|require)\s*\(\s*["']drizzle-orm(?:\/[^"']*)?["']\s*\)/;
  return (
    valueFromRegex.test(content) ||
    sideEffectRegex.test(content) ||
    dynamicOrRequireRegex.test(content)
  );
}

function hasPgImport(content: string): boolean {
  const staticRegex = /\bfrom\s+["']pg["']/;
  const sideEffectRegex = /^\s*import\s+["']pg["']/m;
  const dynamicOrRequireRegex = /\b(?:import|require)\s*\(\s*["']pg["']\s*\)/;
  return (
    staticRegex.test(content) ||
    sideEffectRegex.test(content) ||
    dynamicOrRequireRegex.test(content)
  );
}

describe("server data and infrastructure boundary guard", () => {
  const srcFiles = listSrcFiles();

  it("isolates @aws-sdk imports to src/server/storage/objectStorage.ts", () => {
    for (const file of srcFiles) {
      if (file === "src/server/storage/objectStorage.ts") continue;
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(
        content.includes("@aws-sdk/"),
        `${file} must not import @aws-sdk/* directly`,
      ).toBe(false);
    }
  });

  it("isolates ioredis imports to src/server/cache/valkey.ts", () => {
    for (const file of srcFiles) {
      if (file === "src/server/cache/valkey.ts") continue;
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(
        /\bfrom\s+["']ioredis["']/.test(content),
        `${file} must not import ioredis directly`,
      ).toBe(false);
    }
  });

  it("restricts drizzle-orm value imports to db/data/migrate and pg imports to db/data/migrate/eventBus", () => {
    for (const file of srcFiles) {
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      if (!isAllowedDbImportFile(file)) {
        expect(
          hasDrizzleValueImport(content),
          `${file} must not value-import drizzle-orm outside db/data/migrate`,
        ).toBe(false);
      }
      if (!isAllowedPgImportFile(file)) {
        expect(
          hasPgImport(content),
          `${file} must not import pg outside db/data/migrate/eventBus`,
        ).toBe(false);
      }
    }
  });

  it("restricts Drizzle table mutations to src/server/data/", () => {
    for (const file of srcFiles) {
      if (file.startsWith("src/server/data/")) continue;
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(
        /(?:\b(?:db|tx|getDb\(\))\s*\.\s*(?:insert|update|delete)\s*\(|\.(?:insert|update|delete)\s*\(\s*(?:items|shares)\b)/.test(
          content,
        ),
        `${file} must not mutate DB tables outside src/server/data/`,
      ).toBe(false);
    }
  });

  it("restricts items writes to src/server/data/items.ts and shares writes to src/server/data/shares.ts", () => {
    for (const file of srcFiles) {
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      if (file !== "src/server/data/items.ts") {
        expect(
          /\.(insert|update|delete)\s*\(\s*items\b/.test(content),
          `${file} must not mutate items table outside src/server/data/items.ts`,
        ).toBe(false);
      }
      if (file !== "src/server/data/shares.ts") {
        expect(
          /\.(insert|update|delete)\s*\(\s*shares\b/.test(content),
          `${file} must not mutate shares table outside src/server/data/shares.ts`,
        ).toBe(false);
      }
    }
  });
});
