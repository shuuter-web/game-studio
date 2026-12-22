"use strict";

// One bounded landmark replaces an existing town; it must fit between the citadel rings.
const COURTYARD_LAYOUT = {
  era: 2, wingCells: 7, roofRadius: 20, roofStep: 40, wingX: 140, backY: -160,
  marketColumns: 10, marketRows: 6, marketStepX: 24, marketStepY: 24, marketY: 210,
  marketRadius: 8, marketHp: 0.5, roofHp: 1.4, clearance: 8,
  scales: [1, 0.9, 0.8], courtyardHalfWidth: 175, courtyardTop: -190,
};
let courtyardPreviewSite = null;

function courtyardPoint(cx, cy, angle, scale, x, y) {
  return { x: cx + (x * Math.cos(angle) - y * Math.sin(angle)) * scale,
    y: cy + (x * Math.sin(angle) + y * Math.cos(angle)) * scale };
}

function planCourtyardTown(anchor, buildings, result) {
  const layout = COURTYARD_LAYOUT;
  const ordinary = buildings.filter(building => !building._townRole && !building._emplacement && building !== anchor && !building._heroEgg);
  const roofCount = layout.wingCells * 3;
  if (ordinary.length < roofCount + layout.marketColumns) return null;
  // Cap the market to avoid a long tail of buildings outside the original district.
  const selected = ordinary.slice(0, roofCount + layout.marketColumns * layout.marketRows);
  const roles = buildings.filter(building => !ordinary.includes(building));
  const placements = selected.map((building, index) => {
    if (index < roofCount) {
      const wing = Math.floor(index / layout.wingCells), cell = index % layout.wingCells;
      return { building, x: wing === 2 ? (cell - 3) * layout.roofStep : (wing === 0 ? -layout.wingX : layout.wingX),
        y: wing === 2 ? layout.backY : -120 + cell * layout.roofStep,
        part: ["left", "right", "back"][wing], angle: wing === 2 ? 0 : Math.PI / 2, radius: layout.roofRadius };
    }
    const cell = index - roofCount;
    return { building, x: ((cell % layout.marketColumns) - 4.5) * layout.marketStepX,
      y: layout.marketY + Math.floor(cell / layout.marketColumns) * layout.marketStepY,
      part: "market", angle: 0, radius: layout.marketRadius };
  });
  roles.forEach((building, index) => placements.push({ building,
    x: ((index % 3) - 1) * 78, y: -95 + Math.floor(index / 3) * 67,
    part: "court", angle: building._faceAngle || 0, radius: building.radius }));
  const meta = anchor._townMeta;
  const outsiders = result.filter(building => building._townIndex !== anchor._townIndex);
  for (const scale of layout.scales) {
    // The narrow axis runs across the ring, the long axis along it.
    for (const angle of [meta.frontAngle, meta.frontAngle + Math.PI, 0, Math.PI / 2]) {
      const proposed = placements.map(placement => ({ ...placement,
        ...courtyardPoint(meta.cx, meta.cy, angle, scale, placement.x, placement.y),
        radius: placement.radius * scale, angle: placement.angle + angle }));
      const entrance = courtyardPoint(meta.cx, meta.cy, angle, scale, 0, 160);
      const overlap = proposed.some(placement => outsiders.some(building =>
        Math.abs(building.wx - placement.x) < 100 && Math.abs(building.wy - placement.y) < 100 &&
        Math.hypot(building.wx - placement.x, building.wy - placement.y) < placement.radius + building.radius + layout.clearance));
      const blockedEntrance = outsiders.some(building => building._isWall &&
        Math.hypot(building.wx - entrance.x, building.wy - entrance.y) < building.radius + 55);
      if (!overlap && !blockedEntrance) return { proposed, entrance, angle, scale, ordinary, selected, roles };
    }
  }
  return null;
}

function applyCourtyardLayout(result, stageIndex) {
  courtyardPreviewSite = null;
  if (stageIndex !== COURTYARD_LAYOUT.era || worldShape !== SHAPE_CITADEL) return;
  const candidates = result.filter(building => building._townMeta && !building.isBoss && !building._isCapital &&
    !building._townMeta._townKind && building._fixedTier != null).sort((a, b) => a._townIndex - b._townIndex);
  for (const anchor of candidates) {
    const buildings = result.filter(building => building._townIndex === anchor._townIndex && !building._isWall && !building.isBoss);
    const plan = planCourtyardTown(anchor, buildings, result);
    if (!plan) continue;
    const beforeHp = buildings.reduce((sum, building) => sum + building.maxHp, 0);
    const beforeCount = buildings.length;
    const selectedSet = new Set(plan.selected);
    const removed = new Set(plan.ordinary.filter(building => !selectedSet.has(building)));
    for (let index = result.length - 1; index >= 0; index--) if (removed.has(result[index])) result.splice(index, 1);
    for (const placement of plan.proposed) {
      const building = placement.building;
      building.wx = placement.x; building.wy = placement.y; building.radius = placement.radius;
      building._courtyardPart = placement.part; building._courtyardAngle = placement.angle;
      building._faceAngle = placement.angle; building._noFlip = true;
      if (placement.part === "market") {
        building.size = "small"; building._houseVariant = "store";
        building._courtyardHpScale = COURTYARD_LAYOUT.marketHp;
        building.color = "#c8b38b";
      } else if (placement.part !== "court") {
        // Existing longhouse art joins into wings; no extra collision or physics system.
        building._courtyardRoof = true;
        building._houseVariant = "row";
        building._courtyardHpScale = COURTYARD_LAYOUT.roofHp;
        building.color = "#c7b9a1";
      }
      if (building._courtyardHpScale) {
        building.maxHp = Math.max(1, Math.round(building.maxHp * building._courtyardHpScale));
        building.hp = building.maxHp;
      }
    }
    const meta = anchor._townMeta, { angle, scale } = plan;
    const point = (x, y) => courtyardPoint(meta.cx, meta.cy, angle, scale, x, y);
    const bottom = COURTYARD_LAYOUT.marketY + COURTYARD_LAYOUT.marketRows * COURTYARD_LAYOUT.marketStepY;
    meta.fields = []; meta.decor = []; meta.streets = []; meta.ringRadii = [];
    meta._courtyard = true; meta.layout = "grid"; meta.shapeType = "rect";
    meta.outline = [point(-175, -190), point(175, -190), point(175, bottom), point(-175, bottom)];
    meta.maxExtent = Math.hypot(175, bottom) * scale;
    const road = (x1, y1, x2, y2) => {
      const a = point(x1, y1), b = point(x2, y2);
      return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, angle: Math.atan2(b.y - a.y, b.x - a.x),
        halfLen: Math.hypot(b.x - a.x, b.y - a.y) / 2, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };
    meta.gridRoads = [road(0, -125, 0, bottom), road(-175, 170, 175, 170)];
    courtyardPreviewSite = { townIndex: anchor._townIndex, cx: meta.cx, cy: meta.cy,
      width: 350 * scale, height: (bottom + 190) * scale, angle, scale,
      entrance: plan.entrance, market: point(0, COURTYARD_LAYOUT.marketY + 60),
      beforeHp, afterHp: plan.proposed.reduce((sum, placement) => sum + placement.building.maxHp, 0),
      beforeCount, buildingCount: plan.proposed.length,
      buildings: plan.proposed.map(placement => placement.building),
      foundation: [point(-170, -185), point(170, -185), point(170, 145), point(-170, 145)] };
    return;
  }
}
