"""单次同步：只通过本机 project-board Agent HTTP 接口写入。"""
import argparse
import contextlib
import datetime
import decimal
import http.client
import json
import os
from pathlib import Path
import re
import runpy
import sys
from urllib.parse import quote


class SyncError(Exception):
    """只携带可安全展示的信息。"""


def check(condition, message):
    if not condition:
        raise SyncError(message)


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False,
                      separators=(",", ":")).encode("utf-8")


def request(port, path, body=None):
    # 固定回环地址，不走环境代理，不跟随重定向。
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=60)
    with contextlib.closing(conn):
        payload = None if body is None else encode(body)
        check(not payload or len(payload) <= 20 << 20, "请求超过 20 MiB，请缩小同步范围")
        conn.request("GET" if payload is None else "POST", path, body=payload,
                     headers={"X-FB-Request": "1", "Content-Type": "application/json; charset=utf-8"})
        response = conn.getresponse()
        result = json.load(response)
        if response.status != 200 or result.get("ok") is not True:
            code = result.get("error", {}).get("code", "")
            if not re.fullmatch("[A-Z_]{1,64}", code):
                code = "UNKNOWN"
            raise SyncError(f"HTTP {response.status} / {code}，请核对目标、字段规则及看板状态")
        return result["data"]


def connect(source):
    check(set(source) <= {"driver", "host", "port", "database", "user", "password_env"},
          "数据源配置含未知属性；密码只能通过 password_env 引用")
    password = os.environ.get(source["password_env"])
    check(password, "未设置数据源密码环境变量")
    options = dict(host=source["host"], user=source["user"], password=password,
                   connect_timeout=10)
    if source["driver"] == "mysql":
        import pymysql
        return pymysql.connect(**options, port=source.get("port", 3306),
                               database=source["database"], charset="utf8mb4",
                               read_timeout=60, write_timeout=60)
    check(source["driver"] == "postgresql", "driver 仅支持 mysql 或 postgresql")
    import psycopg
    return psycopg.connect(**options, port=source.get("port", 5432),
                           dbname=source["database"], options="-c statement_timeout=60000")


def query(source, sql, params=None):
    with contextlib.closing(connect(source)) as db, db.cursor() as cursor:
        try:
            cursor.execute("START TRANSACTION READ ONLY" if source["driver"] == "mysql"
                           else "SET TRANSACTION READ ONLY")
            cursor.execute(sql, params)
            names = [column[0] for column in cursor.description]
            check(len(set(names)) == len(names), "查询列名重复，请指定别名")
            rows = cursor.fetchmany(50001)
            check(len(rows) <= 50000, "单个查询超过 50000 行，请在源端聚合或筛选")
            return [dict(zip(names, row)) for row in rows]
        finally:
            db.rollback()


def scalar(value):
    if isinstance(value, (datetime.date, datetime.time)):
        return value.isoformat()
    if isinstance(value, decimal.Decimal):
        check(value.is_finite(), "Decimal 必须为有限值")
        return str(value)
    if isinstance(value, bool):
        return int(value)
    check(value is None or isinstance(value, (int, float, str)), "请将复杂类型转换为标量")
    return value


def collect(config, folder, schema, keys):
    def fetch(name, sql, params=None):
        return query(config["sources"][name], sql, params)

    check(("script" in config) != ("sql" in config), "必须二选一：script 或 sql")
    rows = []
    # 不转发脚本的普通 print 和驱动警告。脚本必须受信任，这不是沙箱。
    with contextlib.redirect_stdout(None), contextlib.redirect_stderr(None):
        if "script" in config:
            build = runpy.run_path(str(folder / config["script"]))["build"]
            records = build(fetch)
        else:
            records = fetch(config["source"], config["sql"], config.get("params"))
        for i, record in enumerate(records, 1):
            check(i <= 50000, "单次输出最多 50000 行，不自动拆批")
            check(isinstance(record, dict) and record and record.keys() <= schema["properties"].keys(),
                  f"第 {i} 行不是非空字段字典或存在未知字段")
            row = {key: scalar(value) for key, value in record.items()}
            check(all(row.get(k) is not None and str(row[k]).strip() for k in keys),
                  f"第 {i} 行缺少匹配值")
            rows.append(row)
    check(rows, "空结果不提交，避免意外清空数据集")
    return rows


def report(stage, data):
    counts = {key: int(data["summary"][key]) for key in ("insert", "update", "delete", "unchanged")}
    print(stage, json.dumps(counts), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--schema", action="store_true", help="仅读取目标字段和主键")
    group.add_argument("--apply", action="store_true", help="本次预演后询问是否提交")
    parser.add_argument("--yes", action="store_true", help="已授权的计划任务，配合 --apply 跳过询问")
    args = parser.parse_args()
    check(not args.yes or args.apply, "--yes 不能单独使用")
    cfg = json.loads(args.config.read_text(encoding="utf-8-sig"))
    port = cfg["port"]
    check(type(port) is int and 1 <= port <= 65535, "端口错误")
    health = request(port, "/api/health")
    check(health["service"] == "project-board" and health["boardId"] == cfg["boardId"],
          "服务或 boardId 不匹配")
    dataset = cfg["dataset"]
    check(re.fullmatch(r"[\w-]+", dataset), "dataset 格式错误")
    path = "/api/agent/datasets/" + quote(dataset, safe="") + "/"
    schema = request(port, path + "schema")
    if args.schema:
        print(json.dumps(schema, ensure_ascii=False, indent=2))
        return
    mode = cfg.get("mode", "upsert")
    check(mode in ("insert", "upsert", "replace", "delete"), "不支持的写入模式")
    keys = cfg.get("matchBy") or schema.get("primaryKey") or []
    check(isinstance(keys, list) and all(k in schema["properties"] for k in keys), "匹配列错误")
    check(keys or mode not in ("upsert", "delete"), "请指定 matchBy 或业务主键")
    print(f"port={port} boardId={cfg['boardId']} dataset={dataset} mode={mode} matchBy={keys}", flush=True)
    body = {"mode": mode, "matchBy": keys, "rows": collect(cfg, args.config.parent, schema, keys)}
    preview = request(port, path + "rows", dict(body, dryRun=True))
    report("预演", preview)
    if not args.apply:
        return
    token = preview["confirmToken"]
    check(isinstance(token, str) and token, "预演未返回确认令牌")
    if not args.yes:
        check(input("确认上述变更？输入 APPLY 提交：") == "APPLY", "已取消")
    try:
        report("已提交", request(port, path + "rows", dict(body, dryRun=False, confirmToken=token)))
    except SyncError:
        raise
    except Exception:
        raise SyncError("提交结果不确定，请先核对看板，不要直接重试") from None


if __name__ == "__main__":
    try:
        main()
    except SyncError as exc:
        sys.exit(str(exc))
    except Exception as exc:
        sys.exit(f"同步中止（{type(exc).__name__}），请检查配置、依赖、连接和脚本；已隐藏异常详情")
