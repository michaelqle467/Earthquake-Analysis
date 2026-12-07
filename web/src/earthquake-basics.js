// Two explainer sections that help readers interpret the rest of the story:
// 10 — large earthquakes are steady year to year, deaths are not;
// 11 — why depth changes the human toll.
import * as d3 from "d3";
import { scrollRevealBars } from "./scroll-reveal.js";
import "./earthquake-basics.css";

const fmt = d3.format(",.0f");
const pct = d3.format(".1%");

export function el(tag, text, parent, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  parent?.append(node);
  return node;
}

export function sectionShell(title, id, className) {
  const section = el("section", null, null, `quake-story quake-scene quake-basics ${className}`);
  section.setAttribute("aria-labelledby", id);
  el("h2", title, section).id = id;
  return section;
}

export const inPeriod = d => Number.isFinite(d.year) && d.year >= 1990 && d.year <= 2023;

// Horizontal bars built from HTML, so the text stays readable at any screen width.
// items: [{ name, sub?, color? }]; update([{ fraction, text, title? }]) sets each row.
export function barList(parent, items, label) {
  const list = el("div", null, parent, "quake-bar-list");
  list.setAttribute("role", "list");
  list.setAttribute("aria-label", label);
  const rows = items.map(item => {
    const row = el("div", null, list, "quake-bar-row");
    row.setAttribute("role", "listitem");
    const name = el("div", null, row, "quake-bar-label");
    el("span", item.name, name, "quake-bar-name");
    if (item.sub) el("span", item.sub, name, "quake-bar-sub");
    const track = el("div", null, row, "quake-bar-track");
    const fill = el("div", null, track, "quake-bar-fill");
    if (item.color) fill.style.background = item.color;
    const value = el("span", null, track, "quake-bar-value");
    return { row, fill, value };
  });
  return values => values.forEach((v, i) => {
    rows[i].fill.style.setProperty("--f", Math.max(0, Math.min(1, v.fraction)));
    rows[i].value.textContent = v.text;
    rows[i].row.title = v.title ?? "";
  });
}

// ==================================================
// 10. Earthquakes are steady; disasters are not
// ==================================================
const YEARS = d3.range(1990, 2024);
const LARGE = 5.5; // magnitude threshold with consistent coverage in every year

export function createYearlyPattern({ earthquakes }) {
  const section = sectionShell("Are Earthquakes Becoming More Common?",
    "quake-yearly-title", "quake-yearly");

  const events = earthquakes.filter(inPeriod);
  const byYear = YEARS.map(year => {
    const rows = events.filter(d => d.year === year);
    const withDeaths = rows.filter(d => Number.isFinite(d.deaths) && d.deaths > 0);
    return {
      year,
      large: rows.filter(d => Number.isFinite(d.mag) && d.mag >= LARGE).length,
      deaths: d3.sum(withDeaths, d => d.deaths),
      deadliest: d3.greatest(withDeaths, d => d.deaths)
    };
  });
  const totalDeaths = d3.sum(byYear, d => d.deaths);
  const worst = [...byYear].sort((a, b) => b.deaths - a.deaths).slice(0, 3);
  const [lowCount, highCount] = d3.extent(byYear, d => d.large);
  const place = d => d ? (d.country ?? d.place ?? "Unknown location") : "";

  const readout = el("p", null, section, "quake-yearly-readout");
  readout.setAttribute("aria-live", "polite");

  const W = 760, panelH = 150, gap = 48;
  const m = { top: 22, right: 12, bottom: 28, left: 60 };
  const H = m.top + panelH * 2 + gap + m.bottom;
  const x = d3.scaleBand().domain(YEARS).range([m.left, W - m.right]).padding(0.18);
  const yCount = d3.scaleLinear().domain([0, d3.max(byYear, d => d.large)]).nice()
    .range([m.top + panelH, m.top]);
  const deathTop = m.top + panelH + gap;
  const yDeaths = d3.scaleLinear().domain([0, d3.max(byYear, d => d.deaths) || 1]).nice()
    .range([deathTop + panelH, deathTop]);

  const svg = d3.create("svg")
    .attr("viewBox", [0, 0, W, H])
    .attr("class", "quake-yearly-chart")
    .attr("role", "group")
    .attr("aria-label", `Large earthquakes (magnitude ${LARGE}+) and reported deaths per year, 1990 to 2023`);
  section.append(svg.node());

  function panel(y, title, format) {
    svg.append("g").attr("class", "quake-yearly-grid")
      .attr("transform", `translate(${m.left},0)`)
      .call(d3.axisLeft(y).ticks(4).tickFormat(format).tickSize(-(W - m.left - m.right)))
      .call(g => g.select(".domain").remove());
    svg.append("text").attr("class", "quake-yearly-panel-title")
      .attr("x", m.left).attr("y", y.range()[1] - 8).text(title);
  }
  panel(yCount, `Large earthquakes (magnitude ${LARGE}+)`, d3.format("~s"));
  panel(yDeaths, "Reported deaths", d3.format("~s"));
  svg.append("g").attr("class", "quake-yearly-axis")
    .attr("transform", `translate(0,${deathTop + panelH})`)
    .call(d3.axisBottom(x).tickValues(YEARS.filter(y => y % 5 === 0)).tickSizeOuter(0));

  const columns = svg.append("g").selectAll("g").data(byYear).join("g")
    .attr("class", "quake-yearly-year")
    .attr("tabindex", 0)
    .attr("role", "img")
    .attr("aria-label", d => yearSentence(d));
  columns.append("rect").attr("class", "quake-yearly-hit")
    .attr("x", d => x(d.year) - x.step() * x.padding() / 2).attr("width", x.step())
    .attr("y", m.top).attr("height", deathTop + panelH - m.top);
  columns.append("rect").attr("class", "quake-yearly-count")
    .attr("x", d => x(d.year)).attr("width", x.bandwidth())
    .attr("y", d => yCount(d.large)).attr("height", d => yCount(0) - yCount(d.large));
  columns.append("rect").attr("class", "quake-yearly-deaths")
    .attr("x", d => x(d.year)).attr("width", x.bandwidth())
    .attr("y", d => yDeaths(d.deaths)).attr("height", d => yDeaths(0) - yDeaths(d.deaths));

  // Label the three deadliest years with their deadliest earthquake.
  svg.append("g").selectAll("text").data(worst).join("text")
    .attr("class", "quake-yearly-callout")
    // Two short lines centered just above each bar: country, then year.
    .attr("text-anchor", "middle")
    .call(text => text.append("tspan")
      .attr("x", d => x(d.year) + x.bandwidth() / 2)
      .attr("y", d => yDeaths(d.deaths) - 17)
      .text(d => place(d.deadliest)))
    .call(text => text.append("tspan")
      .attr("class", "quake-yearly-callout-year")
      .attr("x", d => x(d.year) + x.bandwidth() / 2)
      .attr("y", d => yDeaths(d.deaths) - 5)
      .text(d => d.year));

  function yearSentence(d) {
    const deadliest = d.deadliest
      ? ` Deadliest: ${place(d.deadliest)}, M${d3.format(".1f")(d.deadliest.mag)}, ${fmt(d.deadliest.deaths)} deaths.`
      : "";
    return `${d.year}: ${fmt(d.large)} large earthquakes, ${fmt(d.deaths)} reported deaths.${deadliest}`;
  }

  const summary = `Every year had between ${fmt(lowCount)} and ${fmt(highCount)} large earthquakes, yet just three years — ${worst.map(d => d.year).join(", ")} — account for ${pct(d3.sum(worst, d => d.deaths) / (totalDeaths || 1))} of all reported deaths since 1990.`;
  function show(d) {
    columns.classed("is-active", c => c === d);
    svg.classed("has-active", Boolean(d));
    readout.textContent = d ? yearSentence(d) : summary;
  }
  columns
    .on("pointerenter focus", (event, d) => show(d))
    .on("pointerleave blur", () => show(null));
  show(null);

  scrollRevealBars(svg.node(), columns.selectAll(".quake-yearly-count, .quake-yearly-deaths").nodes(),
    "Y", svg.selectAll(".quake-yearly-callout").nodes());
  return section;
}

// ==================================================
// 11. Why depth and water matter
// ==================================================
const depthBands = [
  { lower: 0, upper: 20, label: "0–20 km", name: "Very shallow" },
  { lower: 20, upper: 70, label: "20–70 km", name: "Shallow" },
  { lower: 70, upper: 300, label: "70–300 km", name: "Intermediate" },
  { lower: 300, upper: Infinity, label: "300+ km", name: "Deep" }
];

export function createDepthImpact({ earthquakes }) {
  const section = sectionShell("Why Depth Matters",
    "quake-depth-impact-title", "quake-depth-impact");

  const events = earthquakes.filter(d => inPeriod(d) && Number.isFinite(d.depth) && d.depth >= 0);

  const controls = el("div", null, section, "quake-depth-controls");
  const sameSize = el("label", null, controls, "quake-depth-same-size");
  const sameSizeBox = el("input", null, sameSize);
  sameSizeBox.type = "checkbox";
  sameSize.append(" Only compare earthquakes of the same size (magnitude 6–7)");
  sameSizeBox.onchange = () => render();

  const updateBars = barList(section, depthBands.map(band => ({ name: band.name, sub: band.label })),
    "Earthquakes that killed at least one person, by depth");
  // Column headings, so each number says what it counts.
  const head = el("div", null, null, "quake-bar-row quake-bar-head");
  head.setAttribute("aria-hidden", "true");
  el("span", "Depth", head, "quake-bar-label");
  el("span", "Earthquakes that killed at least one person", head);
  section.lastElementChild.prepend(head);

  function render() {
    const pool = sameSizeBox.checked ? events.filter(d => Number.isFinite(d.mag) && d.mag >= 6 && d.mag < 7) : events;
    const stats = depthBands.map(band => {
      const rows = pool.filter(d => d.depth >= band.lower && d.depth < band.upper);
      const deadly = rows.filter(d => Number.isFinite(d.deaths) && d.deaths > 0).length;
      return {
        band,
        total: rows.length,
        deadly,
        share: rows.length ? deadly / rows.length : 0,
        deaths: d3.sum(rows, d => Number.isFinite(d.deaths) ? d.deaths : 0)
      };
    });
    // Each bar is the share of that band's earthquakes with at least one reported death.
    const max = d3.max(stats, s => s.share) || 1;
    updateBars(stats.map(s => ({
      fraction: s.share / max,
      text: `${fmt(s.deadly)} of ${fmt(s.total)} (${pct(s.share)})`,
      title: `${s.band.name} (${s.band.label}): ${fmt(s.total)} earthquakes, ${fmt(s.deadly)} with reported deaths, ${fmt(s.deaths)} reported deaths`
    })));
  }
  render();
  const chart = section.querySelector(".quake-bar-list");
  scrollRevealBars(chart, chart.querySelectorAll(".quake-bar-fill"), "X");

  return section;
}
