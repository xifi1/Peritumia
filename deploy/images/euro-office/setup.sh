#!/bin/sh
set -eu
# Preserve the numeric accounts used by the existing cache and log volumes.
cat >>/etc/passwd <<'USERS'
www-data:x:33:33:nginx:/var/www:/sbin/nologin
redis:x:101:103:Valkey:/var/lib/redis:/sbin/nologin
postgres:x:102:104:PostgreSQL:/var/lib/postgresql:/sbin/nologin
rabbitmq:x:103:105:RabbitMQ:/var/lib/rabbitmq:/sbin/nologin
ds:x:105:107:Euro-Office:/home/ds:/sbin/nologin
USERS
cat >>/etc/group <<'GROUPS'
www-data:x:33:
redis:x:103:
postgres:x:104:
rabbitmq:x:105:
ds:x:107:www-data
GROUPS
for user in www-data redis postgres rabbitmq ds; do
    test "$(id -un "$user")" = "$user"
    test "$(id -gn "$user")" = "$user"
done
test "$(id -u ds)" = 105 && test "$(id -g ds)" = 107
cd /
awk '
    /^P:/ {name=substr($0,3)}
    /^V:/ {version=substr($0,3)}
    /^o:/ {origin=substr($0,3)}
    /^L:/ {license=substr($0,3)}
    /^c:/ {
      if (!name || !version || !origin || !license || length($0) != 42) exit 1
      print name "\t" version "\t" origin "\t" substr($0,3) "\t" license
      name=version=origin=license=""
    }' usr/lib/apk/db/installed > /tmp/packages
test "$(grep -c '^P:' usr/lib/apk/db/installed)" -eq "$(wc -l < /tmp/packages)"
sort /tmp/packages > usr/share/peritumia/wolfi.tsv
rm /tmp/packages
cut -d' ' -f1 /opt/pgsql/share/peritumia/source.sha256 > /usr/share/peritumia/pg.sha256
cut -d' ' -f1 /opt/rabbitmq/archive.sha256 > /usr/share/peritumia/rabbit.sha256
(cd /opt/pgsql && sha256sum -c share/peritumia/SHA256SUMS >/dev/null)
test "$(postgres --version)" = "postgres (PostgreSQL) 19.0"
mkdir -p /run /var/log/nginx /var/lib/nginx/tmp
install -d -o ds -g ds /home/ds /var/www/euro-office/Data "$EO_LOG"
install -d -o postgres -g postgres -m 700 /var/lib/postgresql
install -d -o redis -g redis -m 700 /var/lib/redis
install -d -o rabbitmq -g rabbitmq -m 700 /var/lib/rabbitmq
ln -s "$EO_CONF" /config
# The Peritumia editor never serves the upstream sample application.
rm /etc/nginx/includes/ds-example.conf
for file in /usr/bin/documentserver-generate-allfonts.sh /usr/bin/documentserver-flush-cache.sh /usr/bin/documentserver-pluginsmanager.sh; do
    grep -q 'setsid -w runuser' "$file"
    sed -i -e 's/setsid -w/office-session/g' -e 's/command -v setsid/command -v office-session/g' "$file"
done
fc-cache -f
nginx -t
