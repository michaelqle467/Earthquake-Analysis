// A stand-alone magnitude cross filter. A small overview histogram of every
// whole-magnitude bucket (0–1, 1–2, … 9–10) sits behind a range slider; the
// large histogram above zooms in on whatever range the slider selects.
import * as d3 from "d3";
import "./magnitude-filter.css";

const MAG_MAX = 10;

export function createMagnitudeFilter({ earthquakes }) {
  const records = earthquakes.filter(d =>
    Number.isFinite(d.year) && d.year >= 1990 && d.year <= 2023 && Number.isFinite(d.mag));
  const bucketOf = mag => Math.max(0, Math.min(MAG_MAX - 1, Math.floor(mag)));
  const buckets = d3.range(0, MAG_MAX).map(lower => ({
    lower,
    rows: records.filter(d => bucketOf(d.mag) === lower)
  }));
  const count = b => b.rows.length;

  const fmt = d3.format(",.0f");
  const pct = d3.format(".1%");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let range = [0, MAG_MAX];

  function el(tag, text, parent, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    parent?.append(node);
    return node;
  }

  const section = el("section", null, null, "quake-story quake-scene quake-magnitude-filter");
  section.setAttribute("aria-labelledby", "quake-magnitude-filter-title");
  el("p", "09 / Magnitude distribution", section, "quake-kicker");
  el("h2", "How are earthquakes spread across magnitudes?", section).id = "quake-magnitude-filter-title";
  el("p", "Each bar counts the earthquakes recorded from 1990 to 2023 within one whole magnitude, such as 5–6 (5.0 up to but not including 6.0). Drag the handles on the slider below the chart, or slide the whole window, to zoom in on part of the distribution.", section, "quake-caption quake-magnitude-filter-intro");

  // Keyboard-friendly mirror of the slider.
  const controls = el("div", null, section, "quake-magnitude-filter-controls");
  function rangeSelect(label, values) {
    const holder = el("label", label + " ", controls);
    const select = el("select", null, holder);
    for (const value of values) el("option", String(value), select).value = value;
    return select;
  }
  const fromSelect = rangeSelect("From magnitude", d3.range(0, MAG_MAX));
  const toSelect = rangeSelect("to", d3.range(1, MAG_MAX + 1));
  const resetButton = el("button", "Show all magnitudes", controls);
  resetButton.type = "button";

  // ==================================================
  // Focus chart: zooms to the selected range
  // ==================================================
  const W = 760, H = 260;
  const m = { top: 24, right: 16, bottom: 42, left: 52 };
  const x = d3.scaleLinear().domain(range).range([m.left, W - m.right]);
  const y = d3.scaleLinear().range([H - m.bottom, m.top]);

  const svg = d3.create("svg")
    .attr("viewBox", [0, 0, W, H])
    .attr("class", "quake-magnitude-filter-chart")
    .attr("role", "img")
    .attr("aria-label", "Histogram of earthquakes per whole magnitude, 1990 to 2023, zoomed to the selected magnitude range");
  section.append(svg.node());

  const clipId = "quake-magnitude-filter-clip";
  svg.append("clipPath").attr("id", clipId).append("rect")
    .attr("x", m.left).attr("y", 0).attr("width", W - m.left - m.right).attr("height", H - m.bottom);

  const yGrid = svg.append("g").attr("class", "quake-magnitude-filter-grid")
    .attr("transform", `translate(${m.left},0)`);
  const xAxis = svg.append("g").attr("class", "quake-magnitude-filter-axis")
    .attr("transform", `translate(0,${H - m.bottom})`);
  svg.append("text").attr("class", "quake-magnitude-filter-label")
    .attr("x", (m.left + W - m.right) / 2).attr("y", H - 6)
    .attr("text-anchor", "middle").text("Magnitude");
  svg.append("text").attr("class", "quake-magnitude-filter-label")
    .attr("transform", `translate(14,${(m.top + H - m.bottom) / 2}) rotate(-90)`)
    .attr("text-anchor", "middle").text("Earthquakes");

  const bars = svg.append("g").attr("clip-path", `url(#${clipId})`)
    .selectAll("g").data(buckets).join("g")
    .attr("class", "quake-magnitude-filter-bar");
  const barRects = bars.append("rect");
  const barLabels = bars.append("text").attr("text-anchor", "middle");
  bars.append("title").text(d => `Magnitude ${d.lower}–${d.lower + 1}: ${fmt(count(d))} earthquakes`);

  // ==================================================
  // Context strip: full distribution behind the range slider
  // ==================================================
  const CH = 74;
  const cm = { top: 6, bottom: 22 };
  const cx = d3.scaleLinear().domain([0, MAG_MAX]).range([m.left, W - m.right]);
  // Square root keeps the tiny buckets visible next to the 5–6 peak.
  const cy = d3.scaleSqrt().domain([0, d3.max(buckets, count) || 1]).range([CH - cm.bottom, cm.top]);

  const context = d3.create("svg")
    .attr("viewBox", [0, 0, W, CH])
    .attr("class", "quake-magnitude-filter-context")
    .attr("role", "group")
    .attr("aria-label", "Magnitude range slider over the full distribution");
  section.append(context.node());

  const contextBars = context.append("g").selectAll("rect").data(buckets).join("rect")
    .attr("class", "quake-magnitude-filter-context-bar")
    .attr("x", d => cx(d.lower) + 1)
    .attr("width", cx(1) - cx(0) - 2)
    .attr("y", d => cy(count(d)))
    .attr("height", d => cy(0) - cy(count(d)));
  context.append("g")
    .attr("class", "quake-magnitude-filter-axis")
    .attr("transform", `translate(0,${CH - cm.bottom})`)
    .call(d3.axisBottom(cx).ticks(MAG_MAX).tickFormat(d3.format("d")).tickSizeOuter(0));

  const brush = d3.brushX()
    .extent([[m.left, 0], [W - m.right, CH - cm.bottom]])
    .handleSize(14);
  const brushGroup = context.append("g").attr("class", "quake-magnitude-filter-brush");
  brushGroup.call(brush);
  // Visible grips on both handles so the slider reads as draggable.
  const grips = brushGroup.selectAll(".quake-magnitude-filter-grip")
    .data([{ type: "w" }, { type: "e" }]).join("g")
    .attr("class", "quake-magnitude-filter-grip")
    .attr("pointer-events", "none");
  grips.append("rect").attr("x", -5).attr("y", (CH - cm.bottom) / 2 - 12)
    .attr("width", 10).attr("height", 24).attr("rx", 3);
  grips.append("path")
    .attr("d", `M-1.5,${(CH - cm.bottom) / 2 - 6}V${(CH - cm.bottom) / 2 + 6}M1.5,${(CH - cm.bottom) / 2 - 6}V${(CH - cm.bottom) / 2 + 6}`);

  // ==================================================
  // Summary of the selected earthquakes
  // ==================================================
  const summary = el("dl", null, section, "quake-magnitude-filter-summary");
  summary.setAttribute("aria-live", "polite");
  function stat(label) {
    const item = el("div", null, summary);
    el("dt", label, item);
    return el("dd", null, item);
  }
  const rangeValue = stat("Selected range");
  const countValue = stat("Earthquakes");
  const reportedValue = stat("With reported deaths");
  const deathsValue = stat("Total reported deaths");
  const deadliestValue = stat("Deadliest in range");

  // ==================================================
  // Behavior
  // ==================================================
  // Snap a pixel selection to bucket edges, always at least one bucket wide.
  function snap([x0, x1]) {
    let lower = Math.round(cx.invert(x0));
    let upper = Math.round(cx.invert(x1));
    if (upper <= lower) {
      lower = Math.floor(cx.invert((x0 + x1) / 2));
      upper = lower + 1;
    }
    lower = Math.max(0, Math.min(MAG_MAX - 1, lower));
    upper = Math.max(lower + 1, Math.min(MAG_MAX, upper));
    return [lower, upper];
  }

  const isAll = r => r[0] === 0 && r[1] === MAG_MAX;
  const inRange = d => d.lower >= range[0] && d.lower < range[1];

  function placeGrips(selection) {
    grips.attr("transform", d => `translate(${selection[d.type === "w" ? 0 : 1]},0)`);
  }

  function moveBrush(r, animate) {
    const target = animate && !reducedMotion
      ? brushGroup.transition().duration(150)
      : brushGroup.interrupt();
    target.call(brush.move, r.map(cx));
  }

  function setRange(r, { brushToo = false, animate = true } = {}) {
    if (r[0] === range[0] && r[1] === range[1] && !brushToo) return;
    range = r;
    if (brushToo) moveBrush(r, animate);
    render(animate);
  }

  function render(animate) {
    const [lower, upper] = range;
    const visible = buckets.filter(inRange);

    // Zoom the focus chart: x to the selected range, y to its tallest bar.
    x.domain(range);
    y.domain([0, d3.max(visible, count) || 1]).nice();
    const t = svg.transition().duration(animate && !reducedMotion ? 350 : 0).ease(d3.easeCubicOut);

    xAxis.transition(t).call(d3.axisBottom(x).ticks(upper - lower).tickFormat(d3.format("d")).tickSizeOuter(0));
    yGrid.transition(t)
      .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format("~s")).tickSize(-(W - m.left - m.right)))
      .call(g => g.select(".domain").remove());

    const barWidth = x(1) - x(0);
    const gap = Math.min(4, barWidth * 0.06);
    bars.classed("is-selected", inRange);
    barRects.transition(t)
      .attr("x", d => x(d.lower) + gap / 2)
      .attr("width", Math.max(0, barWidth - gap))
      .attr("y", d => y(Math.min(count(d), y.domain()[1])))
      .attr("height", d => y(0) - y(Math.min(count(d), y.domain()[1])));
    barLabels
      .text(d => count(d) ? fmt(count(d)) : "")
      .transition(t)
      .attr("x", d => x(d.lower) + barWidth / 2)
      .attr("y", d => Math.max(m.top - 6, y(count(d)) - 6));

    contextBars.classed("is-selected", inRange);

    fromSelect.value = lower;
    toSelect.value = upper;
    for (const option of fromSelect.options) option.disabled = Number(option.value) >= upper;
    for (const option of toSelect.options) option.disabled = Number(option.value) <= lower;
    resetButton.hidden = isAll(range);

    const selected = visible.flatMap(b => b.rows);
    const reported = selected.filter(d => Number.isFinite(d.deaths) && d.deaths >= 0);
    const deadliest = d3.greatest(reported, d => d.deaths);
    rangeValue.textContent = isAll(range) ? "All magnitudes (0–10)" : `Magnitude ${lower}–${upper}`;
    countValue.textContent = `${fmt(selected.length)} (${pct(selected.length / (records.length || 1))} of all)`;
    reportedValue.textContent = fmt(reported.length);
    deathsValue.textContent = fmt(d3.sum(reported, d => d.deaths));
    deadliestValue.textContent = deadliest && deadliest.deaths > 0
      ? `${deadliest.country ?? deadliest.place ?? "Unknown location"}, ${deadliest.year} · M${d3.format(".1f")(deadliest.mag)} · ${fmt(deadliest.deaths)} deaths`
      : "None reported";
  }

  brush.on("brush end", event => {
    if (event.selection) placeGrips(event.selection);
    if (!event.sourceEvent) return;
    // A click without a drag clears a brush; keep the slider and show everything.
    if (!event.selection) {
      setRange([0, MAG_MAX], { brushToo: true });
      return;
    }
    const r = snap(event.selection);
    if (event.type === "end") setRange(r, { brushToo: true });
    else setRange(r);
  });

  fromSelect.onchange = toSelect.onchange = () =>
    setRange([Number(fromSelect.value), Number(toSelect.value)], { brushToo: true });
  resetButton.onclick = () => setRange([0, MAG_MAX], { brushToo: true });

  moveBrush(range, false);
  render(false);
  return section;
}
