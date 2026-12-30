#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AI 伴学文件读取桥（常驻子进程）。

由 ai-study.exe 内嵌并释放到系统临时目录。协议为 stdin/stdout 逐行 UTF-8 JSON，
请求 {"op":"ping"} 或 {"op":"read","path":"..."}，文件内容用 base64 传回。
"""

import base64
import json
import sys


def handle(req):
    if req.get("op") == "ping":
        return {"ok": True}
    if req.get("op") == "read" and req.get("path"):
        with open(req["path"], "rb") as f:
            return {"ok": True, "data": base64.b64encode(f.read()).decode("ascii")}
    return {"ok": False, "error": "无效请求"}


def main():
    for line in iter(sys.stdin.buffer.readline, b""):
        try:
            resp = handle(json.loads(line.decode("utf-8")))
        except Exception as exc:  # 协议要求任何异常都返回错误响应
            resp = {"ok": False, "error": str(exc)}
        # 默认 ensure_ascii，避免路径中的代理字符导致编码失败。
        sys.stdout.buffer.write((json.dumps(resp) + "\n").encode("ascii"))
        sys.stdout.buffer.flush()


if __name__ == "__main__":
    main()
