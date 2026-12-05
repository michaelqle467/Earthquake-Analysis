import "./earthquake-story.css";
import earthquakesUrl from "../../data/earthquakes_master.csv?url";
import countryYearUrl from "../../data/country_year.csv?url";
import bordersUrl from "../../data/countries.geojson?url";

const app = document.querySelector("#app");

// Refresh opens the story at the top. Links from another page still honor their anchors.
if (performance.getEntriesByType("navigation")[0]?.type === "reload") {
  const previousRestoration = history.scrollRestoration;
  history.scrollRestoration = "manual";
  if (location.hash) {
    history.replaceState(history.state, "", location.pathname + location.search);
  }
  window.scrollTo(0, 0);

  window.addEventListener("pageshow", () => {
    requestAnimationFrame(() => {
      history.scrollRestoration = previousRestoration;
    });
  }, { once: true });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const opening = element("article", "quake-story");
const title = element("section", "quake-scene quake-title");
const startLink = element("a", null, "Scroll to begin ↓");
startLink.href = "#quake-damage";
title.append(
  element("p", "quake-kicker", "1990–2023"),
  element("h1", null, "The Impact of Earthquake Inequality"),
  startLink
);
opening.append(title);

const progress = element("div", "quake-page-progress");
progress.setAttribute("role", "progressbar");
progress.setAttribute("aria-label", "Page reading progress");
progress.setAttribute("aria-valuemin", "0");
progress.setAttribute("aria-valuemax", "100");
const fill = element("span");
progress.append(fill);

const storyStatus = element("p", "quake-load-status", "Loading earthquake data…");
storyStatus.id = "quake-damage";
storyStatus.setAttribute("role", "status");
app.replaceChildren(progress, opening, storyStatus);

let progressFrame;
function updateProgress() {
  const distance = document.documentElement.scrollHeight - window.innerHeight;
  const fraction = distance > 0 ? Math.max(0, Math.min(1, window.scrollY / distance)) : 0;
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

let observer;
let timelapse;
let disposed = false;

async function loadStory() {
  try {
    const [d3, { createEarthquakeStory }] = await Promise.all([
      import("d3"),
      import("./earthquake-story.js")
    ]);
    const [earthquakes, countryYears, borders] = await Promise.all([
      d3.csv(earthquakesUrl, d3.autoType),
      d3.csv(countryYearUrl, d3.autoType),
      d3.json(bordersUrl)
    ]);
    if (disposed) return;

    const story = createEarthquakeStory({ earthquakes, countryYears, borders });
    const panel = element("section", "quake-world-panel");
    const mapStatus = element("p", "quake-load-status", "Preparing the map…");
    mapStatus.setAttribute("role", "status");
    panel.append(
      element("p", "quake-kicker", "06 / The global record"),
      element("h2", null, "A timelapse of earthquakes, 1990–2023"),
      mapStatus
    );

    story.element.prepend(title);
    opening.replaceWith(story.element);
    storyStatus.replaceWith(panel);
    story.animate();
    if (location.hash === "#quake-damage") {
      document.getElementById("quake-damage")?.scrollIntoView();
    }

    async function loadExploreSections() {
      observer?.disconnect();
      try {
        const [{ createTimelapse }, { createHDIIntro }, { createHDIComparison }] = await Promise.all([
          import("./timelapse.js"),
          import("./hdi-intro.js"),
          import("./hdi-comparison.js")
        ]);
        if (disposed) return;
        timelapse = createTimelapse({ earthquakes, countryYears, borders });
        const intro = createHDIIntro({ countryYears, earthquakes });
        const comparison = createHDIComparison({
          earthquakes,
          onSelectEvent: event => timelapse.selectEvent(event)
        });
        mapStatus.replaceWith(timelapse.element);
        panel.after(intro, comparison);
        if (location.hash === "#hdi-comparison-chart") {
          document.getElementById("hdi-comparison-chart")?.scrollIntoView();
        }
      } catch (error) {
        mapStatus.textContent = "The interactive map and comparison couldn’t load.";
        console.error(error);
      }
    }

    if (location.hash === "#hdi-comparison-chart") {
      void loadExploreSections();
    } else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) void loadExploreSections();
      }, { rootMargin: "1000px 0px" });
      observer.observe(panel);
    }
  } catch (error) {
    storyStatus.textContent = "The earthquake data couldn’t load.";
    console.error(error);
  }
}

const startupFrame = requestAnimationFrame(() => {
  setTimeout(() => {
    if (!disposed) void loadStory();
  }, 0);
});

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    disposed = true;
    cancelAnimationFrame(startupFrame);
    observer?.disconnect();
    timelapse?.destroy();
    resizeObserver.disconnect();
    window.removeEventListener("scroll", scheduleProgress);
    window.removeEventListener("resize", scheduleProgress);
    if (progressFrame != null) cancelAnimationFrame(progressFrame);
  });
}
