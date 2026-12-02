import { build } from "esbuild";

const serverOnlyStubPlugin = {
  name: "server-only-stub",
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^server-only$/ }, () => ({
      path: "server-only",
      namespace: "server-only-stub",
    }));
    pluginBuild.onLoad({ filter: /.*/, namespace: "server-only-stub" }, () => ({
      contents: "",
      loader: "js",
    }));
  },
};

await build({
  entryPoints: {
    migrate: "src/jobs/migrate.ts",
    "cleanup-expired": "src/jobs/cleanup-expired.ts",
  },
  outdir: "dist/jobs",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  sourcemap: true,
  plugins: [serverOnlyStubPlugin],
});
