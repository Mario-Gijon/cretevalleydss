FROM oven/bun:1 AS dependencies

WORKDIR /app

COPY ./Backend/package.json ./Backend/bun.lockb ./
RUN bun install --production --frozen-lockfile

FROM node:24.24.0-bookworm-slim

WORKDIR /app

COPY --from=dependencies /app/node_modules ./node_modules
COPY ./Backend .

ENV NODE_ENV=production
EXPOSE 5000

CMD ["node", "server.js"]
