"use strict";
const { ModuleKind, ScriptTarget, transpileModule } = require("typescript");

module.exports = {
  process(sourceText, sourcePath) {
    const { outputText } = transpileModule(sourceText, {
      fileName: sourcePath.replace(/\.mjs$/, ".js"),
      compilerOptions: {
        allowJs: true,
        esModuleInterop: true,
        module: ModuleKind.CommonJS,
        target: ScriptTarget.ES2022,
      },
    });
    return { code: outputText };
  },
};
