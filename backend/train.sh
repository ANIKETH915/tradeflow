#!/bin/sh
# Used only while the Docker image is built; see "training" in the Dockerfile.
set -eu
mkdir -p /run/postgresql /tmp/pg
chown -R postgres:postgres /run/postgresql /tmp/pg
su postgres -c "initdb -D /tmp/pg -A trust >/dev/null && pg_ctl -D /tmp/pg -o '-c listen_addresses=127.0.0.1 -c fsync=off' -w start >/dev/null"

export PORT=8099 TRADEFLOW_DB_URL=jdbc:postgresql://127.0.0.1:5432/postgres TRADEFLOW_DB_USER=postgres TRADEFLOW_DB_PASSWORD=unused
export TRADEFLOW_SIMULATION_ENABLED=true
TRADEFLOW_JWT_SECRET=$(head -c 48 /dev/urandom | base64 | tr -d '\n'); export TRADEFLOW_JWT_SECRET
java -XX:AOTCacheOutput=/app/app.aot -Dspring.aot.enabled=true -XX:TieredStopAtLevel=1 -jar /app/tradeflow-backend.jar >/tmp/train.log 2>&1 &
server=$!
api=http://127.0.0.1:8099/api/v1
ask() { wget -q -T 60 -O - "$@"; }
i=0
until ask $api/status >/dev/null 2>&1; do
    i=$((i + 1))
    if [ $i -gt 300 ] || ! kill -0 $server 2>/dev/null; then cat /tmp/train.log; exit 1; fi
    sleep 1
done

# The first things a visitor does after the server has slept.
json='Content-Type: application/json'
password=$(head -c 24 /dev/urandom | base64 | tr -d '\n')
ask --header "$json" --post-data "{\"displayName\":\"Training\",\"email\":\"training@example.com\",\"password\":\"$password\"}" $api/auth/register >/dev/null
token=$(ask --header "$json" --post-data "{\"email\":\"training@example.com\",\"password\":\"$password\"}" $api/auth/login | sed 's/.*"accessToken":"\([^"]*\)".*/\1/')
for page in market/stocks 'market/stocks/AAPL/history?range=1D&interval=15M' portfolio portfolio/analytics portfolio/performance trades orders watchlist; do
    ask --header "Authorization: Bearer $token" "$api/$page" >/dev/null
done
ask --header "Authorization: Bearer $token" --header "$json" --post-data '{"symbol":"AAPL","quantity":1}' $api/trades/buy >/dev/null
kill $server
wait $server || true
test -s /app/app.aot
