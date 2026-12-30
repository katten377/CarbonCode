"""Verify CarbonCode packages without using browser profiles or accounts."""
import argparse
import json
import posixpath
import re
import subprocess
import stat
import sys
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import unquote, urlsplit
from zipfile import ZipFile

from build import BROWSERS, ROOT, Package, build, build_source, payload, safe_name, source_payload, version_of

FIREFOX_ID = "{3b7dabde-9d9a-4c55-9cf7-177575a18b00}"
CF_MATCHES = {"https://codeforces.com/*", "https://www.codeforces.com/*"}
PUBLIC_RESOURCES = {"assets/training.png", "assets/chimp.png", "assets/brand.png", "assets/brand-winter.png", "custom-countdown.html"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def reference(files, name, label):
    require(isinstance(name, str), f"{label}: expected a local path")
    safe_name(name)
    require("#" not in name and name in files, f"{label}: missing {name}")


def references(files, names, label):
    require(isinstance(names, list) and all(isinstance(n, str) for n in names), f"{label}: expected a path list")
    require(len(names) == len(set(names)), f"{label}: duplicate paths")
    for name in names:
        reference(files, name, label)


def verify_manifest(browser, files):
    manifest = json.loads(files["manifest.json"])
    require(manifest.get("manifest_version") == 3, "Expected Manifest V3")
    require(manifest.get("name") == "CarbonCode", "Unexpected extension name")
    version = version_of(files)
    require(manifest.get("permissions") == ["storage"], "Unexpected extension permissions")
    require(manifest.get("host_permissions") == ["https://codeforces.com/*"], "Unexpected host permissions")
    require(manifest.get("optional_host_permissions", []) == [], "Unexpected optional host permissions")
    require(not manifest.get("optional_permissions", []), "Unexpected optional permissions")
    require("externally_connectable" not in manifest, "Unexpected external messaging permission")

    action = manifest["action"]
    reference(files, action["default_popup"], "action.default_popup")
    for label, icons in (("action.default_icon", action["default_icon"]), ("icons", manifest["icons"])):
        if isinstance(icons, dict):
            for path in icons.values():
                reference(files, path, label)
        else:
            reference(files, icons, label)

    scripts = manifest.get("content_scripts")
    require(isinstance(scripts, list) and scripts, "Missing content scripts")
    for item in scripts:
        require(set(item["matches"]) == CF_MATCHES, "Unexpected content-script origins")
        for field in ("js", "css"):
            references(files, item.get(field, []), f"content_scripts.{field}")
        require(item.get("js") or item.get("css"), "Empty content script")

    common = ["prefs.js", "calendar.js", "icons.js"]
    if browser == "firefox":
        common.append("profile.js")
    common += ["content.js", "editor.js", "verdict.js", "submission-api.js", "submission-progress.js"]
    expected = [{"matches": sorted(CF_MATCHES), "css": ["carboncode.css"], "js": common, "run_at": "document_start"}]
    if browser == "chromium":
        expected.append({"matches": sorted(CF_MATCHES), "js": ["profile.js"], "world": "MAIN", "run_at": "document_idle"})
    normalized = [{**item, "matches": sorted(item["matches"])} for item in scripts]
    require(normalized == expected, "Unexpected script order, world or frame scope")
    background = manifest.get("background")
    require(isinstance(background, dict), "Missing extension background")
    if browser == "firefox":
        require("service_worker" not in background, "Unexpected Firefox service worker")
        require(background.get("scripts") == ["prefs.js", "calendar.js", "api-rate.js", "submission-api.js", "schedule-background.js", "submission-background.js", "settings-background.js", "verdict-marker.js"], "Unexpected Firefox background scripts")
        references(files, background["scripts"], "background.scripts")
        gecko = manifest.get("browser_specific_settings", {}).get("gecko", {})
        require(gecko.get("id") == FIREFOX_ID, "Unexpected Firefox addon ID; updates require the existing signed identity")
        require(gecko.get("strict_min_version") == "140.0", "Unexpected Firefox minimum")
        require(gecko.get("data_collection_permissions") == {"required": ["none"]}, "Unexpected data collection")
        require(manifest["browser_specific_settings"]["gecko_android"]["strict_min_version"] == "142.0", "Unexpected Android minimum")
    elif browser == "chromium":
        require(manifest.get("minimum_chrome_version") == "121", "Unexpected Chromium minimum")
        require("scripts" not in background and "page" not in background, "Unexpected Chromium background pages")
        require(background.get("service_worker") == "background.js", "Unexpected Chromium background service worker")
        reference(files, background["service_worker"], "background.service_worker")
        references(files, ["prefs.js", "calendar.js", "api-rate.js", "submission-api.js", "schedule-background.js", "submission-background.js", "settings-background.js", "verdict-marker.js"], "worker imports")
        require(files["background.js"].decode().strip() == "importScripts('prefs.js', 'calendar.js', 'api-rate.js', 'submission-api.js', 'schedule-background.js', 'submission-background.js', 'settings-background.js', 'verdict-marker.js');", "Unexpected worker imports")
    else:
        raise ValueError("Unsupported browser")
    if "page" in background:
        reference(files, background["page"], "background.page")

    resources = manifest.get("web_accessible_resources")
    require(isinstance(resources, list) and resources, "Missing web-accessible resources")
    public = []
    for item in resources:
        require(set(item["matches"]) == CF_MATCHES, "Unexpected web-accessible origins")
        # The public package intentionally declares exact resources, not globs.
        references(files, item["resources"], "web_accessible_resources")
        public.extend(item["resources"])
    require(len(public) == len(set(public)), "Duplicate web-accessible resources")
    require(set(public) == PUBLIC_RESOURCES, "Unexpected public resource set")
    return version


def html_ref(files, owner, tag, attr, value):
    if not value or value.startswith("#"):
        return
    url = urlsplit(value)
    if url.scheme or url.netloc:
        # External navigation links and embedded image data are not runtime code.
        if tag == "a" and attr == "href" and url.scheme in {"https", "mailto"}:
            return
        if tag == "img" and attr == "src" and url.scheme == "data" and value.startswith("data:image/"):
            return
        raise ValueError(f"{owner}: unexpected external {tag}.{attr} URL")
    path = unquote(url.path)
    require(not path.startswith(("/", "\\")) and "\\" not in path, f"{owner}: invalid local resource path")
    name = posixpath.normpath(posixpath.join(posixpath.dirname(owner), path))
    reference(files, name, f"{owner}: {tag}.{attr}")


class ExtensionHTML(HTMLParser):
    """Check every local extension HTML page's declared assets, not only popup."""
    def __init__(self, files, owner):
        super().__init__(convert_charrefs=True)
        self.files = files
        self.owner = owner

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        for attr in ("src", "href", "poster", "data"):
            if attr not in attrs:
                continue
            if attr == "data" and tag != "object":
                continue
            html_ref(self.files, self.owner, tag, attr, attrs[attr])


def verify_html(files):
    for name, data in files.items():
        if name.endswith(".html"):
            parser = ExtensionHTML(files, name)
            parser.feed(data.decode("utf-8"))
            parser.close()


def verify_archive(target, files):
    with ZipFile(target) as archive:
        require(archive.testzip() is None, f"{target.name}: corrupt ZIP")
        entries = archive.namelist()
        require(len(entries) == len(set(entries)), f"{target.name}: duplicate ZIP path")
        seen = Package()
        for info in archive.infolist():
            mode = info.external_attr >> 16
            require(info.create_system != 3 or stat.S_IFMT(mode) in (0, stat.S_IFREG), f"{target.name}: non-regular ZIP entry {info.filename}")
            seen.add(info.filename, b"")
        require(set(entries) == set(files), f"{target.name}: payload mismatch")
        require(all(archive.read(name) == data for name, data in files.items()), f"{target.name}: byte mismatch")


def verify_javascript(files, scratch):
    for name, data in files.items():
        if name.endswith((".js", ".mjs")):
            path = scratch / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
            subprocess.run(["node", "--check", str(path)], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, help="also verify the three archives built with build.py --source")
    args = parser.parse_args()

    versions = set()
    runtime_archives = {}
    with TemporaryDirectory(prefix="carboncode-verify-") as temp:
        scratch = Path(temp)
        for browser in BROWSERS:
            files = payload(browser)
            version = verify_manifest(browser, files)
            versions.add(version)
            verify_html(files)
            target = build(browser, scratch)
            first = target.read_bytes()
            require(build(browser, scratch).read_bytes() == first, f"{browser}: nondeterministic build")
            verify_archive(target, files)
            verify_javascript(files, scratch / browser)
            runtime_archives[browser] = first
            if args.dist is not None:
                actual = args.dist / target.name
                verify_archive(actual, files)
            print(f"{browser}: archive, manifest, local page references and JS syntax passed")
        require(len(versions) == 1, f"Browser versions differ: {versions}")

        source = source_payload()
        target = build_source(scratch)
        first = target.read_bytes()
        require(build_source(scratch).read_bytes() == first, "Nondeterministic source archive")
        verify_archive(target, source)
        if args.dist is not None:
            verify_archive(args.dist / target.name, source)

        # Rebuild from the exact unpacked reviewer source, not the live project.
        extracted = scratch / "reviewer-source"
        for name, data in source.items():
            path = extracted / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        output = scratch / "reviewer-built"
        subprocess.run([sys.executable, str(extracted / "scripts/build.py"), "--output", str(output)], check=True)
        version = versions.pop()
        for browser in BROWSERS:
            rebuilt = output / f"CarbonCode-v{version}-{browser.capitalize()}.zip"
            require(rebuilt.read_bytes() == runtime_archives[browser], f"{browser}: reviewer-source rebuild differs")
        print("reviewer source: deterministic archive and exact rebuilt runtime ZIPs passed")


if __name__ == "__main__":
    main()
