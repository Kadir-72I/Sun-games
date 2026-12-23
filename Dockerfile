FROM node:20-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build:prod

ENV PORT=8080
EXPOSE 8080

CMD ["npm", "start"]
