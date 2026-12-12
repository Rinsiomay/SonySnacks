FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Rewrite /api/v1 -> api dihitung saat build, jadi alamat api internal diberikan di sini.
ARG SONY_SNACK_API_ORIGIN=http://api:3000
ENV SONY_SNACK_API_ORIGIN=$SONY_SNACK_API_ORIGIN NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
COPY --from=build /app ./
EXPOSE 3000
CMD ["npm", "start"]
