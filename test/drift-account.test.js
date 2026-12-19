"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { mergeDrift } = require("../drift-account");
test("drift storage validates cars, colors, tuning, and monotonic private records", () => {
  const old = mergeDrift({}, { car:"m3", looks:{ m3:{ paint:"#123456", lift:4 }, s15:{ rim:"#101010" }, invalid:{ paint:"#000000" } }, best:{ city:100, unknown:999 } });
  assert.equal(old.car,"m3"); assert.equal(old.looks.m3.lift,4); assert.equal(old.looks.invalid,undefined); assert.equal(old.best.unknown,undefined);
  const next = mergeDrift(old, { car:"invalid", looks:{ m3:{ paint:"#000000", lift:0, wing:"wing_gt" } }, best:{ city:90, yard:200 } });
  assert.equal(next.car,"m3"); assert.equal(next.looks.m3.lift,0); assert.equal(next.looks.m3.paint,"#000000"); assert.equal(next.looks.m3.wing,"wing_gt"); assert.equal(next.looks.s15.rim,"#101010"); assert.deepEqual(next.best,{city:100,yard:200});
});
test("drift statistics never count a repeated save twice and keep every device", () => {
  const A = { dev:"aaaaaaaaaa", t:100, d:2000, z:30, p:500, n:2, top:40, cars:{ s15:{ t:100, d:2000, z:30 }, fake:{ t:9 } }, tracks:{ city:100, fake:9 } };
  let s = mergeDrift({}, { stats:A }); s = mergeDrift(s, { stats:A });
  assert.equal(s.stats.aaaaaaaaaa.t,100); assert.deepEqual(Object.keys(s.stats.aaaaaaaaaa.cars),["s15"]); assert.deepEqual(s.stats.aaaaaaaaaa.tracks,{city:100});
  s = mergeDrift(s, { stats:{ ...A, t:50, top:999 } }); assert.equal(s.stats.aaaaaaaaaa.t,100); assert.equal(s.stats.aaaaaaaaaa.top,130);
  s = mergeDrift(s, { stats:{ dev:"bbbbbbbbbb", t:7, d:-5, p:"x" } }); assert.deepEqual([s.stats.bbbbbbbbbb.t,s.stats.bbbbbbbbbb.d,s.stats.bbbbbbbbbb.p],[7,0,0]);
  assert.deepEqual(mergeDrift(s, { car:"m3" }).stats, s.stats); assert.deepEqual(mergeDrift(s, { stats:{ dev:"__proto__", t:5 } }).stats, s.stats);
  for (let i=0;i<40;i++) s = mergeDrift(s, { stats:{ dev:"c"+String(i).padStart(9,"0"), t:1 } });
  const list = Object.values(s.stats); assert.equal(list.length,24); assert.equal(list.reduce((n,e)=>n+e.t,0),147);
});
test("drift tuning keeps paint type and the parts of the r34", () => {
  const { looks } = mergeDrift({}, { looks:{ r34:{ hood:"carbon", wing:"wing_gt", coat:"pearl" } } });
  assert.deepEqual([looks.r34.hood,looks.r34.wing,looks.r34.coat],["carbon","wing_gt","pearl"]);
});
test("drift looks keep fields this server has never heard of, but nothing malformed", () => {
  const { looks } = mergeDrift({ looks:{ s15:{ liv:"panda", steer:"wood" } } }, { looks:{ s15:{ wheel:"brandneu", smoke:"", camF:null, lift:-2.5, banner:"\u8d70\u308a\u5c4b", car:"x", "a-b":1, html:"<b>", big:1e9, deep:{ a:1 }, long:"x".repeat(41), constructor:"x", paint:"rot" } } });
  assert.deepEqual(looks.s15, { liv:"panda", steer:"wood", wheel:"brandneu", smoke:"", camF:null, lift:-2.5, banner:"\u8d70\u308a\u5c4b" });
  const many = mergeDrift({}, { looks:{ s15:Object.fromEntries(Array.from({ length:300 }, (_, i) => ["k"+i, i])) } }).looks.s15;
  assert.equal(Object.keys(many).length, 120);
  const again = mergeDrift({ looks:{ s15:many } }, { looks:{ s15:{ k0:7, extra:1 } } }).looks.s15;
  assert.equal(again.k0, 7); assert.equal(again.extra, undefined);
});
