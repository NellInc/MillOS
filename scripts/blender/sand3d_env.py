"""Put a pinned sand3d on sys.path inside headless Blender.

sand3d (https://github.com/Sandflow-ai/sand3d, Apache-2.0) is a Python modelling
vocabulary over bpy. It is a BUILD-TIME authoring tool only: nothing of it ships to
the browser, and no npm dependency is added. Blender 5.2 already carries bpy and
NumPy, so the pure-Python wheel needs nothing else.

The wheel is pinned by version and SHA-256. It is read from
~/.cache/millos/sand3d/ (or $MILLOS_SAND3D_CACHE), downloaded from PyPI into that
cache when absent, and refused when its digest differs. Extraction goes into a
sibling directory keyed by the digest, so a changed wheel can never be imported
under the old name.

Usage, first lines of an authoring script:

    import sys, pathlib
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
    import sand3d_env
    s3d = sand3d_env.load()
"""
import hashlib
import os
import pathlib
import sys
import urllib.request
import zipfile

VERSION = "1.7.0"
WHEEL = f"sand3d-{VERSION}-py3-none-any.whl"
SHA256 = "8e903ad1f79d5db13f98e3baa5ee8884e41b2d2c3b7aa4532c80cf72f6c9c8f1"
URL = ("https://files.pythonhosted.org/packages/74/8e/"
       "ac034ef41d03aa992cf9b286f10e8a8ae91d88905c74193373da178b658b/" + WHEEL)


def _cache():
    root = os.environ.get("MILLOS_SAND3D_CACHE")
    return pathlib.Path(root) if root else pathlib.Path.home() / ".cache" / "millos" / "sand3d"


def _digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def load():
    """Import and return the pinned sand3d, fetching and verifying it if needed."""
    cache = _cache()
    cache.mkdir(parents=True, exist_ok=True)
    wheel = cache / WHEEL
    if not wheel.exists():
        partial = wheel.with_suffix(".part")
        with urllib.request.urlopen(URL, timeout=60) as response, open(partial, "wb") as out:
            out.write(response.read())
        partial.rename(wheel)
    actual = _digest(wheel)
    if actual != SHA256:
        raise RuntimeError(f"sand3d wheel digest {actual} is not the pinned {SHA256}; delete {wheel} to refetch")
    target = cache / f"sand3d-{VERSION}-{SHA256[:12]}"
    if not (target / "sand3d" / "__init__.py").exists():
        with zipfile.ZipFile(wheel) as z:
            z.extractall(target)
    if str(target) not in sys.path:
        sys.path.insert(0, str(target))
    import sand3d
    if sand3d.__version__ != VERSION:
        raise RuntimeError(f"imported sand3d {sand3d.__version__}, pinned {VERSION}")
    return sand3d
