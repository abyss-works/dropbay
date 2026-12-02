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
  const staticRegex =
    /^\s*(?:import|export)\b(?:(?!\bfrom\b)[\s\S])*?\bfrom\s+["']([^"']+)["']/gm;
  const sideEffectRegex = /^\s*import\s+["']([^"']+)["']/gm;
  const dynamicImportRegex = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;
  const requireRegex = /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;

  for (const match of content.matchAll(staticRegex)) {
    if (match[1]) imports.push(match[1]);
  }
  for (const match of content.matchAll(sideEffectRegex)) {
    if (match[1]) imports.push(match[1]);
  }
  for (const match of content.matchAll(dynamicImportRegex)) {
    if (match[1]) imports.push(match[1]);
  }
  for (const match of content.matchAll(requireRegex)) {
    if (match[1]) imports.push(match[1]);
  }
  return imports;
}

function resolveImportSpecifier(importerFile: string, spec: string): string {
  if (!spec.startsWith("./") && !spec.startsWith("../")) {
    return spec;
  }
  const normalized = path.posix.normalize(
    path.posix.join(path.posix.dirname(importerFile), spec),
  );
  if (normalized.startsWith("src/")) {
    return `@/${normalized.slice("src/".length)}`;
  }
  return normalized;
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
      for (const rawSpec of imports) {
        const spec = resolveImportSpecifier(file, rawSpec);
        const violated = forbiddenPrefixes.some(
          (prefix) => spec === prefix || spec.startsWith(prefix),
        );
        expect(violated, `${file} must not import "${rawSpec}"`).toBe(false);
      }
    }
  });

  it("keeps src/presentation free of server, platform, DB, cache, and storage imports", () => {
    const forbiddenPrefixes = [
      "@/server/",
      "@/platform/",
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
      for (const rawSpec of imports) {
        const spec = resolveImportSpecifier(file, rawSpec);
        const violated = forbiddenPrefixes.some(
          (prefix) => spec === prefix || spec.startsWith(prefix),
        );
        expect(violated, `${file} must not import "${rawSpec}"`).toBe(false);
      }
    }
  });

  it("forbids src/server/ references in 'use client' files", () => {
    const forbiddenPrefixes = [
      "@/server/",
      "server-only",
      "drizzle-orm",
      "pg",
      "ioredis",
      "@aws-sdk/",
      "better-auth",
    ];

    for (const file of listTsFiles("src")) {
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      if (!/^\s*["']use client["']\s*;?/m.test(content)) {
        continue;
      }
      const imports = extractImports(content);
      for (const rawSpec of imports) {
        const spec = resolveImportSpecifier(file, rawSpec);
        const violated = forbiddenPrefixes.some(
          (prefix) => spec === prefix || spec.startsWith(prefix),
        );
        expect(
          violated,
          `'use client' file ${file} must not reference "${rawSpec}"`,
        ).toBe(false);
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

  it("forbids preemptive empty layer directories and enforces features/platform structure", () => {
    const forbiddenDirs = ["src/core", "src/shared"];
    for (const dir of forbiddenDirs) {
      expect(fs.existsSync(path.join(ROOT, dir)), `${dir} must not exist`).toBe(
        false,
      );
    }

    const featuresDir = path.join(ROOT, "src/features");
    if (fs.existsSync(featuresDir)) {
      for (const featureEntry of fs.readdirSync(featuresDir, { withFileTypes: true })) {
        expect(
          featureEntry.isDirectory(),
          `src/features/${featureEntry.name} must be a feature directory`,
        ).toBe(true);
        const subDir = path.join(featuresDir, featureEntry.name);
        for (const layerEntry of fs.readdirSync(subDir, { withFileTypes: true })) {
          expect(
            layerEntry.isDirectory() &&
              (layerEntry.name === "model" || layerEntry.name === "service"),
            `src/features/${featureEntry.name}/${layerEntry.name} must only be model/ or service/`,
          ).toBe(true);
        }
      }
    }

    const platformDir = path.join(ROOT, "src/platform");
    if (fs.existsSync(platformDir)) {
      for (const entry of fs.readdirSync(platformDir, { withFileTypes: true })) {
        expect(
          entry.isDirectory() &&
            (entry.name === "api" || entry.name === "adapters"),
          `src/platform/${entry.name} must only be api/ or adapters/`,
        ).toBe(true);
      }
    }
  });

  it("enforces unidirectional dependencies for features and platform", () => {
    const modelForbidden = [
      "react",
      "next",
      "@/platform/",
      "@/server/",
      "@/presentation/",
      "@/app/",
      "@/jobs/",
      "server-only",
      "drizzle-orm",
      "pg",
      "ioredis",
      "@aws-sdk/",
      "better-auth",
    ];

    const serviceForbidden = [
      "@/platform/adapters/",
      "@/server/",
      "@/presentation/",
      "@/app/",
      "@/jobs/",
      "server-only",
      "drizzle-orm",
      "pg",
      "ioredis",
      "@aws-sdk/",
      "better-auth",
    ];

    for (const file of listTsFiles("src/features")) {
      const content = fs.readFileSync(path.join(ROOT, file), "utf8");
      const imports = extractImports(content);

      if (/^src\/features\/[^/]+\/model\//.test(file)) {
        for (const rawSpec of imports) {
          const spec = resolveImportSpecifier(file, rawSpec);
          const violated =
            modelForbidden.some((prefix) => spec === prefix || spec.startsWith(prefix)) ||
            /^@\/features\/[^/]+\/service\//.test(spec);
          expect(violated, `${file} must not import "${rawSpec}"`).toBe(false);
        }
      }

      if (/^src\/features\/[^/]+\/service\//.test(file)) {
        expect(
          file.endsWith(".tsx"),
          `${file} in features/*/service/ must not be a .tsx file`,
        ).toBe(false);

        for (const rawSpec of imports) {
          const spec = resolveImportSpecifier(file, rawSpec);
          const violated = serviceForbidden.some(
            (prefix) => spec === prefix || spec.startsWith(prefix),
          );
          expect(violated, `${file} must not import "${rawSpec}"`).toBe(false);
        }
      }
    }

    for (const platformDir of ["src/platform/adapters", "src/platform/api"]) {
      for (const file of listTsFiles(platformDir)) {
        const content = fs.readFileSync(path.join(ROOT, file), "utf8");
        const imports = extractImports(content);
        for (const rawSpec of imports) {
          const spec = resolveImportSpecifier(file, rawSpec);
          const allowed =
            spec.startsWith("@/platform/") || spec.startsWith("@/domain/");
          expect(
            allowed,
            `${file} must only import from @/platform/* or @/domain/* (found "${rawSpec}")`,
          ).toBe(true);
        }
      }
    }
  });
});
