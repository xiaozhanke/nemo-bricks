import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BRICK_GAP = 0.032;
const BEVEL_RADIUS = 0.036;
const STUD_RADIUS = 0.295;
const STUD_HEIGHT = 0.22;
const WALL_THICKNESS = 0.145;
const TOP_DECK_HEIGHT = 0.22;
const TUBE_OUTER_RADIUS = 0.32;
const TUBE_INNER_RADIUS = 0.23;
const PIN_RADIUS = 0.145;

const geometryCache = new Map<string, THREE.BufferGeometry>();

function createRoundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const r = Math.min(radius, hw * 0.45, hd * 0.45);
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return shape;
}

function createRectHolePath(width: number, depth: number): THREE.Path {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const path = new THREE.Path();
  path.moveTo(-hw, -hd);
  path.lineTo(-hw, hd);
  path.lineTo(hw, hd);
  path.lineTo(hw, -hd);
  path.closePath();
  return path;
}

function createHollowTubeGeometry(height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, TUBE_OUTER_RADIUS, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, TUBE_INNER_RADIUS, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI * 0.5);
  return geo;
}

/**
 * 构建并缓存指定规格 (w × d) 的实体级乐高砖块几何体（局部底面中心为原点，底面位于 y = 0）
 */
export function getBrickGeometry(
  w: number,
  d: number,
  studSize: number,
  brickHeight: number,
  isTile: boolean,
): THREE.BufferGeometry {
  const cacheKey = `${w}x${d}|${isTile ? 'tile' : 'stud'}`;
  const cached = geometryCache.get(cacheKey);
  if (cached) return cached;

  const parts: THREE.BufferGeometry[] = [];

  const bodyW = w * studSize - BRICK_GAP;
  const bodyD = d * studSize - BRICK_GAP;
  const bodyH = brickHeight - BRICK_GAP * 0.55;
  const cavityH = Math.max(0.18, bodyH - TOP_DECK_HEIGHT);

  const outerShape = createRoundedRectShape(bodyW, bodyD, 0.032);
  const innerW = Math.max(0.1, bodyW - WALL_THICKNESS * 2);
  const innerD = Math.max(0.1, bodyD - WALL_THICKNESS * 2);
  outerShape.holes.push(createRectHolePath(innerW, innerD));

  const skirtGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: cavityH + 0.025,
    bevelEnabled: false,
    curveSegments: 2,
  });
  skirtGeo.rotateX(-Math.PI * 0.5);
  parts.push(skirtGeo);

  const deckH = bodyH - cavityH + 0.015;
  const deckGeo = new RoundedBoxGeometry(bodyW, deckH, bodyD, 2, BEVEL_RADIUS);
  deckGeo.translate(0, bodyH - deckH * 0.5, 0);
  parts.push(deckGeo);

  const tubeHeight = cavityH - 0.015;
  if (w >= 2 && d >= 2) {
    const tubeBase = createHollowTubeGeometry(tubeHeight);
    const startTX = -((w - 2) * studSize) * 0.5;
    const startTZ = -((d - 2) * studSize) * 0.5;
    for (let ix = 0; ix < w - 1; ix++) {
      for (let iz = 0; iz < d - 1; iz++) {
        const tube = tubeBase.clone();
        tube.translate(startTX + ix * studSize, 0.015, startTZ + iz * studSize);
        parts.push(tube);
      }
    }
    tubeBase.dispose();
  } else if (w > 1 || d > 1) {
    const pinBase = new THREE.CylinderGeometry(PIN_RADIUS, PIN_RADIUS, tubeHeight, 10, 1, false);
    if (w > 1) {
      const startPX = -((w - 2) * studSize) * 0.5;
      for (let ix = 0; ix < w - 1; ix++) {
        const pin = pinBase.clone();
        pin.translate(startPX + ix * studSize, 0.015 + tubeHeight * 0.5, 0);
        parts.push(pin);
      }
    } else {
      const startPZ = -((d - 2) * studSize) * 0.5;
      for (let iz = 0; iz < d - 1; iz++) {
        const pin = pinBase.clone();
        pin.translate(0, 0.015 + tubeHeight * 0.5, startPZ + iz * studSize);
        parts.push(pin);
      }
    }
    pinBase.dispose();
  }

  if (!isTile) {
    const studGeoBase = new THREE.CylinderGeometry(
      STUD_RADIUS * 0.96,
      STUD_RADIUS,
      STUD_HEIGHT,
      14,
      1,
      false,
    );

    const startX = -((w - 1) * studSize) * 0.5;
    const startZ = -((d - 1) * studSize) * 0.5;

    for (let ix = 0; ix < w; ix++) {
      for (let iz = 0; iz < d; iz++) {
        const stud = studGeoBase.clone();
        stud.translate(
          startX + ix * studSize,
          bodyH + STUD_HEIGHT * 0.5 - 0.015,
          startZ + iz * studSize,
        );
        parts.push(stud);
      }
    }
    studGeoBase.dispose();
  }

  const normalized = parts.map((g) => {
    const nonIndexed = g.index ? g.toNonIndexed() : g;
    if (nonIndexed !== g) g.dispose();
    return nonIndexed;
  });

  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());

  if (!merged) {
    throw new Error(`Failed to merge brick geometry for ${cacheKey}`);
  }

  merged.computeBoundingSphere();
  geometryCache.set(cacheKey, merged);
  return merged;
}

export function disposeBrickGeometryCache(): void {
  for (const geo of geometryCache.values()) {
    geo.dispose();
  }
  geometryCache.clear();
}
