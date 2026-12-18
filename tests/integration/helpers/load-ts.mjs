// Compiles one dependency-free TypeScript module (it may only have type imports) and imports the result, so the
// integration tests run the REAL src/lib/bcmContract.ts without a build step and on any Node version (Node 22.16 has
// no unflagged TypeScript support).
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

export async function importTypeScript(filePath) {
  const source = await readFile(filePath, 'utf8');
  const { outputText, diagnostics } = ts.transpileModule(source, {
    fileName: filePath,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: false },
  });
  const errors = (diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length) throw new Error(`Cannot transpile ${filePath}: ${errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('; ')}`);
  if (/^\s*import\s+(?!type\b)/m.test(outputText)) throw new Error(`${filePath} has runtime imports; importTypeScript only supports dependency-free modules`);
  const dir = await mkdtemp(path.join(tmpdir(), 'bcm-pos-ts-'));
  try {
    const file = path.join(dir, 'module.mjs');
    await writeFile(file, outputText);
    return await import(pathToFileURL(file).href);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
