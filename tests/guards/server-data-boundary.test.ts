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

  it("isolates pg pool creation to src/server/db/client.ts", () => {
    for (const file of srcFiles) {
      if (file === "src/server/db/client.ts") continue;
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(
        /\bfrom\s+["']pg["']/.test(content),
        `${file} must not import pg directly`,
      ).toBe(false);
    }
  });

  it("restricts Drizzle table mutations (.insert/.update/.delete) to src/server/data/", () => {
    for (const file of srcFiles) {
      if (file.startsWith("src/server/data/")) continue;
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(
        /\.(insert|update|delete)\s*\(/.test(content),
        `${file} must not mutate DB tables outside src/server/data/`,
      ).toBe(false);
    }
  });
});
