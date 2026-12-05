# AgrarOpen Hof-Server als Docker-Image – baut alles aus dem Quellcode:
#   docker compose up -d          (siehe docker-compose.yml)
#   docker logs agraropen         → Adresse (im Browser öffnen, Hof einrichten), Hof-Code als Notweg
# Daten liegen im Volume /data.

# 1) App und Server bauen
FROM node:24-slim AS bau
WORKDIR /src
COPY app/package.json app/package-lock.json app/
RUN cd app && npm ci --no-audit --no-fund
COPY . .
RUN node tools/bundle.mjs /out

# 2) Nur das Nötige: Node + eine Server-Datei + die App
FROM node:24-slim
WORKDIR /opt/agraropen
COPY --from=bau /out/server.mjs ./
COPY --from=bau /out/web ./web
COPY --from=bau /out/LICENSE /out/THIRD-PARTY-NOTICES.md ./
RUN mkdir -p /data && chown node:node /data
ENV AGRAROPEN_DATA=/data AGRAROPEN_PORT=8443 AGRAROPEN_DOCKER=1 AGRAROPEN_KIND=docker NODE_ENV=production
VOLUME /data
EXPOSE 8443
USER node
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8444/api/info').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--no-warnings", "server.mjs"]
