#!/usr/bin/env python3
"""wheely-mcp answers the MCP handshake and lists find and launch, passing each argument to the wheel whole."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

repo = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="wheely-mcp-") as temporary:
    stub = Path(temporary) / "omarchy-shell"
    # The shell's call answers with the arguments it got.
    stub.write_text("#!/usr/bin/env python3\nimport json, sys\nprint('none' if sys.argv[-1] == 'made.up' else json.dumps(sys.argv[1:]))\n")
    stub.chmod(0o755)
    requests = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "find", "arguments": {"text": "night light"}}},
        {"jsonrpc": "2.0", "id": 4, "method": "tools/call",
         "params": {"name": "launch", "arguments": {"key": "omarchy theme set 'Tokyo Night'"}}},
        {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "remove", "arguments": {}}},
        {"jsonrpc": "2.0", "id": 6, "method": "resources/list"},
        {"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": "launch", "arguments": {"key": "made.up"}}},
    ]
    run = subprocess.run([repo / "bin/wheely-mcp"], input="\n".join(map(json.dumps, requests)) + "\n",
                         capture_output=True, text=True, check=True,
                         env=dict(os.environ, PATH=f"{temporary}:{os.environ['PATH']}"))
    replies = {r["id"]: r for r in map(json.loads, run.stdout.splitlines())}

assert sorted(replies) == [1, 2, 3, 4, 5, 6, 7], "a notification was answered, or a request was not"
assert replies[1]["result"]["protocolVersion"] == "2025-06-18"
assert [t["name"] for t in replies[2]["result"]["tools"]] == ["find", "launch"]
said = lambda i: json.loads(replies[i]["result"]["content"][0]["text"])
assert said(3) == ["shell", "call", "xpo.wheel", "find", "night light"], said(3)
assert said(4) == ["shell", "call", "xpo.wheel", "launch", "omarchy theme set 'Tokyo Night'"], "a quoted key was split"
assert replies[5]["error"]["code"] == -32601 and replies[6]["error"]["code"] == -32601
assert replies[7]["result"]["isError"] and "made.up" in replies[7]["result"]["content"][0]["text"], "a missed launch read as done"
print("ok: wheely-mcp lists find and launch, passes each argument whole, and says when a launch ran nothing")
