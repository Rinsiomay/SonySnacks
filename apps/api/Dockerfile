FROM node:22-slim
WORKDIR /app
# openssl dibutuhkan mesin Prisma.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN DATABASE_URL=postgresql://build@localhost/build npx prisma generate
ENV NODE_ENV=production PORT=3000 UPLOAD_DIR=/data/uploads
EXPOSE 3000
# Migrasi diterapkan setiap start (idempoten), lalu server jalan.
CMD ["sh", "-c", "npx prisma migrate deploy && node src/server.js"]
