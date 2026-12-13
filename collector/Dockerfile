FROM node:20-alpine AS build
WORKDIR /app
COPY collector/package*.json ./
RUN npm ci --no-audit
COPY collector/tsconfig.json .
COPY collector/src src
RUN npm run build && npm prune --omit=dev --no-audit

FROM node:20-alpine
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY collector/package.json .
COPY db/migrations migrations
USER node
CMD ["node","--max-old-space-size=80","dist/index.js"]
