// Three sections about who bears the cost of earthquakes:
// 12 — money lost versus lives lost, by HDI group;
// 13 — deaths per million people, by HDI group;
// 14 — a country explorer.
import * as d3 from "d3";
import { hdiGroups, hdiColors } from "./hdi-groups.js";
import { el, sectionShell, inPeriod, barList } from "./earthquake-basics.js";
import "./earthquake-impact.css";

const fmt = d3.format(",.0f");
const short = d3.format(".3~s");
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const known = value => Number.isFinite(value) && value >= 0;
const place = d => d.place || d.location_name || d.country || "Location unavailable";
// SI "G" reads as giga; money reads better as billions.
const money = millions => {
  const dollars = millions * 1e6;
  if (dollars >= 1e9) return `$${d3.format(",.3~r")(dollars / 1e9)} billion`;
  return `$${d3.format(",.3~r")(dollars / 1e6)} million`;
};

// ==================================================
// 12. Money lost versus lives lost
// ==================================================
export function createDamageVsDeaths({ earthquakes }) {
  const section = sectionShell("12 / Who pays, and how", "Rich countries lose money. Poor countries lose lives.",
    "quake-damage-deaths-title", "quake-damage-deaths");
  el("p", "Each earthquake is grouped by its country's HDI in the year it struck. On the left are the people killed; on the right, the reported cost of the damage. The two sides tell opposite stories.", section, "quake-caption quake-basics-intro");

  const events = earthquakes.filter(d => inPeriod(d) && hdiGroups.includes(d.hdi_group));
  const groups = hdiGroups.map(group => {
    const rows = events.filter(d => d.hdi_group === group);
    const both = rows.filter(d => known(d.deaths) && Number.isFinite(d.damage_musd) && d.damage_musd > 0);
    return {
      group,
      deaths: d3.sum(rows, d => known(d.deaths) ? d.deaths : 0),
      damage: d3.sum(rows, d => Number.isFinite(d.damage_musd) && d.damage_musd > 0 ? d.damage_musd : 0),
      damageEvents: rows.filter(d => Number.isFinite(d.damage_musd) && d.damage_musd > 0).length,
      // Deaths per $1 billion, from events that report both, so both sides describe the same earthquakes.
      perBillion: d3.sum(both, d => d.deaths) / (d3.sum(both, d => d.damage_musd) / 1000 || Infinity),
      bothCount: both.length
    };
  });

  const maxDeaths = d3.max(groups, g => g.deaths) || 1;
  const maxDamage = d3.max(groups, g => g.damage) || 1;

  // A two-sided bar chart built from HTML so it reflows on small screens.
  const chart = el("div", null, section, "quake-butterfly");
  chart.setAttribute("role", "list");
  chart.setAttribute("aria-label", "Reported earthquake deaths and reported damage by HDI group, 1990 to 2023");
  const head = el("div", null, chart, "quake-butterfly-row quake-butterfly-heads");
  head.setAttribute("aria-hidden", "true");
  el("span", "← Reported deaths", head, "quake-butterfly-head is-deaths");
  el("span", null, head);
  el("span", "Reported damage (US$) →", head, "quake-butterfly-head is-damage");

  const bars = [];
  for (const g of groups) {
    const row = el("div", null, chart, "quake-butterfly-row");
    row.setAttribute("role", "listitem");
    row.setAttribute("aria-label", `${g.group} HDI: ${fmt(g.deaths)} reported deaths, ${money(g.damage)} reported damage`);
    const deaths = el("div", null, row, "quake-butterfly-side is-deaths");
    const deathBar = el("div", null, deaths, "quake-butterfly-bar");
    const deathValue = el("span", fmt(g.deaths), deaths, "quake-butterfly-value");
    el("span", " deaths", deathValue, "quake-butterfly-unit");
    const label = el("div", `${g.group} HDI`, row, "quake-butterfly-label");
    label.style.color = hdiColors.get(g.group);
    const damage = el("div", null, row, "quake-butterfly-side is-damage");
    const damageBar = el("div", null, damage, "quake-butterfly-bar");
    const damageValue = el("span", money(g.damage), damage, "quake-butterfly-value");
    el("span", " damage", damageValue, "quake-butterfly-unit");
    bars.push([deathBar, g.deaths / maxDeaths], [damageBar, g.damage / maxDamage]);
  }

  // Grow the bars once the chart scrolls into view.
  function grow() {
    chart.classList.toggle("is-instant", reducedMotion());
    for (const [bar, fraction] of bars) bar.style.setProperty("--f", fraction);
  }
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) { grow(); observer.disconnect(); }
  }, { threshold: 0.4 });
  observer.observe(chart);

  const low = groups.find(g => g.group === "Low");
  const veryHigh = groups.find(g => g.group === "Very High");
  const callout = el("div", null, section, "quake-impact-callout");
  const figure = el("p", null, callout, "quake-impact-figure");
  el("strong", `${d3.format(",.0f")(low.perBillion / veryHigh.perBillion)}×`, figure);
  figure.append(` more deaths for every dollar of damage in low-HDI countries than in very-high-HDI countries.`);
  el("p", `For every $1 billion of reported damage, earthquakes in low-HDI countries killed about ${fmt(low.perBillion)} people; in very-high-HDI countries, about ${fmt(veryHigh.perBillion)}. Wealthier countries have more valuable buildings and infrastructure to lose, but those buildings are far more likely to stay standing.`, callout, "quake-caption");

  el("p", `Damage estimates exist for only ${fmt(d3.sum(groups, g => g.damageEvents))} earthquakes and are likely undercounted in poorer countries, where losses are harder to price. The deaths-per-dollar comparison uses only the ${fmt(d3.sum(groups, g => g.bothCount))} earthquakes that report both.`, section, "quake-caption quake-impact-note");
  return section;
}

// ==================================================
// 13. Deaths per million people
// ==================================================
export function createDeathsPerMillion({ earthquakes, countryYears }) {
  const section = sectionShell("13 / A fairer comparison", "How deadly are earthquakes for the people living there?",
    "quake-per-million-title", "quake-per-million");
  el("p", "Totals favor countries with large populations. Dividing deaths by the number of people living in each HDI group gives the average yearly risk for one person.", section, "quake-caption quake-basics-intro");

  // Person-years: each country-year's population (in millions), in its HDI group that year.
  const personYears = d3.rollup(
    countryYears.filter(d => inPeriod(d) && hdiGroups.includes(d.hdi_group) && Number.isFinite(d.pop_total) && d.pop_total > 0),
    rows => d3.sum(rows, d => d.pop_total),
    d => d.hdi_group
  );
  const deadly = earthquakes.filter(d => inPeriod(d) && hdiGroups.includes(d.hdi_group) && known(d.deaths) && d.deaths > 0);
  const worstByGroup = new Map(hdiGroups.map(group =>
    [group, d3.greatest(deadly.filter(d => d.hdi_group === group), d => d.deaths)]));

  const controls = el("div", null, section, "quake-depth-controls");
  const toggleLabel = el("label", null, controls, "quake-depth-same-size");
  const toggle = el("input", null, toggleLabel);
  toggle.type = "checkbox";
  toggleLabel.append(" Leave out each group's single deadliest earthquake");

  const updateBars = barList(section, hdiGroups.map(group => ({ name: `${group} HDI`, color: hdiColors.get(group) })),
    "Earthquake deaths per million people per year, by HDI group");

  const finding = el("p", null, section, "quake-depth-finding");
  finding.setAttribute("aria-live", "polite");
  el("p", "Deaths per million people per year, 1990–2023, using each country's population and HDI group in the year of the earthquake.", section, "quake-caption quake-depth-note");

  function render() {
    const stats = hdiGroups.map(group => {
      const worst = worstByGroup.get(group);
      const deaths = d3.sum(deadly.filter(d => d.hdi_group === group && !(toggle.checked && d === worst)), d => d.deaths);
      return { group, worst, deaths, rate: deaths / (personYears.get(group) || Infinity) };
    });
    const max = d3.max(stats, s => s.rate) || 1;
    updateBars(stats.map(s => ({
      fraction: s.rate / max,
      text: `${d3.format(",.2f")(s.rate)} per million`,
      title: `${s.group} HDI: ${fmt(s.deaths)} reported deaths`
    })));

    const [low, , high, veryHigh] = stats;
    const fullRate = group => d3.sum(deadly.filter(d => d.hdi_group === group), d => d.deaths) /
      (personYears.get(group) || Infinity);
    const smallestDrop = d3.min(stats, s => 1 - s.rate / (fullRate(s.group) || 1));
    finding.textContent = toggle.checked
      ? `Leaving out just one earthquake per group (${stats.map(s => `${s.worst.country} ${s.worst.year}`).join(", ")}) cuts every group's rate by at least ${d3.format(".0%")(smallestDrop)}. A single disaster can define a whole group's record.`
      :`A person in a low-HDI country faced about ${d3.format(".1f")(low.rate / high.rate)} times the yearly risk of someone in a high-HDI country. Very-high-HDI countries rank above high-HDI ones because of a few disasters, such as ${veryHigh.worst.country} ${veryHigh.worst.year}: development lowers risk but doesn't remove it.`;
  }
  toggle.onchange = render;
  render();
  return section;
}

// ==================================================
// 14. Country explorer
// ==================================================
export function createCountryExplorer({ earthquakes, countryYears }) {
  const section = sectionShell("14 / Your turn", "Explore a country's earthquake record",
    "quake-country-explorer-title", "quake-country-explorer");
  el("p", "Type or pick a country to see every earthquake recorded there from 1990 to 2023, the deaths reported, and how its development changed.", section, "quake-caption quake-basics-intro");

  const events = earthquakes.filter(d => inPeriod(d) && d.iso3 && d.country);
  const byCountry = d3.group(events, d => d.iso3);
  const names = new Map([...byCountry].map(([iso3, rows]) => [iso3, rows[0].country]));
  const sortedNames = [...names].sort((a, b) => d3.ascending(a[1], b[1]));
  const isoByName = new Map(sortedNames.map(([iso3, name]) => [name.toLowerCase(), iso3]));

  const picker = el("div", null, section, "quake-country-picker");
  const label = el("label", "Country", picker);
  const input = el("input", null, label);
  input.type = "text";
  input.setAttribute("list", "quake-country-list");
  input.autocomplete = "off";
  input.spellcheck = false;
  const list = el("datalist", null, picker);
  list.id = "quake-country-list";
  for (const [, name] of sortedNames) el("option", null, list).value = name;
  const quick = el("div", null, picker, "quake-country-quick");
  for (const iso3 of ["JPN", "IDN", "HTI", "TUR", "CHL", "USA", "NPL"].filter(code => names.has(code))) {
    const button = el("button", names.get(iso3), quick);
    button.type = "button";
    button.onclick = () => { input.value = names.get(iso3); show(iso3); };
  }
  const message = el("p", null, picker, "quake-country-message");
  message.setAttribute("role", "status");

  const summary = el("dl", null, section, "quake-magnitude-filter-summary quake-country-stats");
  summary.setAttribute("aria-live", "polite");
  const stat = labelText => { const item = el("div", null, summary); el("dt", labelText, item); return el("dd", null, item); };
  const countValue = stat("Earthquakes recorded");
  const deadlyValue = stat("With reported deaths");
  const deathsValue = stat("Total reported deaths");
  const hdiValue = stat("HDI");
  const largestValue = stat("Largest");

  const W = 760, panelH = 110, gap = 48;
  const m = { top: 22, right: 12, bottom: 26, left: 52 };
  const H = m.top + panelH * 2 + gap + m.bottom;
  const years = d3.range(1990, 2024);
  const x = d3.scaleBand().domain(years).range([m.left, W - m.right]).padding(0.18);
  const deathTop = m.top + panelH + gap;
  const svg = d3.create("svg").attr("viewBox", [0, 0, W, H]).attr("class", "quake-yearly-chart").attr("role", "img");
  section.append(svg.node());
  const countGrid = svg.append("g").attr("class", "quake-yearly-grid").attr("transform", `translate(${m.left},0)`);
  const deathGrid = svg.append("g").attr("class", "quake-yearly-grid").attr("transform", `translate(${m.left},0)`);
  svg.append("text").attr("class", "quake-yearly-panel-title").attr("x", m.left).attr("y", m.top - 8).text("Earthquakes per year");
  svg.append("text").attr("class", "quake-yearly-panel-title").attr("x", m.left).attr("y", deathTop - 8).text("Reported deaths per year");
  svg.append("g").attr("class", "quake-yearly-axis").attr("transform", `translate(0,${deathTop + panelH})`)
    .call(d3.axisBottom(x).tickValues(years.filter(y => y % 5 === 0)).tickSizeOuter(0));
  const countBars = svg.append("g").selectAll("rect").data(years).join("rect")
    .attr("class", "quake-yearly-count").attr("x", d => x(d)).attr("width", x.bandwidth());
  const deathBars = svg.append("g").selectAll("rect").data(years).join("rect")
    .attr("class", "quake-yearly-deaths").attr("x", d => x(d)).attr("width", x.bandwidth());
  const countTitles = countBars.append("title");
  const deathTitles = deathBars.append("title");

  const listHeading = el("h3", "Deadliest earthquakes", section, "quake-country-list-heading");
  const deadliestList = el("ol", null, section, "quake-country-deadliest");

  function show(iso3) {
    const rows = byCountry.get(iso3);
    if (!rows) return;
    message.textContent = "";
    const name = names.get(iso3);
    const perYear = new Map(years.map(year => [year, { count: 0, deaths: 0 }]));
    for (const d of rows) {
      const entry = perYear.get(d.year);
      entry.count += 1;
      if (known(d.deaths)) entry.deaths += d.deaths;
    }
    const withDeaths = rows.filter(d => known(d.deaths) && d.deaths > 0).sort((a, b) => b.deaths - a.deaths);
    const largest = d3.greatest(rows.filter(d => Number.isFinite(d.mag)), d => d.mag);
    const hdiRows = countryYears.filter(d => d.iso3 === iso3 && Number.isFinite(d.hdi) && inPeriod(d))
      .sort((a, b) => a.year - b.year);

    countValue.textContent = fmt(rows.length);
    deadlyValue.textContent = fmt(withDeaths.length);
    deathsValue.textContent = fmt(d3.sum(withDeaths, d => d.deaths));
    hdiValue.textContent = hdiRows.length
      ? `${d3.format(".3f")(hdiRows[0].hdi)} (${hdiRows[0].year}) → ${d3.format(".3f")(hdiRows.at(-1).hdi)} (${hdiRows.at(-1).year})`
      : "Unavailable";
    largestValue.textContent = largest ? `M${d3.format(".1f")(largest.mag)}, ${largest.year}` : "Unknown";

    const yCount = d3.scaleLinear().domain([0, d3.max(perYear.values(), v => v.count) || 1]).nice()
      .range([m.top + panelH, m.top]);
    const yDeaths = d3.scaleLinear().domain([0, d3.max(perYear.values(), v => v.deaths) || 1]).nice()
      .range([deathTop + panelH, deathTop]);
    const grid = y => d3.axisLeft(y).ticks(3).tickFormat(short).tickSize(-(W - m.left - m.right));
    const t = svg.transition().duration(reducedMotion() ? 0 : 450).ease(d3.easeCubicOut);
    countGrid.transition(t).call(grid(yCount)).call(g => g.select(".domain").remove());
    deathGrid.transition(t).call(grid(yDeaths)).call(g => g.select(".domain").remove());
    countBars.transition(t)
      .attr("y", d => yCount(perYear.get(d).count))
      .attr("height", d => yCount(0) - yCount(perYear.get(d).count));
    deathBars.transition(t)
      .attr("y", d => yDeaths(perYear.get(d).deaths))
      .attr("height", d => yDeaths(0) - yDeaths(perYear.get(d).deaths));
    countTitles.text(d => `${d}: ${fmt(perYear.get(d).count)} earthquakes`);
    deathTitles.text(d => `${d}: ${fmt(perYear.get(d).deaths)} reported deaths`);
    svg.attr("aria-label", `${name}: earthquakes and reported deaths per year, 1990 to 2023`);

    listHeading.textContent = `Deadliest earthquakes in ${name}`;
    deadliestList.replaceChildren();
    if (!withDeaths.length) el("li", "No deaths reported for earthquakes in this period.", deadliestList, "is-empty");
    for (const d of withDeaths.slice(0, 5)) {
      const item = el("li", null, deadliestList);
      el("strong", `${fmt(d.deaths)} deaths`, item);
      el("span", ` · ${place(d)} · ${d.year} · M${Number.isFinite(d.mag) ? d3.format(".1f")(d.mag) : "?"}`, item);
    }
  }

  function fromInput() {
    const iso3 = isoByName.get(input.value.trim().toLowerCase());
    if (iso3) show(iso3);
    else if (input.value.trim()) message.textContent = "No earthquakes recorded for that name. Pick a country from the list.";
  }
  input.addEventListener("change", fromInput);
  input.addEventListener("input", () => {
    if (isoByName.has(input.value.trim().toLowerCase())) fromInput();
  });

  const start = names.has("JPN") ? "JPN" : sortedNames[0][0];
  input.value = names.get(start);
  show(start);
  return section;
}
