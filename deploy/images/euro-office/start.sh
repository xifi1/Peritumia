#!/bin/bash
# Standalone services for the Peritumia Compose profile. Only the nginx port is
# published by Compose. PostgreSQL data stays in the private container layer.
set -eu
: "${JWT_SECRET:?A dedicated Euro-Office signing secret is required}"
[[ ${JWT_ENABLED:-true} == true && ${EXAMPLE_ENABLED:-false} == false ]]
for opt in DB_HOST DB_NAME DB_USER DB_PORT DB_PWD AMQP_HOST AMQP_URI REDIS_SERVER_HOST; do
    if [[ -n ${!opt:-} ]]; then echo "Unsupported external service: $opt" >&2; exit 1; fi
done
export PGDATA=/var/lib/postgresql/data
if [[ -f "$PGDATA/PG_VERSION" && $(cat "$PGDATA/PG_VERSION") != 19 ]]; then
    echo 'Existing PostgreSQL cluster requires a separate migration.' >&2
    exit 1
fi
umask 027
install -d -o postgres -g postgres -m 700 /run/postgresql
install -d -o ds -g ds -m 750 "$EO_LOG"/{docservice,converter} "$EO_LIB"/App_Data
DB_PWD=$(openssl rand -hex 32)
# Use the upstream validation, JWT, cache-secret and request-filter logic.
# No admin panel, WOPI, examples, remote plugin updates or external daemons.
WOPI_ENABLED=false ADMINPANEL_ENABLED=false METRICS_ENABLED=false
export WOPI_ENABLED ADMINPANEL_ENABLED METRICS_ENABLED
DB_PWD="$DB_PWD" REDIS_SERVER_HOST=localhost sh /usr/local/lib/euro-office/configure
unset JWT_SECRET
chmod 640 "$EO_CONF/local.json" "$EO_CONF/nginx/ds.conf"
export PGHOST=/run/postgresql
pg() { runuser -u postgres -- "$@"; }
if [[ ! -s "$PGDATA/PG_VERSION" ]]; then
    pg initdb --locale=C.UTF-8 --encoding=UTF8 --auth-local=peer --auth-host=scram-sha-256 >/dev/null
fi
children=()
# shellcheck disable=SC2329
stop() {
    trap - EXIT INT TERM
    if [[ -n ${web:-} ]]; then
        timeout 3 /usr/bin/documentserver-prepare4shutdown.sh || true
        kill -QUIT "$web" 2>/dev/null || true
    fi
    if (( ${#children[@]} )); then kill -TERM "${children[@]}" 2>/dev/null || true; fi
    PGHOST=/run/postgresql pg pg_ctl -D "$PGDATA" -m fast -w -t 5 stop >/dev/null 2>&1 || true
    wait || true
}
trap stop EXIT
trap 'exit 0' TERM INT
# Keep the postmaster attached so wait -n notices a database failure.
runuser -u postgres -- postgres -k /run/postgresql -c listen_addresses=localhost -c unix_socket_permissions=0700 &
postmaster=$!
deadline=$((SECONDS+60))
until pg pg_isready -q -t 1; do
    if (( SECONDS >= deadline )) || ! kill -0 "$postmaster" 2>/dev/null; then
        echo 'PostgreSQL failed to start' >&2
        exit 1
    fi
    sleep 1
done
# The credential is a fresh hex string, never a command-line argument.
if [[ $(pg psql -XAt -c "SELECT 1 FROM pg_roles WHERE rolname='eurooffice'") != 1 ]]; then
    pg createuser --no-createdb --no-createrole --no-superuser eurooffice
fi
printf "ALTER ROLE eurooffice LOGIN PASSWORD '%s';\n" "$DB_PWD" | pg psql -Xq -v ON_ERROR_STOP=1
if [[ $(pg psql -XAt -c "SELECT 1 FROM pg_database WHERE datname='eurooffice'") != 1 ]]; then
    pg createdb -O eurooffice eurooffice
fi
db() { PGPASSWORD="$DB_PWD" psql -X -q -w -h localhost -U eurooffice -d eurooffice -v ON_ERROR_STOP=1 "$@"; }
if [[ $(db -At -c "SELECT to_regclass('public.task_result') IS NOT NULL") != t ]]; then
    db -f "$EO_ROOT/server/schema/postgresql/createdb.sql"
fi
unset DB_PWD PGHOST
runuser -u redis -- valkey-server --bind 127.0.0.1 --dir /var/lib/redis --daemonize no --loglevel warning &
children+=("$!")
rabbit() {
    exec runuser -u rabbitmq -- env HOME=/var/lib/rabbitmq RABBITMQ_MNESIA_BASE=/var/lib/rabbitmq/mnesia \
        RABBITMQ_LOG_BASE=/var/lib/rabbitmq/log RABBITMQ_LOGS=- RABBITMQ_NODE_IP_ADDRESS=127.0.0.1 \
        RABBITMQ_NODENAME=rabbit@localhost ERL_EPMD_ADDRESS=127.0.0.1 RUNNING_UNDER_SYSTEMD=true \
        RABBITMQ_SERVER_ADDITIONAL_ERL_ARGS="+S 2:2 -kernel inet_dist_use_interface {127,0,0,1}" \
        RABBITMQ_CTL_ERL_ARGS="+S 1:1" "$@"
}
rabbit rabbitmq-server &
children+=("$!")
/usr/bin/documentserver-generate-allfonts.sh true
/usr/bin/documentserver-flush-cache.sh -r false
deadline=$((SECONDS+60))
until (rabbit rabbitmq-diagnostics -q check_running) >/dev/null 2>&1; do
    if (( SECONDS >= deadline )); then echo 'RabbitMQ failed to start' >&2; exit 1; fi
    sleep 1
done
launch() {
    cd "$EO_ROOT/server/$1"
    exec runuser -u ds -- env HOME=/home/ds NODE_ENV=production-linux NODE_CONFIG_DIR="$EO_CONF" \
        NODE_DISABLE_COLORS=1 APPLICATION_NAME=euro-office \
        LD_LIBRARY_PATH="$EO_ROOT/server/FileConverter/bin:$EO_ROOT/server/FileConverter/lib" "./$2" \
        >>"$EO_LOG/$2/out.log" 2>>"$EO_LOG/$2/err.log"
}
launch DocService docservice &
children+=("$!")
launch FileConverter converter &
children+=("$!")
nginx -g 'daemon off;' &
web=$!
# A dead service must fail the container even if it exits cleanly.
wait -n
exit 1
