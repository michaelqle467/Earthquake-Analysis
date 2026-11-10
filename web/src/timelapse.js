// The interactive dashboard, ported from the Observable prototype.
// All data cleaning and joining happens in pipeline/build_dataset.py;
// this file only does calculations that depend on what the viewer selects.
import * as d3 from "d3";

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

  function growthColor(value) {
    return value == null || value === 0
      ? "#cbd5e1"
      : value > 0 ? "#4ade80" : "#f87171";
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
  status.style.cssText = "font-size:12px;color:#555";

  const legendHolder = el("div");

  const mapWrapper = el("div");
  mapWrapper.style.position = "relative";

  const canvas = el("canvas", null, mapWrapper);

  canvas.style.cssText =
    "display:block;width:100%;height:auto;cursor:default;touch-action:pan-y;border-radius:0";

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

  const magnitudes = points
    .map(d => d.mag)
    .filter(d => d != null);

  const magMin = Math.min(5, d3.min(magnitudes) ?? 5);
  const magMax = Math.max(magMin + 0.1, d3.max(magnitudes) ?? 9);

  const magnitudeColor = d3.scaleSequential(d3.interpolateRgbBasis(["#d9c1b4", "#be7970", "#983642", "#652631"]))
    .domain([magMin, magMax])
    .clamp(true);

  const deathColor = d3.scaleSequentialSymlog(d3.interpolateRgbBasis(["#e4e9eb", "#b6ccd7", "#6e98ae", "#315e79"]))
    .constant(10)
    .domain([0, maximumAnnualDeaths])
    .clamp(true);

  for (const p of points) {
    p.color = p.mag == null ? "#aeb6c2" : magnitudeColor(p.mag);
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
  const legend = d3.create("svg")
    .attr("viewBox", [0, 0, W, 65])
    .style("width", "100%")
    .style("display", "block");

  function gradientLegend(x, title, color, scale, ticks, format) {
    const g = legend.append("g")
      .attr("transform", `translate(${x},0)`);

    g.append("text")
      .attr("y", 14)
      .attr("font-size", 12)
      .attr("font-weight", 600)
      .text(title);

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

  gradientLegend(
    12,
    "Earthquake magnitude",
    magnitudeColor,
    d3.scaleLinear().domain([magMin, magMax]).range([0, 280]),
    null,
    d3.format(".1f")
  );

  gradientLegend(
    410,
    "Reported deaths · country, year to date",
    deathColor,
    d3.scaleSymlog()
      .constant(10)
      .domain([0, maximumAnnualDeaths])
      .range([0, 280]),
    [0, 10, 100, 1000, 10000, 100000, 1000000]
      .filter(d => d <= maximumAnnualDeaths),
    d3.format("~s")
  );

  legendHolder.className = "quake-map-legends";
  legendHolder.append(legend.node());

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

  function updateUI() {
    const year = new Date(currentTime).getUTCFullYear();

    slider.value = currentTime;

    dateLabel.textContent = d3.utcFormat("%Y-%m-%d")(
      new Date(currentTime)
    );

    status.textContent =
      `${fmt(visibleCount())} / ${fmt(points.length)} mapped events visible · ` +
      `Country deaths reset each January · GDP and growth year: ${year}`;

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

    ctx.fillStyle = "#e8edef";
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(transform.x, transform.y);
    ctx.scale(transform.k, transform.k);

    for (const c of mapCountries) {
      const impact = currentImpact(c.iso3);

      ctx.fillStyle = !impact.events
        ? "#c5cfd2"
        : !impact.reported
          ? "#aaa9a3"
          : deathColor(impact.deaths);

      ctx.fill(c.path);

      ctx.strokeStyle =
        c.iso3 === selectedISO3 ? "#fff" : "#f6f3ec";

      ctx.lineWidth =
        (c.iso3 === selectedISO3 ? 1.8 : 0.5) / transform.k;

      ctx.stroke(c.path);
    }

    ctx.restore();

    const count = visibleCount();
    ctx.globalAlpha = 0.85;

    for (let i = 0; i < count; i++) {
      const p = points[i];
      const [x, y] = transform.apply([p.x, p.y]);

      if (
        x < -5 || x > W + 5 ||
        y < -5 || y > H + 5
      ) continue;

      ctx.beginPath();
      ctx.arc(x, y, 2, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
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
      ctx.arc(x, y, 3 + 12 * age, 0, Math.PI * 2);
      ctx.strokeStyle = "#bd4250";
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
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }


  }

  // ==================================================
  // 10. COMPACT TWO-LINE MAP LABELS
  // ==================================================
  function drawLabels() {
    const year = new Date(currentTime).getUTCFullYear();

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
      const gdp = getGDP(c.iso3, year);
      if (gdp == null) continue;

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

      const growth = getGrowth(c.iso3, year);
      const gdpText = compactGDP(gdp, growth);

      ctx.font = `600 ${fontSize}px system-ui`;
      const nameWidth = ctx.measureText(c.name).width;

      ctx.font = `${fontSize - 0.5}px system-ui`;
      const gdpWidth = ctx.measureText(gdpText).width;

      const halfWidth =
        Math.max(nameWidth, gdpWidth) / 2 + 7;

      const box = {
        left: x - halfWidth,
        right: x + halfWidth,
        top: y - 17,
        bottom: y + 17
      };

      const overlaps = occupied.some(b =>
        box.left < b.right &&
        box.right > b.left &&
        box.top < b.bottom &&
        box.bottom > b.top
      );

      if (overlaps) continue;

      occupied.push(box);

      ctx.font = `600 ${fontSize}px system-ui`;
      ctx.fillStyle = "#fff";
      ctx.strokeText(c.name, x, y - 6);
      ctx.fillText(c.name, x, y - 6);

      ctx.font = `${fontSize - 0.5}px system-ui`;
      ctx.fillStyle = growthColor(growth);
      ctx.strokeText(gdpText, x, y + 7);
      ctx.fillText(gdpText, x, y + 7);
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
  // Remove the original dashboard text and detail containers from this panel.
  for (const node of [status, selectionInfo, detailHeading, detail]) node.remove();
  root.style.cssText = "font-family:system-ui,sans-serif;color:#243949;width:100%";
  controls.className = "quake-playback";
  for (const control of [playButton, restartButton]) {
    control.style.cssText = "";
    control.type = "button";
  }
  slider.className = "quake-time-slider";
  root.append(mapWrapper, legendHolder, controls, slider);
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
    destroy() {
      shouldResume = false;
      pause();
      observer.disconnect();
      document.removeEventListener("visibilitychange", syncPlayback);
      if (frame != null) cancelAnimationFrame(frame);
    }
  };
}
