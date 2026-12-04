"use strict";

const m = require("../packages/modeling");

function line(name, solid, flat) {
  if (flat) {
    console.log(name, m.measurements.measureArea(solid));
    return;
  }
  const volume = m.measurements.measureVolume(solid);
  const box = m.measurements.measureBoundingBox(solid);
  console.log(name, volume, JSON.stringify(box));
}

function run(name, fn) {
  try {
    fn();
  } catch (err) {
    console.log(name, err && err.message ? err.message : err);
  }
}

const plate = m.primitives.square({ size: 2 });
const cube = m.primitives.cuboid({ size: [2, 2, 2] });
const bar = m.primitives.cuboid({ size: [4, 2, 1] });

run("平面", () => line("平面", m.expansions.offset({ delta: 0.5, corners: "chamfer" }, plate), true));
run("圆角", () => line("圆角", m.expansions.expand({ delta: 0.5, corners: "round", segments: 8 }, cube)));
run("长圆", () => line("长圆", m.expansions.expand({ delta: 0.5, corners: "round", segments: 8 }, bar)));
run("方倒", () => line("方倒", m.expansions.expand({ delta: 0.5, corners: "chamfer" }, cube)));
run("长倒", () => line("长倒", m.expansions.expand({ delta: 0.5, corners: "chamfer" }, bar)));
