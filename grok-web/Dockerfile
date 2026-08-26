FROM node:22-bookworm-slim
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends p7zip-full ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY frontend frontend
COPY server server
COPY source source
COPY scripts scripts
COPY tests tests
RUN npm run build

ENV PORT=8787 HOST=0.0.0.0
EXPOSE 8787
CMD ["node", "server/index.mjs"]
