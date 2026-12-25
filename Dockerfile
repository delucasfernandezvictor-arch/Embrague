FROM node:22-alpine
WORKDIR /app
COPY . .
RUN node construir.mjs && mkdir /datos && chown node /datos
USER node
ENV NODE_ENV=production BASE_DATOS=/datos/citas.db PORT=3000
VOLUME /datos
EXPOSE 3000
CMD ["node", "servidor.js"]
