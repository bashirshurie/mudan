FROM node:24-bookworm-slim AS build
WORKDIR /srv
COPY . .
ENV VENDURE_DISABLE_TELEMETRY=true
RUN npm ci --no-audit --no-fund
# Non-secret placeholders for configuration evaluation during Dashboard compilation.
RUN DB_HOST=127.0.0.1 DB_PORT=55434 DB_NAME=mudan DB_SCHEMA=public DB_USERNAME=mudan_app \
    VENDURE_SERVER_PORT=3000 CORS_ORIGINS=http://127.0.0.1:3000,http://127.0.0.1:3001 npm run build -w server
FROM node:24-bookworm-slim
WORKDIR /srv
COPY --from=build /srv/node_modules node_modules
COPY --from=build /srv/apps/server apps/server
WORKDIR /srv/apps/server
RUN mkdir -p static/assets static/email/test-emails && chown -R node:node static
ENV NODE_ENV=production APP_ENV=production
USER node
CMD ["node","dist/index.js"]
