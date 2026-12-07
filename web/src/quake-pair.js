// Northridge 1994 vs Bam 2003: two pre-dawn earthquakes of nearly the same size, each directly
// beneath a city, in countries at different development levels. Static on purpose: every value
// is labeled, so there is nothing for a tooltip to add.
import * as d3 from "d3";
import { el, sectionShell } from "./earthquake-basics.js";
import { hdiColors } from "./hdi-groups.js";
import "./quake-pair.css";

const PX_PER_KM = 2.6; // both maps use this scale, so distances compare directly
const EARTH_RADIUS_KM = 6371;
const SVG_NS = "http://www.w3.org/2000/svg";

const QUAKES = [
  { id: "ci3144585", name: "Northridge, USA", city: "Los Angeles", cityAt: [-118.244, 34.052],
    utcOffset: -8, people: "about 9 million people in Los Angeles County" },
  { id: "usp000cg2d", name: "Bam, Iran", city: "Bam", cityAt: [58.357, 29.106],
    utcOffset: 3.5, people: "about 100,000 people in Bam" }
];

const whole = d3.format(",.0f");
const logTicks = [1, 10, 100, 1e3, 1e4, 1e5];
const logLabel = d => d >= 1e3 ? d / 1e3 + "k" : String(d);
// One row per measure, each on its own aligned axis, grouped by what the measure describes.
const ROWS = [
  { group: "The earthquake", label: "Magnitude", key: "mag", domain: [5.5, 9.5], ticks: [6, 7, 8, 9],
    format: d3.format(".1f") },
  { group: "The earthquake", label: "Depth", note: "km below the surface", key: "depth", domain: [0, 70],
    ticks: [0, 10, 20, 30, 40, 50, 60, 70], format: d => Math.round(d) + " km", tickFormat: String },
  { group: "The country", label: "Human Development Index", note: "0 to 1", key: "hdi", domain: [0, 1],
    ticks: [0, .25, .5, .75, 1], format: d3.format(".3f"), tickFormat: d3.format("~g") },
  { group: "The toll", label: "Deaths", note: "log scale", key: "deaths", log: true, format: whole },
  { group: "The toll", label: "Injuries", note: "log scale", key: "injuries", log: true, format: whole }
];

function svg(tag, attrs, parent) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  parent?.append(node);
  return node;
}

function localTime(quake, event) {
  const utc = new Date(event.time.replace(" ", "T") + "Z");
  const local = new Date(utc.getTime() + quake.utcOffset * 3600e3);
  const time = d3.utcFormat("%-I:%M %p")(local).replace("AM", "a.m.").replace("PM", "p.m.");
  return `${d3.utcFormat("%B %-d, %Y")(local)} · ${time} local time`;
}

// Text placed on the side of `at` that points along (ux, uy).
function placeLabel(parent, text, [x, y], [ux, uy], gap) {
  const label = svg("text", {
    class: "quake-pair-map-label", x: x + ux * gap, y: y + uy * gap + 4
  }, parent);
  label.style.textAnchor = Math.abs(ux) < .35 ? "middle" : ux > 0 ? "start" : "end";
  if (Math.abs(ux) < .35) label.setAttribute("y", y + uy * gap + (uy > 0 ? 10 : -2));
  label.textContent = text;
}

function drawMap(parent, quake, event, color, borders) {
  const width = 400;
  const height = 250;
  const epicenter = [event.longitude, event.latitude];
  const projection = d3.geoAzimuthalEquidistant()
    .rotate([-epicenter[0], -epicenter[1]])
    .scale(PX_PER_KM * EARTH_RADIUS_KM)
    .translate([width / 2, height / 2])
    .clipAngle(5)
    .clipExtent([[0, 0], [width, height]]);
  const path = d3.geoPath(projection);

  const figure = el("figure", null, parent, "quake-pair-map");
  const heading = el("h3", null, figure);
  el("span", null, heading, "quake-pair-swatch").style.background = color;
  heading.append(quake.name);
  el("p", localTime(quake, event), figure, "quake-caption");

  const map = svg("svg", {
    viewBox: `0 0 ${width} ${height}`, role: "img",
    "aria-label": `Map: the ${quake.name} epicenter and ${quake.city}`
  }, figure);
  svg("rect", { class: "quake-pair-water", width, height }, map);
  for (const feature of borders?.features ?? []) {
    const d = path(feature);
    if (d) svg("path", { class: "quake-pair-land", d }, map);
  }

  const [ex, ey] = projection(epicenter);
  const [cx, cy] = projection(quake.cityAt);
  const km = d3.geoDistance(epicenter, quake.cityAt) * EARTH_RADIUS_KM;
  const length = Math.hypot(cx - ex, cy - ey) || 1;
  const unit = [(cx - ex) / length, (cy - ey) / length];

  svg("line", { class: "quake-pair-distance", x1: ex, y1: ey, x2: cx, y2: cy }, map);
  placeLabel(map, Math.round(km) + " km", [(ex + cx) / 2, (ey + cy) / 2], [unit[1], -unit[0]], 9);
  svg("rect", { class: "quake-pair-city", x: cx - 4, y: cy - 4, width: 8, height: 8 }, map);
  placeLabel(map, quake.city, [cx, cy], unit, 10);
  svg("circle", { class: "quake-marker", cx: ex, cy: ey, r: 6 }, map);
  placeLabel(map, "Epicenter", [ex, ey], [-unit[0], -unit[1]], 11);

  const bar = 25 * PX_PER_KM;
  const scale = svg("g", { class: "quake-pair-scale", transform: `translate(14,${height - 16})` }, map);
  svg("path", { d: `M0,-5V0H${bar}V-5` }, scale);
  svg("text", { x: bar + 6, y: 0 }, scale).textContent = "25 km";
  return { km };
}

function drawPlot(parent, pairs) {
  const width = 820;
  const left = 210;
  const right = 70;
  const rowHeight = 74;
  const groupHeight = 30;
  const groups = d3.groups(ROWS, row => row.group);
  const height = 14 + groups.length * groupHeight + ROWS.length * rowHeight;
  const plot = svg("svg", {
    class: "quake-pair-plot", viewBox: `0 0 ${width} ${height}`, role: "img",
    "aria-label": "Northridge and Bam compared on magnitude, depth, HDI, deaths and injuries. The table below lists the values."
  }, parent);

  let y = 14;
  for (const [group, rows] of groups) {
    svg("text", { class: "quake-pair-group", x: 0, y: y + 12 }, plot).textContent = group;
    y += groupHeight;
    for (const row of rows) {
      const scale = (row.log ? d3.scaleLog() : d3.scaleLinear())
        .domain(row.log ? [1, 1e5] : row.domain).range([left, width - right]);
      const ticks = row.log ? logTicks : row.ticks;
      const center = y + 22;
      svg("text", { class: "quake-pair-row-label", x: 0, y: center + 2 }, plot).textContent = row.label;
      if (row.note) svg("text", { class: "quake-pair-row-note", x: 0, y: center + 18 }, plot).textContent = row.note;
      for (const tick of ticks) {
        const x = scale(tick);
        svg("line", { class: "quake-pair-grid", x1: x, x2: x, y1: center - 17, y2: center + 20 }, plot);
        svg("text", { class: "quake-pair-tick", x, y: center + 33 }, plot)
          .textContent = row.log ? logLabel(tick) : (row.tickFormat ?? row.format)(tick);
      }
      svg("line", { class: "quake-pair-axis", x1: left, x2: width - right, y1: center + 20, y2: center + 20 }, plot);
      // Northridge always sits in the upper lane, Bam in the lower: position backs up color.
      pairs.forEach(({ event, color }, lane) => {
        const value = event[row.key];
        const x = scale(value);
        const dotY = center + (lane === 0 ? -8 : 8);
        svg("circle", { class: "quake-pair-dot", cx: x, cy: dotY, r: 7, fill: color }, plot);
        const label = svg("text", { class: "quake-pair-value", x: x + 12, y: dotY + 4 }, plot);
        label.textContent = row.format(value);
      });
      y += rowHeight;
    }
  }
}

export function createQuakePair({ earthquakes, borders }) {
  const byId = new Map(earthquakes.map(d => [d.id, d]));
  const pairs = QUAKES.map(quake => {
    const event = byId.get(quake.id);
    return { quake, event, color: hdiColors.get(event?.hdi_group) ?? "#53616a" };
  });
  const [us, iran] = pairs;
  const ready = pairs.every(({ event }) => event && ROWS.every(row => Number.isFinite(event[row.key])));

  const section = sectionShell(ready
    ? `Two earthquakes of nearly the same size. One killed ${whole(us.event.deaths)} people, the other ${whole(iran.event.deaths)}.`
    : "Two earthquakes of nearly the same size", "quake-pair-title", "quake-pair");
  if (!ready) {
    el("p", "The records for this comparison are unavailable.", section, "quake-caption");
    return section;
  }
  const times = Math.round(iran.event.deaths / us.event.deaths / 100) * 100;
  el("p", `Both struck before dawn, directly beneath a city, at nearly the same magnitude and depth. ` +
    `Los Angeles had far more people in harm's way, yet Bam lost about ${times} times as many lives.`,
    section, "quake-caption quake-basics-intro");

  const maps = el("div", null, section, "quake-pair-maps");
  for (const { quake, event, color } of pairs) {
    const { km } = drawMap(maps, quake, event, color, borders);
    el("p", `Epicenter ${Math.round(km)} km from ${quake.city}, home to ${quake.people}.`,
      maps.lastElementChild, "quake-caption quake-pair-people");
  }

  const legend = el("div", null, section, "quake-pair-legend");
  for (const { quake, event, color } of pairs) {
    const item = el("span", null, legend);
    el("span", null, item, "quake-pair-swatch").style.background = color;
    item.append(`${quake.name} · ${event.hdi_group.replace("Very High", "Very high")} HDI`);
  }
  drawPlot(section, pairs);

  const table = el("table", null, section, "quake-sr");
  const head = el("tr", null, el("thead", null, table));
  for (const text of ["Measure", ...pairs.map(p => p.quake.name)]) el("th", text, head);
  const body = el("tbody", null, table);
  for (const row of ROWS) {
    const tr = el("tr", null, body);
    el("th", row.label, tr);
    for (const { event } of pairs) el("td", row.format(event[row.key]), tr);
  }

  el("p", "Magnitude and depth from the USGS catalog; deaths and injuries from NOAA NCEI. Reported death " +
    "tolls for Bam range from about 26,000 to 31,000. HDI is each country's value in the year of the " +
    "earthquake (UNDP). Population figures are approximate.", section, "quake-method");
  return section;
}
