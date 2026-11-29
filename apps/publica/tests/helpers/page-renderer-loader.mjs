import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Node strips types from .ts. Use the installed TypeScript compiler only for JSX.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "grapesjs" || specifier.startsWith("grapesjs/")) {
      assert.fail(`El renderizador intentó importar ${specifier}`);
    }
    if (specifier.startsWith("@/")) {
      return nextResolve(new URL(`../../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    if (context.parentURL && /\.tsx?$/.test(context.parentURL) && specifier.startsWith(".") && !extname(specifier)) {
      const tsx = new URL(`${specifier}.tsx`, context.parentURL);
      return nextResolve(existsSync(tsx) ? tsx.href : `${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.endsWith(".tsx")) return nextLoad(url, context);
    const fileName = fileURLToPath(url);
    return {
      format: "module",
      shortCircuit: true,
      source: ts.transpileModule(readFileSync(fileName, "utf8"), {
        fileName,
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
      }).outputText,
    };
  },
});
