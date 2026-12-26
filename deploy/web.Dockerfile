FROM node:22-alpine AS build
WORKDIR /src
COPY . .
RUN npm ci && npm run build -w @ft/panel && POS_BASE=/arka/ npm run build -w @ft/pos

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/apps/panel/dist /srv/panel
COPY --from=build /src/apps/pos/dist /srv/arka
