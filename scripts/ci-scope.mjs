import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Pruebas que no entran en la imagen ni la recorren (las de e2e/imagen sí la recorren). */
const isFrontendTest = (path) =>
  /\.test\.tsx?$/.test(path) ||
  path.startsWith("frontend/src/test/") ||
  path === "frontend/playwright.config.ts" ||
  /^frontend\/e2e\/(?!imagen\/)/.test(path);

export function scopeForPaths(paths) {
  // docker: construir la imagen y recorrerla con un navegador. Hace falta en cuanto cambia algo que va
  // dentro de ella, no solo su receta: es la única prueba que une la interfaz y el servidor de verdad.
  const scope = { frontend: false, backend: false, docker: false };
  for (const path of paths) {
    if (
      // android/: la app de Google Play se compila a mano con Bubblewrap, no en CI.
      /^(docs\/|anti-slop\/|android\/)/.test(path) ||
      /^[^/]+\.md$/.test(path) ||
      path === "LICENSE"
    )
      continue;
    if (
      /(^|\/)Dockerfile$/.test(path) ||
      path === ".dockerignore" ||
      /^docker-compose\./.test(path)
    ) {
      scope.frontend = scope.backend = scope.docker = true;
    } else if (path.startsWith("frontend/")) {
      scope.frontend = true;
      if (!isFrontendTest(path)) scope.docker = true;
    } else if (path.startsWith("backend/")) {
      scope.backend = true;
      if (
        /^backend\/src\/main\/java\/com\/loopdeck\/(controller|dto|model|config)\//.test(
          path,
        )
      )
        scope.frontend = true;
      if (!path.startsWith("backend/src/test/")) scope.docker = true;
      if (path === "backend/pom.xml") scope.frontend = true;
    } else if (
      ["package.json", "package-lock.json"].includes(path) ||
      path.startsWith(".husky/")
    ) {
      scope.frontend = true;
    } else {
      scope.frontend = scope.backend = scope.docker = true;
    }
  }
  return scope;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const paths = readFileSync(0, "utf8").split("\0").filter(Boolean);
  for (const [name, required] of Object.entries(scopeForPaths(paths)))
    console.log(`${name}=${required}`);
}
