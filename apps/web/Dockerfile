FROM node:22-alpine AS builder

ARG VITE_API_URL=http://localhost:3000
ARG VITE_AUTH0_DOMAIN
ARG VITE_AUTH0_CLIENT_ID
ARG VITE_AUTH0_AUDIENCE

WORKDIR /app

# Copy root config
COPY package.json .
COPY pnpm-workspace.yaml .
COPY pnpm-lock.yaml .
COPY tsconfig.base.json .

# Copy shared packages
COPY packages ./packages

# Copy app source (and stub api package.json so pnpm workspace resolution works)
COPY apps/web ./apps/web
COPY apps/api/package.json ./apps/api/package.json

# Install dependencies
RUN npm install -g pnpm
RUN pnpm install --frozen-lockfile

# Build shared packages first
WORKDIR /app/packages/shared
RUN pnpm build

WORKDIR /app/apps/web
ENV VITE_API_URL=$VITE_API_URL
RUN test -n "$VITE_AUTH0_DOMAIN" && test -n "$VITE_AUTH0_CLIENT_ID" && test -n "$VITE_AUTH0_AUDIENCE" \
    || (echo 'VITE_AUTH0_DOMAIN, VITE_AUTH0_CLIENT_ID, and VITE_AUTH0_AUDIENCE are required' >&2; exit 1)
RUN pnpm build

FROM nginx:alpine
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
EXPOSE 443
CMD ["nginx", "-g", "daemon off;"]
