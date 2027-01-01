"""Use the fixed OneNote parser in ClamAV's offline, vendored Cargo build."""

import hashlib
import json
from pathlib import Path
import tarfile


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


# Keep Cisco's other dependencies pinned. Cargo verifies a directory source
# using the archive digest plus the checksum of each extracted file.
crates = Path("/crates")
vendor = Path(".cargo/vendor")
for line in (crates / "SHA256SUMS").read_text().splitlines():
    expected, filename = line.split()
    archive = crates / filename
    package = vendor / archive.stem
    if digest(archive) != expected or package.exists():
        raise ValueError(f"Unexpected Rust archive or vendor directory: {filename}")
    with tarfile.open(archive) as source:
        source.extractall(vendor, filter="data")
    files = {
        str(path.relative_to(package)): digest(path)
        for path in package.rglob("*")
        if path.is_file()
    }
    (package / ".cargo-checksum.json").write_text(
        json.dumps({"files": files, "package": expected}, sort_keys=True)
    )

# GHSA-4j5m-wc25-pvh7. The upstream release now implements the in-memory
# parse_section_buffer API for which ClamAV used the former Cisco fork.
manifest = Path("libclamav_rust/Cargo.toml")
original = manifest.read_text()
dependency = (
    'onenote_parser = { git = "https://github.com/Cisco-Talos/onenote.rs.git", '
    'branch = "CLAM-2329-new-from-slice" }'
)
if original.count(dependency) != 1:
    raise ValueError("Review ClamAV's OneNote dependency before updating the build")
manifest.write_text(original.replace(dependency, 'onenote_parser = "=1.1.1"'))
