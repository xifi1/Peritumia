FROM clamav/clamav:1.5.5-debian@sha256:486d0e5f2f54efe773304043ea26b74b1e4d64d7d22c54b32e596ad3634c58fd

# Upgrade glibc, shadow and zstd (DSA-6657-1). Inherit ClamAV's users,
# signatures, entrypoint and ownership of /var/lib/clamav from upstream.
RUN set -eu; \
    . /etc/os-release; test "$VERSION_CODENAME" = trixie; \
    apt-get -o APT::Update::Error-Mode=any update; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
      --only-upgrade --no-install-recommends --no-remove libc6 libc-bin login.defs passwd libzstd1; \
    dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libzstd1)" ge '1.5.7+dfsg-1+deb13u1'; \
    for package in libc6 libc-bin; do \
      dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$package")" ge 2.41-12+deb13u6; \
    done; \
    for package in login.defs passwd; do \
      dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$package")" ge 1:4.17.5-0+deb13u1; \
    done; \
    rm -rf /var/lib/apt/lists/*

# The health check runs as clamav, even when the build context has a strict umask.
COPY --chmod=0644 check-signatures.sh /usr/local/bin/check-signatures.sh
