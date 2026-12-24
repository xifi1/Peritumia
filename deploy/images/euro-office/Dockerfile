FROM ghcr.io/euro-office/documentserver:v9.3.8@sha256:0f19cb676d48f85b826e199ac9e773ea12130f7d32bfc9a45e86aea320441b8a

# Update D-Bus, glibc, nginx and shadow. Include the modules already shipped
# with the editor, without adding packages or replacing its configuration.
RUN set -eu; \
    . /etc/os-release; test "$VERSION_CODENAME" = noble; \
    installed="$(dpkg-query -W -f='${db:Status-Status} ${source:Package} ${binary:Package}\n')"; \
    packages() { printf '%s\n' "$installed" | awk -v source="$1" '$1=="installed" && $2==source {print $3}'; }; \
    apt-get -o APT::Update::Error-Mode=any update; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
      --only-upgrade --no-install-recommends --no-remove -o Dpkg::Options::=--force-confold \
      $(packages dbus) $(packages glibc) $(packages nginx) $(packages shadow); \
    for spec in dbus:1.14.10-4ubuntu4.2 glibc:2.39-0ubuntu8.13 nginx:1.24.0-2ubuntu7.20 shadow:1:4.13+dfsg1-4ubuntu3.4; do \
      family="$(packages "${spec%%:*}")"; test -n "$family"; \
      for package in $family; do \
        dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$package")" ge "${spec#*:}"; \
      done; \
    done; \
    rm -rf /var/lib/apt/lists/*

# The empty Safari wheel handler is blocked by script-src-attr 'none' in the
# host page. Keep the listener passive and patch the startup template as well.
RUN set -eu; \
    cd /var/www/euro-office/documentserver/web-apps/apps/api/documents; \
    for api in api.js.tpl api.js; do \
      test "$(grep -Fc 'iframe.setAttribute("onmousewheel","");' "$api")" = 1; \
      sed -i 's|iframe\.setAttribute("onmousewheel","");|iframe.addEventListener("mousewheel", function () {}, { passive: true }); /* Peritumia 2026-12-24 */|' "$api"; \
      test "$(grep -Fc 'iframe.addEventListener("mousewheel",' "$api")" = 1; \
    done
