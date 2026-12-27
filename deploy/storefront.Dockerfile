FROM node:24-bookworm-slim AS build
WORKDIR /srv
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm ci --no-audit --no-fund
# Use a reachable synthetic catalog API for static generation.
ARG BUILD_SHOP_API
ARG SITE_URL
RUN test -n "$BUILD_SHOP_API" && test -n "$SITE_URL" && \
    VENDURE_SHOP_API_URL="$BUILD_SHOP_API" NEXT_PUBLIC_SITE_URL="$SITE_URL" VENDURE_CHANNEL_TOKEN=__default_channel__ npm run build -w storefront
FROM node:24-bookworm-slim
WORKDIR /srv
COPY --from=build /srv/node_modules node_modules
COPY --from=build --chown=node:node /srv/apps/storefront apps/storefront
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
USER node
CMD ["node","node_modules/next/dist/bin/next","start","apps/storefront","-H","127.0.0.1","-p","3001"]
