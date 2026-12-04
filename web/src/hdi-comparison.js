import * as d3 from "d3";

// Reuses the distributions and magnitude controls from the original dashboard.
export function createHDIComparison({ earthquakes, onSelectEvent }) {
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
  el("p", "06 / Comparing development levels", comparison).className = "quake-kicker";
  el("h2", "Human development and reported earthquake fatalities", comparison);
  el("p", "The Human Development Index (HDI) summarizes health, education and income on a scale from 0 to 1. Higher values indicate higher human development.", comparison);
  el("p", "Compare earthquakes of similar magnitude across event-year HDI groups. This view always covers 1990–2023 and is independent of map playback. Click an event to locate it on the map and inspect its location.", comparison);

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
  comparisonTable.style.overflowX = "auto";
  const comparisonChart = el("div", null, comparison);
  comparisonChart.style.cssText = "position:relative;overflow-x:auto";
  const interpretation = el("p", "", comparison);
  interpretation.setAttribute("role", "status");
  interpretation.style.cssText = "font-size:16px;line-height:1.6";
  const comparisonSelection = el("p", "No event selected in the comparison.", comparison);
  const comparisonTooltip = el("div", null, comparisonChart);
  comparisonTooltip.style.cssText = "display:none;position:absolute;pointer-events:none;background:white;border:1px solid #aaa;padding:10px;border-radius:5px;white-space:pre-line;font-size:12px;z-index:20;max-width:280px";

  el("p", "Boxes show the middle 50% of reported fatality counts; the line is the median. Whiskers extend to observations within 1.5 × the interquartile range. Dots show individual events, including outliers. The symlog axis is approximately linear near zero and logarithmic for larger counts. Horizontal jitter separates overlapping dots and has no data meaning.", comparison).style.cssText = "font-size:12px;color:#555";
  el("p", "Missing fatalities remain unknown, not zero. Comparisons describe records with available magnitude, event-year HDI and reported fatalities. Country-level HDI does not measure local exposure or preparedness, and these comparisons cannot establish causation. Small groups may have unstable summaries.", comparison).style.cssText = "font-size:12px;color:#555";

  const sources = el("details", null, comparison);
  el("summary", "Data sources and coverage", sources);
  const sourceList = el("ul", null, sources);
  const sourceEntries = [
    ["USGS Earthquake Catalog", "https://earthquake.usgs.gov/earthquakes/search/", "Earthquake locations, dates and magnitudes for the M5.5+ catalog."],
    ["NOAA/NCEI Significant Earthquake Database", "https://www.ngdc.noaa.gov/hazel/view/hazards/earthquake/search", "Reported deaths, injuries and economic damage, including tsunami effects, plus significant events absent from the USGS extract."],
    ["UNDP Human Development Report 2025 data", "https://hdr.undp.org/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv", "Country-level HDI matched to each earthquake’s country and year, 1990–2023."],
    ["World Bank GDP", "https://data.worldbank.org/indicator/NY.GDP.MKTP.CD", "Total GDP in current US dollars for the country-history charts."],
    ["World Bank GDP growth", "https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG", "Annual real GDP growth used in the map’s economic information."],
    ["Natural Earth country boundaries", "https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/", "Map boundaries and geographic country assignment."]
  ];
  for (const [name, url, description] of sourceEntries) {
    const item = el("li", description + " ", sourceList);
    const link = el("a", name, item);
    link.href = url;
  }
  el("p", "The combined dataset covers 1990–2023. USGS and NCEI events are matched within five minutes and 100 km, and socioeconomic indicators are joined by country and year. Fatality reporting is incomplete and may favor events with notable impacts. Medians summarize events with recorded death counts. Group comparisons also depend on population exposure, depth, building quality and preparedness. Damage values and GDP are expressed in current dollars.", sources);

  // Groups come from the hdi_group column in earthquakes_master.csv
  const hdiGroups = ["Low", "Medium", "High", "Very High"];
  const hdiColors = new Map([
    ["Low", "#7b3294"], ["Medium", "#c2a5cf"],
    ["High", "#80cdc1"], ["Very High", "#008837"]
  ]);
  el("p", "HDI groups: Low < 0.550; Medium 0.550–<0.700; High 0.700–<0.800; Very High ≥ 0.800.", comparison).style.cssText = "font-size:12px;color:#555";

  // Use an ordinal key so repeated source IDs do not merge events.
  const comparisonRecords = records.map((d, key) => ({...d, key}));
  let comparisonSelectedKey = null;

  function locateComparisonEvent(d) {
    comparisonSelectedKey = d.key;
    const located = onSelectEvent(d);
    comparisonSelection.textContent = `${d.country} · ${d.year} · M${showNumber(d.mag, 1)} · HDI ${showNumber(d.hdi, 3)} · ${fmt(d.deaths)} reported deaths. ${located ? "The selected event is outlined on the map below." : "Map coordinates are unavailable for this event."}`;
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
    interpretation.textContent = "";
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
    const withHDI = inRange.filter(d => hdiGroups.includes(d.hdi_group) && Number.isFinite(d.hdi) && d.hdi >= 0 && d.hdi <= 1);
    const observed = withHDI.filter(d => Number.isFinite(d.deaths) && d.deaths >= 0);
    const excludedMagnitude = comparisonRecords.filter(d => d.mag == null).length;
    comparisonStatus.textContent = `Magnitude ${lower.toFixed(1)} ≤ M < ${upper.toFixed(1)}: ${fmt(inRange.length)} records; ${fmt(inRange.length - withHDI.length)} excluded for missing HDI; ${fmt(observed.length)} have reported fatality counts. ${fmt(excludedMagnitude)} records in the full period lack magnitude and cannot enter a range.`;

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
    const lowGroup = summaries.find(summary => summary.group === "Low");
    const veryHighGroup = summaries.find(summary => summary.group === "Very High");
    if (lowGroup.n && veryHighGroup.n) {
      const comparisonWord = lowGroup.median > veryHighGroup.median ? "higher than"
        : lowGroup.median < veryHighGroup.median ? "lower than" : "equal to";
      interpretation.textContent = `For ${lower.toFixed(1)} ≤ magnitude < ${upper.toFixed(1)}, the median is ${d3.format(",.1f")(lowGroup.median)} reported deaths per event in the Low HDI group (${fmt(lowGroup.n)} events), ${comparisonWord} ${d3.format(",.1f")(veryHighGroup.median)} in the Very High HDI group (${fmt(veryHighGroup.n)} events). This is a descriptive association within the selected records. Differences in exposure, earthquake characteristics and reporting can also affect the comparison.`;
    } else {
      interpretation.textContent = "This range has insufficient reported-fatality data to compare medians between the Low and Very High HDI groups. Review the sample sizes for the available groups.";
    }
    const table = el("table", null, comparisonTable);
    table.style.cssText = "border-collapse:collapse;width:100%;font-size:13px;margin:12px 0";
    const header = el("tr", null, el("thead", null, table));
    for (const label of ["HDI group", "All events", "Events with death counts (sample size)", "Events missing death counts", "Median deaths per event"])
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
      .call(d3.axisLeft(y).tickValues([0, 1, 10, 100, 1000, 10000, 100000, 1000000]
        .filter(value => value <= y.domain()[1])).tickFormat(d3.format("~s")));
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
        .attr("fill",hdiColors.get(s.group)).attr("fill-opacity",0.25);
      g.append("line").attr("x1",cx-half).attr("x2",cx+half)
        .attr("y1",y(s.median)).attr("y2",y(s.median)).attr("stroke-width",2.5);
    }
    function eventText(d) {
      return `${d.country}\n${d.location}\nYear: ${d.year}\nMagnitude: ${showNumber(d.mag,1)}\nHDI: ${showNumber(d.hdi,3)} (${d.hdi_group})\nReported deaths: ${fmt(d.deaths)}\nClick or press Enter to select this event on the map.`;
    }
    svg.append("g").selectAll("circle").data(observed).join("circle")
      .attr("cx",d => center(d.hdi_group)+jitter(d.key)*x.bandwidth())
      .attr("cy",d => y(d.deaths)).attr("r",d => d.key===comparisonSelectedKey ? 6 : 4)
      .attr("fill",d => hdiColors.get(d.hdi_group)).attr("fill-opacity",0.65)
      .attr("stroke",d => d.key===comparisonSelectedKey ? "#000" : "white")
      .attr("stroke-width",d => d.key===comparisonSelectedKey ? 2 : 0.5)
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
;
    comparisonChart.append(svg.node());
  }
  minMagnitudeInput.oninput = renderComparison;
  maxMagnitudeInput.oninput = renderComparison;
  renderComparison();


  return root;
}
