FROM clamav/clamav:1.5.5-debian@sha256:486d0e5f2f54efe773304043ea26b74b1e4d64d7d22c54b32e596ad3634c58fd

# DSA-6693-1. Upgrade the installed runtime only. Inherit ClamAV's users,
# signatures, entrypoint and ownership of /var/lib/clamav from upstream.
RUN set -eu; \
    . /etc/os-release; test "$VERSION_CODENAME" = trixie; \
    apt-get -o APT::Update::Error-Mode=any update; \
    DEBIAN_FRONTEND=noninteractive apt-get install -y \
      --only-upgrade --no-install-recommends --no-remove libc6 libc-bin; \
    for package in libc6 libc-bin; do \
      dpkg --compare-versions "$(dpkg-query -W -f='${Version}' "$package")" ge 2.41-12+deb13u6; \
    done; \
    rm -rf /var/lib/apt/lists/*

COPY check-signatures.sh /usr/local/bin/check-signatures.sh
