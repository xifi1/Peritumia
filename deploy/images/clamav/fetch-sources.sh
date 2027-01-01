#!/bin/sh
# Fetch only the reviewed archives. Extraction and compilation run offline.
set -eu
mkdir -p /src /crates

fetch() {
    curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 \
        --connect-timeout 20 --max-time 240 --output "$2.part" "$1"
    printf '%s  %s\n' "$3" "$2.part" | sha256sum -c -
    mv "$2.part" "$2"
}

cd /src
archive=clamav-1.5.5.tar.gz
sha=90284644e5568732c15fc4f4312fd0f09ac14c14e5b29fba3909d4da4e281b1e
fetch "https://www.clamav.net/downloads/production/$archive" "$archive" "$sha"

cd /crates
cat > SHA256SUMS <<'CRATES'
ec8c03e23e2dff7a559bcb91adb17468fb9376b132e17a2789fba19efea34984  onenote_parser-1.1.1.crate
ddd74a9687298c6858e9b88ec8935ec45d22e8fd5e6394fa1bd4e99a87789c76  uuid-1.23.1.crate
19d36299972b96b8ae7e8f04ecbf75fb41a27bf3781af00abcf57609774cb911  sanitise-file-name-1.0.0.crate
ba7795da175654fe16979af73f81f26a8ea27638d8d9823d317016888a63dc4c  enum-primitive-derive-0.3.0.crate
CRATES
while read -r sha file; do
    name=${file%-[0-9]*}
    fetch "https://static.crates.io/crates/$name/$file" "$file" "$sha"
done < SHA256SUMS
