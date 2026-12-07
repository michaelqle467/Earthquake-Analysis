import * as d3 from "d3";
import { hdiGroups, hdiColors } from "./hdi-groups.js";

export function createHDIComparison({ earthquakes, onSelectEvent, onClearEvent }) {
  const W = 1000;
  const root = document.createElement("div");
  const fmt = d3.format(",.0f");
  const showNumber = (value, digits = 0) => value == null ? "Unknown" : d3.format(`,.${digits}f`)(value);
  const records = earthquakes.filter(d => Number.isFinite(d.year) && d.year >= 1990 && d.year <= 2023)
    .map(d => ({ ...d, location: d.place || d.location_name || "Location unavailable" }));
  function el(tag, text, parent = root) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    parent.append(node);
    return node;
  }
  const comparison = el("section");
  comparison.className = "quake-hdi-comparison";
  el("p", "08 / Comparing development levels", comparison).className = "quake-kicker";
  el("h2", "How do earthquake deaths vary by HDI?", comparison);
  el("p", "Each earthquake is grouped using its country’s HDI in the year it occurred. Select a data point to locate it on the map above.", comparison);

  const filterRow = el("fieldset", null, comparison);
  filterRow.className = "quake-hdi-magnitude";
  el("legend", "Magnitude range", filterRow);
  const rangeControls = el("div", null, filterRow);
  rangeControls.className = "quake-hdi-range-controls";
  const magnitudes = records.map(d => d.mag).filter(Number.isFinite);
  const minMagnitude = Math.min(6, Math.floor(d3.min(magnitudes) ?? 6));
  const maxMagnitude = Math.max(7, Math.ceil(d3.max(magnitudes) ?? 7));

  function magnitudeInput(label, value) {
    const holder = el("label", null, rangeControls);
    const labelRow = el("span", null, holder);
    labelRow.className = "quake-hdi-range-label";
    el("span", label, labelRow);
    const readout = el("span", value.toFixed(1), labelRow);
    readout.setAttribute("aria-hidden", "true");
    const input = el("input", null, holder);
    input.type = "range";
    input.min = minMagnitude;
    input.max = maxMagnitude;
    input.step = 0.1;
    input.value = value;
    return { input, readout };
  }

  const minimum = magnitudeInput("Minimum magnitude", 6);
  const maximum = magnitudeInput("Maximum magnitude", 7);
  const comparisonTable = el("div", null, comparison);
  comparisonTable.style.overflowX = "auto";
  const zoomControls = el("div", null, comparison);
  zoomControls.className = "quake-playback quake-hdi-plot-zoom";
  zoomControls.setAttribute("role", "group");
  zoomControls.setAttribute("aria-label", "Boxplot zoom");
  const zoomIn = el("button", "Zoom in", zoomControls);
  const zoomOut = el("button", "Zoom out", zoomControls);
  const resetZoom = el("button", "Reset zoom", zoomControls);
  const clearSelected = el("button", "✕ Clear selection", zoomControls);
  clearSelected.hidden = true;
  for (const button of [zoomIn, zoomOut, resetZoom, clearSelected]) button.type = "button";

  const comparisonChart = el("div", null, comparison);
  comparisonChart.id = "hdi-comparison-chart";
  comparisonChart.tabIndex = -1;
  comparisonChart.style.cssText = "position:relative;overflow-x:auto";
  const locationStatus = el("p", null, comparisonChart);
  locationStatus.setAttribute("role", "status");
  locationStatus.hidden = true;
  const chooser = el("div", null, comparisonChart);
  chooser.className = "quake-hdi-chooser";
  chooser.setAttribute("role", "group");
  chooser.setAttribute("aria-label", "Nearby earthquakes");
  chooser.hidden = true;
  const comparisonTooltip = el("div", null, comparisonChart);
  comparisonTooltip.style.cssText = "display:none;position:absolute;pointer-events:none;background:white;border:1px solid #aaa;padding:10px;border-radius:5px;white-space:pre-line;font-size:12px;z-index:20;max-width:280px";

  // Use an ordinal key so repeated source IDs do not merge events.
  const comparisonRecords = records.map((d, key) => ({...d, key}));
  let comparisonSelectedKey = null;

  function styleSelection(marks) {
    marks
      .attr("r", d => d.key === comparisonSelectedKey ? 6 : 4)
      .attr("stroke", d => d.key === comparisonSelectedKey ? "#000" : "white")
      .attr("stroke-width", d => d.key === comparisonSelectedKey ? 2 : 0.5);
  }

  // Un-highlight the chosen dot. The map calls this too when its selection changes.
  function clearHighlight() {
    comparisonSelectedKey = null;
    clearSelected.hidden = true;
    locationStatus.hidden = true;
    chooser.hidden = true;
    d3.select(comparisonChart).selectAll("circle.quake-comparison-event").call(styleSelection);
  }
  clearSelected.onclick = () => { clearHighlight(); onClearEvent?.(); };
  document.addEventListener("quake-map-selection-change", clearHighlight);

  function locateComparisonEvent(d) {
    comparisonSelectedKey = d.key;
    clearSelected.hidden = false;
    const located = onSelectEvent(d);
    locationStatus.textContent = located ? "" : "Map coordinates are unavailable for this earthquake.";
    locationStatus.hidden = located;
    comparisonTooltip.style.display = "none";
    d3.select(comparisonChart).selectAll("circle.quake-comparison-event").call(styleSelection);
  }

  function jitter(key) {
    // Stable deterministic jitter avoids dots moving when filters change.
    let n = Math.imul(key + 1, 2654435761) >>> 0;
    n ^= n >>> 16;
    return ((n >>> 0) / 4294967295 - 0.5) * 0.62;
  }

  function renderComparison() {
    comparisonChart.querySelector("svg")?.remove();
    comparisonTooltip.style.display = "none";
    comparisonTable.replaceChildren();
    comparisonChart.querySelector(".quake-hdi-empty")?.remove();
    locationStatus.hidden = true;
    chooser.hidden = true;
    const lower = minimum.input.valueAsNumber;
    const upper = maximum.input.valueAsNumber;
    const inRange = comparisonRecords.filter(d => Number.isFinite(d.mag) && d.mag >= lower && d.mag <= upper);
    const withHDI = inRange.filter(d => hdiGroups.includes(d.hdi_group) && Number.isFinite(d.hdi) && d.hdi >= 0 && d.hdi <= 1);
    const observed = withHDI.filter(d => Number.isFinite(d.deaths) && d.deaths >= 0);

    const summaries = hdiGroups.map(group => {
      const rows = withHDI.filter(d => d.hdi_group === group);
      const values = rows.filter(d => Number.isFinite(d.deaths) && d.deaths >= 0);
      const sorted = values.map(d => d.deaths).sort(d3.ascending);
      if (!sorted.length) return {group, rows, values, n:0};
      const q1 = d3.quantileSorted(sorted, 0.25);
      const median = d3.quantileSorted(sorted, 0.5);
      const q3 = d3.quantileSorted(sorted, 0.75);
      const iqr = q3 - q1;
      return {group, rows, values, n:sorted.length, q1, median, q3,
        low:sorted.find(v => v >= q1 - 1.5 * iqr),
        high:sorted.slice().reverse().find(v => v <= q3 + 1.5 * iqr)};
    });
    const table = el("table", null, comparisonTable);
    table.className = "quake-hdi-table";
    table.style.cssText = "border-collapse:collapse;width:100%;font-size:13px;margin:12px 0";
    const header = el("tr", null, el("thead", null, table));
    for (const label of ["HDI group", "All earthquakes", "Earthquakes with death counts", "Earthquakes with unknown deaths", "Median deaths per earthquake"])
      el("th", label, header).style.cssText = "padding:7px;border-bottom:1px solid #aaa";
    const body = el("tbody", null, table);
    for (const s of summaries) {
      const row = el("tr", null, body);
      const cells = [s.group, fmt(s.rows.length), fmt(s.n),
        fmt(s.rows.length - s.n),
        s.n ? d3.format(",.1f")(s.median) : "Unavailable"];
      cells.forEach((value, index) => {
        const cell = el("td", value, row);
        cell.style.cssText = "padding:7px;border-bottom:1px solid #ddd";
        if (index === 2 && s.n < 20) el("span", "Small sample", cell).className = "quake-hdi-sample-note";
      });
    }
    zoomControls.hidden = !observed.length;
    if (!observed.length) {
      el("p", "No earthquakes with HDI and reported deaths in this range.", comparisonChart).className = "quake-hdi-empty";
      return;
    }
    const height = 440;
    const margin = {top:36, right:25, bottom:65, left:90};
    const x = d3.scaleBand().domain(hdiGroups).range([margin.left, W-margin.right]).padding(0.25);
    const bottom = height - margin.bottom;
    const baseY = d3.scaleSymlog().constant(10)
      .domain([0, Math.max(1, d3.max(observed, d => d.deaths))]).nice()
      .range([bottom, margin.top]);
    const y = baseY.copy();
    const svg = d3.create("svg").attr("viewBox", [0,0,W,height])
      .attr("role", "group").attr("tabindex", -1)
      .attr("aria-label", "Earthquake deaths by HDI, with boxplots and selectable individual earthquakes.")
      .style("width", "100%").style("display", "block");
    const yAxis = svg.append("g").attr("class", "quake-hdi-y-axis").attr("transform", `translate(${margin.left},0)`);
    const clipId = "quake-hdi-plot-clip";
    svg.append("defs").append("clipPath").attr("id", clipId).append("rect")
      .attr("x", margin.left).attr("y", margin.top)
      .attr("width", W-margin.left-margin.right).attr("height", bottom-margin.top+6);
    const plot = svg.append("g").attr("clip-path", `url(#${clipId})`);
    svg.append("g").attr("transform", `translate(0,${height-margin.bottom})`)
      .call(d3.axisBottom(x).tickFormat(group => `${group} HDI`));
    svg.append("text").attr("transform", "rotate(-90)")
      .attr("x", -(margin.top+height-margin.bottom)/2).attr("y", 20)
      .attr("text-anchor", "middle").attr("font-size", 13)
      .text("Reported deaths per earthquake (symlog)");
    const center = group => x(group)+x.bandwidth()/2;
    svg.append("g").attr("fill", "#53616a")
      .selectAll("text").data(summaries).join("text")
      .attr("x", summary => center(summary.group))
      .attr("y", margin.top - 12)
      .attr("text-anchor", "middle")
      .text(summary => `n = ${fmt(summary.n)}`);
    const dotX = d => center(d.hdi_group)+jitter(d.key)*x.bandwidth();
    const plotNode = svg.node();

    function chooseEarthquake(event, selected, fromPointer = false) {
      const centerX = fromPointer ? d3.pointer(event, plotNode)[0] : dotX(selected);
      const centerY = fromPointer ? d3.pointer(event, plotNode)[1] : y(selected.deaths);
      const hitRadius = 9 * W / plotNode.getBoundingClientRect().width;
      const [lower, upper] = y.domain();
      const nearby = observed.filter(d => d.key === selected.key || (
        d.hdi_group === selected.hdi_group && d.deaths >= lower && d.deaths <= upper &&
        Math.hypot(dotX(d)-centerX, y(d.deaths)-centerY) <= hitRadius
      ));
      chooser.hidden = true;
      if (nearby.length <= 1) {
        locateComparisonEvent(selected);
        return;
      }
      comparisonTooltip.style.display = "none";
      chooser.replaceChildren();
      const header = el("div", null, chooser);
      header.className = "quake-hdi-chooser-heading";
      el("strong", "Choose an earthquake", header);
      const close = el("button", "Close", header);
      close.type = "button";
      function dismiss() {
        chooser.hidden = true;
        plotNode.focus({ preventScroll: true });
      }
      close.onclick = dismiss;
      chooser.onkeydown = keyEvent => {
        if (keyEvent.key === "Escape") dismiss();
      };
      const list = el("ul", null, chooser);
      for (const d of nearby) {
        const item = el("li", null, list);
        const option = el("button", `${d.location} · ${d.year} · M${showNumber(d.mag, 1)} · ${fmt(d.deaths)} deaths`, item);
        option.type = "button";
        option.onclick = () => {
          chooser.hidden = true;
          locateComparisonEvent(d);
        };
      }
      chooser.hidden = false;
      list.querySelector("button").focus({ preventScroll: true });
    }
    const updateBoxes = [];
    for (const s of summaries) {
      if (!s.n) continue;
      const cx = center(s.group), half = x.bandwidth()*0.22;
      const g = plot.append("g").attr("stroke", "#333");
      const whisker = g.append("line").attr("x1", cx).attr("x2", cx);
      const caps = g.selectAll("line.quake-whisker-cap").data([s.low, s.high]).join("line")
        .attr("class", "quake-whisker-cap").attr("x1", cx-half/2).attr("x2", cx+half/2);
      const box = g.append("rect").attr("x", cx-half).attr("width", half*2)
        .attr("fill", hdiColors.get(s.group)).attr("fill-opacity", 0.25);
      const median = g.append("line").attr("x1", cx-half).attr("x2", cx+half).attr("stroke-width", 2.5);
      updateBoxes.push(() => {
        whisker.attr("y1", y(s.low)).attr("y2", y(s.high));
        caps.attr("y1", y).attr("y2", y);
        box.attr("y", y(s.q3)).attr("height", Math.max(1, y(s.q1)-y(s.q3)));
        median.attr("y1", y(s.median)).attr("y2", y(s.median));
      });
    }
    function eventText(d) {
      return `${d.country}\n${d.location}\nYear: ${d.year}\nMagnitude: ${showNumber(d.mag,1)}\nHDI: ${showNumber(d.hdi,3)} (${d.hdi_group})\nReported deaths: ${fmt(d.deaths)}\nClick or press Enter to select this event on the map.`;
    }
    const dots = plot.append("g").selectAll("circle").data(observed).join("circle")
      .attr("cx", dotX)
      .attr("class", "quake-comparison-event")
      .attr("fill",d => hdiColors.get(d.hdi_group)).attr("fill-opacity",0.65)
      .call(styleSelection)
      .attr("tabindex",0).attr("role","button").attr("aria-label",eventText)
      .style("cursor","pointer")
      .on("pointermove", (event,d) => {
        comparisonTooltip.textContent=eventText(d);
        comparisonTooltip.style.display="block";
        const rect=comparisonChart.getBoundingClientRect();
        comparisonTooltip.style.left=`${Math.max(0,Math.min(event.clientX-rect.left+12,rect.width-290))}px`;
        comparisonTooltip.style.top=`${Math.max(0,event.clientY-rect.top-comparisonTooltip.offsetHeight-10)}px`;
      })
      .on("pointerleave", () => comparisonTooltip.style.display="none")
      .on("click", (event,d) => {
        event.stopPropagation();
        chooseEarthquake(event, d, true);
      })
      .on("keydown", (event,d) => {
        if (event.key === "Enter" || event.key === " ") {event.preventDefault();chooseEarthquake(event, d);}
      })
;
    const span = bottom - margin.top;
    const maxZoom = Math.max(1, span / (bottom-baseY(1)));
    let zoom = 1;
    let windowTop = margin.top;

    function updateZoom(nextZoom, anchor = bottom) {
      const baseAnchor = windowTop + (anchor-margin.top) / zoom;
      zoom = Math.min(maxZoom, Math.max(1, nextZoom));
      const windowHeight = span / zoom;
      windowTop = Math.max(margin.top, Math.min(bottom-windowHeight,
        baseAnchor - (anchor-margin.top) / zoom));
      const [lower, upper] = zoom === 1 ? baseY.domain()
        : [Math.max(0, baseY.invert(windowTop+windowHeight)), baseY.invert(windowTop)];
      y.domain([lower, upper]);
      const ticks = [0, 1, 10, 100, 1000, 10000, 100000, 1000000]
        .filter(value => value >= lower && value <= upper);
      const axisTicks = ticks.length >= 2 ? ticks : y.ticks(5).filter(Number.isInteger);
      yAxis.call(d3.axisLeft(y).tickSizeInner(-(W-margin.left-margin.right))
        .tickPadding(8).tickValues(axisTicks).tickFormat(d3.format("~s")));
      updateBoxes.forEach(draw => draw());
      const inView = d => d.deaths >= lower && d.deaths <= upper;
      dots.attr("cy", d => y(d.deaths))
        .attr("visibility", d => inView(d) ? null : "hidden")
        .attr("tabindex", d => inView(d) ? 0 : -1);
      zoomIn.disabled = zoom >= maxZoom;
      zoomOut.disabled = zoom <= 1;
      resetZoom.disabled = zoom <= 1;
      chooser.hidden = true;
      comparisonTooltip.style.display = "none";
    }
    zoomIn.onclick = () => updateZoom(zoom * 1.5);
    zoomOut.onclick = () => updateZoom(zoom / 1.5);
    resetZoom.onclick = () => updateZoom(1);
    updateZoom(1);
    comparisonChart.append(svg.node());
  }
  let renderFrame;
  function syncRange(changed) {
    if (minimum.input.valueAsNumber > maximum.input.valueAsNumber) {
      const other = changed === minimum ? maximum : minimum;
      other.input.value = changed.input.value;
    }
    for (const control of [minimum, maximum]) {
      const text = control.input.valueAsNumber.toFixed(1);
      control.readout.textContent = text;
      control.input.setAttribute("aria-valuetext", text);
    }
  }

  for (const control of [minimum, maximum]) {
    control.input.addEventListener("input", () => {
      syncRange(control);
      if (renderFrame != null) return;
      renderFrame = requestAnimationFrame(() => {
        renderFrame = null;
        renderComparison();
      });
    });
  }
  syncRange(minimum);
  renderComparison();

  return root;
}
