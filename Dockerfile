# ---------- build stage ----------
FROM node:22-alpine AS builder

# better-sqlite3 is a native module; needs a C/C++ toolchain + python to build.
RUN apk add --no-cache python3 make g++

WORKDIR /app

# Install dependencies (devDeps included so we can run the TS/esbuild build).
COPY package.json package-lock.json ./
RUN npm ci

# Copy source and build.
COPY . .
RUN npm run build

# Prune devDependencies, keeping the compiled native addon for better-sqlite3.
RUN npm prune --omit=dev

# ---------- runtime stage ----------
FROM node:22-alpine

WORKDIR /app

# Only copy what the server needs to run.
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    MEETINGPLAN_DATA_DIR=/data

# Persistent SQLite DB lives here; mount a volume over it.
VOLUME ["/data"]

EXPOSE 3000

CMD ["node", "dist/server/index.js"]
