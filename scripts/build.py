"""Build deterministic CarbonCode runtime and reviewer-source ZIPs."""
import argparse
import json
import os
import re
import stat
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
BROWSERS = ("firefox", "chromium")
RUNTIME_SUFFIXES = {".js", ".mjs", ".css", ".html", ".json", ".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".woff", ".woff2", ".ttf", ".txt", ".md"}
TEST_SUFFIXES = {".js", ".mjs", ".cjs", ".py", ".json", ".html", ".css", ".svg"}
RESERVED_NAMES = {"CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$", *(f"COM{i}" for i in "123456789¹²³"), *(f"LPT{i}" for i in "123456789¹²³")}


def safe_name(name):
    """Require a portable, relative ZIP entry name (safe on Windows too)."""
    if not isinstance(name, str) or not name or "\\" in name or name.startswith("/"):
        raise ValueError(f"Invalid archive path: {name!r}")
    parts = name.split("/")
    for part in parts:
        if (not part or part in {".", ".."} or part[-1] in " ." or
                any(ord(c) < 32 or c in '<>:"|?*' for c in part) or
                part.split(".", 1)[0].rstrip(" ").upper() in RESERVED_NAMES):
            raise ValueError(f"Invalid archive path: {name!r}")
    return name


class Package:
    """Reject duplicate/case-conflicting entries, including file/dir conflicts."""
    def __init__(self):
        self.files = {}
        self.paths = {}

    def add(self, name, data):
        safe_name(name)
        parts = name.split("/")
        for i in range(1, len(parts) + 1):
            path = "/".join(parts[:i])
            key = path.casefold()
            is_file = i == len(parts)
            if key in self.paths:
                previous, previous_file = self.paths[key]
                if previous != path or previous_file or is_file:
                    raise ValueError(f"Conflicting archive path: {name} ({previous})")
            else:
                self.paths[key] = (path, is_file)
        self.files[name] = data


def linked(path):
    if path.is_symlink() or getattr(path, "is_junction", lambda: False)():
        return True
    try:
        # Windows junctions and other reparse points also exist on Python <3.12.
        return bool(getattr(path.lstat(), "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT)
    except FileNotFoundError:
        return False


def confined(root, name):
    """Reject symlink/junction ancestors before traversing a source tree."""
    root = Path(root)
    path = root / name
    current = root
    if linked(current):
        raise ValueError("Linked source root")
    for part in Path(name).parts:
        current = current / part
        if linked(current):
            raise ValueError(f"Unexpected link in source: {name}")
    try:
        path.resolve().relative_to(root.resolve())
    except ValueError as exc:
        raise ValueError(f"Source path escapes project: {name}") from exc
    return path

def add_file(package, path, name, required=True):
    if linked(path):
        raise ValueError(f"Unexpected link in source: {name}")
    if not path.is_file():
        if required or path.exists():
            raise ValueError(f"Missing or invalid source file: {name}")
        return
    package.add(name, path.read_bytes())


def add_tree(package, folder, prefix="", suffixes=RUNTIME_SUFFIXES, allow_pycache=False):
    if linked(folder) or not folder.is_dir():
        raise ValueError(f"Missing or linked source directory: {folder.name}")
    for path in sorted(folder.iterdir(), key=lambda p: p.name):
        name = f"{prefix}/{path.name}" if prefix else path.name
        if linked(path):
            raise ValueError(f"Unexpected link in source: {name}")
        if allow_pycache and path.name == "__pycache__" and path.is_dir():
            continue
        if path.name.startswith(".") or path.name.casefold() in {"node_modules", "__pycache__", "thumbs.db"}:
            raise ValueError(f"Unexpected development/private entry: {name}")
        if path.is_dir():
            add_tree(package, path, name, suffixes, allow_pycache)
        elif path.is_file() and path.suffix.lower() in suffixes:
            add_file(package, path, name)
        else:
            raise ValueError(f"Unexpected source entry: {name}")


def payload(browser, root=ROOT):
    if browser not in BROWSERS:
        raise ValueError("Unsupported browser")
    root = Path(root)
    package = Package()
    add_tree(package, confined(root, "src/common"))
    add_tree(package, confined(root, f"src/browsers/{browser}"))
    for name in ("NOTICE.md", "PRIVACY.md", "LICENSE"):
        add_file(package, confined(root, name), name)
    return package.files


def version_of(files):
    manifest = json.loads(files["manifest.json"])
    version = manifest.get("version")
    if (not isinstance(version, str) or
            not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){1,3}", version) or
            any(int(part) > 65535 for part in version.split(".")) or
            not any(int(part) for part in version.split("."))):
        raise ValueError(f"Invalid extension version: {version!r}")
    return version


def shared_version(root=ROOT):
    versions = {version_of(payload(browser, root)) for browser in BROWSERS}
    if len(versions) != 1:
        raise ValueError(f"Browser versions differ: {sorted(versions)}")
    return versions.pop()


def source_payload(root=ROOT):
    """Allowlist public source, not a copy of the local QA workspace."""
    root = Path(root)
    package = Package()
    for name in ("README.md", "README.ru.md", "CHANGELOG.md", "NOTICE.md", "PRIVACY.md", "LICENSE", "QA.md",
                 ".gitattributes", ".gitignore", ".prettierrc.json",
                 "scripts/build.py", "scripts/verify.py", ".github/workflows/verify.yml",
                 "docs/carboncode-banner.svg", "docs/brand-mark.svg", "docs/carboncode-social.png", "docs/score-panel.svg"):
        add_file(package, confined(root, name), name, required=name != ".prettierrc.json")
    add_tree(package, confined(root, "src"), "src")
    add_tree(package, confined(root, "tests"), "tests", TEST_SUFFIXES, allow_pycache=True)
    return package.files


def write_archive(files, target):
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    # Write on the target filesystem, then atomically replace the complete ZIP.
    with TemporaryDirectory(prefix=".carboncode-build-", dir=target.parent) as tmp:
        temporary = Path(tmp) / target.name
        checked = Package()
        for name in files:
            checked.add(name, b"")
        with ZipFile(temporary, "w", ZIP_DEFLATED, compresslevel=9) as archive:
            for name, data in sorted(files.items()):
                safe_name(name)
                info = ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
                info.create_system = 3
                info.compress_type = ZIP_DEFLATED
                info.external_attr = 0o100644 << 16
                archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
        os.replace(temporary, target)
    return target


def build(browser, output=None, root=ROOT):
    files = payload(browser, root)
    version = version_of(files)
    output = Path(output) if output is not None else Path(root) / "dist"
    return write_archive(files, output / f"CarbonCode-v{version}-{browser.capitalize()}.zip")


def build_source(output=None, root=ROOT):
    version = shared_version(root)
    output = Path(output) if output is not None else Path(root) / "dist"
    return write_archive(source_payload(root), output / f"CarbonCode-v{version}-Source.zip")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", action="store_true", help="also create the AMO reviewer-source ZIP")
    parser.add_argument("--output", type=Path, default=ROOT / "dist", help="output directory (default: dist/)")
    args = parser.parse_args()
    shared_version()
    for browser in BROWSERS:
        print(build(browser, args.output).name)
    if args.source:
        print(build_source(args.output).name)


if __name__ == "__main__":
    main()
