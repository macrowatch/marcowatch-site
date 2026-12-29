"""Build the single-file public dashboard payload from its existing five parts.
No private repository access and no data changes.
"""
from pathlib import Path
import gzip
import json
import sys

def build(root: Path):
    paths = [root / f"data-part-{i}.txt" for i in range(1, 6)]
    raw = b"".join(p.read_bytes() for p in paths)
    payload = json.loads(raw.decode("utf-8"))
    countries = ("CHN", "USA", "JPN", "FRA", "DEU", "AUS")
    if (not isinstance(payload.get("data"), dict)
            or not isinstance(payload.get("histories"), dict)
            or not all(isinstance(payload["data"].get(c), dict) for c in countries)):
        raise ValueError("Incomplete MacroWatch public dashboard")
    packed = gzip.compress(raw, compresslevel=6, mtime=0)
    if gzip.decompress(packed) != raw:
        raise ValueError("Compression round trip failed")
    (root / "data.json").write_bytes(raw)
    (root / "data.json.gz").write_bytes(packed)
    print(f"Overview verified: {len(countries)} countries, {len(payload['histories'])} histories; "
          f"{len(raw):,} bytes -> {len(packed):,} compressed bytes")

if __name__ == "__main__":
    build(Path(sys.argv[1] if len(sys.argv) > 1 else "."))
