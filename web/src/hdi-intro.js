import { hdiGroups, hdiColors } from "./hdi-groups.js";

const bands = [
  { upper: 0.550, label: "Below 0.550" },
  { upper: 0.700, label: "0.550 to below 0.700" },
  { upper: 0.800, label: "0.700 to below 0.800" },
  { upper: Infinity, label: "0.800 and above" }
];

export function selectHDISnapshot(rows) {
  const years = new Map();
  for (const { iso3, country, year, hdi } of rows) {
    if (!iso3 || !country || !Number.isInteger(year) ||
        !Number.isFinite(hdi) || hdi < 0 || hdi > 1) continue;
    if (!years.has(year)) years.set(year, new Map());
    years.get(year).set(iso3, { country, hdi });
  }
  return [...years].sort(([yearA, a], [yearB, b]) => b.size - a.size || yearB - yearA)[0];
}

export function createHDIIntro({ countryYears, earthquakes }) {
  const section = document.createElement("section");
  section.className = "quake-story quake-scene quake-hdi-intro";
  section.setAttribute("aria-labelledby", "quake-hdi-intro-title");
  function add(parent, tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    parent.append(node);
    return node;
  }

  add(section, "p", "06 / Understanding development", "quake-kicker");
  add(section, "h2", "What is HDI?").id = "quake-hdi-intro-title";
  add(section, "p", "The Human Development Index (HDI) summarizes health, education and income on a scale from 0 to 1. Higher values indicate higher human development.", "quake-caption quake-hdi-definition");

  const countrySnapshot = selectHDISnapshot(countryYears);
  const snapshot = countrySnapshot ?? selectHDISnapshot(earthquakes);
  if (snapshot) {
    const [year, countries] = snapshot;
    const coverage = countrySnapshot ? "countries" : "countries with HDI in the earthquake records";
    add(section, "p", `${year} · ${countries.size} ${coverage}. Select a group to explore.`, "quake-caption quake-hdi-hint");
    const choices = add(section, "div", null, "quake-hdi-choices");
    const chart = add(section, "div", null, "quake-hdi-bars");
    chart.id = "quake-hdi-country-bars";
    chart.hidden = true;

    const groups = hdiGroups.map(() => []);
    for (const row of countries.values()) {
      groups[bands.findIndex(band => row.hdi < band.upper)].push(row);
    }

    const buttons = hdiGroups.map((group, index) => {
      const button = add(choices, "button", null, "quake-hdi-choice");
      button.type = "button";
      button.style.setProperty("--hdi-color", hdiColors.get(group));
      button.setAttribute("aria-controls", chart.id);
      button.setAttribute("aria-expanded", "false");
      add(button, "strong", `${group} HDI`);
      add(button, "span", bands[index].label);
      const count = groups[index].length;
      const countLabel = `${count} ${count === 1 ? "country" : "countries"}`;
      const tooltip = add(button, "span", countLabel, "quake-hdi-count");
      tooltip.id = `quake-hdi-count-${index}`;
      tooltip.setAttribute("role", "tooltip");
      button.setAttribute("aria-describedby", tooltip.id);
      button.addEventListener("keydown", event => {
        if (event.key === "Escape") tooltip.hidden = true;
      });
      button.addEventListener("pointerenter", () => { tooltip.hidden = false; });
      button.addEventListener("focus", () => { tooltip.hidden = false; });
      button.addEventListener("click", () => {
        const opening = button.getAttribute("aria-expanded") === "false";
        buttons.forEach(choice => choice.setAttribute("aria-expanded", String(opening && choice === button)));
        chart.replaceChildren();
        chart.hidden = !opening;
        if (!opening) return;

        add(chart, "h3", `${group} HDI · ${countLabel}`);
        const rows = groups[index].sort((a, b) => b.hdi - a.hdi || a.country.localeCompare(b.country));
        if (!rows.length) {
          add(chart, "p", "No country scores in this group for the selected year.");
          return;
        }

        const axis = add(chart, "div", null, "quake-hdi-bar-axis");
        axis.setAttribute("aria-hidden", "true");
        for (const label of ["0", "HDI · 0.5", "1"]) add(axis, "span", label);
        const list = add(chart, "ol", null, "quake-hdi-country-list");
        list.setAttribute("role", "list");
        for (const [rowIndex, { country, hdi }] of rows.entries()) {
          const item = add(list, "li", null, "quake-hdi-country-row");
          add(item, "span", country);
          const track = add(item, "span", null, "quake-hdi-bar-track");
          track.setAttribute("aria-hidden", "true");
          const bar = add(track, "span");
          bar.style.setProperty("--quake-bar-delay", `${Math.min(rowIndex * 14, 126)}ms`);
          bar.style.width = `${hdi * 100}%`;
          bar.style.backgroundColor = hdiColors.get(group);
          add(item, "span", hdi.toFixed(3));
        }
      });
      return button;
    });
  } else {
    add(section, "p", "Country HDI scores are unavailable in the loaded data.");
  }

  return section;
}
