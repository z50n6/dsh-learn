import json
import sys

import yaml

doc = yaml.safe_load(open(sys.argv[1], encoding="utf-8"))
for insert in doc:
    for entry in insert["insert"]:
        cfg = entry.get("config") or {}
        plugins = cfg.get("plugins") or []
        print(entry["id"], "->", cfg.get("id"), "order", cfg.get("order"), "plugins", [p["name"] for p in plugins])
