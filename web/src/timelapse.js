// The interactive dashboard, ported from the Observable prototype.
// All data cleaning and joining happens in pipeline/build_dataset.py;
// this file only does calculations that depend on what the viewer selects.
import * as d3 from "d3";
import usStates from "./us-states.json";

export function createTimelapse({earthquakes, countryYears, borders}) {
  // ==================================================
  // 1. SETTINGS AND FORMATTING
  // ==================================================
  const W = 1000, H = 500;
  const playbackSeconds = 45;
  const START = Date.UTC(1990, 0, 1);
  const END = Date.UTC(2024, 0, 1) - 1;

  const fmt = d3.format(",.0f");

  function showNumber(value, digits = 0) {
    return value == null
      ? "Unknown"
      : d3.format(`,.${digits}f`)(value);
  }

  function showGDP(value) {
    return value == null
      ? "GDP unavailable"
      : `GDP: $${d3.format(".3s")(value).replace("G", "B")}`;
  }

  function showGrowth(value) {
    if (value == null) return "Real growth unavailable";
    if (value > 0) return `▲ Real growth: +${d3.format(".1f")(value)}%`;
    if (value < 0) return `▼ Real growth: ${d3.format(".1f")(value)}%`;
    return "Real growth: 0.0%";
  }

  function compactGDP(gdp, growth) {
    const label = showGDP(gdp);
    if (growth == null) return label;

    const triangle = growth > 0 ? "▲ " : growth < 0 ? "▼ " : "";
    const percentage = growth === 0
      ? "0.0%"
      : `${d3.format("+.1f")(growth)}%`;

    return `${triangle}${label} (${percentage})`;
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

  function getGDP(iso3, year) {
    return countryYear.get(`${iso3}|${year}`)?.gdp ?? null;
  }

  function getGrowth(iso3, year) {
    // Values are percentages already: 2.1 means 2.1%.
    return countryYear.get(`${iso3}|${year}`)?.gdp_growth ?? null;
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
  const trajectories = new Map();
  let maximumAnnualDeaths = 1;

  const grouped = d3.group(
    records.filter(d => d.iso3),
    d => d.iso3,
    d => d.year
  );

  for (const [iso3, years] of grouped) {
    const trajectory = [];

    for (const [year, rows] of years) {
      rows.sort((a, b) => a.timestamp - b.timestamp);

      const timestamps = [];
      const deathTotals = [0];
      const reportedCounts = [0];

      for (const row of rows) {
        const reported = row.deaths != null;

        timestamps.push(row.timestamp);

        deathTotals.push(
          deathTotals[deathTotals.length - 1] +
          (reported ? row.deaths : 0)
        );

        reportedCounts.push(
          reportedCounts[reportedCounts.length - 1] +
          (reported ? 1 : 0)
        );
      }

      const reported = reportedCounts[reportedCounts.length - 1];

      const deaths = reported
        ? deathTotals[deathTotals.length - 1]
        : null;

      yearly.set(`${iso3}|${year}`, {
        timestamps,
        deathTotals,
        reportedCounts
      });

      maximumAnnualDeaths = Math.max(
        maximumAnnualDeaths,
        deaths ?? 0
      );

      const gdp = getGDP(iso3, year);

      if (gdp > 0 && deaths != null) {
        trajectory.push({
          year,
          gdp,
          growth: getGrowth(iso3, year),
          deaths,
          events: rows.length,
          reported
        });
      }
    }

    trajectories.set(
      iso3,
      trajectory.sort((a, b) => a.year - b.year)
    );
  }

  function currentImpact(iso3) {
    const year = new Date(currentTime).getUTCFullYear();
    const group = yearly.get(`${iso3}|${year}`);

    if (!group) {
      return {events: 0, reported: 0, deaths: null};
    }

    const count = d3.bisectRight(group.timestamps, currentTime);
    const reported = group.reportedCounts[count];

    return {
      events: count,
      reported,
      deaths: reported ? group.deathTotals[count] : null
    };
  }

  function impactText(impact) {
    if (!impact.events) return "No earthquake records yet this year";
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

  root.className = "quake-timelapse";
  root.setAttribute("aria-label", "Global earthquake timelapse, 1990–2023");
  const controls = el("div");

  function button(text) {
    const b = el("button", text, controls);

    b.style.cssText =
      "padding:7px 12px;cursor:pointer;background:white;border:1px solid #bbb;border-radius:5px";

    return b;
  }

  const playButton = button("▶ Play");
  const restartButton = button("Restart");
  const resetButton = button("Reset zoom");

  const dateLabel = el("strong", "", controls);

  dateLabel.className = "quake-playback-date";
  dateLabel.style.cssText =
    "margin-left:8px;font-variant-numeric:tabular-nums";

  const slider = el("input");
  slider.type = "range";
  slider.min = START;
  slider.max = END;
  slider.step = 1;
  slider.value = END;
  slider.setAttribute("aria-label", "Animation date");
  slider.style.width = "100%";

  const status = el("p");
  status.className = "quake-timelapse-status";

  const legendHolder = el("div");

  const mapWrapper = el("div");
  mapWrapper.style.position = "relative";

  const canvas = el("canvas", null, mapWrapper);

  canvas.style.cssText =
    "display:block;width:100%;height:auto;cursor:grab;touch-action:none;border-radius:0";

  const tooltip = el("div", null, mapWrapper);

  tooltip.style.cssText = `
    display:none;position:absolute;pointer-events:none;
    background:rgba(255,255,255,.98);border:1px solid #ccc;
    border-radius:6px;padding:10px;font-size:12px;line-height:1.5;
    white-space:pre-line;max-width:290px;box-shadow:0 2px 10px #0003;
    z-index:10;
  `;

  const selectionInfo = el("div");

  selectionInfo.style.cssText =
    "margin-top:12px;padding:12px;background:#f1f5f9;border-radius:6px;font-size:14px";

  const selectedTitle = el(
    "div",
    "Select a country for its current economic information.",
    selectionInfo
  );

  const selectedGDP = el("div", "", selectionInfo);
  const selectedImpact = el("div", "", selectionInfo);

  const detailHeading = el(
    "h3",
    "Selected country: full 1990–2023 trajectory"
  );

  const detail = el("div");
  const eventSummary = el("p");
  eventSummary.style.whiteSpace = "pre-line";
  eventSummary.setAttribute("role", "status");
  const historyPanel = el("details");
  el("summary", "Country history — select a country on the map", historyPanel);
  historyPanel.append(detailHeading, detail);

  function showSelectedEvent(event) {
    eventSummary.textContent = event
      ? `${event.country} · ${event.location}\n${event.approximateTime ? `Year ${event.year} (exact date unavailable)` : d3.utcFormat("%Y-%m-%d %H:%M UTC")(new Date(event.timestamp))} · Magnitude ${showNumber(event.mag, 1)}\nReported deaths: ${showNumber(event.deaths)} · Injuries: ${showNumber(event.injuries)} · Damage: ${showNumber(event.damage_musd, 1)} million US$`
      : "Select an earthquake to keep its details here.";
  }


  // ==================================================
  // 6. MAP PROJECTION AND COLORS
  // ==================================================
  const ratio = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = W * ratio;
  canvas.height = H * ratio;

  const ctx = canvas.getContext("2d");

  const projection = d3.geoNaturalEarth1().fitExtent(
    [[12, 12], [W - 12, H - 12]],
    {type: "Sphere"}
  );

  const points = records.map(d => {
    const [x, y] = projection([d.longitude, d.latitude]);
    return {...d, x, y};
  }).sort((a, b) => a.timestamp - b.timestamp);

  const times = points.map(d => d.timestamp);

  const markerRadius = 2.1;
  const magnitudeBands = [
    { upper: 5, symbol: d3.symbolSquare, label: "Below 5.0" },
    { upper: 7, symbol: d3.symbolCircle, label: "5.0–6.9" },
    { upper: Infinity, symbol: d3.symbolTriangle, label: "7.0+" }
  ].map(band => ({
    ...band,
    markerPath: new Path2D(d3.symbol().type(band.symbol).size(Math.PI * markerRadius ** 2)())
  }));

  const maxEventDeaths = Math.max(1, d3.max(points, d => d.deaths) ?? 1);
  const eventDeathColor = d3.scaleSequentialLog(
    d3.interpolateRgbBasis(["#ffb44e", "#ff7935", "#f83536", "#d61a69"])
  ).domain([1, maxEventDeaths]).clamp(true);
  const unknownDeathsColor = "#758fa9";
  const zeroDeathsColor = "#fff6de";
  const deathColor = d3.scaleSequentialSymlog(d3.interpolatePurples)
    .constant(10)
    .domain([0, maximumAnnualDeaths])
    .clamp(true);

  for (const p of points) {
    const magnitude = Number.isFinite(p.mag) ? p.mag : -Infinity;
    p.band = magnitudeBands.findIndex(band => magnitude < band.upper);
    p.unknownDeaths = !Number.isFinite(p.deaths) || p.deaths < 0;
    p.color = p.unknownDeaths
      ? unknownDeathsColor
      : p.deaths === 0 ? zeroDeathsColor : eventDeathColor(p.deaths);
  }

  function filterToggle(parent, text, icon) {
    const button = el("button", null, parent);
    button.type = "button";
    button.setAttribute("aria-pressed", "true");
    button.append(icon);
    el("span", text, button);
    button.addEventListener("click", () => {
      button.setAttribute("aria-pressed", String(!filterEnabled(button)));
      updateFilters();
    });
    return button;
  }

  function filterEnabled(button) {
    return button.getAttribute("aria-pressed") === "true";
  }

  const filterTimes = magnitudeBands.map(() => ({ known: [], unknown: [] }));
  for (const point of points) {
    const category = point.unknownDeaths ? "unknown" : "known";
    filterTimes[point.band][category].push(point.timestamp);
  }

  function passesFilters(point) {
    return filterEnabled(bandToggles[point.band]) && (!point.unknownDeaths || filterEnabled(unknownToggle));
  }

  function updateFilters() {
    tooltip.style.display = "none";
    pulses = pulses.filter(pulse => passesFilters(pulse.point));
    if (selectedEvent && !passesFilters(selectedEvent)) {
      selectedEvent = null;
      showSelectedEvent(null);
    }
    updateUI();
    scheduleDraw();
  }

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
      name: countryNames.get(iso3) || feature.properties.name ||
        feature.properties.ADMIN || feature.properties.NAME,
      path: new Path2D(projectedPath(feature) || ""),
      labelX,
      labelY,
      area: d3.geoArea(feature)
    };
  });

  const stateBorderPath = new Path2D(projectedPath(usStates.borders) || "");
  const stateLabels = usStates.states.map(({ name, geometry }) => {
    const [labelX, labelY] = projection(d3.geoCentroid(geometry));
    return { name, labelX, labelY, area: d3.geoArea(geometry) };
  }).sort((a, b) => b.area - a.area);

  // ==================================================
  // 7. LEGENDS
  // ==================================================
  function legendPanel(title) {
    const panel = el("div", null, legendHolder);
    el("h3", title, panel);
    return panel;
  }

  function gradientPanel(panel, title) {
    const svg = d3.create("svg")
      .attr("viewBox", [0, 18, 312, 42])
      .attr("role", "img")
      .attr("aria-label", title)
      .style("width", "100%")
      .style("display", "block");
    panel.append(svg.node());
    return svg.append("g").attr("transform", "translate(16,0)");
  }

  function legendMark() {
    return d3.create("svg").attr("viewBox", [-6, -6, 12, 12])
      .attr("width", 15).attr("height", 15).attr("aria-hidden", "true");
  }

  function gradientLegend(g, color, scale, ticks, format) {
    for (let i = 0; i < 280; i++) {
      g.append("rect")
        .attr("x", i)
        .attr("y", 22)
        .attr("width", 1.2)
        .attr("height", 11)
        .attr("fill", color(scale.invert(i)));
    }

    const axis = d3.axisBottom(scale)
      .tickFormat(format)
      .tickSizeOuter(0)
      .tickPadding(6);

    if (ticks) axis.tickValues(ticks);
    else axis.ticks(5);

    g.append("g")
      .attr("transform", "translate(0,33)")
      .call(axis)
      .call(g => g.select(".domain").remove());
  }

  legendHolder.className = "quake-map-legends quake-interactive-legend";
  el("p", "Select a symbol to filter events.", legendHolder)
    .className = "quake-filter-cue";

  const magnitudeLegend = legendPanel("Magnitude");
  const bandOptions = el("div", null, magnitudeLegend);
  bandOptions.className = "quake-magnitude-options";
  const bandToggles = magnitudeBands.map(band => {
    const icon = legendMark();
    icon.append("path").attr("d", d3.symbol().type(band.symbol).size(44)())
      .attr("fill", "#426c85");
    return filterToggle(bandOptions, band.label, icon.node());
  });

  const eventLegend = legendPanel("Reported deaths per earthquake");
  if (maxEventDeaths > 1) {
    gradientLegend(
      gradientPanel(eventLegend, "Reported deaths per earthquake, color scale"),
      eventDeathColor,
      d3.scaleLog().domain([1, maxEventDeaths]).range([0, 280]),
      [1, 10, 100, 1000, 10000, 100000].filter(d => d <= maxEventDeaths),
      d3.format("~s")
    );
  }
  const deathOptions = el("div", null, eventLegend);
  deathOptions.className = "quake-death-options";
  function deathSwatch(color) {
    const icon = legendMark();
    icon.append("circle").attr("r", 4).attr("fill", color).attr("stroke", "#526579");
    return icon.node();
  }
  const unknownToggle = filterToggle(deathOptions, "Unknown deaths", deathSwatch(unknownDeathsColor));
  const zeroKey = el("span", null, deathOptions);
  zeroKey.append(deathSwatch(zeroDeathsColor));
  el("span", "0 reported", zeroKey);

  const countryLegend = legendPanel("Country deaths, year to date");
  gradientLegend(
    gradientPanel(countryLegend, "Reported country deaths, year-to-date color scale"),
    deathColor,
    d3.scaleSymlog().constant(10).domain([0, maximumAnnualDeaths]).range([0, 280]),
    [0, 10, 100, 1000, 10000, 100000, 1000000].filter(d => d <= maximumAnnualDeaths),
    d3.format("~s")
  );

  // ==================================================
  // 8. ANIMATION STATE AND STATUS
  // ==================================================
  let transform = d3.zoomIdentity;
  let currentTime = END;
  let playing = false;
  let timer = null;
  let frame = null;
  let selectedISO3 = null;
  let selectedEvent = null;
  let pulses = [];

  const visibleCount = () => d3.bisectRight(times, currentTime);

  const markerZoom = () => Math.min(2.5, Math.sqrt(transform.k));

  function filteredCount() {
    return d3.sum(filterTimes, ({ known, unknown }, index) => {
      if (!filterEnabled(bandToggles[index])) return 0;
      return d3.bisectRight(known, currentTime) +
        (filterEnabled(unknownToggle) ? d3.bisectRight(unknown, currentTime) : 0);
    });
  }

  function updateUI() {
    const year = new Date(currentTime).getUTCFullYear();

    slider.value = currentTime;

    dateLabel.textContent = d3.utcFormat("%Y-%m-%d")(
      new Date(currentTime)
    );

    status.textContent =
      `${fmt(filteredCount())} / ${fmt(visibleCount())} events match filters through this date`;

    if (!selectedISO3) return;

    const gdp = getGDP(selectedISO3, year);
    const growth = getGrowth(selectedISO3, year);

    selectedTitle.textContent =
      `${countryNames.get(selectedISO3) || selectedISO3} · ${year}`;

    selectedGDP.textContent = compactGDP(gdp, growth);

    selectedGDP.style.color =
      growth == null || growth === 0
        ? "#64748b"
        : growth > 0 ? "#15803d" : "#b91c1c";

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

    ctx.fillStyle = "#162434";
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.k, transform.k);

    for (const c of mapCountries) {
      const impact = currentImpact(c.iso3);

      ctx.fillStyle = !impact.events
        ? "#3f4e63"
        : !impact.reported
          ? "#868d98"
          : deathColor(impact.deaths);

      ctx.fill(c.path);

      ctx.strokeStyle =
        c.iso3 === selectedISO3 ? "#fff" : "#627187";

      ctx.lineWidth =
        (c.iso3 === selectedISO3 ? 1.8 : 0.5) / transform.k;

      ctx.stroke(c.path);
    }

    if (transform.k >= 2.5) {
      ctx.strokeStyle = "#a8b7c8";
      ctx.lineWidth = 0.65 / transform.k;
      ctx.stroke(stateBorderPath);
    }

    ctx.restore();

    const count = visibleCount();

    const zoomFactor = markerZoom();
    const markerScale = ratio * zoomFactor;
    const markerMargin = 2 * markerRadius * zoomFactor;
    for (let i = 0; i < count; i++) {
      const p = points[i];
      if (!passesFilters(p)) continue;
      const [x, y] = transform.apply([p.x, p.y]);

      if (
        x < -markerMargin || x > W + markerMargin ||
        y < -markerMargin || y > H + markerMargin
      ) continue;

      ctx.fillStyle = p.color;
      ctx.globalAlpha = p.color === unknownDeathsColor ? 0.62 : 0.95;
      ctx.setTransform(markerScale, 0, 0, markerScale, x * ratio, y * ratio);
      ctx.fill(magnitudeBands[p.band].markerPath);
    }

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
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
      ctx.arc(x, y, markerRadius * zoomFactor + 9 * age, 0, Math.PI * 2);
      ctx.strokeStyle = pulse.point.color;
      ctx.globalAlpha = 1 - age;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    ctx.globalAlpha = 1;

    if (selectedEvent && selectedEvent.timestamp <= currentTime) {
      const [x, y] = transform.apply([
        selectedEvent.x,
        selectedEvent.y
      ]);

      ctx.beginPath();
      ctx.arc(x, y, markerRadius * zoomFactor + 3, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    drawLabels();
  }

  // ==================================================
  // 10. COUNTRY AND STATE LABELS
  // ==================================================
  function drawLabels() {
    if (transform.k < 1.8) return;

    const fontSize = Math.min(
      12,
      9 + Math.max(0, Math.log2(transform.k)) * 0.6
    );

    const showStates = transform.k >= 4;
    const candidates = mapCountries
      .filter(c => c.name && (!showStates || c.iso3 !== "USA") && (
        c.iso3 === selectedISO3 || transform.k >= 4 || c.area > 0.005
      ))
      .sort((a, b) =>
        Number(b.iso3 === selectedISO3) -
        Number(a.iso3 === selectedISO3) ||
        b.area - a.area
      );

    if (showStates) candidates.push(...stateLabels);

    const occupied = [];

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#172638";
    ctx.fillStyle = "#fff";
    ctx.font = `600 ${fontSize}px system-ui`;

    for (const c of candidates) {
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

      const halfWidth = ctx.measureText(c.name).width / 2 + 5;
      const halfHeight = fontSize / 2 + 3;
      const box = {
        left: x - halfWidth,
        right: x + halfWidth,
        top: y - halfHeight,
        bottom: y + halfHeight
      };
      if (box.left < 0 || box.right > W || box.top < 0 || box.bottom > H) continue;

      const overlaps = occupied.some(b =>
        box.left < b.right &&
        box.right > b.left &&
        box.top < b.bottom &&
        box.bottom > b.top
      );

      if (overlaps) continue;

      occupied.push(box);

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
    playButton.textContent = "▶ Play";
    scheduleDraw();
  }

  function setTime(value) {
    currentTime = Math.max(START, Math.min(END, value));
    tooltip.style.display = "none";
    updateUI();
    scheduleDraw();
  }

  function play() {
    if (!points.length) return;
    if (currentTime >= END) currentTime = START;

    playing = true;
    playButton.textContent = "❚❚ Pause";
    tooltip.style.display = "none";

    const initialTime = currentTime;
    const rate = (END - START) / (playbackSeconds * 1000);

    let previousCount = visibleCount();
    let lastFrame = -Infinity;

    updateUI();

    timer = d3.timer(elapsed => {
      if (elapsed - lastFrame < 33) return;
      lastFrame = elapsed;

      currentTime = Math.min(
        END,
        initialTime + elapsed * rate
      );

      const count = visibleCount();
      const now = performance.now();

      for (let i = previousCount; i < count; i++) {
        if (!passesFilters(points[i])) continue;
        pulses.push({
          point: points[i],
          born: now
        });
      }

      previousCount = count;
      updateUI();
      drawMap();

      if (currentTime >= END) { shouldResume = false; pause(); }
    });
  }

  let shouldResume = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let inView = false;
  playButton.onclick = () => {
    shouldResume = !playing;
    if (playing) pause();
    else play();
  };

  restartButton.onclick = () => {
    shouldResume = true;
    pause();
    setTime(START);
    play();
  };

  slider.oninput = () => {
    shouldResume = false;
    pause();
    setTime(Number(slider.value));
  };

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

    let best = null;
    let radius = Math.max(8, markerRadius * markerZoom() * 2) / transform.k;

    tree.visit((node, x0, y0, x1, y1) => {
      if (
        x0 > x + radius || x1 < x - radius ||
        y0 > y + radius || y1 < y - radius
      ) return true;

      if (!node.length) {
        let leaf = node;

        do {
          const p = leaf.data;

          if (p.timestamp <= currentTime && passesFilters(p)) {
            const distance = Math.hypot(
              p.x - x,
              p.y - y
            );

            if (distance <= radius) {
              radius = distance;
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
      const year = new Date(currentTime).getUTCFullYear();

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
          `Event-year ${showGDP(getGDP(p.iso3, p.year))}`,
          `Event-year ${showGrowth(getGrowth(p.iso3, p.year))}`,

          p.iso3
            ? "Click for the country's full trajectory"
            : "Country assignment unavailable"
        ]);

        return;
      }

      const c = countryAt(event);

      if (c) {
        canvas.style.cursor = "pointer";

        showTooltip(event, [
          c.name,
          `Animation year: ${year}`,
          showGDP(getGDP(c.iso3, year)),
          showGrowth(getGrowth(c.iso3, year)),
          impactText(currentImpact(c.iso3)),
          "Death shading covers this year up to the displayed date."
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

      shouldResume = false;
      pause();

      selectedISO3 = iso3;
      selectedEvent = p;

      showSelectedEvent(p);
      updateUI();
      scheduleDraw();

      drawDetail(iso3, countryNames.get(iso3) || iso3);
    });

  // ==================================================
  // 13. CONNECTED SCATTERPLOT
  // ==================================================
  function drawDetail(iso3, name) {
    detail.replaceChildren();
    historyPanel.open = true;
    historyPanel.querySelector("summary").textContent = `${name}: country history`;

    detailHeading.textContent =
      `${name}: GDP and annual reported earthquake deaths`;

    const note = document.createElement("p");
    note.style.cssText = "font-size:13px;color:#555";

    note.textContent =
      "Full 1990–2023 trajectory, independent of the map timeline. " +
      "GDP is in current US dollars. Missing deaths are not zero; unavailable years are skipped.";

    detail.append(note);

    const values = trajectories.get(iso3) || [];

    if (!values.length) {
      const message = document.createElement("p");

      message.textContent =
        "No country-years have both positive GDP and reported deaths.";

      detail.append(message);
      return;
    }

    const h = 420;
    const margin = {
      top: 30,
      right: 55,
      bottom: 65,
      left: 85
    };

    let [minGDP, maxGDP] = d3.extent(values, d => d.gdp);

    if (minGDP === maxGDP) {
      minGDP /= 1.2;
      maxGDP *= 1.2;
    }

    const x = d3.scaleLog()
      .domain([minGDP, maxGDP])
      .nice()
      .range([margin.left, W - margin.right]);

    const y = d3.scaleSymlog()
      .constant(10)
      .domain([
        0,
        Math.max(1, d3.max(values, d => d.deaths))
      ])
      .nice()
      .range([h - margin.bottom, margin.top]);

    const svg = d3.create("svg")
      .attr("viewBox", [0, 0, W, h])
      .style("display", "block")
      .style("width", "100%")
      .style("height", "auto");

    svg.append("g")
      .attr(
        "transform",
        `translate(0,${h - margin.bottom})`
      )
      .call(d3.axisBottom(x).ticks(6, "~s"));

    svg.append("g")
      .attr(
        "transform",
        `translate(${margin.left},0)`
      )
      .call(d3.axisLeft(y).tickValues([0, 1, 10, 100, 1000, 10000, 100000, 1000000].filter(value => value <= y.domain()[1])).tickFormat(d3.format("~s")));

    svg.append("text")
      .attr(
        "x",
        (margin.left + W - margin.right) / 2
      )
      .attr("y", h - 15)
      .attr("text-anchor", "middle")
      .attr("font-size", 13)
      .text("GDP (current US$, log scale)");

    svg.append("text")
      .attr("transform", "rotate(-90)")
      .attr(
        "x",
        -(margin.top + h - margin.bottom) / 2
      )
      .attr("y", 18)
      .attr("text-anchor", "middle")
      .attr("font-size", 13)
      .text("Annual reported deaths (symlog scale)");

    svg.append("path")
      .datum(values)
      .attr("fill", "none")
      .attr("stroke", "#2563eb")
      .attr("stroke-width", 2)
      .attr(
        "d",
        d3.line()
          .x(d => x(d.gdp))
          .y(d => y(d.deaths))
      );

    const dots = svg.append("g")
      .selectAll("circle")
      .data(values)
      .join("circle")
      .attr("cx", d => x(d.gdp))
      .attr("cy", d => y(d.deaths))
      .attr("r", 4.5)
      .attr("fill", "#2563eb")
      .attr("stroke", "white")
      .attr("stroke-width", 1);

    dots.append("title")
      .text(d => [
        name,
        `Year: ${d.year}`,
        `GDP: $${fmt(d.gdp)}`,
        showGrowth(d.growth),
        `Reported deaths: ${fmt(d.deaths)}`,
        `Earthquake records: ${d.events}`,
        `Records with death counts: ${d.reported}`
      ].join("\n"));

    const endpoints = values.length === 1
      ? values
      : [values[0], values[values.length - 1]];

    svg.append("g")
      .selectAll("text")
      .data(endpoints)
      .join("text")
      .attr("x", d => x(d.gdp))
      .attr("y", d => y(d.deaths) - 11)
      .attr("text-anchor", "middle")
      .attr("font-size", 11)
      .text(d => d.year);

    detail.append(svg.node());
  }


  const mapInstructions = el("p", "Scroll to zoom · Drag to pan · Pause to hover · Select for details");
  mapInstructions.className = "quake-timelapse-instructions";
  historyPanel.className = "quake-country-history";

  root.style.cssText = "font-family:system-ui,sans-serif;color:#243949;width:100%";
  controls.className = "quake-playback";
  for (const control of [playButton, restartButton, resetButton]) {
    control.style.cssText = "";
    control.type = "button";
  }
  slider.className = "quake-time-slider";
  const timeline = el("div");
  timeline.className = "quake-timelapse-timeline";
  timeline.append(controls, slider, status);
  root.append(mapInstructions, timeline, mapWrapper, legendHolder, eventSummary, selectionInfo, historyPanel);
  showSelectedEvent(null);
  setTime(START);
  drawMap();

  function syncPlayback() {
    if (inView && !document.hidden && shouldResume && !playing) play();
    if ((!inView || document.hidden) && playing) pause();
  }

  const observer = new IntersectionObserver(entries => {
    inView = entries[0].isIntersecting;
    syncPlayback();
  }, { threshold: 0.25 });
  observer.observe(root);
  document.addEventListener("visibilitychange", syncPlayback);
  return {
    element: root,
    selectEvent(event) {
      shouldResume = false;
      pause();
      const point = points.find(p => p.id === event.id && p.year === event.year &&
        p.latitude === event.latitude && p.longitude === event.longitude);
      if (!point) return false;
      bandToggles[point.band].setAttribute("aria-pressed", "true");
      if (point.unknownDeaths) unknownToggle.setAttribute("aria-pressed", "true");
      selectedEvent = point;
      selectedISO3 = point.iso3;
      showSelectedEvent(point);
      canvasSelection.call(zoom.transform, d3.zoomIdentity.translate(W / 2, H / 2).scale(3).translate(-point.x, -point.y));
      if (point.iso3) drawDetail(point.iso3, countryNames.get(point.iso3) || point.country);
      setTime(Math.max(START, Math.min(END, point.timestamp)));
      drawMap();
      root.scrollIntoView({ behavior: "smooth", block: "center" });
      return true;
    },
    destroy() {
      shouldResume = false;
      pause();
      canvasSelection.interrupt();
      canvasSelection.on(".zoom", null).on(".tooltip", null).on(".country", null);
      observer.disconnect();
      document.removeEventListener("visibilitychange", syncPlayback);
      if (frame != null) cancelAnimationFrame(frame);
    }
  };
}
