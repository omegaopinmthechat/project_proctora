FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
  python3 \
  openjdk-17-jdk-headless \
  g++ \
  util-linux \
  procps \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile --prod=false

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src

RUN pnpm build

ENV NODE_ENV=production
ENV PORT=10000
EXPOSE 10000

CMD ["node", "dist/server.js"]
