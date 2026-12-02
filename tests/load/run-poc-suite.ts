import fs from "node:fs";
import path from "node:path";
import { runConcurrencySuite } from "./concurrency";
import {
  closeSharedClients,
  loadLocalEnv,
  type BenchmarkCaseResult,
} from "./helpers/seedSession";
import { runLoadSuite } from "./load-soak";
import { runPerformanceSuite } from "./performance";
import { runResilienceSuite } from "./resilience";
import { runSse500Suite } from "./sse-500";

type SuiteName = "all" | "concurrency" | "performance" | "load" | "sse" | "resilience";

type CliOptions = {
  suite: SuiteName;
  outPath?: string;
  replicaAPid?: number;
  replicaBPid?: number;
};

function parseArgs(argv: string[]): CliOptions {
  let suite: SuiteName = "all";
  let outPath: string | undefined;
  let replicaAPid: number | undefined;
  let replicaBPid: number | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--suite" && next) {
      if (
        next === "all" ||
        next === "concurrency" ||
        next === "performance" ||
        next === "load" ||
        next === "sse" ||
        next === "resilience"
      ) {
        suite = next;
      } else {
        throw new Error(`Invalid --suite value: ${next}`);
      }
      i += 1;
    } else if (arg === "--out" && next) {
      outPath = next;
      i += 1;
    } else if (arg === "--replica-a-pid" && next) {
      replicaAPid = Number(next);
      i += 1;
    } else if (arg === "--replica-b-pid" && next) {
      replicaBPid = Number(next);
      i += 1;
    }
  }

  return { suite, outPath, replicaAPid, replicaBPid };
}

function printSummaryTable(results: BenchmarkCaseResult[]): void {
  console.log("\n=== PoC Benchmark Summary ===");
  const rows = results.map((r) => ({
    ID: r.id,
    Suite: r.suite,
    Status: r.passed ? "PASS" : "FAIL",
    Name: r.name,
    Threshold: r.threshold,
  }));
  console.table(rows);
}

async function main(): Promise<void> {
  loadLocalEnv();
  const options = parseArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();
  const results: BenchmarkCaseResult[] = [];

  try {
    if (options.suite === "all" || options.suite === "concurrency") {
      results.push(...(await runConcurrencySuite()));
    }
    if (options.suite === "all" || options.suite === "performance") {
      results.push(
        ...(await runPerformanceSuite({ replicaAPid: options.replicaAPid })),
      );
    }
    if (options.suite === "all" || options.suite === "load") {
      results.push(
        ...(await runLoadSuite({
          replicaAPid: options.replicaAPid,
          replicaBPid: options.replicaBPid,
        })),
      );
    }
    if (options.suite === "all" || options.suite === "sse") {
      results.push(
        ...(await runSse500Suite({
          replicaAPid: options.replicaAPid,
          replicaBPid: options.replicaBPid,
        })),
      );
    }
    if (options.suite === "all" || options.suite === "resilience") {
      results.push(...(await runResilienceSuite()));
    }
  } finally {
    await closeSharedClients();
  }

  const finishedAt = new Date().toISOString();
  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;

  const summary = {
    startedAt,
    finishedAt,
    suite: options.suite,
    total: results.length,
    passed: passedCount,
    failed: failedCount,
    results,
  };

  printSummaryTable(results);

  if (options.outPath) {
    const resolved = path.resolve(process.cwd(), options.outPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
    console.log(`Saved JSON report to: ${resolved}`);
  }

  if (failedCount > 0) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error("PoC suite failed:", error);
  process.exitCode = 1;
});
