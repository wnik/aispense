# syntax=docker/dockerfile:1

# ---- dev: Vite dev server with hot reload ----
FROM node:24-alpine AS dev

# openssl: docker-compose.yml generates the dev server's self-signed certificate on start.
RUN apk add --no-cache openssl

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY . .

EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host"]

# ---- build: compile the static bundle ----
FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY . .
RUN npm run build

# ---- prod: nginx serving the bundle over HTTPS, proxying /api to the backend ----
FROM nginx:alpine AS prod

RUN apk add --no-cache openssl

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Runs before nginx starts: a self-signed certificate, unless one is mounted in /etc/nginx/certs.
COPY --chmod=755 docker/generate-self-signed-cert.sh /docker-entrypoint.d/40-self-signed-cert.sh

EXPOSE 80 443
