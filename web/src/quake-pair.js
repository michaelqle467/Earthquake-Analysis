// Chapter III, right after "What is HDI?": a concrete case before the HDI-group charts.
// Northridge 1994 vs Bam 2003: two pre-dawn earthquakes of nearly the same size, each directly
// beneath a city. Same-scale maps; deaths shown as dots around the epicenter, HDI as the headline.
import * as d3 from "d3";
import { el, sectionShell } from "./earthquake-basics.js";
import "./quake-pair.css";
import { scrollReveal } from "./scroll-reveal.js";

const PX_PER_KM = 2.6; // both maps use this scale, so distances and spreads compare directly
const EARTH_RADIUS_KM = 6371;
const SPREAD_KM = 15; // same spread on both maps, so only the number of dots differs
const SVG_NS = "http://www.w3.org/2000/svg";

const QUAKES = [
  { id: "ci3144585", name: "Northridge, USA", iso3: "USA", locator: "United States", city: "Los Angeles", cityAt: [-118.244, 34.052], utcOffset: -8 },
  { id: "usp000cg2d", name: "Bam, Iran", iso3: "IRN", locator: "IRAN", city: "Bam", cityAt: [58.357, 29.106], utcOffset: 3.5 }
];

const whole = d3.format(",.0f");

function svg(tag, attrs, parent) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  parent?.append(node);
  return node;
}

function when(quake, event) {
  const utc = new Date(event.time.replace(" ", "T") + "Z");
  const local = new Date(utc.getTime() + quake.utcOffset * 3600e3);
  return d3.utcFormat("%B %-d, %Y · %-I:%M %p")(local).replace("AM", "a.m.").replace("PM", "p.m.");
}

function drawLocator(map, quake, borders, width) {
  const country = borders?.features?.find(feature => feature.properties?.iso3 === quake.iso3);
  if (!country?.geometry) return;

  // Fit the landmass containing the city so Alaska and overseas islands do not shrink the inset.
  let land = country.geometry;
  if (land.type === "MultiPolygon") {
    const mainland = land.coordinates
      .map(coordinates => ({ type: "Polygon", coordinates }))
      .find(polygon => d3.geoContains(polygon, quake.cityAt));
    if (mainland) land = mainland;
  }
  const projection = d3.geoMercator().fitExtent([[9, 21], [112, 82]], land);
  const outline = d3.geoPath(projection)(land);
  const [x, y] = projection(quake.cityAt);
  if (!outline || !Number.isFinite(x) || !Number.isFinite(y)) return;

  const inset = svg("g", {
    class: "quake-pair-locator", transform: `translate(${width - 132},12)`,
    "aria-hidden": "true", "pointer-events": "none"
  }, map);
  svg("rect", { class: "quake-pair-locator-frame", width: 120, height: 90, rx: 3 }, inset);
  svg("path", { d: outline, class: "quake-pair-locator-land" }, inset);
  svg("circle", { cx: x, cy: y, r: 4, class: "quake-pair-locator-marker" }, inset);
  svg("text", { x: 9, y: 14 }, inset).textContent = quake.locator;
}

function drawMap(parent, quake, event, borders, seed) {
  const width = 400;
  const height = 300;
  const epicenter = [event.longitude, event.latitude];
  const projection = d3.geoAzimuthalEquidistant()
    .rotate([-epicenter[0], -epicenter[1]])
    .scale(PX_PER_KM * EARTH_RADIUS_KM)
    .translate([width / 2, height / 2 + 20])
    .clipAngle(5)
    .clipExtent([[0, 0], [width, height]]);
  const path = d3.geoPath(projection);

  const figure = el("figure", null, parent, "quake-pair-map");
  el("h3", quake.name, figure);
  el("p", when(quake, event), figure, "quake-caption");

  const metrics = el("dl", null, figure, "quake-pair-metrics");
  const magnitude = el("div", null, metrics);
  el("dt", "Magnitude", magnitude);
  el("dd", Number.isFinite(event.mag) ? event.mag.toFixed(1) : "Unknown", magnitude);
  const deaths = el("div", null, metrics);
  el("dt", "Reported deaths", deaths);
  const deathValue = el("dd", null, deaths, "quake-pair-death-count");
  el("span", whole(event.deaths), deathValue, "quake-sr");
  const counter = el("span", whole(event.deaths), deathValue);
  counter.setAttribute("aria-hidden", "true");

  const map = svg("svg", {
    viewBox: `0 0 ${width} ${height}`, role: "img",
    "aria-label": `${quake.name}: ${whole(event.deaths)} deaths, HDI ${event.hdi.toFixed(3)}. ` +
      `Epicenter ${Math.round(d3.geoDistance(epicenter, quake.cityAt) * EARTH_RADIUS_KM)} km from ${quake.city}.`
  }, figure);
  svg("rect", { class: "quake-pair-water", width, height }, map);
  for (const feature of borders?.features ?? []) {
    const d = path(feature);
    if (d) svg("path", { class: "quake-pair-land", d }, map);
  }

  // One dot per death. Drawn on a canvas (31,000 SVG circles would be slow), then placed
  // under the line and labels so those stay readable.
  const [ex, ey] = projection(epicenter);
  const random = d3.randomNormal.source(d3.randomLcg(seed))(0, SPREAD_KM * PX_PER_KM);
  const density = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * density;
  canvas.height = height * density;
  const context = canvas.getContext("2d");
  context.scale(density, density);
  context.fillStyle = "rgba(184, 41, 54, .4)";
  const count = Math.max(0, Math.round(event.deaths));
  const layer = svg("foreignObject", { width, height, "pointer-events": "none" }, map);
  canvas.style.cssText = `display:block;width:${width}px;height:${height}px`;
  layer.append(canvas);
  // Cache the seeded positions so reversing reveals the same subset of dots.
  const coordinates = new Float32Array(count * 2);
  for (let index = 0; index < count; index++) {
    coordinates[index * 2] = ex + random();
    coordinates[index * 2 + 1] = ey + random();
  }
  let drawn = 0;
  let fullLayer;
  function drawDots(progress) {
    const steps = 32;
    const step = Math.floor(progress * steps);
    const next = step === steps ? count : Math.floor(count * (step / steps) ** 1.65);
    const displayed = whole(next);
    if (counter.textContent !== displayed) counter.textContent = displayed;
    if (next === drawn && !fullLayer) return;
    if (fullLayer && next === count) return;
    if (fullLayer) {
      fullLayer.replaceWith(layer);
      fullLayer = null;
    }
    if (next < drawn) {
      context.clearRect(0, 0, width, height);
      drawn = 0;
    }
    while (drawn < next) {
      context.beginPath();
      context.arc(coordinates[drawn * 2], coordinates[drawn * 2 + 1], 1.3, 0, 2 * Math.PI);
      context.fill();
      drawn++;
    }
    if (next === count) {
      fullLayer = svg("image", { href: canvas.toDataURL(), width, height, "pointer-events": "none" });
      layer.replaceWith(fullLayer);
    }
  }

  const [cx, cy] = projection(quake.cityAt);
  const right = cx >= ex;
  const km = d3.geoDistance(epicenter, quake.cityAt) * EARTH_RADIUS_KM;
  const length = Math.hypot(cx - ex, cy - ey) || 1;
  const [nx, ny] = [(ey - cy) / length, (cx - ex) / length]; // perpendicular to the line
  svg("line", { class: "quake-pair-distance", x1: ex, y1: ey, x2: cx, y2: cy }, map);
  const distance = svg("text", {
    class: "quake-pair-map-label", x: (ex + cx) / 2 + nx * 12, y: (ey + cy) / 2 + ny * 12 + 4
  }, map);
  distance.style.textAnchor = Math.abs(nx) < .35 ? "middle" : nx > 0 ? "start" : "end";
  distance.textContent = Math.round(km) + " km";
  svg("rect", { class: "quake-pair-city", x: cx - 4, y: cy - 4, width: 8, height: 8 }, map);
  const cityLabel = svg("text", { class: "quake-pair-map-label", x: cx + (right ? 9 : -9), y: cy + 4 }, map);
  cityLabel.style.textAnchor = right ? "start" : "end";
  cityLabel.classList.add("quake-pair-city-label");
  cityLabel.textContent = quake.city;
  svg("circle", { class: "quake-pair-epicenter", cx: ex, cy: ey, r: 5 }, map);

  // Hover or focus the cloud of dots to read the exact count.
  const tip = el("div", `n = ${whole(event.deaths)} deaths`, figure, "quake-pair-tip");
  tip.hidden = true;
  const hit = svg("circle", {
    class: "quake-pair-hit", cx: ex, cy: ey, r: 2 * SPREAD_KM * PX_PER_KM,
    tabindex: 0, "aria-label": `${whole(event.deaths)} deaths`
  }, map);
  function showTip(x, y) {
    tip.style.left = x + "px";
    tip.style.top = y + "px";
    tip.hidden = false;
  }
  function pointAt(clientX, clientY) {
    const box = figure.getBoundingClientRect();
    showTip(clientX - box.left, clientY - box.top);
  }
  hit.addEventListener("pointermove", e => pointAt(e.clientX, e.clientY));
  hit.addEventListener("focus", () => {
    const box = hit.getBoundingClientRect();
    pointAt(box.left + box.width / 2, box.top);
  });
  for (const type of ["pointerleave", "blur"]) hit.addEventListener(type, () => { tip.hidden = true; });

  const headline = svg("g", { class: "quake-pair-headline", transform: "translate(16,16)" }, map);
  svg("text", { class: "quake-pair-hdi-label", y: 12 }, headline).textContent = "HDI";
  svg("text", { class: "quake-pair-hdi", y: 54 }, headline).textContent = event.hdi.toFixed(3);

  const bar = 25 * PX_PER_KM;
  const scale = svg("g", { class: "quake-pair-scale", transform: `translate(16,${height - 16})` }, map);
  svg("path", { d: `M0,-5V0H${bar}V-5` }, scale);
  svg("text", { x: bar + 6, y: 0 }, scale).textContent = "25 km";
  drawLocator(map, quake, borders, width);
  return drawDots;
}

export function createQuakePair({ earthquakes, borders }) {
  const byId = new Map(earthquakes.map(d => [d.id, d]));
  const pairs = QUAKES.map(quake => ({ quake, event: byId.get(quake.id) }));
  const ready = pairs.every(({ event }) => event && typeof event.time === "string" &&
    ["longitude", "latitude", "deaths", "hdi"].every(key => Number.isFinite(event[key])));

  const section = sectionShell(ready
    ? "Two Earthquakes of Nearly the Same Size. Different Development, Drastically Different Death Tolls."
    : "Two Earthquakes of Nearly the Same Size", "quake-pair-title", "quake-pair");
  if (!ready) {
    el("p", "The records for this comparison are unavailable.", section, "quake-caption");
    return section;
  }
  el("p", "Both earthquakes struck before dawn, directly beneath a city.",
    section, "quake-caption quake-basics-intro");

  const maps = el("div", null, section, "quake-pair-maps");
  const reveals = pairs.map(({ quake, event }, i) => drawMap(maps, quake, event, borders, i + 1));
  scrollReveal(maps, progress => reveals.forEach(draw => draw(progress)));

  const legend = el("div", null, section, "quake-pair-legend");
  for (const [mark, text] of [
    ["quake-pair-key-death", "Deaths (placed at random)"],
    ["quake-pair-key-epicenter", "Epicenter"],
    ["quake-pair-key-city", "City"]
  ]) {
    const item = el("span", null, legend);
    el("span", null, item, "quake-pair-key " + mark);
    item.append(text);
  }
  return section;
}
