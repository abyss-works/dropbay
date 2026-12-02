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

describe("stateless runtime guard", () => {
  const srcFiles = listSrcFiles();

  it("forbids local filesystem imports in src/ runtime code", () => {
    for (const file of srcFiles) {
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(
        /\bfrom\s+["'](?:node:)?fs(?:\/promises)?["']/.test(content),
        `${file} must not use local filesystem in runtime code`,
      ).toBe(false);
    }
  });

  it("forbids mutable in-memory Map and Set stores in src/server/ and src/app/", () => {
    for (const file of srcFiles) {
      if (!file.startsWith("src/server/") && !file.startsWith("src/app/")) {
        continue;
      }
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      expect(
        /\bnew\s+Map\s*\(/.test(content),
        `${file} must not keep mutable in-memory Map state`,
      ).toBe(false);

      const withoutConstSets = content.replace(
        /\bconst\s+[A-Z][A-Z0-9_]*\s*(?::[^=]+)?=\s*new\s+Set\s*\(/g,
        "",
      );
      expect(
        /\bnew\s+Set\s*\(/.test(withoutConstSets),
        `${file} must not keep mutable in-memory Set state`,
      ).toBe(false);
    }
  });
});
