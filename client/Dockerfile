FROM node:24-alpine AS build
WORKDIR /app

# Build context is the repository root so the workspace lockfile is available.
COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY client/package.json ./client/package.json
RUN npm ci --workspace=client --include-workspace-root=false --no-audit --no-fund

COPY client ./client

# Empty values produce same-origin API/socket URLs, which nginx proxies to the
# server container. Override these build args only when the API is on another
# origin.
ARG VITE_API_URL=
ARG VITE_WS_URL=
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_WS_URL=$VITE_WS_URL
RUN npm run build --workspace=client

# ─── Production: nginx ────────────────────────────────────────────────────────
FROM nginx:alpine AS runner
COPY --from=build /app/client/dist /usr/share/nginx/html
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
