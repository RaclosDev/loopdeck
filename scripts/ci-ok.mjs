// Veredicto final de la CI: la única comprobación que hace falta exigir en GitHub. Un trabajo omitido
// cuenta como aprobado para GitHub, así que aquí solo se acepta si `changes` decidió que no hacía falta.
import { pathToFileURL } from "node:url";

/** Trabajo → salidas de `changes` que lo hacen necesario (basta con una). */
const REQUIRED_WHEN = {
  "backend-build-test": ["backend"],
  "frontend-build-test": ["frontend"],
  "docker-build": ["docker"],
};

/** Motivos para no dar la CI por buena; vacío si todo está bien. `needs` es el contexto de GitHub. */
export function problems(needs) {
  const { changes, ...jobs } = needs;
  if (changes?.result !== "success")
    return [
      `changes: ${changes?.result ?? "falta"} (sin él no se sabe qué hacía falta)`,
    ];
  const found = [];
  for (const [job, scopes] of Object.entries(REQUIRED_WHEN)) {
    const result = jobs[job]?.result ?? "falta";
    const decisions = scopes.map((scope) => changes.outputs?.[scope]);
    if (decisions.some((value) => value !== "true" && value !== "false"))
      found.push(`${job}: changes no ha decidido si hacía falta`);
    else if (
      result !== "success" &&
      !(result === "skipped" && !decisions.includes("true"))
    )
      found.push(`${job}: ${result}`);
  }
  for (const job of Object.keys(jobs))
    if (!(job in REQUIRED_WHEN))
      found.push(`${job}: no está en scripts/ci-ok.mjs`);
  return found;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const found = problems(JSON.parse(process.env.NEEDS));
  for (const problem of found) console.log(`::error::${problem}`);
  if (!found.length) console.log("Todo lo necesario ha pasado.");
  process.exit(found.length ? 1 : 0);
}
