import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// La CI lee frontend/.nvmrc. Si Dependabot sube Node en las imágenes, este test pide subirlo también ahí.
test("la CI y las imágenes compilan con la misma versión de Node", () => {
  const ci = readFileSync("frontend/.nvmrc", "utf8").trim();
  for (const file of ["Dockerfile", "frontend/Dockerfile"])
    assert.equal(
      readFileSync(file, "utf8").match(/^FROM node:(\d+)/m)[1],
      ci,
      file,
    );
});
