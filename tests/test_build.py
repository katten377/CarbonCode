"""Synthetic negative tests for the release packaging contract."""
import json
from pathlib import Path
import sys
import stat
import tempfile
import unittest
import warnings
from zipfile import ZipFile, ZipInfo

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from build import BROWSERS, Package, build, build_source, payload, safe_name, source_payload
from verify import verify_archive, verify_html, verify_manifest


class ReleasePackagingTests(unittest.TestCase):
    def test_portable_names_and_conflicting_paths(self):
        for path in ("", "/absolute", "../outside", "a/../outside", "C:/drive", "a\\b", "a//b", "CON", "dir/AUX.txt", "CON .txt", "AUX .foo", "NUL .x", "COM¹.txt", "LPT².js", "CONIN$.txt", "CONOUT$.foo", "trailing.", "dir/?"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                safe_name(path)
        for first, second in (("a.js", "a.js"), ("A.js", "a.js"), ("A/x.js", "a/y.js"), ("foo", "foo/bar.js"), ("foo/bar.js", "foo")):
            package = Package()
            package.add(first, b"1")
            with self.subTest(first=first, second=second), self.assertRaises(ValueError):
                package.add(second, b"2")
        package = Package()
        for name in ("a/x.js", "a/y.js", "LICENSE"):
            package.add(name, b"ok")
        self.assertEqual(len(package.files), 3)

    def test_runtime_documents_and_source_allowlist(self):
        source = source_payload()
        for browser in BROWSERS:
            files = payload(browser)
            for name in ("LICENSE", "NOTICE.md", "PRIVACY.md"):
                self.assertEqual(files[name], source[name])
            self.assertEqual(verify_manifest(browser, files), json.loads(files["manifest.json"])["version"])
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for name, data in source.items():
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
            for name in ("qa-patches/private.txt", "Chromium-unpacked/private.js", "dist/private.zip", "CarbonCode-1.0.4-live-QA.md", ".env"):
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(b"not for publication")
            self.assertEqual(source_payload(root), source)
            # Runtime source is fail-closed rather than silently including development data.
            (root / "src/common/.env").write_bytes(b"not for publication")
            with self.assertRaises(ValueError):
                payload("chromium", root)

    def test_manifest_rejects_bad_permissions_or_missing_refs(self):
        for browser in BROWSERS:
            good = payload(browser)
            def corrupt(edit):
                files = dict(good)
                manifest = json.loads(files["manifest.json"])
                edit(manifest)
                files["manifest.json"] = json.dumps(manifest).encode()
                return files
            cases = [
                lambda m: m["permissions"].append("tabs"),
                lambda m: m.update(host_permissions=["https://example.com/*"]),
                lambda m: m.pop("background"),
                lambda m: m.update(background={"scripts": ["missing.js"]} if browser == "firefox" else {"service_worker": "missing.js"}),
                lambda m: m["content_scripts"][0]["js"].append("missing.js"),
                lambda m: m["web_accessible_resources"][0]["resources"].append("assets/*.svg"),
                lambda m: m["web_accessible_resources"][0]["resources"].append("LICENSE"),
                lambda m: m["web_accessible_resources"][0]["matches"].append("<all_urls>"),
            ]
            if browser == "firefox":
                cases.append(lambda m: m["browser_specific_settings"]["gecko"].update(id="{00000000-0000-0000-0000-000000000001}"))
            for case in cases:
                with self.subTest(browser=browser, case=case), self.assertRaises(ValueError):
                    verify_manifest(browser, corrupt(case))
            for missing in ("verdict-marker.js", "schedule-background.js", "settings-background.js", "custom-countdown.html", "assets/training.png", "assets/chimp.png", "assets/brand.png", "assets/brand-winter.png"):
                files = dict(good)
                files.pop(missing)
                with self.subTest(browser=browser, missing=missing), self.assertRaises(ValueError):
                    verify_manifest(browser, files)
            verify_html(good)
            files = dict(good)
            files["custom-countdown.html"] = b'<script src="missing.js"></script>'
            with self.assertRaises(ValueError):
                verify_html(files)
            files["custom-countdown.html"] = b'<script src="https://example.com/remote.js"></script>'
            with self.assertRaises(ValueError):
                verify_html(files)

    def test_archive_rejects_nonregular_unix_entries(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "fake.zip"
            for kind in (stat.S_IFLNK, stat.S_IFIFO, stat.S_IFDIR):
                with ZipFile(path, "w") as archive:
                    info = ZipInfo("a.js")
                    info.create_system = 3
                    info.external_attr = (kind | 0o777) << 16
                    archive.writestr(info, b"payload")
                with self.subTest(kind=kind), self.assertRaises(ValueError):
                    verify_archive(path, {"a.js": b"payload"})

    def test_archive_determinism_and_duplicate_rejection(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            for browser in BROWSERS:
                target = build(browser, folder)
                first = target.read_bytes()
                self.assertEqual(build(browser, folder).read_bytes(), first)
                verify_archive(target, payload(browser))
            target = build_source(folder)
            first = target.read_bytes()
            self.assertEqual(build_source(folder).read_bytes(), first)
            verify_archive(target, source_payload())
            duplicate = folder / "duplicate.zip"
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", UserWarning)
                with ZipFile(duplicate, "w") as archive:
                    archive.writestr("a.js", b"1")
                    archive.writestr("a.js", b"1")
            with self.assertRaises(ValueError):
                verify_archive(duplicate, {"a.js": b"1"})


if __name__ == "__main__":
    unittest.main()
