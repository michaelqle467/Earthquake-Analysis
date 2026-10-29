// Loads the files built by pipeline/build_dataset.py, then draws the dashboard.
import * as d3 from "d3";
import { createDashboard } from "./dashboard.js";

// "?url" tells Vite to publish these files with the site and give back their web address
import earthquakesUrl from "../../data/earthquakes_master.csv?url";
import countryYearUrl from "../../data/country_year.csv?url";
import bordersUrl from "../../data/countries.geojson?url";

const app = document.querySelector("#app");
app.textContent = "Loading data…";

try {
  const [earthquakes, countryYears, borders] = await Promise.all([
    d3.csv(earthquakesUrl, d3.autoType),
    d3.csv(countryYearUrl, d3.autoType),
    d3.json(bordersUrl)
  ]);
  app.replaceChildren(createDashboard({ earthquakes, countryYears, borders }));
} catch (error) {
  app.textContent = `Could not load the dashboard: ${error.message}`;
  throw error;
}
