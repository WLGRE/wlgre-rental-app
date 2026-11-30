# Both sites (rental application and move-in/out inspection) as static files served by nginx.
# docker-compose.yml runs this image twice, once per site, each behind its own Tailscale sidecar.

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm run build:inspection

FROM nginx:1.27-alpine
# SITE (apply or inspection) picks which build this container serves; see nginx.conf.template
COPY --from=build /app/dist /sites/apply
COPY --from=build /app/dist-inspection /sites/inspection
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
ENV SITE=apply
