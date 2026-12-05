# AgrarOpen Hof-Server als Docker-Image. Fertiges Image: ghcr.io/skafuu/agraropen (linux/amd64, linux/arm64),
# gebaut mit tools/build-docker.mjs. Selbst bauen: in docker-compose.yml „build: .“ einschalten.
#   docker compose up -d          (siehe docker-compose.yml)
#   docker logs agraropen         → Adresse (im Browser öffnen, Hof einrichten), Hof-Code als Notweg
# Daten liegen im Volume /data.

# 1) App und Server bauen (immer auf der Plattform des Bau-Rechners: das Ergebnis ist reines JavaScript)
FROM --platform=$BUILDPLATFORM node:24-slim AS bau
WORKDIR /src
COPY app/package.json app/package-lock.json app/
RUN cd app && npm ci --no-audit --no-fund
COPY . .
RUN node tools/bundle.mjs /out

# 2) Nur das Nötige: Node + eine Server-Datei + die App
FROM node:24-slim
ARG VERSION=dev
LABEL org.opencontainers.image.title="AgrarOpen" \
      org.opencontainers.image.description="AgrarOpen Hof-Server – Hofbuch für den eigenen Betrieb" \
      org.opencontainers.image.source="https://github.com/SkaFUU/AgrarOpen" \
      org.opencontainers.image.url="https://www.mt-automation.at/agraropen/anleitung/" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.vendor="Michael Thallmayer (MT-Automation)"
WORKDIR /opt/agraropen
COPY --from=bau /out/server.mjs ./
COPY --from=bau /out/web ./web
COPY --from=bau --chmod=644 /out/LICENSE /out/THIRD-PARTY-NOTICES.md ./
RUN mkdir -p /data && chown node:node /data
ENV AGRAROPEN_DATA=/data AGRAROPEN_PORT=8443 AGRAROPEN_DOCKER=1 AGRAROPEN_KIND=docker NODE_ENV=production
VOLUME /data
EXPOSE 8443
USER node
# Prüft den Port nur für diesen Rechner (AGRAROPEN_LOCAL_PORT, sonst AGRAROPEN_PORT + 1)
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "const e=process.env,p=Number(e.AGRAROPEN_LOCAL_PORT||Number(e.AGRAROPEN_PORT||8443)+1);fetch('http://127.0.0.1:'+p+'/api/info').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--no-warnings", "server.mjs"]
