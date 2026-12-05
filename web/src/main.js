// Loads the files built by pipeline/build_dataset.py, then draws the dashboard.
import * as d3 from "d3";
import { createHDIComparison } from "./hdi-comparison.js";
import { createHDIIntro } from "./hdi-intro.js";
import { createTimelapse } from "./timelapse.js";
import { createEarthquakeStory } from "./earthquake-story.js";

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
  const story = createEarthquakeStory({ earthquakes, countryYears, borders });
  const timelapse = createTimelapse({ earthquakes, countryYears, borders });
  const panel = document.createElement("section");
  panel.className = "quake-world-panel";
  const kicker = document.createElement("p");
  kicker.className = "quake-kicker";
  kicker.textContent = "06 / The global record";
  const heading = document.createElement("h2");
  heading.textContent = "A timelapse of earthquakes, 1990–2023";
  panel.append(kicker, heading, timelapse.element);
  const progress = document.createElement("div");
  progress.className = "quake-page-progress";
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-label", "Page reading progress");
  progress.setAttribute("aria-valuemin", "0");
  progress.setAttribute("aria-valuemax", "100");
  const fill = document.createElement("span");
  progress.append(fill);
  const intro = createHDIIntro({ countryYears, earthquakes });
  const comparison = createHDIComparison({ earthquakes, onSelectEvent: event => timelapse.selectEvent(event) });
  app.replaceChildren(progress, story.element, panel, intro, comparison);
  let progressFrame;
  function updateProgress() {
    const distance = document.documentElement.scrollHeight - window.innerHeight;
    const fraction = distance > 0 ? Math.max(0, Math.min(1, window.scrollY / distance)) : 1;
    fill.style.transform = `scaleX(${fraction})`;
    progress.setAttribute("aria-valuenow", String(Math.round(fraction * 100)));
    progressFrame = null;
  }
  function scheduleProgress() {
    if (progressFrame == null) progressFrame = requestAnimationFrame(updateProgress);
  }
  window.addEventListener("scroll", scheduleProgress, { passive: true });
  window.addEventListener("resize", scheduleProgress);
  const resizeObserver = new ResizeObserver(scheduleProgress);
  resizeObserver.observe(app);
  updateProgress();
  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      timelapse.destroy();
      resizeObserver.disconnect();
      window.removeEventListener("scroll", scheduleProgress);
      window.removeEventListener("resize", scheduleProgress);
      if (progressFrame != null) cancelAnimationFrame(progressFrame);
    });
  }
  story.animate();
} catch (error) {
  app.textContent = `Could not load the dashboard: ${error.message}`;
  throw error;
}
