import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { problems } from "./ci-ok.mjs";

const needs = (outputs, results) => ({
  changes: { result: "success", outputs },
  "backend-build-test": { result: results[0] },
  "frontend-build-test": { result: results[1] },
  "docker-build": { result: results[2] },
});
const all = { backend: "true", frontend: "true", docker: "true" };
const docs = { backend: "false", frontend: "false", docker: "false" };

test("todo en verde", () =>
  assert.deepEqual(
    problems(needs(all, ["success", "success", "success"])),
    [],
  ));

test("lo que changes descarta puede omitirse", () =>
  assert.deepEqual(
    problems(needs(docs, ["skipped", "skipped", "skipped"])),
    [],
  ));

for (const result of ["failure", "cancelled", "skipped"])
  test(`un trabajo necesario que acaba en ${result} suspende la CI`, () =>
    assert.deepEqual(problems(needs(all, ["success", "success", result])), [
      `docker-build: ${result}`,
    ]));

test("un trabajo no necesario que falla también suspende", () =>
  assert.equal(
    problems(needs(docs, ["failure", "skipped", "skipped"])).length,
    1,
  ));

for (const result of ["failure", "cancelled", "skipped"])
  test(`sin el veredicto de changes (${result}) no se aprueba nada`, () =>
    assert.equal(
      problems({
        ...needs(docs, ["skipped", "skipped", "skipped"]),
        changes: { result },
      }).length,
      1,
    ));

test("una decisión vacía no vale como «no hace falta»", () =>
  assert.equal(
    problems(needs({}, ["skipped", "skipped", "skipped"])).length,
    3,
  ));

test("ci-ok espera a todos los trabajos del workflow", () => {
  const workflow = readFileSync(
    ".github/workflows/build.yml",
    "utf8",
  ).replaceAll("\r\n", "\n");
  const jobs = [...workflow.split("\njobs:\n")[1].matchAll(/^ {2}([\w-]+):$/gm)]
    .map((match) => match[1])
    // avisar-main va después de ci-ok: solo avisa de su resultado.
    .filter((job) => job !== "ci-ok" && job !== "avisar-main");
  assert.match(workflow, /^ {2}avisar-main:\n {4}needs: ci-ok$/m);
  const waited = workflow
    .match(/^ {2}ci-ok:[\s\S]*?needs: \[([^\]]+)\]/m)[1]
    .split(",")
    .map((job) => job.trim());
  assert.deepEqual(waited.toSorted(), jobs.toSorted());
});

test("la orden termina con error y dice qué ha fallado", () => {
  const run = (value) =>
    spawnSync(process.execPath, ["scripts/ci-ok.mjs"], {
      env: { ...process.env, NEEDS: JSON.stringify(value) },
      encoding: "utf8",
    });
  const failed = run(needs(all, ["success", "cancelled", "success"]));
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /frontend-build-test: cancelled/);
  assert.equal(run(needs(all, ["success", "success", "success"])).status, 0);
});
