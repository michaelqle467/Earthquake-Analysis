// Northridge 1994 vs Bam 2003: two pre-dawn earthquakes of nearly the same size, each directly
// beneath a city. Same-scale maps; deaths shown as dots around the epicenter, HDI as the headline.
import * as d3 from "d3";
import { el, sectionShell } from "./earthquake-basics.js";
import "./quake-pair.css";

const PX_PER_KM = 2.6; // both maps use this scale, so distances and spreads compare directly
const EARTH_RADIUS_KM = 6371;
const DEATHS_PER_DOT = 10;
const SPREAD_KM = 6; // same spread on both maps, so only the number of dots differs
const SVG_NS = "http://www.w3.org/2000/svg";

const QUAKES = [
  { id: "ci3144585", name: "Northridge, USA", city: "Los Angeles", cityAt: [-118.244, 34.052], utcOffset: -8 },
  { id: "usp000cg2d", name: "Bam, Iran", city: "Bam", cityAt: [58.357, 29.106], utcOffset: 3.5 }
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

  const [ex, ey] = projection(epicenter);
  const random = d3.randomNormal.source(d3.randomLcg(seed))(0, SPREAD_KM * PX_PER_KM);
  const deaths = svg("g", { class: "quake-pair-deaths" }, map);
  for (let i = 0; i < Math.round(event.deaths / DEATHS_PER_DOT); i++) {
    svg("circle", { cx: ex + random(), cy: ey + random(), r: 1.8 }, deaths);
  }

  const [cx, cy] = projection(quake.cityAt);
  const right = cx >= ex;
  svg("rect", { class: "quake-pair-city", x: cx - 4, y: cy - 4, width: 8, height: 8 }, map);
  const cityLabel = svg("text", { class: "quake-pair-map-label", x: cx + (right ? 9 : -9), y: cy + 4 }, map);
  cityLabel.style.textAnchor = right ? "start" : "end";
  cityLabel.textContent = quake.city;
  svg("circle", { class: "quake-pair-epicenter", cx: ex, cy: ey, r: 5 }, map);

  // Hover or focus the cloud of dots to read the exact count.
  const tip = el("div", `n = ${whole(event.deaths)} deaths`, figure, "quake-pair-tip");
  tip.hidden = true;
  const hit = svg("circle", {
    class: "quake-pair-hit", cx: ex, cy: ey, r: Math.max(20, 3 * SPREAD_KM * PX_PER_KM),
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
}

export function createQuakePair({ earthquakes, borders }) {
  const byId = new Map(earthquakes.map(d => [d.id, d]));
  const pairs = QUAKES.map(quake => ({ quake, event: byId.get(quake.id) }));
  const ready = pairs.every(({ event }) => event && typeof event.time === "string" &&
    ["longitude", "latitude", "deaths", "hdi"].every(key => Number.isFinite(event[key])));
  const [us, iran] = pairs;

  const section = sectionShell(ready
    ? `Two earthquakes of nearly the same size. One killed ${whole(us.event.deaths)} people, the other ${whole(iran.event.deaths)}.`
    : "Two earthquakes of nearly the same size", "quake-pair-title", "quake-pair");
  if (!ready) {
    el("p", "The records for this comparison are unavailable.", section, "quake-caption");
    return section;
  }
  el("p", `Magnitude ${us.event.mag.toFixed(1)} and ${iran.event.mag.toFixed(1)}, both before dawn, both directly beneath a city.`,
    section, "quake-caption quake-basics-intro");

  const maps = el("div", null, section, "quake-pair-maps");
  pairs.forEach(({ quake, event }, i) => drawMap(maps, quake, event, borders, i + 1));

  const legend = el("div", null, section, "quake-pair-legend");
  for (const [mark, text] of [
    ["quake-pair-key-death", `Deaths · 1 dot = ${DEATHS_PER_DOT}, placed at random`],
    ["quake-pair-key-epicenter", "Epicenter"],
    ["quake-pair-key-city", "City"]
  ]) {
    const item = el("span", null, legend);
    el("span", null, item, "quake-pair-key " + mark);
    item.append(text);
  }
  el("p", "Sources: USGS, NOAA NCEI, UNDP.", section, "quake-method");
  return section;
}
