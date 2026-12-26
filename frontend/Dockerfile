FROM node:20-alpine AS build

WORKDIR /app

COPY frontend /app

RUN npm install --legacy-peer-deps \
    && npm run build

FROM caddy:2.8-alpine

COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/build /srv
