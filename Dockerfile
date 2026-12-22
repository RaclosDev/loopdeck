# Las imágenes base van fijadas por digest: la misma receta da siempre la misma imagen. Dependabot
# propone los parches (.github/dependabot.yml).

# ── Etapa 1: Build del Frontend (React + Vite) ──────────────────────────────
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS frontend-build
WORKDIR /app/frontend

# Instalamos dependencias primero (mejor uso del caché de Docker)
COPY frontend/package*.json ./
RUN npm ci

# Copiamos el código fuente del frontend y compilamos
COPY frontend/ ./
RUN npm run build
# El resultado queda en /app/frontend/dist

# ── Etapa 2: Build del Backend (Spring Boot + Maven) ────────────────────────
FROM maven:3.9-eclipse-temurin-21@sha256:99e61abcff91a9b1333463bd8451fb18495d6eba9250ac66a338b518f8278320 AS backend-build
WORKDIR /app

# Maven Central limita las descargas (429) a las direcciones compartidas de la CI: se insiste más, y esperando más
# cada vez, que los 3 intentos de serie. También con los 502 y 504, que de serie no se reintentan.
ENV MAVEN_ARGS="-Daether.transport.http.retryHandler.count=8 -Daether.transport.http.retryHandler.intervalMax=60000 -Daether.transport.http.retryHandler.serviceUnavailable=429,502,503,504"

# Copiamos el pom.xml y descargamos dependencias (caché)
COPY backend/pom.xml .
RUN mvn dependency:go-offline -B

# Copiamos fuentes Java
COPY backend/src ./src

# Copiamos el frontend compilado a los recursos estáticos de Spring Boot
COPY --from=frontend-build /app/frontend/dist ./src/main/resources/static

# Compilamos el backend (el .jar ya incluirá el frontend)
RUN mvn clean package -DskipTests -B

# ── Etapa 3: Imagen de producción (JRE mínimo Alpine) ───────────────────────
FROM eclipse-temurin:21-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70
WORKDIR /app

COPY --from=backend-build /app/target/*.jar app.jar

EXPOSE 8080

ENV TZ=Europe/Madrid
RUN apk add --no-cache tzdata && \
    cp /usr/share/zoneinfo/$TZ /etc/localtime && \
    echo $TZ > /etc/timezone && \
    apk del tzdata

ENV SPRING_PROFILES_ACTIVE=prod

# Sin privilegios de root en ejecución
RUN addgroup -S app && adduser -S app -G app
USER app

# Memoria para un contenedor de 512 MB: la mitad para los datos de la aplicación y el resto acotado
# (clases, código compilado, búferes e hilos). Si aun así se agota, el proceso termina en vez de
# quedarse a medias, y la plataforma lo reinicia. Java lee esta variable al arrancar; se puede
# cambiar desde el entorno sin reconstruir.
ENV JDK_JAVA_OPTIONS="-XX:MaxRAMPercentage=50 -XX:MaxMetaspaceSize=160m -XX:ReservedCodeCacheSize=48m -XX:MaxDirectMemorySize=24m -Djdk.nio.maxCachedBufferSize=262144 -XX:+UseSerialGC -XX:+ExitOnOutOfMemoryError"

# Al parar (SIGTERM), Spring deja de aceptar peticiones y termina las que tenga en curso. Debe caber
# en el margen de la plataforma antes del SIGKILL (30 s en Render).
ENV SPRING_LIFECYCLE_TIMEOUT_PER_SHUTDOWN_PHASE=20s

# wget viene con Alpine (BusyBox). /api/version no consulta la base de datos, así que no la despierta.
HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --start-interval=3s --retries=3 \
    CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-8080}/api/version" || exit 1

# /api/version responde el commit desplegado: Render lo da al ejecutar en RENDER_GIT_COMMIT y, en otro
# sitio, se pasa con APP_VERSION. No se definen aquí: un valor vacío taparía el del proveedor.

# Forma exec: Java es el proceso 1 y recibe el SIGTERM directamente.
ENTRYPOINT ["java", "-jar", "app.jar"]
