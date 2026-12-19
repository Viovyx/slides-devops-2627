#!/bin/bash
#
if [[ -z "$DB_HOST" || -z "$DB_USER" || -z "$DB_PASSWORD" ]]; then
  echo "Environment variables DB_HOST, DB_USER, and DB_PASSWORD must be set."
  exit 1
fi

while true; do
  echo "Attempting to connect to the database at $DB_HOST..."
  mysql -h "$DB_HOST" -u "$DB_USER" -p"$DB_PASSWORD" < setup_db.sql
  if [[ $? -eq 0 ]]; then
    echo "Database setup script executed successfully."
    break
  else
    echo "Failed to connect to the database. Retrying in 10 seconds..."
    sleep 10
  fi
done

node --watch app.js
