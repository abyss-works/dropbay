import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function listTsFiles(dir: string): string[] {
  const fullDir = path.join(ROOT, dir);
  if (!fs.existsSync(fullDir)) {
    return [];
  }

  const results: string[] = [];
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listTsFiles(rel));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts")
    ) {
      results.push(rel);
    }
  }
  return results;
}

function extractImports(content: string): string[] {
  const imports: string[] = [];
  const staticRegex = /\b(?:import|export)\b[\s\S]*?\bfrom\s+["']([^"']+)["']/g;
  const sideEffectRegex = /^\s*import\s+["']([^"']+)["']/gm;

  for (const match of content.matchAll(staticRegex)) {
    if (match[1]) imports.push(match[1]);
  }
  for (const match of content.matchAll(sideEffectRegex)) {
    if (match[1]) imports.push(match[1]);
  }
  return imports;
}

describe("architecture boundary guard", () => {
  it("keeps src/domain pure without framework, DB, or SDK imports", () => {
    const forbiddenPrefixes = [
      "react",
      "next",
      "drizzle-orm",
      "pg",
      "ioredis",
      "@aws-sdk/",
      "better-auth",
      "server-only",
      "@/server/",
      "@/presentation/",
      "@/app/",
      "@/jobs/",
    ];

    for (const file of listTsFiles("src/domain")) {
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      const imports = extractImports(content);
      for (const spec of imports) {
        const violated = forbiddenPrefixes.some(
          (prefix) => spec === prefix || spec.startsWith(prefix),
        );
        expect(violated, `${file} must not import "${spec}"`).toBe(false);
      }
    }
  });

  it("keeps src/presentation free of server, DB, cache, and storage imports", () => {
    const forbiddenPrefixes = [
      "@/server/",
      "drizzle-orm",
      "pg",
      "ioredis",
      "@aws-sdk/",
      "better-auth",
      "server-only",
    ];

    for (const file of listTsFiles("src/presentation")) {
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      const imports = extractImports(content);
      for (const spec of imports) {
        const violated = forbiddenPrefixes.some(
          (prefix) => spec === prefix || spec.startsWith(prefix),
        );
        expect(violated, `${file} must not import "${spec}"`).toBe(false);
      }
    }
  });

  it("requires server-only import in all src/server runtime files", () => {
    for (const file of listTsFiles("src/server")) {
      if (file.startsWith("src/server/db/schema/")) {
        continue;
      }
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      const imports = extractImports(content);
      expect(
        imports.includes("server-only"),
        `${file} must import "server-only"`,
      ).toBe(true);
    }
  });

  it("forbids preemptive empty layer directories", () => {
    const forbiddenDirs = [
      "src/features",
      "src/platform",
      "src/core",
      "src/shared",
    ];
    for (const dir of forbiddenDirs) {
      expect(fs.existsSync(path.join(ROOT, dir)), `${dir} must not exist`).toBe(
        false,
      );
    }
  });
});
