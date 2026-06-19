#!/usr/bin/env node
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(scriptDir, "..");
const etsPath = resolve(repoRoot, "entry/src/main/ets/my_arkts_module.ets");

function printUsage() {
  console.log(`Usage:
  node scripts/run-my-arkts-module.mjs demo
  node scripts/run-my-arkts-module.mjs lookup <lat> <long>
  node scripts/run-my-arkts-module.mjs shapes
  node scripts/run-my-arkts-module.mjs exports`);
}

function rewriteOhosImports(source) {
  const hilogShim = `const hilog = {
  info(domain, tag, message, ...args) {
    const rendered = args.length ? [message, ...args].join(" ") : message;
    console.log(\`[\${tag}] \${rendered}\`);
  }
};`;

  const rewritten = source.replace(
    /^import\s+hilog\s+from\s+["']@ohos\.hilog["'];?\s*$/m,
    hilogShim,
  );

  if (rewritten === source) {
    throw new Error(`Could not find the @ohos.hilog import in ${etsPath}`);
  }

  return rewritten;
}

function stripTypes(source) {
  if (typeof stripTypeScriptTypes !== "function") {
    throw new Error("This runner needs Node.js with node:module.stripTypeScriptTypes support.");
  }

  const emitWarning = process.emitWarning;
  process.emitWarning = (warning, type, ...args) => {
    if (type === "ExperimentalWarning" && String(warning).includes("stripTypeScriptTypes")) {
      return;
    }
    emitWarning.call(process, warning, type, ...args);
  };

  try {
    return stripTypeScriptTypes(source, {
      mode: "transform",
      sourceMap: false,
    });
  } finally {
    process.emitWarning = emitWarning;
  }
}

async function loadArkTsModule() {
  const source = await readFile(etsPath, "utf8");
  const runnableSource = stripTypes(rewriteOhosImports(source));
  const tempDir = await mkdtemp(join(tmpdir(), "my-arkts-module-"));
  const modulePath = join(tempDir, "my_arkts_module.mjs");

  await writeFile(modulePath, runnableSource);
  return import(pathToFileURL(modulePath).href);
}

function readNumber(name, value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${name} must be a finite number, got "${value}"`);
  }
  return parsed;
}

function rectangleSummary(rectangle) {
  return {
    width: rectangle.getWidth(),
    height: rectangle.getHeight(),
    area: rectangle.area(),
    perimeter: rectangle.perimeter(),
  };
}

async function main() {
  const command = process.argv[2] ?? "demo";
  const mod = await loadArkTsModule();

  switch (command) {
    case "demo": {
      mod.my_arkts_function();
      console.log("lookup:", mod.lookup(47.6205, -122.3493));
      console.log("circle:", {
        radius: mod.circle.getRadius(),
        area: mod.circle.area(),
        perimeter: mod.circle.perimeter(),
      });
      console.log("rectangle:", rectangleSummary(mod.rectangle));
      console.log("triangle:", {
        base: mod.triangle.getBase(),
        height: mod.triangle.getHeight(),
        area: mod.triangle.area(),
        perimeter: mod.triangle.perimeter(),
      });
      console.log("created rectangle:", rectangleSummary(mod.createRectangle()));
      break;
    }

    case "lookup": {
      const lat = readNumber("lat", process.argv[3]);
      const long = readNumber("long", process.argv[4]);
      console.log(mod.lookup(lat, long));
      break;
    }

    case "shapes": {
      console.log("circle:", {
        radius: mod.circle.getRadius(),
        area: mod.circle.area(),
        perimeter: mod.circle.perimeter(),
      });
      console.log("rectangle:", rectangleSummary(mod.rectangle));
      console.log("triangle:", {
        base: mod.triangle.getBase(),
        height: mod.triangle.getHeight(),
        area: mod.triangle.area(),
        perimeter: mod.triangle.perimeter(),
      });
      console.log("created rectangle:", rectangleSummary(mod.createRectangle()));
      break;
    }

    case "exports": {
      console.log(Object.keys(mod).sort());
      break;
    }

    case "help":
    case "--help":
    case "-h": {
      printUsage();
      break;
    }

    default:
      printUsage();
      process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
