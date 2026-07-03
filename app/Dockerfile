FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js ./
ARG VERSION=v1
ARG BAD=false
ENV VERSION=$VERSION
ENV BAD=$BAD
EXPOSE 8080
USER node
CMD ["node", "server.js"]
