"""Run `python3 tests/check-bookshelf.py [DND5e_chm]` with Node on PATH."""

import json
import re
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path


class ResourceTable(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.row = []
        elif tag == "td":
            if self.cell is not None:
                self.handle_endtag("td")
            self.cell = ""

    def handle_data(self, data):
        if self.cell is not None:
            self.cell += data

    def handle_endtag(self, tag):
        if tag == "td" and self.cell is not None:
            self.row.append(self.cell.strip().lstrip("○"))
            self.cell = None
        elif tag == "tr" and len(self.row) >= 3 and self.row[2] != "常用简写":
            self.rows.append(self.row)


def label(text):
    return re.sub(r"\*|new!|[（(](无模组|旧版)[）)]|\s+", "", text, flags=re.I)


def read_tree(path):
    fields = {}
    for line in path.read_text(encoding="utf-16").splitlines():
        key, _, value = line.partition("=")
        if key.startswith(("TitleList.Title.", "TitleList.Level.")):
            fields[key] = value
        elif key == "TitleList":
            count = int(value)
    stack = []
    for i in range(count):
        level = int(fields[f"TitleList.Level.{i}"])
        stack[level:] = [label(fields[f"TitleList.Title.{i}"])]
        yield tuple(stack)


def main(source):
    root = Path(__file__).resolve().parents[1]
    catalog, collections = json.loads(subprocess.check_output([
        "node", "-e", 'global.window={};require("./assets/webhelp-books.js");'
        'console.log(JSON.stringify([window.WebHelpBookCatalog,window.WebHelpBookCollections]))'
    ], cwd=root))
    tree = list(read_tree(source / "不全书.wcp"))
    table = ResourceTable()
    table.feed((source / "速查/资源简写.htm").read_text(encoding="gb18030"))
    if not tree or not table.rows:
        raise ValueError("未读取到目录或资源简写表")
    errors = []
    keys = {book["key"] for book in catalog}
    if len(keys) != len(catalog):
        errors.append("书目 key 重复")

    def match(book):
        names = {label(n) for n in [book["title"], *book.get("tocLabels", [])]}
        ancestors = set(map(label, book.get("ancestorTitles", [])))
        hits = [p for p in tree if p[-1] in names and
                (ancestors.intersection(p[:-1]) if ancestors else len(p) == 1)]
        # A book and its first chapter may share a title (e.g. 铳士).
        hits = [p for p in hits if not any(p[:i] in hits for i in range(1, len(p)))]
        if len(hits) > 1:
            errors.append("目录匹配不唯一：" + book["title"])
        return hits[0] if hits else None

    covered = set()
    direct = set()
    for book in catalog:
        path = match(book)
        if path:
            if path in covered:
                errors.append("重复上架：" + "/".join(path))
            covered.add(path)
            direct.add(book["key"])
        for key in book.get("memberKeys", []):
            if key not in keys:
                errors.append("系列成员未配置：" + key)

    dynamic = 0
    for collection in collections:
        parent = match(collection)
        children = [p for p in tree if p[:-1] == parent]
        if not children:
            errors.append("自动书架无目录：" + collection["title"])
        for path in children:
            if path in covered:
                errors.append("重复上架：" + "/".join(path))
            covered.add(path)
        dynamic += len(children)

    excluded = {"写在前面", "本书速查", "更新日志", "鸣谢列表", "模组相关", "电子资源"}
    series = {name for b in catalog for name in b.get("ancestorTitles", [])}
    for path in tree:
        if len(path) == 1 and (path[0] in excluded or path[0].startswith("——")):
            continue
        if len(path) == 1 or (len(path) == 2 and path[0] in series):
            if path not in covered:
                errors.append("未上架：" + "/".join(path))

    available = set(direct)
    for book in catalog:
        members = set(book.get("memberKeys", []))
        if members & direct:
            available.add(book["key"])
        if members - direct:
            print("系列缺少目录：", book["title"], sorted(members - direct))
    print("隐藏：", "、".join(b["title"] for b in catalog if b["key"] not in available))
    for _, name, codes, *_ in table.rows:
        matches = [b for b in catalog if b["title"] == name or
                   b["abbreviation"] in codes.split("、") or
                   b["title"] + "系列" == name or
                   b["title"].replace("城主指南", "地下城主指南").removesuffix("2014") == name]
        if not matches:
            print("速查表未配置：", name, codes)
        elif matches[0]["title"] != name:
            print("名称差异：", name, "→", matches[0]["title"])
        elif codes != "——" and matches[0]["abbreviation"] not in codes.split("、"):
            print("简写差异：", name, codes, "→", matches[0]["abbreviation"])
    print(f"{len(tree)} 节点，{len(available)} 手工书目 + {dynamic} 自动书目，共 {len(available)+dynamic} 个入口")
    for error in errors:
        print(error, file=sys.stderr)
    return int(bool(errors))


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "DND5e_chm"))
