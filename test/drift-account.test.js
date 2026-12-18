"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { mergeDrift } = require("../drift-account");
test("drift storage validates cars, colors, tuning, and monotonic private records", () => {
  const old = mergeDrift({}, { car:"m3", looks:{ m3:{ paint:"#123456", lift:100 }, s15:{ rim:"#101010" }, invalid:{ paint:"#000000" } }, best:{ city:100, unknown:999 } });
  assert.equal(old.car,"m3"); assert.equal(old.looks.m3.lift,6); assert.equal(old.looks.invalid,undefined); assert.equal(old.best.unknown,undefined);
  const next = mergeDrift(old, { car:"invalid", looks:{ m3:{ paint:"#000000", lift:0, wing:"wing_gt" } }, best:{ city:90, yard:200 } });
  assert.equal(next.car,"m3"); assert.equal(next.looks.m3.lift,0); assert.equal(next.looks.m3.paint,"#000000"); assert.equal(next.looks.m3.wing,""); assert.equal(next.looks.s15.rim,"#101010"); assert.deepEqual(next.best,{city:100,yard:200});
});
