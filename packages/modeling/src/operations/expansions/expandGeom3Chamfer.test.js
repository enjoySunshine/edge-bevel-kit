const test = require('ava')

const { comparePoints, nearlyEqual } = require('../../../test/helpers')

const { geom3 } = require('../../geometries')
const measureBoundingBox = require('../../measurements/measureBoundingBox')
const measureVolume = require('../../measurements/measureVolume')
const cuboid = require('../../primitives/cuboid')

const { expand } = require('./index')

test('expandGeom3 chamfer: expands a cube with planar edge strips and corner caps', (t) => {
  const cube = cuboid({ size: [2, 2, 2] })
  const obs = expand({ delta: 0.5, corners: 'chamfer' }, cube)

  // the result is a closed, manifold solid with consistent orientation
  t.notThrows(() => geom3.validate(obs))

  // the outer frame reaches the same position as the round expansion
  const boundingBox = measureBoundingBox(obs)
  t.true(comparePoints(boundingBox, [[-1.5, -1.5, -1.5], [1.5, 1.5, 1.5]]))

  // 6 offset faces + 12 edge chamfer strips + 8 corner caps
  const polygons = geom3.toPolygons(obs)
  t.is(polygons.length, 26)
  t.is(polygons.filter((polygon) => polygon.vertices.length === 3).length, 8)
  t.is(polygons.filter((polygon) => polygon.vertices.length === 4).length, 18)

  // exact chamfer volume of a 2x2x2 cube expanded by 0.5:
  // 8 + surface(24)*d + totalEdgeLength(24)*d^2/2 + 8*d^3/6
  nearlyEqual(t, measureVolume(obs), 23.166666666666668, 1e-12)

  // flat chamfers remove more material than the tessellated round expansion
  const rounded = expand({ delta: 0.5, corners: 'round', segments: 8 }, cube)
  t.true(measureVolume(obs) < measureVolume(rounded))
})

test('expandGeom3 chamfer: expands a long bar while keeping its long frame', (t) => {
  const bar = cuboid({ size: [4, 2, 1] })
  const obs = expand({ delta: 0.5, corners: 'chamfer' }, bar)

  t.notThrows(() => geom3.validate(obs))

  const boundingBox = measureBoundingBox(obs)
  t.true(comparePoints(boundingBox, [[-2.5, -1.5, -1], [2.5, 1.5, 1]]))

  nearlyEqual(t, measureVolume(obs), 25.666666666666668, 1e-12)

  const rounded = expand({ delta: 0.5, corners: 'round', segments: 8 }, bar)
  t.true(measureVolume(obs) < measureVolume(rounded))

  // the long stock stays larger than the chamfered cube
  const cubeObs = expand({ delta: 0.5, corners: 'chamfer' }, cuboid({ size: [2, 2, 2] }))
  t.true(measureVolume(obs) > measureVolume(cubeObs))
})

test('expandGeom3: unsupported 3D corner types are rejected', (t) => {
  const cube = cuboid({ size: [2, 2, 2] })
  t.throws(() => expand({ delta: 0.5, corners: 'edge' }, cube), {
    message: /corners must be "round" or "chamfer" for 3D geometries/
  })
})
