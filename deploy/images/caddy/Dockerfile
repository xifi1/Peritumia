FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS upstream

# Keep Caddy's official entry point and standard modules. The release binary
# identifies both the source version and its Go module checksum.
FROM golang:1.27.5-alpine3.24@sha256:73ccbb50bd7aee45389a12248d61e76f144a841429551fd6208201b535b09868 AS build
ENV CGO_ENABLED=0 GOTOOLCHAIN=local GOMAXPROCS=2 \
    GOPROXY=https://proxy.golang.org GOSUMDB=sum.golang.org
WORKDIR /build
COPY --from=upstream /usr/bin/caddy /usr/local/bin/upstream-caddy
RUN set -eu; \
    module=github.com/caddyserver/caddy/v2; \
    version="$(upstream-caddy version | cut -d ' ' -f1)"; \
    go mod init caddy; \
    go mod edit -require="$module@$version" \
        -require=github.com/klauspost/compress@v1.20.5 \
        -require=golang.org/x/net@v0.65.0 \
        -require=github.com/smallstep/certificates@v0.31.0 \
        -require=go.step.sm/crypto@v0.96.0 \
        -require=github.com/go-chi/chi/v5@v5.5.0 \
        -require=go.opentelemetry.io/otel/sdk@v1.48.0 \
        -require=go.opentelemetry.io/otel/sdk/log@v1.48.0; \
    otlp=go.opentelemetry.io/otel/exporters/otlp; \
    for spec in otlplog/otlploggrpc@v0.24.0 otlplog/otlploghttp@v0.24.0 \
        otlpmetric/otlpmetricgrpc@v1.48.0 otlpmetric/otlpmetrichttp@v1.48.0 \
        otlptrace@v1.48.0 otlptrace/otlptracegrpc@v1.48.0 otlptrace/otlptracehttp@v1.48.0; do \
        go mod edit -require="$otlp/$spec"; \
        echo "$otlp/$spec" >> otlp.expected; \
    done; \
    go mod download "$module"; \
    grep -Fx "$module $(upstream-caddy version)" go.sum; \
    cp "$GOPATH/pkg/mod/$module@$version/cmd/caddy/main.go" .; \
    cp "$GOPATH/pkg/mod/$module@$version/LICENSE" .; \
    go list -mod=mod -tags=nobadger,nomysql,nopgx -deps . >/dev/null; \
    go mod verify
# Check the binary itself for go-jose v3 and the exact set of OTLP exporters.
RUN set -eu; \
    GOPROXY=off go build -mod=readonly -trimpath -tags=nobadger,nomysql,nopgx -ldflags="-s -w" -o caddy .; \
    go version -m ./caddy > linked; \
    awk '$2 == "github.com/go-jose/go-jose/v3" { exit 1 }' linked; \
    awk '$1 == "dep" && index($2, "go.opentelemetry.io/otel/exporters/otlp/") == 1 {print $2 "@" $3}' linked | sort > otlp.actual; \
    sort -o otlp.expected otlp.expected; \
    diff -u otlp.expected otlp.actual; \
    test "$(./caddy version)" = "$(upstream-caddy version)"; \
    upstream-caddy list-modules > expected; \
    ./caddy list-modules > actual; \
    diff -u expected actual

FROM upstream AS runtime
# HTTPS probes run outside the proxy. Keep the official CA bundle and libcap.
RUN apk del --no-network curl \
    && apk upgrade --no-cache \
    && test ! -e /usr/bin/curl && test ! -e /usr/lib/libcurl.so.4 \
    && test -s /etc/ssl/certs/ca-certificates.crt
COPY --from=build /build/LICENSE /usr/share/licenses/caddy/LICENSE
COPY --from=build /build/caddy /usr/bin/caddy
RUN setcap cap_net_bind_service=+p /usr/bin/caddy \
    && test "$(caddy version | cut -d ' ' -f1)" = "$CADDY_VERSION"
