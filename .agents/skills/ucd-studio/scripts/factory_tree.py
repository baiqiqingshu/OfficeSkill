"""生成约一万行的工厂设备树表设计，仅写入新文件。"""
import argparse
import json
import sys

sys.dont_write_bytecode = True
from canvas_io import local_root


def design():
    columns = ['工厂 / 车间 / 设备', '设备编码', '今日产量（件）', '稼动率', '状态', '负责人']
    owners = ['李欣', '周舟', '张宁', '陈晓', '王明', '林雨', '吴桐', '徐静']
    machines = ['数控车床', '加工中心', '精密磨床', '自动钻床', '数控铣床']
    workshops = range(1, 11)
    devices = range(1, 50)
    rows, levels = [], []

    def add(level, name, code, output, utilization, status):
        owner = owners[len(rows) % len(owners)]
        levels.append(level)
        rows.append([name, code, str(output), f'{utilization:.1f}%', status, owner])

    for factory in range(1, 21):
        factory_row = len(rows)
        add(0, f'智造工厂 {factory:02}', '—', 0, 0, '正常')
        factory_output = factory_usage = 0
        for workshop in workshops:
            workshop_row = len(rows)
            add(1, f'机加车间 {workshop:02}', '—', 0, 0, '正常')
            shop_output = shop_usage = 0
            for device in devices:
                serial = len(rows)
                code = f'EQ-{factory:02}-{workshop:02}-{device:03}'
                status = '检修' if serial % 23 == 0 else '预警' if serial % 13 == 0 else '正常'
                usage = 0 if status == '检修' else 65 + serial * 17 % 35
                output = usage * (3 + serial % 5)
                add(2, f'{machines[serial % len(machines)]} {device:02}', code, output, usage, status)
                shop_output += output
                shop_usage += usage
            rows[workshop_row][2:4] = [str(shop_output), f'{shop_usage / len(devices):.1f}%']
            factory_output += shop_output
            factory_usage += shop_usage
        avg_usage = factory_usage / (len(workshops) * len(devices))
        rows[factory_row][2:4] = [str(factory_output), f'{avg_usage:.1f}%']

    return {
        'template': 'admin-list', 'title': '工厂设备台账', 'product': '智造中心',
        'action': '新增设备', 'search': '搜索工厂、车间、设备名称或编码',
        'filters': [{'text': '全部状态', 'column': columns.index('状态')}],
        'badges': {'正常': 'success', '预警': 'warning', '检修': 'danger'},
        'columns': columns, 'rows': rows, 'levels': levels, 'pageSize': 24,
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', required=True, help='新的 JSON 文件路径')
    args = parser.parse_args()
    try:
        target = local_root(args.out)
        target.parent.mkdir(parents=True, exist_ok=True)
        data = design()
        with target.open('x', encoding='utf-8', newline='\n') as stream:
            json.dump(data, stream, ensure_ascii=False, separators=(',', ':'))
            stream.write('\n')
    except FileExistsError:
        parser.error(f'路径已存在，请指定新文件：{args.out}')
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(f'已生成 {len(data["rows"])} 行：{target}')
