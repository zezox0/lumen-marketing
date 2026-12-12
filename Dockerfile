# Lumen: one image that serves the API and the built website on one port.
# Build:  docker build -t lumen .
# Run:    see docker-compose.yml (MySQL + app) or DEPLOYMENT.md (managed hosting).

# 1) Build the website (client/dist)
FROM node:22-alpine AS web
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# 2) API + built website
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package*.json ./
# Prisma CLI is a dev dependency but is needed to apply migrations on start.
RUN npm ci && npm cache clean --force
COPY server/ ./
RUN npx prisma generate
COPY --from=web /app/client/dist /app/client/dist
RUN mkdir -p uploads && chown -R node:node /app
USER node
EXPOSE 4000
# Apply pending migrations, then start. Secrets come from the host's environment variables, never the image.
CMD ["sh", "-c", "npx prisma migrate deploy && node src/index.js"]
