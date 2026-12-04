const { EPS } = require('../../maths/constants')

const vec3 = require('../../maths/vec3')

const geom3 = require('../../geometries/geom3')
const poly3 = require('../../geometries/poly3')

/*
 * 3D chamfer expansion (the three dimensional counterpart of the 2D
 * `corners: 'chamfer'` offset).
 *
 * Every face of the solid is moved outward by `delta` along its plane normal.
 * The sharp edges where two offset face planes would meet are replaced by a
 * planar chamfer strip (a quad) connecting the two translated edge lines, and
 * every original vertex is closed with a planar corner cap (a triangle for
 * the usual three-face corners). The resulting boundary reaches exactly the
 * same bounding box as a round expansion with the same delta, but the edge
 * and corner material is removed by flat chamfer planes instead of rounded
 * bulges.
 *
 * The generated polygons are oriented outwards so the geometry is a closed,
 * measurable solid.
 */

// Stable key for a 3D point (the same coordinate value produces the same key).
const pointKey = (point) => `${point[0]},${point[1]},${point[2]}`

// Key for a unit normal, tolerant of tiny floating point differences.
const normalKey = (normal) => `${normal[0].toFixed(7)}|${normal[1].toFixed(7)}|${normal[2].toFixed(7)}`

// Translate a point along a unit normal by the given distance.
const offsetPoint = (point, normal, delta) => [
  point[0] + normal[0] * delta,
  point[1] + normal[1] * delta,
  point[2] + normal[2] * delta
]

// Return the vertices in an order whose geometric normal points away from
// the given reference point (which lies inside the expanded solid).
const orientAwayFrom = (vertices, reference) => {
  const a = vertices[0]
  const b = vertices[1]
  const c = vertices[2]
  const ab = vec3.subtract(vec3.create(), b, a)
  const ac = vec3.subtract(vec3.create(), c, a)
  const normal = vec3.cross(vec3.create(), ab, ac)
  const towardReference = vec3.subtract(vec3.create(), reference, a)
  if (vec3.dot(normal, towardReference) > 0) {
    return vertices.slice().reverse()
  }
  return vertices
}

/*
 * Build the chamfer-expanded geometry for the given geom3.
 * @param {Object} options - options for expansion
 * @param {Number} [options.delta=1] - distance the faces are moved outwards
 * @param {geom3} geometry - the geometry to expand
 * @returns {geom3} the chamfer-expanded geometry
 */
const expandGeom3Chamfer = (options, geometry) => {
  const defaults = {
    delta: 1
  }
  const { delta } = Object.assign({}, defaults, options)

  const polygons = geom3.toPolygons(geometry)
  if (polygons.length === 0) throw new Error('the given geometry cannot be empty')

  const resultPolygons = []

  // vertexKey -> { vertex, normals: [{key, normal}] }
  const vertices2planes = new Map()
  // edgeKey (undirected) -> { a, b, aKey, bKey, normals: [{key, normal}] }
  const edges2planes = new Map()

  const addVertexPlane = (vertex, normal) => {
    const key = pointKey(vertex)
    let entry = vertices2planes.get(key)
    if (!entry) {
      entry = { vertex, normals: [] }
      vertices2planes.set(key, entry)
    }
    const nkey = normalKey(normal)
    if (!entry.normals.some((item) => item.key === nkey)) {
      entry.normals.push({ key: nkey, normal: [normal[0], normal[1], normal[2]] })
    }
    return key
  }

  const addEdgePlane = (edge, normal) => {
    const key0 = pointKey(edge[0])
    const key1 = pointKey(edge[1])
    const key = key0 < key1 ? `${key0}/${key1}` : `${key1}/${key0}`
    let entry = edges2planes.get(key)
    if (!entry) {
      entry = { a: edge[0], b: edge[1], aKey: key0, bKey: key1, normals: [] }
      edges2planes.set(key, entry)
    }
    const nkey = normalKey(normal)
    if (!entry.normals.some((item) => item.key === nkey)) {
      entry.normals.push({ key: nkey, normal: [normal[0], normal[1], normal[2]] })
    }
    return entry
  }

  // First pass: emit the offset copy of every face and collect the
  // face planes adjacent to each vertex and edge.
  polygons.forEach((polygon) => {
    const plane = poly3.plane(polygon)
    const normal = [plane[0], plane[1], plane[2]]

    // The outer face is the original face translated outwards by delta.
    const offsetVertices = polygon.vertices.map((vertex) => offsetPoint(vertex, normal, delta))
    resultPolygons.push(poly3.create(offsetVertices))

    const vertices = polygon.vertices
    for (let i = 0; i < vertices.length; i++) {
      const vertex = vertices[i]
      const next = (i + 1) % vertices.length
      const j = vertices[next]

      addVertexPlane(vertex, normal)
      addEdgePlane([vertex, j], normal)
    }
  })

  // Build the per-vertex face adjacency rings from the collected edges.
  const ringAdjacency = new Map() // vertexKey -> Map(normalKey -> Set(normalKey))
  edges2planes.forEach((edge) => {
    if (edge.normals.length < 2) return
    const n0 = edge.normals[0].key
    const n1 = edge.normals[1].key
    ;[edge.aKey, edge.bKey].forEach((vkey) => {
      let ring = ringAdjacency.get(vkey)
      if (!ring) {
        ring = new Map()
        ringAdjacency.set(vkey, ring)
      }
      const link = (a, b) => {
        let neighbors = ring.get(a)
        if (!neighbors) {
          neighbors = new Set()
          ring.set(a, neighbors)
        }
        neighbors.add(b)
      }
      link(n0, n1)
      link(n1, n0)
    })
  })

  // Second pass: one planar chamfer strip for every original edge.
  edges2planes.forEach((edge) => {
    if (edge.normals.length < 2) return
    const n0 = edge.normals[0].normal
    const n1 = edge.normals[1].normal

    const crossLength = vec3.length(vec3.cross(vec3.create(), n0, n1))
    if (crossLength < EPS) {
      // Adjacent faces are coplanar: no edge to chamfer.
      return
    }

    const a = edge.a
    const b = edge.b
    const edgeMidpoint = [
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2
    ]

    // The strip connects the edge translated along each adjacent normal.
    const strip = [
      offsetPoint(a, n0, delta), // A + n0*d
      offsetPoint(b, n0, delta), // B + n0*d
      offsetPoint(b, n1, delta), // B + n1*d
      offsetPoint(a, n1, delta) // A + n1*d
    ]
    resultPolygons.push(poly3.create(orientAwayFrom(strip, edgeMidpoint)))
  })

  // Order the incident face normals around a vertex using the edge adjacency
  // ring. Falls back to the collected order when the ring is not a single
  // cycle (e.g. non-manifold soups); three-face corners need no ordering.
  const orderVertexNormals = (vkey, normals, adjacency) => {
    if (normals.length <= 3) {
      return normals
    }
    const ring = adjacency && adjacency.get(vkey)
    if (!ring) {
      return normals
    }
    const orderedKeys = []
    let current = normals[0].key
    let previous = null
    for (let i = 0; i < normals.length; i++) {
      if (current === null || orderedKeys.includes(current)) {
        return normals
      }
      orderedKeys.push(current)
      const neighbors = Array.from(ring.get(current) || [])
      const next = neighbors.find((key) => key !== previous)
      previous = current
      current = next || null
    }
    if (orderedKeys.length === normals.length) {
      const ordered = orderedKeys.map((key) => normals.find((item) => item.key === key))
      if (ordered.every(Boolean)) {
        return ordered
      }
    }
    return normals
  }

  // Third pass: planar corner caps at every original vertex. Each cap is a
  // fan of triangles through V + n_i*d; for three incident faces this is the
  // single triangular bevel facet cutting the corner.
  vertices2planes.forEach((entry, vkey) => {
    const { vertex } = entry
    const ordered = orderVertexNormals(vkey, entry.normals, ringAdjacency)
    if (ordered.length < 3) return

    const capPoints = ordered.map((item) => offsetPoint(vertex, item.normal, delta))

    if (capPoints.length === 3) {
      resultPolygons.push(poly3.create(orientAwayFrom(capPoints, vertex)))
      return
    }

    // Fan triangulation of the (possibly non-planar) cap ring.
    for (let i = 1; i < capPoints.length - 1; i++) {
      const triangle = [capPoints[0], capPoints[i], capPoints[i + 1]]
      resultPolygons.push(poly3.create(orientAwayFrom(triangle, vertex)))
    }
  })

  return geom3.create(resultPolygons)
}

module.exports = expandGeom3Chamfer
