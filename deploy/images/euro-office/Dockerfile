FROM ghcr.io/euro-office/documentserver:v9.3.10@sha256:cf72abbbd8a1b2ab0516eb5f5a486c826debe763e1b73cf287d332443d03e486 AS upstream

# Collect evidence from the reviewed image before applying the existing Word fixes.
RUN --network=none set -eu; \
    mkdir /proof; \
    dpkg-query -W -f='${Package}\t${Version}\t${Architecture}\n' euro-office-documentserver > /proof/office.tsv; \
    test "$(cut -f2 /proof/office.tsv)" = 9.3.10-0; \
    cp /var/lib/dpkg/info/euro-office-documentserver.list /proof/office.list; \
    cp /var/lib/dpkg/info/euro-office-documentserver.md5sums /proof/office.md5sums; \
    test -s /proof/office.md5sums; \
    test "$(grep -c '^enable_supervisor_program()' /entrypoint.sh)" = 1; \
    sed '/^enable_supervisor_program()/,$d' /entrypoint.sh > /configure-office; \
    sed -i '/^if \[ "\$DB_HOST".*localhost.*ensure_owner/,$d' /configure-office; \
    test -s /configure-office

# The empty Safari wheel handler is blocked by script-src-attr 'none' in the
# host page. Keep the listener passive and patch the startup template as well.
RUN --network=none set -eu; \
    cd /var/www/euro-office/documentserver/web-apps/apps/api/documents; \
    for api in api.js.tpl api.js; do \
      test "$(grep -Fc 'iframe.setAttribute("onmousewheel","");' "$api")" = 1; \
      sed -i 's|iframe\.setAttribute("onmousewheel","");|iframe.addEventListener("mousewheel", function () {}, { passive: true }); /* Peritumia 2026-12-24 */|' "$api"; \
      test "$(grep -Fc 'iframe.addEventListener("mousewheel",' "$api")" = 1; \
    done

# Preserve Word's beforeunload save prompt. Cancel its resume-saving timer
# only when the editor is discarded, never on a trip to the navigation cache.
RUN --network=none set -eu; \
    cd /var/www/euro-office/documentserver/web-apps/apps/documenteditor/main; \
    test "$(grep -oF 'window.onunload=_.bind(me.onUnload,me)' app.js | wc -l)" -eq 1; \
    sed -i 's|window\.onunload=_\.bind(me\.onUnload,me)|window.onpagehide=function(e){if(!e.persisted)me.onUnload()} /* Peritumia 2026-12-24 */|' app.js; \
    test "$(grep -oF 'window.onpagehide=' app.js | wc -l)" -eq 1

# Chromium may still report hasFocus() during a cross-frame blur. Defer the
# editor's automatic refocus until it can distinguish a click on its canvas
# from a move to the host. Leave all other input transitions unchanged.
RUN --network=none set -eu; \
    cd /var/www/euro-office/documentserver/web-apps/apps/documenteditor/main; \
    test "$(grep -oF ':me.api.asc_enableKeyEvents(!0),me.dontCloseDummyComment' app.js | wc -l)" -eq 1; \
    sed -i 's|:me\.api\.asc_enableKeyEvents(!0),me\.dontCloseDummyComment|:"area_id"===e.target.id\&\&!e.relatedTarget?setTimeout(function(){if(document.hasFocus()\&\&document.activeElement===document.body)me.api.asc_enableKeyEvents(!0)},0)/* Peritumia 2026-12-25 */:me.api.asc_enableKeyEvents(!0),me.dontCloseDummyComment|' app.js; \
    test "$(grep -oF 'if(document.hasFocus()&&document.activeElement===document.body)me.api.asc_enableKeyEvents(!0)' app.js | wc -l)" -eq 1

# During startup Word focuses its input and then the document holder. Neither
# should take the keyboard from the host. Keep explicit entry into Word intact.
RUN --network=none set -eu; \
    cd /var/www/euro-office/documentserver; \
    sdk=sdkjs/word/sdk-all.js; \
    app=web-apps/apps/documenteditor/main/app.js; \
    test "$(grep -oF 'api.isMobileVersion||api.isEmbedVersion||focusHtmlElement(api.getFocusElement())' "$sdk" | wc -l)" -eq 1; \
    test "$(grep -oF 'focus:function(){var me=this;_.defer(function(){me.cmpEl.focus()},50)},SetDisabled:' "$app" | wc -l)" -eq 1; \
    sed -i 's#api\.isMobileVersion||api\.isEmbedVersion||focusHtmlElement(api\.getFocusElement())#api.isMobileVersion||api.isEmbedVersion||!document.hasFocus()||focusHtmlElement(api.getFocusElement())/* Peritumia 2026-12-25 */#' "$sdk"; \
    sed -i 's#focus:function(){var me=this;_\.defer(function(){me\.cmpEl\.focus()},50)},SetDisabled:#focus:function(){var me=this;_.defer(function(){if(document.hasFocus())me.cmpEl.focus()/* Peritumia 2026-12-25 */},50)},SetDisabled:#' "$app"; \
    test "$(grep -oF 'api.isEmbedVersion||!document.hasFocus()||focusHtmlElement(api.getFocusElement())' "$sdk" | wc -l)" -eq 1; \
    test "$(grep -oF 'if(document.hasFocus())me.cmpEl.focus()/* Peritumia 2026-12-25 */' "$app" | wc -l)" -eq 1

# PostgreSQL 19 from the upstream release tarball, for the editor's local cluster.
# https://ftp.postgresql.org/pub/source/v19.0/postgresql-19.0.tar.bz2.sha256
FROM cgr.dev/chainguard/wolfi-base@sha256:b21adfae7b9dbb0d111b082ad484b38ec007d86b3bdc5b67b2bdeafbeebb82d1 AS pg-build
RUN apk add --no-cache build-base make binutils linux-headers pkgconf perl bzip2 curl \
    openssl-4.0-dev=4.0.5_git20261229-r0 zlib-dev
RUN apk add --no-cache bison flex
WORKDIR /src
RUN set -eu; \
    curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 --max-time 300 \
        -o postgresql-19.0.tar.bz2 https://ftp.postgresql.org/pub/source/v19.0/postgresql-19.0.tar.bz2; \
    echo 'a89fd70efbad6a08c7dbed8d4872e3af30170d9e5ca9dc7906523be95b4e692d  postgresql-19.0.tar.bz2' | sha256sum -c -
RUN --network=none set -eu; \
    tar -xjf postgresql-19.0.tar.bz2; \
    cd postgresql-19.0; \
    ./configure --prefix=/opt/pgsql --without-readline --without-icu --with-ssl=openssl; \
    make -s -j2; \
    make -s install
RUN --network=none <<'PG_BUNDLE'
set -eu
export LC_ALL=C
dest=/bundle/opt/pgsql
meta=$dest/share/peritumia
mkdir -p "$dest/bin" "$dest/lib"
cp -a /opt/pgsql/share "$dest/"
for bin in postgres pg_ctl initdb pg_isready psql createdb createuser dropdb dropuser \
           pg_controldata pg_dump pg_dumpall pg_restore reindexdb vacuumdb; do
    test "$(/opt/pgsql/bin/"$bin" --version)" = "$bin (PostgreSQL) 19.0"
    cp /opt/pgsql/bin/"$bin" "$dest/bin/"
done
# Keep the server modules, conversion routines and libpq. PostgreSQL was built
# without LDAP or GSSAPI. Neither SDK headers, build rules nor ECPG are needed.
for lib in /opt/pgsql/lib/*.so; do
    test ! -L "$lib" || continue
    cp "$lib" "$dest/lib/"
done
cp -a /opt/pgsql/lib/libpq.so.5* "$dest/lib/"
test -s "$dest/lib/plpgsql.so"
test -s "$dest/lib/libpq.so.5"
mkdir -p "$meta"
cp /src/postgresql-19.0/COPYRIGHT "$meta/"
/opt/pgsql/bin/pg_config --configure > "$meta/configure.txt"
cd /src
sha256sum postgresql-19.0.tar.bz2 > "$meta/source.sha256"
cat > "$meta/source.json" <<'PG_SOURCE'
{
  "name": "postgresql",
  "version": "19.0",
  "license": "PostgreSQL",
  "downloadLocation": "https://ftp.postgresql.org/pub/source/v19.0/postgresql-19.0.tar.bz2",
  "purl": "pkg:generic/postgresql@19.0",
  "cpe": "cpe:2.3:a:postgresql:postgresql:19.0:*:*:*:*:*:*:*"
}
PG_SOURCE
cd "$dest"
readelf -d bin/* lib/*.so lib/libpq.so.5 > /tmp/pg-dynamic
sed -n 's/^.*(NEEDED).*\[\([^]]*\)\].*$/\1/p' /tmp/pg-dynamic | sort -u > "$meta/needed.txt"
grep -Fxq libpq.so.5 "$meta/needed.txt"
grep -Fxq libssl.so.4 "$meta/needed.txt"
grep -Fxq libcrypto.so.4 "$meta/needed.txt"
if grep -E 'sqlite|heimdal|krb5|gssapi|ldap' "$meta/needed.txt"; then exit 1; fi
find bin lib share -type f | sort > /tmp/pg-files
while IFS= read -r path; do sha256sum "$path"; done < /tmp/pg-files > "$meta/SHA256SUMS"
PG_BUNDLE

FROM scratch AS pg
COPY --from=pg-build /bundle/opt/pgsql/ /opt/pgsql/

FROM cgr.dev/chainguard/wolfi-base@sha256:b21adfae7b9dbb0d111b082ad484b38ec007d86b3bdc5b67b2bdeafbeebb82d1 AS rabbit
RUN apk add --no-cache curl xz
RUN <<'RABBIT_ARCHIVE'
set -eu
version=4.4.2
file=rabbitmq-server-generic-unix-$version.tar.xz
sha=0760d7f6e6701efce0cd2dd54a74eb17676b82934247b46cf674137c98d99280
curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 --connect-timeout 15 --max-time 180 \
    "https://github.com/rabbitmq/rabbitmq-server/releases/download/v$version/$file" -o "/tmp/$file"
echo "$sha  /tmp/$file" | sha256sum -c -
mkdir -p /opt/rabbitmq
tar -xJf "/tmp/$file" -C /opt/rabbitmq --strip-components=1
printf '%s  %s\n' "$sha" "$file" >/opt/rabbitmq/archive.sha256
RABBIT_ARCHIVE
RUN --network=none <<'RABBIT_INVENTORY'
set -eu
cd /opt/rabbitmq
test -s LICENSE
test -s LICENSE-MPL-2.0
test -x sbin/rabbitmq-server
test -x sbin/rabbitmq-diagnostics
test -s plugins/rabbit-4.4.2/ebin/rabbit.beam
for file in plugins/*/ebin/*.app; do
    name=${file##*/}
    name=${name%.app}
    version=$(sed -n 's/.*{vsn, *"\([^"]*\)"}.*/\1/p' "$file")
    test "$file" = "plugins/$name-$version/ebin/$name.app"
    sum=$(sha256sum "$file")
    printf '%s\t%s\t%s\t%s\n' "$name" "$version" "$file" "${sum%% *}"
done >applications.tsv
test "$(wc -l <applications.tsv)" -eq 81
RABBIT_INVENTORY

FROM cgr.dev/chainguard/wolfi-base@sha256:b21adfae7b9dbb0d111b082ad484b38ec007d86b3bdc5b67b2bdeafbeebb82d1 AS system
RUN mkdir -p /r/etc/apk /r/usr/bin \
    && ln -s dash /r/usr/bin/sh \
    && cp -a /etc/apk/keys /etc/apk/repositories /r/etc/apk/ \
    && apk add --initdb --no-cache --root /r wolfi-baselayout dash bash ca-certificates-bundle coreutils libcurl-minimal=8.24.0-r0 curl=8.24.0-r0 \
      libstdc++ libxml2-16 libxss libxtst nginx-mainline Xvfb xvfb-run xauth openssl zlib jq \
      erlang-29=29.2.1-r0 valkey-9.2 tini runuser sed grep gawk procps findutils diffutils gzip \
      fontconfig font-liberation font-crosextra-carlito font-crosextra-caladea ttf-dejavu \
      glibc-2.44-locale-posix openssl-4.0-libssl openssl-4.0-libcrypto

FROM pg-build AS utilities
COPY session.c /session.c
RUN --network=none cc -O2 -Wall -Werror -fPIE -pie -Wl,-z,relro,-z,now -o /office-session /session.c

FROM scratch AS runtime
COPY --from=system /r/ /
ENV PATH=/opt/pgsql/bin:/opt/rabbitmq/sbin:/usr/local/bin:/usr/bin:/bin \
    EO_ROOT=/var/www/euro-office/documentserver EO_CONF=/etc/euro-office/documentserver \
    EO_LOG=/var/log/euro-office/documentserver EO_LIB=/var/lib/euro-office/documentserver \
    LANG=C.UTF-8 LC_ALL=C.UTF-8
COPY --from=upstream /var/www/euro-office/documentserver/ /var/www/euro-office/documentserver/
COPY --from=upstream /var/lib/euro-office/documentserver/ /var/lib/euro-office/documentserver/
COPY --from=upstream /etc/euro-office/documentserver/ /etc/euro-office/documentserver/
COPY --from=upstream /etc/nginx/includes/ /etc/nginx/includes/
COPY --from=upstream /usr/share/doc/euro-office-documentserver/ /usr/share/doc/euro-office-documentserver/
COPY --from=upstream /usr/local/lib/euro-office/ /usr/local/lib/euro-office/
COPY --from=upstream /usr/bin/documentserver-prepare4shutdown.sh /usr/bin/documentserver-generate-allfonts.sh /usr/bin/documentserver-flush-cache.sh /usr/bin/documentserver-pluginsmanager.sh /usr/bin/
COPY --from=upstream /proof/ /usr/share/peritumia/
COPY --from=upstream /configure-office /usr/local/lib/euro-office/configure
COPY --from=pg /opt/pgsql/ /opt/pgsql/
COPY --from=rabbit /opt/rabbitmq/ /opt/rabbitmq/
COPY --from=utilities /office-session /usr/local/bin/office-session
COPY nginx.conf /etc/nginx/nginx.conf
COPY setup.sh /usr/local/lib/euro-office/setup.sh
RUN --network=none sh /usr/local/lib/euro-office/setup.sh
COPY --chmod=755 start.sh /usr/local/bin/start-office
EXPOSE 80
ENTRYPOINT ["/usr/bin/tini","--","/usr/local/bin/start-office"]
