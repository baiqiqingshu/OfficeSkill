#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Project Board 文件读取桥（常驻子进程）。

由 project_board.exe 内嵌并按需释放到系统临时目录。协议：
stdin/stdout 逐行 UTF-8 JSON。
  请求：{"op":"read","path":"...","offset":0,"limit":0}
  成功：{"ok":true,"data":"<base64>","size":<文件总大小>}
  失败：{"ok":false,"error":"..."}
  另有 ping / quit。
二进制内容用 base64 传输，避免 Windows 管道编码问题。
"""

import base64
import json
import os
import sys


def send(obj):
    line = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
    sys.stdout.buffer.write(line.encode("utf-8"))
    sys.stdout.buffer.flush()


def parse_non_negative(value, name):
    if value is None:
        return 0
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError("%s 必须是非负整数" % name)
    return value


def handle_read(req):
    path = req.get("path")
    if not isinstance(path, str) or not path:
        raise ValueError("path 不能为空")
    offset = parse_non_negative(req.get("offset", 0), "offset")
    limit = parse_non_negative(req.get("limit", 0), "limit")
    with open(path, "rb") as f:
        f.seek(0, os.SEEK_END)
        size = f.tell()
        if offset >= size:
            data = b""
        else:
            f.seek(offset)
            data = f.read(limit) if limit > 0 else f.read()
    return {
        "ok": True,
        "data": base64.b64encode(data).decode("ascii"),
        "size": size,
    }


def handle(req):
    op = req.get("op")
    if op == "ping":
        return {"ok": True, "pong": True, "python": sys.version.split()[0]}, False
    if op == "quit":
        return {"ok": True}, True
    if op == "read":
        return handle_read(req), False
    return {"ok": False, "error": "未知操作：%s" % op}, False


def main():
    while True:
        line = sys.stdin.buffer.readline()
        if not line:
            break
        if not line.strip():
            continue
        try:
            req = json.loads(line.decode("utf-8"))
            if not isinstance(req, dict):
                raise ValueError("请求必须是 JSON 对象")
            resp, stop = handle(req)
        except Exception as exc:  # noqa: BLE001 - 协议要求任何异常都返回错误响应
            resp, stop = {"ok": False, "error": str(exc)}, False
        try:
            send(resp)
        except (BrokenPipeError, OSError):
            break
        if stop:
            break


if __name__ == "__main__":
    main()
