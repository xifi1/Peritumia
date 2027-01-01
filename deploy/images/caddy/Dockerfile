FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS upstream
RUN apk upgrade --no-cache ca-certificates ca-certificates-bundle mailcap \
    && test -s /etc/ssl/certs/ca-certificates.crt \
    && test -s /etc/mime.types \
    && test "$(stat -c %a /data/caddy)" = 1777 \
    && test "$(stat -c %a /config/caddy)" = 1777

# Keep Caddy's official command and standard modules. The release binary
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
        -require=github.com/klauspost/compress@v1.21.0 \
        -require=golang.org/x/net@v0.65.0 \
        -require=github.com/smallstep/certificates@v0.31.0 \
        -require=go.step.sm/crypto@v0.96.1 \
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

# Only the static server and its resources. Compose grants NET_BIND_SERVICE
# for the standard ports. No Alpine tools or shared libraries are needed.
FROM scratch AS runtime
ENV CADDY_VERSION=v2.11.9 XDG_CONFIG_HOME=/config XDG_DATA_HOME=/data
LABEL org.opencontainers.image.licenses=Apache-2.0
COPY --from=upstream /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=upstream /etc/mime.types /etc/mime.types
COPY --from=upstream /etc/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=upstream /usr/share/caddy/index.html /usr/share/caddy/index.html
COPY --from=upstream /config/ /config/
COPY --from=upstream /data/ /data/
COPY --from=build /build/LICENSE /usr/share/licenses/caddy/LICENSE
COPY --from=build /build/caddy /usr/bin/caddy
RUN ["/usr/bin/caddy", "version"]
EXPOSE 80 443 443/udp 2019
WORKDIR /srv
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
