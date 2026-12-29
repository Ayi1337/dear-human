FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci --ignore-scripts --no-audit
COPY src/ src/
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk && rm -rf /var/lib/apt/lists/* && install -o node -g node -d /data
WORKDIR /app
COPY package.json ./
COPY --from=build /app/dist/ dist/
COPY --from=build /app/node_modules/ node_modules/
COPY web/ web/
COPY examples/sample.json examples/letter.json examples/
USER node
ENV DEAR_HUMAN_FONT="Noto Sans CJK SC"
EXPOSE 4747
CMD ["node","dist/cli.js","serve","--host","0.0.0.0","--dir","/data"]
