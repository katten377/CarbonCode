"""Build the two web extensions using the Python standard library."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json

ROOT = Path(__file__).resolve().parents[1]
BROWSERS = ("firefox", "chromium")

def payload(browser):
    if browser not in BROWSERS:
        raise ValueError("Unsupported browser")
    files = {}
    for folder in (ROOT / "src" / "common", ROOT / "src" / "browsers" / browser):
        for file in sorted(folder.rglob("*")):
            if file.is_symlink():
                raise ValueError(f"Unexpected symlink: {file.name}")
            if file.is_file():
                name = file.relative_to(folder).as_posix()
                if name in files:
                    raise ValueError(f"Unexpected duplicate path: {name}")
                files[name] = file.read_bytes()
    return files

def build(browser, output=None):
    files = payload(browser)
    version = json.loads(files["manifest.json"])["version"]
    output = Path(output) if output else ROOT / "dist"
    output.mkdir(parents=True, exist_ok=True)
    target = output / f"CarbonCode-v{version}-{browser.capitalize()}.zip"
    with ZipFile(target, "w", ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in sorted(files.items()):
            info = ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.compress_type = ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    return target

if __name__ == "__main__":
    for browser in BROWSERS:
        print(build(browser).name)
