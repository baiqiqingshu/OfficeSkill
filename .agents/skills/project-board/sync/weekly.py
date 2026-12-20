"""Agent 示例：源视图都是每周每团队一行，week_start 为 DATE。"""


def index(rows):
    result = {}
    for row in rows:
        key = (row["week_start"], row["team"])
        if key in result:
            raise ValueError("重复周团队键")
        result[key] = row
    return result


def build(fetch):
    plans = index(fetch("delivery", """
        SELECT week_start, team, planned, delivered, overdue
        FROM weekly_delivery LIMIT 50001
    """))
    issues = index(fetch("issues", """
        SELECT week_start, team, new_issues, closed_issues, open_critical
        FROM weekly_issues LIMIT 50001
    """))
    if plans.keys() != issues.keys():
        raise ValueError("两源覆盖范围不一致")
    for key, plan in plans.items():
        issue = issues[key]
        yield {
            "week_start": key[0], "team": key[1],
            "planned": plan["planned"], "delivered": plan["delivered"],
            "new_issues": issue["new_issues"], "closed_issues": issue["closed_issues"],
            "risk_items": plan["overdue"] + issue["open_critical"],
        }
