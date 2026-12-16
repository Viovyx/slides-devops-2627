FROM node:alpine
WORKDIR /app
COPY app .
RUN chmod +x startapp.sh
RUN apk add mariadb-client && npm install
EXPOSE 3000
ENTRYPOINT [ "sh", "startapp.sh" ]
