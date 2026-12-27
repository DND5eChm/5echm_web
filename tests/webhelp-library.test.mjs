import assert from "node:assert/strict";
import test from "node:test";
import "../assets/webhelp-library.js";
import "../assets/webhelp-visuals.js";

const { create, differences } = globalThis.WebHelpLibrary;
const spell = {
  kind: "spell", name: "火球术", english: "Fireball", initials: "hqs",
  tags: ["三环", "法师", "非专注"], source: "PHB24", url: "新.htm#Fireball"
};
const old = { ...spell, source: "PHB14", url: "旧.htm#Fireball" };
const wand = {
  kind: "item", name: "火球魔杖", english: "Wand of Fireballs", initials: "hqmz",
  tags: ["珍稀", "特殊同调"], source: "DMG24", url: "物.htm#Wand", mentions: ["火球术"]
};
const monster = {
  kind: "monster", name: "亡灵甲", english: "Undead", initials: "wlj",
  tags: ["亡灵", "1/2"], source: "MM25", url: "怪.htm#One"
};
const library = create([old, wand, spell, monster]);

test("area diagrams require explicit dimensions, not just a casting range", () => {
  const { areas } = globalThis.WebHelpVisuals;
  assert.deepEqual(areas("施法距离：150尺。宽5尺的线状效果。"), []);
  assert.equal(areas("半径 20 尺球状区域")[0].length, 20);
  assert.equal(areas("半径 10 尺、高 40 尺的柱状区域")[0].shape, "柱状");
  assert.equal(areas("100 尺长，5尺宽的线状闪电")[0].width, 5);
  assert.equal(areas("15尺锥状区域，15尺锥状区域").length, 1);
});

test("exact definition beats a name fragment, with configurable edition", () => {
  for (const query of ["火球术", "Fireball", "hqs", "火球术Fireball"]) {
    assert.equal(library.search(query)[0], spell);
    assert.equal(library.search(query, { edition: "PHB14" })[0], old);
  }
  assert.deepEqual(library.search("Wand of Fireballs"), [wand]);
  assert.deepEqual(library.backlinks.get("火球术"), [wand]);
  assert.equal(library.resolve("火球术", "PHB14"), old);
});

test("tag boundaries, numeric conditions, exclusions and rulesets", () => {
  assert.deepEqual(library.search("法师 3环 非专注 -PHB14"), [spell]);
  assert.deepEqual(library.search("专注"), []);
  assert.deepEqual(library.search("火球", { allowed: new Set(["DMG24"]) }), [wand]);
  assert.deepEqual(library.search("火球", { subset: [old] }), [old]);
  assert.deepEqual(library.search("火球", { kind: "item", source: "PHB24" }), []);
  assert.deepEqual(library.search("挑战等级5以下 不死生物"), [monster]);
  assert.deepEqual(library.search("CR<1"), [monster]);
  assert.deepEqual(library.search("CR>1/2"), []);
});

test("compare lines without treating wrapping or spacing as a rule change", () => {
  assert.deepEqual(differences("60 尺\n旧文\n相同", "60尺\n新文\n相同\n新增"), [
    { same: true, left: "60 尺", right: "60尺" },
    { same: false, left: "旧文", right: "新文" },
    { same: true, left: "相同", right: "相同" },
    { same: false, left: "", right: "新增" }
  ]);
});
