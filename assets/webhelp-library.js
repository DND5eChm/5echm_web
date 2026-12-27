(function (root) {
  "use strict";

  const kinds = { spell: "法术", item: "物品", monster: "怪物", rule: "术语" };
  const fold = value => value.normalize("NFKC").toLowerCase().replace(/\s+/g, "");

  function challenge(value) {
    const [a, b = 1] = value.split("/");
    return Number(a) / Number(b);
  }

  function condition(word) {
    const cr = /^(?:cr|挑战等级)(<=|>=|<|>|=)?(\d+(?:\/\d+)?)(以下|以上)?$/.exec(word);
    if (cr) {
      const limit = challenge(cr[2]);
      const op = cr[1] || ({ 以下: "<=", 以上: ">=" })[cr[3]] || "=";
      return row => {
        if (row.kind !== "monster") return false;
        const value = challenge(row.tags.at(-1));
        return { "<": value < limit, ">": value > limit, "=": value === limit,
          "<=": value <= limit, ">=": value >= limit }[op];
      };
    }
    const tag = word.replace(/^([0-9])环$/, (_, n) => n === "0" ? "戏法" : "一二三四五六七八九"[n - 1] + "环")
      .replace(/^不死生物$/, "亡灵");
    return row => row.fields.has(tag) || row.title.includes(word) ||
      (word.length >= 2 && row.initials.startsWith(word));
  }

  function create(entries) {
    const byUrl = new Map();
    const byName = new Map();
    const backlinks = new Map();
    const sources = new Set();
    function add(map, key, row) {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    }
    for (const row of entries) {
      if (!Object.hasOwn(kinds, row.kind) || !/^[^:#?\\]+\.html?#[^#]+$/i.test(row.url) ||
          row.url.split("/").includes("..") || !row.name || !Array.isArray(row.tags)) continue;
      row.zh = fold(row.name);
      row.en = fold(row.english);
      row.title = row.zh + row.en;
      row.fields = new Set([kinds[row.kind], row.source, ...row.tags].map(fold));
      row.mentions = row.mentions || [];
      byUrl.set(row.url, row);
      add(byName, row.name, row);
      for (const name of row.mentions) add(backlinks, name, row);
      sources.add(row.source);
    }
    const rows = Array.from(byUrl.values());
    const order = (row, edition) => row.source === edition ? 0 :
      row.source === "PHB14" ? 3 : /^(PHB24|MM25|DMG24)$/.test(row.source) ? 1 : 2;

    function resolve(name, edition) {
      const matches = byName.get(name) || [];
      return matches.find(row => row.source === edition) ||
        matches.find(row => row.source === "PHB24") || matches[0];
    }

    function search(query, { kind, source, edition = "PHB24", allowed, subset } = {}) {
      const phrase = fold(query);
      const words = query.trim().toLowerCase().normalize("NFKC").split(/\s+/).filter(Boolean);
      const filters = words.map(word => {
        if (word.startsWith("-") && word.length > 1) {
          const exclude = condition(word.slice(1));
          return row => !exclude(row);
        }
        return condition(word);
      });
      const matches = [];
      for (const row of subset || rows) {
        if ((kind && row.kind !== kind) || (source && row.source !== source) ||
            (allowed && !allowed.has(row.source))) continue;
        if (phrase && row.en !== phrase && !filters.every(test => test(row))) continue;
        const score = !phrase ? 0 : [row.zh === phrase || row.en === phrase, row.title === phrase,
          row.initials === phrase, row.zh.startsWith(phrase) || row.en.startsWith(phrase),
          row.title.includes(phrase), true].indexOf(true);
        matches.push({ row, score });
      }
      if (phrase || !subset) matches.sort((a, b) =>
        a.score - b.score || order(a.row, edition) - order(b.row, edition) ||
        a.row.name.length - b.row.name.length);
      return matches.map(match => match.row);
    }

    return { kinds, rows, byName, byUrl, backlinks, sources, resolve, search };
  }

  // Compare meaningful lines, ignoring old editor whitespace and wrapping.
  function differences(left, right) {
    const a = left.split("\n"), b = right.split("\n");
    const x = a.map(fold), y = b.map(fold);
    const lengths = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        lengths[i][j] = x[i] === y[j] ? 1 + lengths[i + 1][j + 1] :
          Math.max(lengths[i + 1][j], lengths[i][j + 1]);
      }
    }
    const result = [];
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && x[i] === y[j]) {
        result.push({ same: true, left: a[i++], right: b[j++] });
        continue;
      }
      const before = [], after = [];
      while ((i < a.length || j < b.length) && x[i] !== y[j]) {
        if (j === b.length || (i < a.length && lengths[i + 1][j] >= lengths[i][j + 1])) before.push(a[i++]);
        else after.push(b[j++]);
      }
      result.push({ same: false, left: before.join("\n"), right: after.join("\n") });
    }
    return result;
  }

  root.WebHelpLibrary = { create, differences };
})(globalThis);
