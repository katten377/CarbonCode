"""Check both packages without access to any browser profile or account."""
from pathlib import Path
from zipfile import ZipFile
from tempfile import TemporaryDirectory
import json
import subprocess
from build import BROWSERS, build, payload

for browser in BROWSERS:
    files = payload(browser)
    manifest = json.loads(files["manifest.json"])
    assert manifest["manifest_version"] == 3
    assert manifest["permissions"] == ["storage"]
    assert manifest["version"] == "1.0.0"
    assert manifest["action"]["default_popup"] in files
    assert all(v in files for v in manifest["icons"].values())
    for item in manifest["content_scripts"]:
        assert set(item["matches"]) == {"https://codeforces.com/*", "https://www.codeforces.com/*"}
        assert all(n in files for n in item.get("js", []) + item.get("css", []))
    for item in manifest["web_accessible_resources"]:
        assert all(n in files for n in item["resources"])
    with TemporaryDirectory() as tmp:
        target = build(browser, tmp)
        with ZipFile(target) as z:
            assert z.testzip() is None
            assert set(z.namelist()) == set(files)
            assert all(z.read(n) == v for n, v in files.items())
        for n, v in files.items():
            if n.endswith(".js"):
                file = Path(tmp) / n
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(v)
                subprocess.run(["node", "--check", str(file)], check=True)
    print(f"{browser}: archive, manifest, references and syntax passed")
