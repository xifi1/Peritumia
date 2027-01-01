FROM ghcr.io/euro-office/documentserver:v9.3.10@sha256:cf72abbbd8a1b2ab0516eb5f5a486c826debe763e1b73cf287d332443d03e486

# Apply available Ubuntu upgrades without adding or removing packages.
# Keep the editor from the pinned image and its configuration.
RUN set -eu; \
    . /etc/os-release; test "$VERSION_CODENAME" = noble; \
    editor_version() { dpkg-query -W -f='${Version}' euro-office-documentserver; }; \
    editor="$(editor_version)"; test -n "$editor"; \
    apt-get -o APT::Update::Error-Mode=any update; \
    DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends \
      --no-remove -o Dpkg::Options::=--force-confold; \
    test "$(editor_version)" = "$editor"; \
    installed="$(dpkg-query -W -f='${db:Status-Status} ${source:Package} ${binary:Package}\n')"; \
    packages() { printf '%s\n' "$installed" | awk -v source="$1" '$1=="installed" && $2==source {print $3}'; }; \
    for spec in curl:8.5.0-2ubuntu10.18 dbus:1.14.10-4ubuntu4.2 glibc:2.39-0ubuntu8.13 \
        nginx:1.24.0-2ubuntu7.20 shadow:1:4.13+dfsg1-4ubuntu3.4 sudo:1.9.15p5-3ubuntu5.24.04.6; do \
      family="$(packages "${spec%%:*}")"; test -n "$family"; \
      for package in $family; do \
        dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$package")" ge "${spec#*:}"; \
      done; \
    done; \
    rm -rf /var/lib/apt/lists/*

# The upstream standalone image ships a debugger. Only remove it and
# dependencies APT confirms have no other consumers on this architecture.
RUN --network=none set -eu; \
    plan="$(LC_ALL=C apt-get -s --auto-remove purge gdb)"; \
    removed="$(printf '%s\n' "$plan" | awk '/^(Purg|Remv) / {print $2}')"; \
    test -n "$removed"; \
    for package in $removed; do \
      case "${package%%:*}" in \
        gdb|libbabeltrace1|libdebuginfod-common|libdebuginfod1t64|libdw1t64|libipt2|libmpfr6|libpython3.12t64|libsource-highlight-common|libsource-highlight4t64) ;; \
        *) echo "Unexpected dependency removal: $package" >&2; exit 1 ;; \
      esac; \
    done; \
    DEBIAN_FRONTEND=noninteractive apt-get -y --auto-remove purge gdb; \
    test ! -e /usr/bin/gdb; \
    test "$(dpkg-query -W -f='${db:Status-Status}' euro-office-documentserver)" = installed; \
    apt-get check

# The empty Safari wheel handler is blocked by script-src-attr 'none' in the
# host page. Keep the listener passive and patch the startup template as well.
RUN set -eu; \
    cd /var/www/euro-office/documentserver/web-apps/apps/api/documents; \
    for api in api.js.tpl api.js; do \
      test "$(grep -Fc 'iframe.setAttribute("onmousewheel","");' "$api")" = 1; \
      sed -i 's|iframe\.setAttribute("onmousewheel","");|iframe.addEventListener("mousewheel", function () {}, { passive: true }); /* Peritumia 2026-12-24 */|' "$api"; \
      test "$(grep -Fc 'iframe.addEventListener("mousewheel",' "$api")" = 1; \
    done

# Preserve Word's beforeunload save prompt. Cancel its resume-saving timer
# only when the editor is discarded, never on a trip to the navigation cache.
RUN set -eu; \
    cd /var/www/euro-office/documentserver/web-apps/apps/documenteditor/main; \
    test "$(grep -oF 'window.onunload=_.bind(me.onUnload,me)' app.js | wc -l)" -eq 1; \
    sed -i 's|window\.onunload=_\.bind(me\.onUnload,me)|window.onpagehide=function(e){if(!e.persisted)me.onUnload()} /* Peritumia 2026-12-24 */|' app.js; \
    test "$(grep -oF 'window.onpagehide=' app.js | wc -l)" -eq 1

# Chromium may still report hasFocus() during a cross-frame blur. Defer the
# editor's automatic refocus until it can distinguish a click on its canvas
# from a move to the host. Leave all other input transitions unchanged.
RUN set -eu; \
    cd /var/www/euro-office/documentserver/web-apps/apps/documenteditor/main; \
    test "$(grep -oF ':me.api.asc_enableKeyEvents(!0),me.dontCloseDummyComment' app.js | wc -l)" -eq 1; \
    sed -i 's|:me\.api\.asc_enableKeyEvents(!0),me\.dontCloseDummyComment|:"area_id"===e.target.id\&\&!e.relatedTarget?setTimeout(function(){if(document.hasFocus()\&\&document.activeElement===document.body)me.api.asc_enableKeyEvents(!0)},0)/* Peritumia 2026-12-25 */:me.api.asc_enableKeyEvents(!0),me.dontCloseDummyComment|' app.js; \
    test "$(grep -oF 'if(document.hasFocus()&&document.activeElement===document.body)me.api.asc_enableKeyEvents(!0)' app.js | wc -l)" -eq 1

# During startup Word focuses its input and then the document holder. Neither
# should take the keyboard from the host. Keep explicit entry into Word intact.
RUN set -eu; \
    cd /var/www/euro-office/documentserver; \
    sdk=sdkjs/word/sdk-all.js; \
    app=web-apps/apps/documenteditor/main/app.js; \
    test "$(grep -oF 'api.isMobileVersion||api.isEmbedVersion||focusHtmlElement(api.getFocusElement())' "$sdk" | wc -l)" -eq 1; \
    test "$(grep -oF 'focus:function(){var me=this;_.defer(function(){me.cmpEl.focus()},50)},SetDisabled:' "$app" | wc -l)" -eq 1; \
    sed -i 's#api\.isMobileVersion||api\.isEmbedVersion||focusHtmlElement(api\.getFocusElement())#api.isMobileVersion||api.isEmbedVersion||!document.hasFocus()||focusHtmlElement(api.getFocusElement())/* Peritumia 2026-12-25 */#' "$sdk"; \
    sed -i 's#focus:function(){var me=this;_\.defer(function(){me\.cmpEl\.focus()},50)},SetDisabled:#focus:function(){var me=this;_.defer(function(){if(document.hasFocus())me.cmpEl.focus()/* Peritumia 2026-12-25 */},50)},SetDisabled:#' "$app"; \
    test "$(grep -oF 'api.isEmbedVersion||!document.hasFocus()||focusHtmlElement(api.getFocusElement())' "$sdk" | wc -l)" -eq 1; \
    test "$(grep -oF 'if(document.hasFocus())me.cmpEl.focus()/* Peritumia 2026-12-25 */' "$app" | wc -l)" -eq 1
