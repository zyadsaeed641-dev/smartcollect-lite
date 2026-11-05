import ts from "typescript";

// Use the installed compiler; this harness adds no browser/build dependencies.
export default function typescriptLoader(source) {
  return ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
    },
    fileName: this.resourcePath,
  }).outputText;
}
