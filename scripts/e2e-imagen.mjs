// Construye la imagen de producción, la levanta con PostgreSQL como en el servidor (perfil prod y
// 512 MB) y recorre la app con un navegador. Lo borra todo al acabar, también si falla.
//
//   npm run e2e:imagen                          construye y prueba
//   npm run e2e:imagen -- --imagen loopdeck:x   prueba una imagen ya construida
//   npm run e2e:imagen -- --grep 'recorrido'    el resto de opciones van a Playwright
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const imageArg = args.indexOf("--imagen");
const [, prebuilt] = imageArg >= 0 ? args.splice(imageArg, 2) : [];
const id = `loopdeck-prueba-${randomBytes(4).toString("hex")}`;
const image = prebuilt ?? id;
const db = `${id}-db`;
const app = `${id}-app`;
const MEMORY_MB = 512;
/** Un commit inventado, dado al ejecutar como hace Render: /api/version debe responderlo. */
const commit = randomBytes(20).toString("hex");

function docker(...command) {
  const result = spawnSync("docker", command, { encoding: "utf8" });
  if (result.status !== 0)
    throw new Error(`docker ${command[0]}: ${result.stderr || result.error}`);
  return result.stdout.trim();
}

function cleanUp() {
  spawnSync("docker", ["rm", "-f", "-v", app, db]);
  spawnSync("docker", ["network", "rm", id]);
  if (!prebuilt) spawnSync("docker", ["image", "rm", image]);
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

async function waitUntilHealthy(container, seconds) {
  const started = Date.now();
  while (Date.now() - started < seconds * 1000) {
    const [state, health] = docker(
      "inspect",
      "-f",
      "{{.State.Status}} {{.State.Health.Status}}",
      container,
    ).split(" ");
    if (health === "healthy") return Math.round((Date.now() - started) / 1000);
    if (state === "exited") break;
    await sleep(500);
  }
  throw new Error(`${container} no ha llegado a estar sano`);
}

process.on("SIGINT", () => {
  cleanUp();
  process.exit(130);
});

let failed = true;
try {
  if (!prebuilt) {
    const build = spawnSync("docker", ["build", "-t", image, "."], {
      cwd: root,
      stdio: "inherit",
    });
    if (build.status !== 0) throw new Error("No se ha podido construir la imagen");
  }
  // La misma versión de PostgreSQL que en desarrollo; Dependabot la mantiene en un solo sitio.
  const postgres = readFileSync(`${root}/docker-compose.yml`, "utf8").match(
    /image: (postgres:\S+)/,
  )[1];
  const password = randomBytes(16).toString("hex");
  docker("network", "create", id);
  // prettier-ignore
  docker("run", "-d", "--name", db, "--network", id,
    "-e", "POSTGRES_DB=loopdeck", "-e", "POSTGRES_USER=loopdeck", "-e", `POSTGRES_PASSWORD=${password}`,
    "--health-cmd", "pg_isready -h 127.0.0.1 -U loopdeck", "--health-interval", "1s", postgres);
  await waitUntilHealthy(db, 60);

  const port = await freePort();
  const url = `http://localhost:${port}`;
  // El perfil prod viene en la imagen: aquí solo se dan las variables que exige.
  // prettier-ignore
  docker("run", "-d", "--name", app, "--network", id, "-p", `127.0.0.1:${port}:8080`,
    "--memory", `${MEMORY_MB}m`, "--memory-swap", `${MEMORY_MB}m`,
    "-e", `SPRING_DATASOURCE_URL=jdbc:postgresql://${db}:5432/loopdeck`,
    "-e", "SPRING_DATASOURCE_USERNAME=loopdeck", "-e", `SPRING_DATASOURCE_PASSWORD=${password}`,
    "-e", `JWT_SECRET=${randomBytes(32).toString("hex")}`,
    "-e", `CORS_ALLOWED_ORIGINS=${url}`, "-e", `APP_PUBLIC_URL=${url}`,
    "-e", `RENDER_GIT_COMMIT=${commit}`, image);
  console.log(`Imagen sana en ${await waitUntilHealthy(app, 180)} s: ${url}`);

  // Si el archivo de clases no encaja, Java lo ignora sin avisar y el arranque vuelve a ser tres veces más lento.
  if (!docker("exec", app, "cat", "/proc/1/maps").includes("app.jsa"))
    throw new Error("Java no está usando las clases precargadas (app.jsa)");

  const tests = spawnSync(
    process.execPath,
    [
      "node_modules/@playwright/test/cli.js",
      "test",
      "-c",
      "playwright.imagen.config.ts",
      ...args,
    ],
    {
      cwd: `${root}/frontend`,
      stdio: "inherit",
      env: {
        ...process.env,
        LOOPDECK_URL: url,
        LOOPDECK_DB_CONTAINER: db,
        LOOPDECK_COMMIT: commit,
      },
    },
  );
  if (tests.status !== 0) throw new Error("Hay pruebas que fallan");

  const peak = Number(docker("exec", app, "cat", "/sys/fs/cgroup/memory.peak")) / 2 ** 20;
  console.log(`Memoria máxima: ${Math.round(peak)} MB de ${MEMORY_MB} MB`);

  // Un apagado ordenado termina por el SIGTERM (143), no por el SIGKILL del final del plazo (137).
  docker("stop", "-t", "30", app);
  const [exitCode, outOfMemory] = docker(
    "inspect",
    "-f",
    "{{.State.ExitCode}} {{.State.OOMKilled}}",
    app,
  ).split(" ");
  if (exitCode !== "143" || outOfMemory !== "false")
    throw new Error(`Apagado con código ${exitCode} (sin memoria: ${outOfMemory})`);
  failed = false;
} catch (error) {
  console.error(error.message);
  const logs = spawnSync("docker", ["logs", "--tail", "80", app], { encoding: "utf8" });
  console.error(`${logs.stdout ?? ""}${logs.stderr ?? ""}`);
} finally {
  cleanUp();
}
process.exit(failed ? 1 : 0);
