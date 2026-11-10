// The interactive dashboard, ported from the Observable prototype.
// All data cleaning and joining happens in pipeline/build_dataset.py;
// this file only does calculations that depend on what the viewer selects.
import * as d3 from "d3";

export function createDashboard({earthquakes, countryYears, borders}) {
  // ==================================================
  // 1. SETTINGS AND FORMATTING
  // ==================================================
  const W = 1000, H = 560;
  // Empty band above the world for the big year label, so it never covers land.
  const MAP_TOP = 64;
  // The map steps through whole years: day-level detail adds noise,
  // and HDI and the other country indicators are yearly anyway.
  const START_YEAR = 1990;
  const END_YEAR = 2023;
  const msPerYear = 1000; // at 1× speed
  const SPEEDS = [1, 2, 4];
  // One HDI color scale for every view: pale = low, deep blue = high.
  // Sequential because HDI is ordered with no meaningful midpoint.
  // Blues keep the yellow-to-red magnitude dots readable on top.
  // Missing HDI is always gray, never a low-HDI color.
  const HDI_DOMAIN = [0.3, 0.95];
  const HDI_CUTOFFS = [0.55, 0.7, 0.8];
  const MISSING_HDI = "#8b929c";

  // The ramp stops short of YlGnBu's darkest navy so high-HDI land stays distinct from the ocean.
  const hdiColor = d3.scaleSequential(t => d3.interpolateYlGnBu(0.12 + 0.63 * t))
    .domain(HDI_DOMAIN)
    .clamp(true);

  const fmt = d3.format(",.0f");

  function showNumber(value, digits = 0) {
    return value == null
      ? "Unknown"
      : d3.format(`,.${digits}f`)(value);
  }

  // ==================================================
  // 2. COUNTRY-YEAR LOOKUPS
  // ==================================================
  const countryYear = new Map(
    countryYears.map(d => [`${d.iso3}|${d.year}`, d])
  );

  const countryNames = new Map(
    countryYears.map(d => [d.iso3, d.country])
  );

  function getHDI(iso3, year) {
    return countryYear.get(`${iso3}|${year}`)?.hdi ?? null;
  }

  function hdiText(iso3, year) {
    const row = countryYear.get(`${iso3}|${year}`);
    return row?.hdi == null
      ? `HDI ${year}: unavailable`
      : `HDI ${year}: ${row.hdi.toFixed(3)} (${row.hdi_group})`;
  }


  // ==================================================
  // 3. EARTHQUAKE RECORDS
  // ==================================================
  const records = earthquakes.map(d => ({
    ...d,
    // Times are UTC. Quakes without an exact time are placed on January 1.
    timestamp: d.time
      ? Date.parse(d.time.replace(" ", "T") + "Z")
      : Date.UTC(d.year, 0, 1),
    approximateTime: !d.time,
    country: d.country ?? "Unassigned",
    location: d.place || d.location_name || "Location unavailable"
  }));

  // ==================================================
  // 4. COUNTRY-YEAR DEATH TOTALS
  // ==================================================
  const yearly = new Map();

  const grouped = d3.group(
    records.filter(d => d.iso3),
    d => d.iso3,
    d => d.year
  );

  for (const [iso3, years] of grouped) {
    for (const [year, rows] of years) {
      const reported = rows.filter(row => row.deaths != null).length;

      // A year with no death counts stays unknown, not zero.
      const deaths = reported
        ? d3.sum(rows, row => row.deaths)
        : null;

      yearly.set(`${iso3}|${year}`, {
        events: rows.length,
        reported,
        deaths
      });
    }
  }

  // Every mapped quake per country, for the country history chart (section 13).
  const quakesByCountry = d3.group(records.filter(d => d.iso3), d => d.iso3);

  function currentImpact(iso3) {
    return yearly.get(`${iso3}|${currentYear}`) ??
      {events: 0, reported: 0, deaths: null};
  }

  function impactText(impact) {
    if (!impact.events) return "No earthquake records this year";
    if (!impact.reported) return "Reported deaths: unknown";

    return `Reported deaths: ${fmt(impact.deaths)} ` +
      `(${impact.reported}/${impact.events} records with death counts)`;
  }

  // ==================================================
  // 5. PAGE AND CONTROLS
  // ==================================================
  const root = document.createElement("div");

  root.style.cssText =
    "font-family:system-ui,sans-serif;max-width:1000px;color:#222";

  function el(tag, text, parent = root) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    parent.append(node);
    return node;
  }

  el("h2", "Earthquakes, human development, and reported deaths")
    .style.cssText = "font-size:17px;font-weight:500;color:var(--page-text,#555);margin:0 0 24px";

  // Each section is a white card on the dark page, with a navy rule on top
  // that matches the map's ocean, so the two sections read as separate parts.
  const sectionStyle =
    "margin:0 0 24px;padding:4px 22px 18px;background:white;" +
    "border-top:4px solid #172638;box-shadow:0 1px 3px rgba(0,0,0,.08)";

  const taskSection = el("section");
  taskSection.style.cssText = sectionStyle;
  el("h3", "Usability Test: Explore the Visualization", taskSection);
  el(
    "p",
    "Try the following tasks as you explore the visualization. There are no right or wrong answers. Please describe what you are looking for, what you expect to happen, and anything that feels confusing or difficult.",
    taskSection
  );
  const taskList = el("ol", null, taskSection);
  taskList.style.cssText = "padding-left:24px;line-height:1.6";
  [
    ["Task 1: Explore the Map", "Choose a year on the map. What can you learn about the earthquakes shown for that year?"],
    ["Task 2: Inspect an Earthquake", "Select an earthquake and inspect its details. What do its appearance and the information provided tell you?"],
    ["Task 3: Explore a Country", "Select a country and explore its earthquake history and human development over time. What patterns or changes do you notice?"],
    ["Task 4: Compare Fatalities Across HDI Groups", "In the comparison chart, compare reported fatalities for earthquakes between magnitude 6 and 7 across the HDI groups. What differences do you notice? Is anything difficult to interpret?"],
    ["Task 5: Adjust the Magnitude Range", "Change the magnitude range. What changes in the chart? What stays the same? How does this affect your interpretation?"],
    ["Task 6: Connect the Chart and Map", "Select an event in the comparison chart and find the corresponding earthquake on the map. How easy or difficult is it to connect the two views?"],
    ["Task 7: Interpret the Findings", "Based on your exploration, what conclusions can you draw about the relationship between earthquake fatalities and HDI? What questions remain unanswered by the visualization?"]
  ].forEach(([title, description]) => {
    const item = el("li", null, taskList);
    const heading = el("strong", title, item);
    heading.append(document.createTextNode(". "));
    item.append(document.createTextNode(description));
  });

  el("h4", "Debriefing Questions", taskSection);
  const debriefList = el("ol", null, taskSection);
  debriefList.style.cssText = "padding-left:24px;line-height:1.6";
  [
    "Was the purpose of the visualization clear when you first opened it?",
    "Which interaction or feature was easiest to understand? Which was most difficult?",
    "Were any labels, legends, colors, or visual encodings confusing?",
    "Did you ever expect something to happen when interacting with the visualization but get a different result?",
    "Was there any information you wanted to explore but couldn't find?",
    "What was the most interesting thing you discovered?",
    "If you could change one thing about the visualization, what would it be?"
  ].forEach(question => el("li", question, debriefList));

  // The HDI comparison is the overview, so its section comes first.
  // Its contents are built in section 14.
  const comparison = el("section");
  comparison.style.cssText = sectionStyle;

  const mapSection = el("section");
  mapSection.style.cssText = sectionStyle;

  el("h3", "Where earthquakes struck", mapSection);

  el(
    "p",
    "Scroll to zoom · Drag to pan · Hover for details · Click an earthquake or country for its earthquake history",
    mapSection
  ).style.cssText = "font-size:13px;color:#555";

  const controls = el("div", null, mapSection);

  controls.style.cssText =
    "display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0";

  function button(text) {
    const b = el("button", text, controls);

    b.style.cssText =
      "padding:7px 12px;cursor:pointer;background:white;border:1px solid #bbb;border-radius:5px";

    return b;
  }

  const playButton = button("▶ Play");
  const restartButton = button("Restart");
  const allButton = button("Show all");
  const resetButton = button("Reset zoom");

  const speedGroup = el("span", null, controls);
  speedGroup.style.cssText = "display:inline-flex;align-items:center;gap:4px;margin-left:8px;font-size:13px;color:#555";
  el("span", "Speed", speedGroup);

  const speedButtons = SPEEDS.map(value => {
    const b = el("button", `${value}×`, speedGroup);
    b.dataset.speed = value;
    b.onclick = () => setSpeed(value);
    return b;
  });

  // Timeline: a year axis you can hover to preview a year, then click or drag
  // to pick it. Replaces the plain range input, which had no year marks.
  const TIMELINE_H = 62;
  const TRACK_Y = 30;
  const timelineX = d3.scaleLinear()
    .domain([START_YEAR, END_YEAR])
    .range([18, W - 18]);

  const timeline = d3.create("svg")
    .attr("viewBox", [0, 0, W, TIMELINE_H])
    .attr("role", "slider")
    .attr("tabindex", 0)
    .attr("aria-label", "Map year")
    .attr("aria-valuemin", START_YEAR)
    .attr("aria-valuemax", END_YEAR)
    .style("width", "100%")
    .style("display", "block")
    .style("cursor", "pointer")
    .style("touch-action", "none")
    .style("outline", "none") // no browser focus ring; keyboard focus thickens the thumb instead
    .style("margin-bottom", "6px");

  timeline.append("line")
    .attr("x1", timelineX(START_YEAR)).attr("x2", timelineX(END_YEAR))
    .attr("y1", TRACK_Y).attr("y2", TRACK_Y)
    .attr("stroke", "#ddd6d0").attr("stroke-width", 6).attr("stroke-linecap", "round");

  const timelineProgress = timeline.append("line")
    .attr("x1", timelineX(START_YEAR))
    .attr("y1", TRACK_Y).attr("y2", TRACK_Y)
    .attr("stroke", "#172638").attr("stroke-width", 6).attr("stroke-linecap", "round");

  // A tick for every year, with labels every five years and at the end.
  const labeledYear = year => year % 5 === 0 || year === END_YEAR;

  timeline.append("g")
    .selectAll("line")
    .data(d3.range(START_YEAR, END_YEAR + 1))
    .join("line")
    .attr("x1", timelineX).attr("x2", timelineX)
    .attr("y1", TRACK_Y + 6)
    .attr("y2", year => TRACK_Y + (labeledYear(year) ? 12 : 9))
    .attr("stroke", "#a8a29e");

  timeline.append("g")
    .selectAll("text")
    .data(d3.range(START_YEAR, END_YEAR + 1).filter(labeledYear))
    .join("text")
    .attr("x", timelineX)
    .attr("y", TRACK_Y + 28)
    .attr("text-anchor", "middle")
    .attr("font-size", 14)
    .attr("fill", "#57534e")
    .text(year => year);

  // Hover preview: a bubble over the year under the cursor.
  const timelineHover = timeline.append("g")
    .attr("pointer-events", "none")
    .style("display", "none");

  const timelineHoverText = timelineHover.append("text")
    .attr("y", 15)
    .attr("text-anchor", "middle")
    .attr("font-size", 14)
    .attr("font-weight", 700)
    .attr("fill", "#333");

  const timelineThumb = timeline.append("circle")
    .attr("cy", TRACK_Y).attr("r", 9)
    .attr("fill", "white").attr("stroke", "#172638").attr("stroke-width", 3)
    .attr("pointer-events", "none");

  mapSection.append(timeline.node());

  const legendHolder = el("div", null, mapSection);

  const mapWrapper = el("div", null, mapSection);
  mapWrapper.style.position = "relative";

  const canvas = el("canvas", null, mapWrapper);

  canvas.style.cssText =
    "display:block;width:100%;height:auto;cursor:grab;touch-action:none";

  // Big year in the map's empty top-left corner, where the eye is during playback.
  const dateLabel = el("div", null, mapWrapper);

  dateLabel.style.cssText = `
    position:absolute;top:6px;left:16px;pointer-events:none;
    font-size:clamp(22px,5vw,44px);font-weight:700;line-height:1;
    color:rgba(255,255,255,.88);font-variant-numeric:tabular-nums;
  `;

  const tooltip = el("div", null, mapWrapper);

  tooltip.style.cssText = `
    display:none;position:absolute;pointer-events:none;
    background:rgba(255,255,255,.98);border:1px solid #ccc;
    border-radius:6px;padding:10px;font-size:12px;line-height:1.5;
    white-space:pre-line;max-width:290px;box-shadow:0 2px 10px #0003;
    z-index:10;
  `;

  const selectionInfo = el("div", null, mapSection);

  selectionInfo.style.cssText =
    "margin-top:12px;padding:12px;background:#f5f3f0;border:1px solid #e7e2db;font-size:14px";

  const selectedTitle = el(
    "div",
    "Select a country for its HDI and reported deaths this year.",
    selectionInfo
  );

  const selectedHDI = el("div", "", selectionInfo);
  const selectedImpact = el("div", "", selectionInfo);

  const detailHeading = el(
    "h3",
    "Country earthquake history: click a country on the map",
    mapSection
  );

  const detail = el("div", null, mapSection);

  // ==================================================
  // 6. MAP PROJECTION AND COLORS
  // ==================================================
  const ratio = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = W * ratio;
  canvas.height = H * ratio;

  const ctx = canvas.getContext("2d");

  const projection = d3.geoNaturalEarth1().fitExtent(
    [[12, MAP_TOP], [W - 12, H - 12]],
    {type: "Sphere"}
  );

  const points = records.map(d => {
    const [x, y] = projection([d.longitude, d.latitude]);
    return {...d, x, y};
  }).sort((a, b) => a.year - b.year || a.timestamp - b.timestamp);

  const pointYears = points.map(d => d.year);

  // Dot color = magnitude. The data starts at M5.5 (see the pipeline),
  // and very few deadly quakes are above M8.
  const magMin = 5.5;
  const magMax = 8;

  const magnitudeColor = d3.scaleSequential(d3.interpolateYlOrRd)
    .domain([magMin, magMax])
    .clamp(true);

  // Dot size = reported deaths, on a log scale: deaths span 1 to 316,000,
  // so a linear or square-root scale would hide almost every deadly quake.
  // 1 death ≈ 2.5px, 100 ≈ 8.5px, 10k ≈ 14.5px, 300k ≈ 19px.
  const deathRadius = deaths => 2.5 + 3 * Math.log10(deaths);
  const NO_DEATHS_RADIUS = 1.6;
  const NO_DEATHS_COLOR = "#cbd5e1"; // on the dark map
  const NO_COUNT_COLOR = "#94a3b8";  // same idea on white charts and legends

  // Every reported count is at least 1, so "no count" always means unknown, never zero.
  const dotRadius = d => d.deaths > 0 ? deathRadius(d.deaths) : NO_DEATHS_RADIUS;

  for (const p of points) {
    p.deadly = p.deaths > 0;
    p.r = dotRadius(p);
    p.color = p.mag == null ? "#aeb6c2" : magnitudeColor(p.mag);
  }

  // Deadly quakes are drawn on top, biggest first so smaller ones stay visible.
  const deadlyPoints = points
    .filter(p => p.deadly)
    .sort((a, b) => b.deaths - a.deaths);

  const maxRadius = d3.max(deadlyPoints, p => p.r) ?? NO_DEATHS_RADIUS;

  const tree = d3.quadtree()
    .x(d => d.x)
    .y(d => d.y)
    .addAll(points);

  const projectedPath = d3.geoPath(projection);

  const mapCountries = borders.features.map(feature => {
    const [labelX, labelY] = projection(d3.geoCentroid(feature));
    const iso3 = feature.properties.iso3;

    return {
      feature,
      iso3,
      name: countryNames.get(iso3),
      path: new Path2D(projectedPath(feature) || ""),
      labelX,
      labelY,
      area: d3.geoArea(feature)
    };
  });

  // ==================================================
  // 7. LEGENDS
  // ==================================================
  // Font sizes are in viewBox units; the SVG renders at roughly 0.95×,
  // so these land close to the page's 13–16px text.
  const LEGEND_W = 340;

  const legend = d3.create("svg")
    .attr("viewBox", [0, 0, W, 150])
    .style("width", "100%")
    .style("display", "block");

  function gradientLegend(x, title, color, scale, ticks, format) {
    const g = legend.append("g")
      .attr("transform", `translate(${x},0)`);

    g.append("text")
      .attr("y", 18)
      .attr("font-size", 16)
      .attr("font-weight", 600)
      .text(title);

    for (let i = 0; i < LEGEND_W; i++) {
      g.append("rect")
        .attr("x", i)
        .attr("y", 28)
        .attr("width", 1.2)
        .attr("height", 14)
        .attr("fill", color(scale.invert(i)));
    }

    const axis = d3.axisBottom(scale)
      .tickFormat(format)
      .tickSizeOuter(0)
      .tickPadding(6);

    if (ticks) axis.tickValues(ticks);
    else axis.ticks(5);

    g.append("g")
      .attr("transform", "translate(0,42)")
      .call(axis)
      .attr("font-size", 14)
      .call(g => g.select(".domain").remove());

    return g;
  }

  gradientLegend(
    12,
    "Magnitude",
    magnitudeColor,
    d3.scaleLinear().domain([magMin, magMax]).range([0, LEGEND_W]),
    [5.5, 6, 6.5, 7, 7.5, 8],
    d3.format(".1f")
  );

  const hdiLegendScale = d3.scaleLinear()
    .domain(HDI_DOMAIN)
    .range([0, LEGEND_W]);

  const hdiLegend = gradientLegend(
    460,
    "Country HDI that year",
    hdiColor,
    hdiLegendScale,
    [HDI_DOMAIN[0], ...HDI_CUTOFFS, HDI_DOMAIN[1]],
    d3.format(".2f")
  );

  // Name the UNDP groups between the cutoffs, matching the comparison above.
  const groupEdges = [HDI_DOMAIN[0], ...HDI_CUTOFFS, HDI_DOMAIN[1]];

  ["Low", "Medium", "High", "Very high"].forEach((name, i) => {
    hdiLegend.append("text")
      .attr("x", hdiLegendScale((groupEdges[i] + groupEdges[i + 1]) / 2))
      .attr("y", 86)
      .attr("text-anchor", "middle")
      .attr("font-size", 13)
      .attr("fill", "#555")
      .text(name);
  });

  // Gray swatch for countries without HDI data, beside the HDI bar.
  hdiLegend.append("rect")
    .attr("x", LEGEND_W + 26).attr("y", 28).attr("width", 22).attr("height", 14)
    .attr("fill", MISSING_HDI);
  hdiLegend.append("text")
    .attr("x", LEGEND_W + 54).attr("y", 40).attr("font-size", 14).attr("fill", "#555")
    .text("No data");

  // Dot size: reference circles drawn exactly as on the map.
  const sizeLegend = legend.append("g").attr("transform", "translate(12,0)");

  sizeLegend.append("text")
    .attr("y", 128).attr("font-size", 16).attr("font-weight", 600)
    .text("Reported deaths");

  let sizeX = 150;
  for (const [deaths, label] of [[1, "1"], [100, "100"], [10000, "10k"], [300000, "300k"]]) {
    const r = deathRadius(deaths);
    sizeX += r;
    sizeLegend.append("circle")
      .attr("cx", sizeX).attr("cy", 123).attr("r", r)
      .attr("fill", magnitudeColor(6.5)).attr("fill-opacity", 0.8)
      .attr("stroke", "#57534e").attr("stroke-width", 0.7);
    sizeLegend.append("text")
      .attr("x", sizeX + r + 5).attr("y", 128).attr("font-size", 14).attr("fill", "#555")
      .text(label);
    sizeX += r + 52;
  }

  sizeLegend.append("circle")
    .attr("cx", sizeX + 20).attr("cy", 123).attr("r", NO_DEATHS_RADIUS + 0.6)
    .attr("fill", NO_COUNT_COLOR);
  sizeLegend.append("text")
    .attr("x", sizeX + 28).attr("y", 128).attr("font-size", 14).attr("fill", "#555")
    .text("No death count recorded");

  legendHolder.append(legend.node());

  // ==================================================
  // 8. ANIMATION STATE AND STATUS
  // ==================================================
  let transform = d3.zoomIdentity;
  let currentYear = END_YEAR;
  // Continuous playhead for the slider; the map shows the nearest whole year.
  let position = END_YEAR;
  let speed = 2;
  let playing = false;
  let timer = null;
  let frame = null;
  let selectedISO3 = null;
  let selectedEvent = null;
  let pulses = [];

  // Dots accumulate: every quake up to and including the current year.
  const visibleCount = () => d3.bisectRight(pointYears, currentYear);

  function updateUI() {
    const year = currentYear;

    renderTimeline();
    dateLabel.textContent = year;

    if (!selectedISO3) return;

    selectedTitle.textContent =
      `${countryNames.get(selectedISO3) || selectedISO3} · ${year}`;

    selectedHDI.textContent = hdiText(selectedISO3, year);

    selectedImpact.textContent = impactText(
      currentImpact(selectedISO3)
    );
  }

  // ==================================================
  // 9. DRAW MAP
  // ==================================================
  function drawMap() {
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = "#172638";
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.k, transform.k);

    for (const c of mapCountries) {
      const hdi = getHDI(c.iso3, currentYear);

      ctx.fillStyle = hdi == null ? MISSING_HDI : hdiColor(hdi);

      ctx.fill(c.path);

      ctx.strokeStyle =
        c.iso3 === selectedISO3 ? "#fff" : "#718096";

      ctx.lineWidth =
        (c.iso3 === selectedISO3 ? 1.8 : 0.5) / transform.k;

      ctx.stroke(c.path);
    }

    ctx.restore();

    const count = visibleCount();
    const offscreen = (x, y, r) =>
      x < -r || x > W + r || y < -r || y > H + r;

    // Quakes with no death count: small and faint, as context.
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = NO_DEATHS_COLOR;

    for (let i = 0; i < count; i++) {
      const p = points[i];
      if (p.deadly) continue;

      const [x, y] = transform.apply([p.x, p.y]);
      if (offscreen(x, y, p.r)) continue;

      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Deadly quakes: size = deaths, color = magnitude.
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = "rgba(255,255,255,0.7)";

    for (const p of deadlyPoints) {
      if (p.year > currentYear) continue;

      const [x, y] = transform.apply([p.x, p.y]);
      if (offscreen(x, y, p.r)) continue;

      ctx.beginPath();
      ctx.arc(x, y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.stroke();
    }

    ctx.globalAlpha = 1;

    const now = performance.now();

    pulses = pulses.filter(p => now - p.born < 800);

    for (const pulse of pulses) {
      const age = (now - pulse.born) / 800;
      const [x, y] = transform.apply([
        pulse.point.x,
        pulse.point.y
      ]);

      ctx.beginPath();
      ctx.arc(x, y, pulse.point.r + 12 * age, 0, Math.PI * 2);
      ctx.strokeStyle = pulse.point.color;
      ctx.globalAlpha = 1 - age;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    ctx.globalAlpha = 1;

    if (selectedEvent && selectedEvent.year <= currentYear) {
      const [x, y] = transform.apply([
        selectedEvent.x,
        selectedEvent.y
      ]);

      ctx.beginPath();
      ctx.arc(x, y, dotRadius(selectedEvent) + 3, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    drawLabels();
  }

  // ==================================================
  // 10. COUNTRY NAME LABELS
  // ==================================================
  function drawLabels() {
    const fontSize = Math.min(
      12,
      9 + Math.max(0, Math.log2(transform.k)) * 0.6
    );

    const candidates = mapCountries
      .filter(c =>
        c.iso3 === selectedISO3 ||
        (
          transform.k >= 1.8 &&
          (transform.k >= 4 || c.area > 0.005)
        )
      )
      .sort((a, b) =>
        Number(b.iso3 === selectedISO3) -
        Number(a.iso3 === selectedISO3) ||
        b.area - a.area
      );

    const occupied = [];

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#172638";

    for (const c of candidates) {
      if (!c.name) continue;

      const [x, y] = transform.apply([
        c.labelX,
        c.labelY
      ]);

      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        x < 0 || x > W ||
        y < 0 || y > H
      ) continue;

      ctx.font = `600 ${fontSize}px system-ui`;
      const halfWidth = ctx.measureText(c.name).width / 2 + 7;

      const box = {
        left: x - halfWidth,
        right: x + halfWidth,
        top: y - 9,
        bottom: y + 9
      };

      const overlaps = occupied.some(b =>
        box.left < b.right &&
        box.right > b.left &&
        box.top < b.bottom &&
        box.bottom > b.top
      );

      if (overlaps) continue;

      occupied.push(box);

      ctx.fillStyle = "#fff";
      ctx.strokeText(c.name, x, y);
      ctx.fillText(c.name, x, y);
    }
  }

  function scheduleDraw() {
    if (frame != null) return;

    frame = requestAnimationFrame(() => {
      frame = null;
      drawMap();
    });
  }

  // ==================================================
  // 11. PLAYBACK CONTROLS
  // ==================================================
  function pause() {
    playing = false;
    timer?.stop();
    timer = null;
    pulses = [];
    // Snap the thumb to the year being shown.
    position = currentYear;
    renderTimeline();
    playButton.textContent = "▶ Play";
    scheduleDraw();
  }

  function setYear(value) {
    currentYear = Math.max(START_YEAR, Math.min(END_YEAR, value));
    position = currentYear;
    tooltip.style.display = "none";
    updateUI();
    scheduleDraw();
  }

  function setSpeed(value) {
    // Takes effect immediately, even mid-playback.
    speed = value;

    for (const b of speedButtons) {
      const active = Number(b.dataset.speed) === speed;
      b.setAttribute("aria-pressed", active);
      b.style.cssText = `padding:5px 9px;cursor:pointer;border:1px solid #bbb;border-radius:5px;${
        active ? "background:#1e293b;color:white;border-color:#1e293b" : "background:white;color:#222"
      }`;
    }
  }

  setSpeed(speed);

  function play() {
    if (!points.length) return;
    if (currentYear >= END_YEAR) currentYear = START_YEAR;
    // Each year owns the span year ± 0.5, so starting half a year early
    // gives the first year the same screen time as every other year.
    position = currentYear - 0.5;

    playing = true;
    playButton.textContent = "❚❚ Pause";
    tooltip.style.display = "none";

    let lastFrame = null;

    updateUI();

    timer = d3.timer(elapsed => {
      if (lastFrame != null && elapsed - lastFrame < 33) return;
      const dt = lastFrame == null ? 0 : elapsed - lastFrame;
      lastFrame = elapsed;

      position += dt * speed / msPerYear;

      // Loop seamlessly: once the last year's span ends, wrap to the first
      // year, so 2023 → 1990 is just another step at the same pace.
      if (position >= END_YEAR + 0.5) {
        position -= END_YEAR - START_YEAR + 1;
        pulses = [];
      }

      renderTimeline();

      // The year flips when the thumb passes the midpoint between two years,
      // so the label always matches the year nearest the thumb.
      const year = Math.round(position);

      if (year !== currentYear) {
        const previousCount = visibleCount();
        currentYear = year;

        // Each new year's quakes pulse in together.
        const count = visibleCount();
        const now = performance.now();

        // Only deadly quakes pulse in, so the animation draws the eye to deaths.
        for (let i = previousCount; i < count; i++) {
          if (points[i].deadly) pulses.push({point: points[i], born: now});
        }

        updateUI();
      }

      drawMap();
    });
  }

  playButton.onclick = () => playing ? pause() : play();

  restartButton.onclick = () => {
    pause();
    setYear(START_YEAR);
    play();
  };

  allButton.onclick = () => {
    pause();
    setYear(END_YEAR);
  };

  // ---------- Timeline drawing and interaction ----------
  function renderTimeline() {
    // During playback the playhead sits between years; keep it on the track.
    const x = timelineX(Math.max(START_YEAR, Math.min(END_YEAR, position)));

    timelineProgress.attr("x2", x);
    timelineThumb.attr("cx", x);

    timeline
      .attr("aria-valuenow", currentYear)
      .attr("aria-valuetext", String(currentYear));
  }

  function timelineYearAt(event) {
    const rect = timeline.node().getBoundingClientRect();
    const x = (event.clientX - rect.left) * W / rect.width;
    const year = Math.round(timelineX.invert(x));
    return Math.max(START_YEAR, Math.min(END_YEAR, year));
  }

  function showTimelineHover(year) {
    // Keep the bubble inside the timeline at either end.
    const x = Math.max(22, Math.min(W - 22, timelineX(year)));
    timelineHover.style("display", null).attr("transform", `translate(${x},0)`);
    timelineHoverText.text(year);
  }

  let draggingTimeline = false;

  timeline
    .on("pointerdown", event => {
      pause();
      draggingTimeline = true;
      timeline.node().setPointerCapture(event.pointerId);
      setYear(timelineYearAt(event));
    })
    .on("pointermove", event => {
      const year = timelineYearAt(event);
      showTimelineHover(year);
      if (draggingTimeline && year !== currentYear) setYear(year);
    })
    .on("pointerup pointercancel", () => {
      draggingTimeline = false;
    })
    .on("pointerleave", () => {
      if (!draggingTimeline) timelineHover.style("display", "none");
    })
    // Keyboard users still need to see where focus is: thicken the thumb
    // ring only for keyboard focus, not after a mouse click.
    .on("focus", () => {
      const keyboard = timeline.node().matches(":focus-visible");
      timelineThumb.attr("stroke-width", keyboard ? 5 : 3);
    })
    .on("blur", () => timelineThumb.attr("stroke-width", 3))
    .on("keydown", event => {
      const steps = {
        ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1,
        PageDown: -5, PageUp: 5
      };
      let year = null;

      if (event.key in steps) year = currentYear + steps[event.key];
      else if (event.key === "Home") year = START_YEAR;
      else if (event.key === "End") year = END_YEAR;
      else return;

      event.preventDefault();
      pause();
      setYear(year);
    });

  // ==================================================
  // 12. ZOOM AND HIT TESTING
  // ==================================================
  const canvasSelection = d3.select(canvas);

  const zoom = d3.zoom()
    .scaleExtent([1, 12])
    .extent([[0, 0], [W, H]])
    .translateExtent([[0, 0], [W, H]])
    .on("zoom", event => {
      transform = event.transform;
      tooltip.style.display = "none";
      scheduleDraw();
    });

  canvasSelection.call(zoom);

  resetButton.onclick = () => {
    canvasSelection.transition()
      .duration(350)
      .call(zoom.transform, d3.zoomIdentity);
  };

  function pointer(event) {
    const rect = canvas.getBoundingClientRect();

    return [
      (event.clientX - rect.left) * W / rect.width,
      (event.clientY - rect.top) * H / rect.height
    ];
  }

  function nearestVisible(event) {
    const [sx, sy] = pointer(event);
    const [x, y] = transform.invert([sx, sy]);

    // Dots keep a fixed screen size while zooming, so hit areas scale by 1/k.
    // A big circle is hit anywhere inside it; the closest center wins.
    let best = null;
    let bestDistance = Infinity;
    const search = (Math.max(maxRadius, 4) + 4) / transform.k;

    tree.visit((node, x0, y0, x1, y1) => {
      if (
        x0 > x + search || x1 < x - search ||
        y0 > y + search || y1 < y - search
      ) return true;

      if (!node.length) {
        let leaf = node;

        do {
          const p = leaf.data;

          if (p.year <= currentYear) {
            const distance = Math.hypot(
              p.x - x,
              p.y - y
            );
            const hit = (Math.max(p.r, 4) + 3) / transform.k;

            if (distance <= hit && distance < bestDistance) {
              bestDistance = distance;
              best = p;
            }
          }

          leaf = leaf.next;
        } while (leaf);
      }

      return false;
    });

    return best;
  }

  function countryAt(event) {
    const [sx, sy] = pointer(event);
    const [x, y] = transform.invert([sx, sy]);
    const coordinates = projection.invert([x, y]);

    if (
      !coordinates ||
      !coordinates.every(Number.isFinite)
    ) return null;

    const check = projection(coordinates);

    if (
      !check ||
      Math.hypot(check[0] - x, check[1] - y) > 1
    ) return null;

    return mapCountries.find(c =>
      d3.geoContains(c.feature, coordinates)
    ) ?? null;
  }

  function showTooltip(event, lines) {
    tooltip.textContent = lines.join("\n");
    tooltip.style.display = "block";

    const rect = canvas.getBoundingClientRect();

    tooltip.style.left = `${Math.max(
      0,
      Math.min(
        event.clientX - rect.left + 12,
        rect.width - 305
      )
    )}px`;

    tooltip.style.top = `${Math.max(
      0,
      Math.min(
        event.clientY - rect.top + 12,
        rect.height - tooltip.offsetHeight
      )
    )}px`;
  }

  canvasSelection
    .on("mousemove.tooltip", event => {
      if (event.buttons || playing) return;

      const p = nearestVisible(event);
      const year = currentYear;

      if (p) {
        canvas.style.cursor = p.iso3 ? "pointer" : "grab";

        showTooltip(event, [
          p.country,
          p.location,

          p.approximateTime
            ? `Year: ${p.year} — exact date unavailable`
            : `UTC: ${d3.utcFormat("%Y-%m-%d %H:%M:%S")(
                new Date(p.timestamp)
              )}`,

          `Magnitude: ${showNumber(p.mag, 1)}`,
          `Deaths: ${showNumber(p.deaths)}`,
          `Injuries: ${showNumber(p.injuries)}`,
          `Damage (million US$): ${showNumber(p.damage_musd, 1)}`,
          p.hdi == null
            ? "Event-year HDI: unavailable"
            : `Event-year HDI: ${p.hdi.toFixed(3)} (${p.hdi_group})`,

          p.iso3
            ? "Click for the country's earthquake history"
            : "Country assignment unavailable"
        ]);

        return;
      }

      const c = countryAt(event);

      if (c) {
        canvas.style.cursor = "pointer";

        showTooltip(event, [
          c.name,
          hdiText(c.iso3, year),
          impactText(currentImpact(c.iso3))
        ]);
      } else {
        canvas.style.cursor = "grab";
        tooltip.style.display = "none";
      }
    })

    .on("mouseleave.tooltip", () => {
      tooltip.style.display = "none";
    })

    .on("click.country", event => {
      const p = nearestVisible(event);
      const c = p ? null : countryAt(event);
      const iso3 = p?.iso3 ?? c?.iso3;

      if (!iso3) return;

      pause();

      selectedISO3 = iso3;
      selectedEvent = p;

      updateUI();
      scheduleDraw();

      drawDetail(iso3, countryNames.get(iso3) || iso3);
    });

  // ==================================================
  // 13. COUNTRY EARTHQUAKE HISTORY
  // ==================================================
  // Iterates on the team's GDP-vs-deaths connected scatterplot: still one
  // country with deaths on a log-like axis, but the x-axis is now the year
  // and the background shows the country's HDI each year. Comparing a
  // country with itself holds its geology roughly constant.
  // One dot per quake (as in the HDI-vs-deaths scatter) keeps each event's
  // magnitude visible instead of hiding it in a yearly total.
  // Stable pseudo-random offset in [-0.5, 0.5] from a quake's ID.
  // (Hashing raw timestamps lined the dots up in diagonal stripes.)
  function spread(d, seed) {
    let h = 2166136261 ^ seed;
    for (const ch of String(d.id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
    return (h >>> 0) / 4294967295 - 0.5;
  }

  function drawDetail(iso3, name) {
    detail.replaceChildren();

    detailHeading.textContent = `${name}: earthquakes and human development`;

    const quakes = quakesByCountry.get(iso3) ?? [];
    const withDeaths = quakes.filter(d => d.deaths != null);

    if (!quakes.length) {
      const message = document.createElement("p");
      message.textContent = `No earthquakes recorded for ${name}.`;
      detail.append(message);
      return;
    }

    const h = 420;
    // Top margin leaves room for the two legend rows above the HDI band.
    const margin = {top: 84, right: 20, bottom: 40, left: 72};
    const plotBottom = h - margin.bottom;
    // Strip along the bottom of the plot for quakes with no death count.
    const NO_COUNT_LANE = 18;

    const x = d3.scaleLinear()
      .domain([START_YEAR - 0.5, END_YEAR + 0.5])
      .range([margin.left, W - margin.right]);

    const y = d3.scaleSymlog()
      .constant(10)
      .domain([0, Math.max(10, d3.max(withDeaths, d => d.deaths) ?? 0)])
      .nice()
      // Extra headroom so the largest dot doesn't overlap the HDI band.
      .range([plotBottom - NO_COUNT_LANE, margin.top + 14 + 14]);

    const r = d3.scaleSqrt()
      .domain([5, 9])
      .range([3, 13])
      .clamp(true);

    const svg = d3.create("svg")
      .attr("viewBox", [0, 0, W, h])
      .attr("role", "img")
      .attr("aria-label", `Earthquakes with reported deaths in ${name} by year, over the country's HDI`)
      .style("display", "block")
      .style("width", "100%")
      .style("height", "auto");

    // HDI by year: a solid ribbon on top, and a faint wash behind the plot.
    const years = d3.range(START_YEAR, END_YEAR + 1).map(year => {
      const row = countryYear.get(`${iso3}|${year}`);
      return {year, hdi: row?.hdi ?? null, group: row?.hdi_group ?? null};
    });
    const yearColor = d => d.hdi == null ? MISSING_HDI : hdiColor(d.hdi);
    const yearWidth = x(START_YEAR + 0.5) - x(START_YEAR - 0.5);

    svg.append("g")
      .attr("shape-rendering", "crispEdges") // no hairline seams between years
      .selectAll("rect")
      .data(years)
      .join("rect")
      .attr("x", d => x(d.year - 0.5))
      .attr("width", yearWidth)
      .attr("y", margin.top + 14)
      .attr("height", plotBottom - margin.top - 14)
      .attr("fill", yearColor)
      .attr("opacity", 0.22);

    svg.append("g")
      .attr("shape-rendering", "crispEdges") // no hairline seams between years
      .selectAll("rect")
      .data(years)
      .join("rect")
      .attr("x", d => x(d.year - 0.5))
      .attr("width", yearWidth)
      .attr("y", margin.top)
      .attr("height", 12)
      .attr("fill", yearColor)
      .append("title")
      .text(d => d.hdi == null
        ? `${d.year}: HDI unavailable`
        : `${d.year}: HDI ${d.hdi.toFixed(3)} (${d.group})`);

    svg.append("text")
      .attr("x", margin.left - 8)
      .attr("y", margin.top + 10)
      .attr("text-anchor", "end")
      .attr("font-size", 13)
      .attr("fill", "#555")
      .text("HDI");

    // Legend: what the dots and the background mean.
    const key = svg.append("g").attr("transform", `translate(${margin.left},22)`);

    key.append("text")
      .attr("y", 5).attr("font-size", 14).attr("font-weight", 600)
      .text("Deadly quake, by magnitude");

    [6, 7, 8].forEach((mag, i) => {
      const cx = 228 + i * 56;
      key.append("circle")
        .attr("cx", cx).attr("r", r(mag))
        .attr("fill", magnitudeColor(mag)).attr("fill-opacity", 0.85)
        .attr("stroke", "#44403c").attr("stroke-width", 0.8);
      key.append("text")
        .attr("x", cx + r(mag) + 4).attr("y", 5).attr("font-size", 13).attr("fill", "#555")
        .text(`M${mag}`);
    });

    // Second legend row: quakes with no death count, drawn as on the map.
    key.append("circle")
      .attr("cx", 4).attr("cy", 30).attr("r", 2.5)
      .attr("fill", NO_COUNT_COLOR);
    key.append("text")
      .attr("x", 14).attr("y", 35).attr("font-size", 14).attr("fill", "#555")
      .text("No death count recorded");

    const hdiKeyX = 450;
    key.append("text")
      .attr("x", hdiKeyX).attr("y", 5).attr("font-size", 14).attr("font-weight", 600)
      .text("Background: HDI");

    const hdiKey = d3.scaleLinear().domain(HDI_DOMAIN).range([hdiKeyX + 168, hdiKeyX + 308]);

    // One smooth gradient on the shared HDI scale.
    const gradient = svg.append("defs").append("linearGradient")
      .attr("id", "country-hdi-key");
    d3.range(0, 1.0001, 0.1).forEach(t => {
      gradient.append("stop")
        .attr("offset", `${t * 100}%`)
        .attr("stop-color", hdiColor(HDI_DOMAIN[0] + t * (HDI_DOMAIN[1] - HDI_DOMAIN[0])));
    });

    key.append("rect")
      .attr("x", hdiKey.range()[0]).attr("y", -6)
      .attr("width", hdiKey.range()[1] - hdiKey.range()[0]).attr("height", 12)
      .attr("fill", "url(#country-hdi-key)");
    key.append("text")
      .attr("x", hdiKey.range()[0] - 4).attr("y", 5).attr("text-anchor", "end")
      .attr("font-size", 13).attr("fill", "#555").text("low");
    key.append("text")
      .attr("x", hdiKey.range()[1] + 4).attr("y", 5)
      .attr("font-size", 13).attr("fill", "#555").text("high");

    // Axes
    svg.append("g")
      .attr("transform", `translate(0,${plotBottom})`)
      .call(d3.axisBottom(x)
        .tickValues(d3.range(START_YEAR, END_YEAR + 1).filter(year => year % 5 === 0 || year === END_YEAR))
        .tickFormat(d3.format("d")))
      .attr("font-size", 13);

    svg.append("g")
      .attr("transform", `translate(${margin.left},0)`)
      // Powers of ten read cleanly on a symlog axis; automatic ticks bunch up at the top.
      .call(d3.axisLeft(y)
        .tickValues([0, 10, 100, 1000, 10000, 100000, 1000000].filter(v => v <= y.domain()[1]))
        .tickFormat(d3.format("~s")))
      .attr("font-size", 13);

    svg.append("text")
      .attr("transform", "rotate(-90)")
      .attr("x", -(margin.top + plotBottom) / 2)
      .attr("y", 18)
      .attr("text-anchor", "middle")
      .attr("font-size", 14)
      .text("Reported deaths per quake (symlog)");

    // Quakes with no death count: small gray dots in a strip below the zero line.
    svg.append("g")
      .attr("fill", NO_COUNT_COLOR)
      .attr("fill-opacity", 0.6)
      .selectAll("circle")
      .data(quakes.filter(d => d.deaths == null))
      .join("circle")
      .attr("cx", d => x(d.year) + spread(d, 1) * yearWidth * 0.8)
      .attr("cy", d => plotBottom - NO_COUNT_LANE / 2 + spread(d, 2) * 10)
      .attr("r", 2);

    // Quakes with reported deaths: biggest drawn first so small ones stay on top.
    const isSelected = d => selectedEvent &&
      d.id === selectedEvent.id && d.timestamp === selectedEvent.timestamp;

    svg.append("g")
      .selectAll("circle")
      .data(withDeaths.slice().sort((a, b) => (b.mag ?? 0) - (a.mag ?? 0)))
      .join("circle")
      .attr("cx", d => x(d.year) + spread(d, 3) * yearWidth * 0.5)
      .attr("cy", d => y(d.deaths))
      .attr("r", d => r(d.mag ?? 5))
      .attr("fill", d => d.mag == null ? "#aeb6c2" : magnitudeColor(d.mag))
      .attr("fill-opacity", 0.85)
      .attr("stroke", d => isSelected(d) ? "#000" : "#44403c")
      .attr("stroke-width", d => isSelected(d) ? 2.5 : 0.8)
      .append("title")
      .text(d => [
        d.location,
        d.approximateTime
          ? `Year: ${d.year}`
          : `Date: ${d3.utcFormat("%Y-%m-%d")(new Date(d.timestamp))}`,
        `Magnitude: ${showNumber(d.mag, 1)}`,
        `Reported deaths: ${fmt(d.deaths)}`,
        `Injuries: ${showNumber(d.injuries)}`,
        hdiText(iso3, d.year)
      ].join("\n"));

    if (!withDeaths.length) {
      svg.append("text")
        .attr("x", (margin.left + W - margin.right) / 2)
        .attr("y", (margin.top + plotBottom) / 2)
        .attr("text-anchor", "middle")
        .attr("font-size", 14)
        .attr("fill", "#555")
        .text(`None of ${name}'s recorded quakes have a reported death count.`);
    }

    detail.append(svg.node());
  }


  // ==================================================
  // 14. HDI COMPARISON: FULL PERIOD, INDEPENDENT OF PLAYBACK
  // ==================================================
  el("h3", "Human development and reported earthquake fatalities", comparison);
  el("p", "Compare earthquakes of similar magnitude across event-year HDI groups. This view always covers 1990–2023 and is independent of map playback. Click an event to locate it on the map and open its country's earthquake history.", comparison);

  const filterRow = el("div", null, comparison);
  filterRow.style.cssText = "display:flex;gap:16px;flex-wrap:wrap;align-items:center";
  function magnitudeInput(label, value) {
    const holder = el("label", label + " ", filterRow);
    const input = el("input", null, holder);
    input.type = "number";
    input.min = 0;
    input.max = 10;
    input.step = 0.1;
    input.value = value;
    input.style.cssText = "width:70px;padding:6px";
    return input;
  }
  const minMagnitudeInput = magnitudeInput("Minimum magnitude", 6.0);
  const maxMagnitudeInput = magnitudeInput("Maximum magnitude (exclusive)", 7.0);
  const comparisonStatus = el("p", "", comparison);
  comparisonStatus.setAttribute("role", "status");
  const comparisonTable = el("div", null, comparison);
  const comparisonChart = el("div", null, comparison);
  comparisonChart.style.position = "relative";
  const comparisonSelection = el("p", "No event selected in the comparison.", comparison);
  const comparisonTooltip = el("div", null, comparisonChart);
  comparisonTooltip.style.cssText = "display:none;position:absolute;pointer-events:none;background:white;border:1px solid #aaa;padding:10px;border-radius:5px;white-space:pre-line;font-size:12px;z-index:20;max-width:280px";

  el("p", "Boxes show the middle 50% of reported fatality counts; the line is the median. Whiskers extend to observations within 1.5 × the interquartile range. Dots show individual events, including outliers. The symlog axis is approximately linear near zero and logarithmic for larger counts. Horizontal jitter separates overlapping dots and has no data meaning.", comparison).style.cssText = "font-size:12px;color:#555";
  el("p", "Missing fatalities remain unknown, not zero. Comparisons describe records with available magnitude, event-year HDI and reported fatalities. Country-level HDI does not measure local exposure or preparedness, and these comparisons cannot establish causation. Small groups may have unstable summaries.", comparison).style.cssText = "font-size:12px;color:#555";

  // Groups come from the hdi_group column in earthquakes_master.csv
  const hdiGroups = ["Low", "Medium", "High", "Very High"];
  // Each box takes the shared HDI color at its group's midpoint;
  // each dot takes the color of its own event-year HDI.
  const hdiColors = new Map([
    ["Low", hdiColor((HDI_DOMAIN[0] + 0.55) / 2)],
    ["Medium", hdiColor((0.55 + 0.7) / 2)],
    ["High", hdiColor((0.7 + 0.8) / 2)],
    ["Very High", hdiColor((0.8 + HDI_DOMAIN[1]) / 2)]
  ]);
  const dotColor = d => d.hdi == null ? MISSING_HDI : hdiColor(d.hdi);
  el("p", "HDI groups: Low < 0.550; Medium 0.550–<0.700; High 0.700–<0.800; Very High ≥ 0.800. Dot color shows each event's exact HDI, on the same color scale as the map.", comparison).style.cssText = "font-size:12px;color:#555";

  // Use an ordinal key so repeated source IDs do not merge events.
  const comparisonRecords = records.map((d, key) => ({...d, key}));
  let comparisonSelectedKey = null;

  function locateComparisonEvent(d) {
    pause();
    // Keep a later year, or move forward so the selected event is visible.
    setYear(Math.max(currentYear, d.year));
    selectedISO3 = d.iso3;
    const [x, y] = projection([d.longitude, d.latitude]);
    selectedEvent = {...d, x, y};
    canvasSelection.interrupt();
    canvasSelection.call(zoom.transform,
      d3.zoomIdentity.translate(W / 2, H / 2).scale(3).translate(-x, -y));
    if (d.iso3) {
      updateUI();
      drawDetail(d.iso3, countryNames.get(d.iso3) || d.country);
    } else {
      selectedTitle.textContent = "Country assignment unavailable for the selected event.";
      selectedHDI.textContent = "";
      selectedImpact.textContent = "";
      detailHeading.textContent = "Country history unavailable";
      detail.replaceChildren();
    }
    comparisonSelectedKey = d.key;
    comparisonSelection.textContent = `${d.country} · ${d.year} · M${showNumber(d.mag, 1)} · HDI ${showNumber(d.hdi, 3)} · ${fmt(d.deaths)} reported deaths. Selected event is marked by a white ring on the map below.`;
    scheduleDraw();
    renderComparison();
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
    comparisonChart.querySelectorAll("p").forEach(n => n.remove());
    const lower = Number(minMagnitudeInput.value);
    const upper = Number(maxMagnitudeInput.value);
    if (!minMagnitudeInput.value || !maxMagnitudeInput.value ||
        !Number.isFinite(lower) || !Number.isFinite(upper) ||
        lower < 0 || upper > 10 || lower >= upper) {
      comparisonStatus.textContent = "Enter a valid magnitude range: 0 ≤ minimum < maximum ≤ 10.";
      return;
    }
    const inRange = comparisonRecords.filter(d => d.mag != null && d.mag >= lower && d.mag < upper);
    const withHDI = inRange.filter(d => d.hdi_group);
    const observed = withHDI.filter(d => d.deaths != null);
    const excludedMagnitude = comparisonRecords.filter(d => d.mag == null).length;
    comparisonStatus.textContent = `Magnitude ${lower.toFixed(1)} ≤ M < ${upper.toFixed(1)}: ${fmt(inRange.length)} records; ${fmt(inRange.length - withHDI.length)} excluded for missing HDI; ${fmt(observed.length)} have reported fatality counts. ${fmt(excludedMagnitude)} records in the full period lack magnitude and cannot enter a range.`;

    const summaries = hdiGroups.map(group => {
      const rows = withHDI.filter(d => d.hdi_group === group);
      const values = rows.filter(d => d.deaths != null);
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
    table.style.cssText = "border-collapse:collapse;width:100%;font-size:13px;margin:12px 0";
    const header = el("tr", null, el("thead", null, table));
    for (const label of ["HDI group", "Records", "Reported fatalities", "Unknown fatalities", "Median deaths"])
      el("th", label, header).style.cssText = "text-align:left;padding:7px;border-bottom:1px solid #aaa";
    const body = el("tbody", null, table);
    for (const s of summaries) {
      const row = el("tr", null, body);
      const cells = [s.group, fmt(s.rows.length), `${fmt(s.n)}${s.n < 20 ? " (small sample)" : ""}`,
        fmt(s.rows.length - s.n),
        s.n ? d3.format(",.1f")(s.median) : "Unavailable"];
      for (const value of cells) el("td", value, row).style.cssText = "padding:7px;border-bottom:1px solid #ddd";
    }
    if (!observed.length) {
      el("p", "No events with HDI and reported fatalities in this magnitude range. Try another range.", comparisonChart);
      return;
    }
    const height = 440;
    const margin = {top:30, right:25, bottom:65, left:90};
    const x = d3.scaleBand().domain(hdiGroups).range([margin.left, W-margin.right]).padding(0.25);
    const y = d3.scaleSymlog().constant(10)
      .domain([0, Math.max(1, d3.max(observed, d => d.deaths))]).nice()
      .range([height-margin.bottom, margin.top]);
    const svg = d3.create("svg").attr("viewBox", [0,0,W,height])
      .attr("role", "img").attr("aria-label", "Reported earthquake fatalities by HDI group, with boxplots and selectable individual events")
      .style("width", "100%").style("display", "block");
    svg.append("g").attr("transform", `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).ticks(7,"~s"));
    svg.append("g").attr("transform", `translate(0,${height-margin.bottom})`)
      .call(d3.axisBottom(x).tickFormat(group => `${group} HDI`));
    svg.append("text").attr("transform", "rotate(-90)")
      .attr("x", -(margin.top+height-margin.bottom)/2).attr("y", 20)
      .attr("text-anchor", "middle").attr("font-size", 13)
      .text("Reported fatalities per event (symlog)");
    const center = group => x(group)+x.bandwidth()/2;
    for (const s of summaries) {
      const cx = center(s.group), half = x.bandwidth()*0.22;
      svg.append("text").attr("x",cx).attr("y",17).attr("text-anchor","middle")
        .attr("font-size",12).text(`n = ${s.n}${s.n < 20 ? " · small sample" : ""}`);
      if (!s.n) continue;
      const g=svg.append("g").attr("stroke", "#333");
      g.append("line").attr("x1",cx).attr("x2",cx).attr("y1",y(s.low)).attr("y2",y(s.high));
      for (const value of [s.low,s.high]) g.append("line").attr("x1",cx-half/2).attr("x2",cx+half/2).attr("y1",y(value)).attr("y2",y(value));
      g.append("rect").attr("x",cx-half).attr("width",half*2)
        .attr("y",y(s.q3)).attr("height",Math.max(1,y(s.q1)-y(s.q3)))
        .attr("fill",hdiColors.get(s.group)).attr("fill-opacity",0.45);
      g.append("line").attr("x1",cx-half).attr("x2",cx+half)
        .attr("y1",y(s.median)).attr("y2",y(s.median)).attr("stroke-width",2.5);
    }
    function eventText(d) {
      return `${d.country}\n${d.location}\nYear: ${d.year}\nMagnitude: ${showNumber(d.mag,1)}\nHDI: ${showNumber(d.hdi,3)} (${d.hdi_group})\nReported deaths: ${fmt(d.deaths)}\nClick or press Enter to select this event on the map.`;
    }
    svg.append("g").selectAll("circle").data(observed).join("circle")
      .attr("cx",d => center(d.hdi_group)+jitter(d.key)*x.bandwidth())
      .attr("cy",d => y(d.deaths)).attr("r",d => d.key===comparisonSelectedKey ? 6 : 4)
      .attr("fill",dotColor).attr("fill-opacity",0.85)
      // A darker outline keeps the pale low-HDI dots visible on white.
      .attr("stroke",d => d.key===comparisonSelectedKey ? "#000" : d3.color(dotColor(d)).darker(1.5))
      .attr("stroke-width",d => d.key===comparisonSelectedKey ? 2 : 0.8)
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
      .on("click", (event,d) => locateComparisonEvent(d))
      .on("keydown", (event,d) => {
        if (event.key === "Enter" || event.key === " ") {event.preventDefault();locateComparisonEvent(d);}
      })
      .append("title").text(eventText);
    comparisonChart.append(svg.node());
  }
  minMagnitudeInput.oninput = renderComparison;
  maxMagnitudeInput.oninput = renderComparison;
  renderComparison();

  // ==================================================
  // 15. INITIALIZE
  // ==================================================
  el(
    "p",
    "Dots accumulate across years; country shading shows the selected year only. " +
    "Death totals follow the master dataset's country assignments.",
    mapSection
  ).style.cssText = "font-size:12px;color:#666";

  updateUI();
  drawMap();

  // Start playing on a loop, unless the viewer has asked for reduced motion.
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) play();

  return root;
}
