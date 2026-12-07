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

function createAboutProject() {
  const section = element("section", "quake-story quake-scene quake-about");
  const heading = element("h2", null, "About the project");
  heading.id = "quake-about-title";
  section.setAttribute("aria-labelledby", heading.id);

  const content = element("div", "quake-about-content");
  const overview = element("div", "quake-about-overview");
  const question = element("div", "quake-about-question");
  question.append(
    element("p", "quake-kicker", "Core question"),
    element("p", null, "Why do earthquakes with similar physical characteristics lead to very different human consequences?")
  );
  overview.append(question);
  for (const [label, text] of [
    ["Goal", "Build an interactive visualization exploring inequality in the human impact of earthquakes worldwide."],
    ["Geographic exploration", "Users can explore earthquakes on a map."]
  ]) {
    const paragraph = element("p", "quake-caption");
    paragraph.append(element("strong", null, label), document.createTextNode(text));
    overview.append(paragraph);
  }
  overview.append(element("p", "quake-caption",
    "We hope our intended users will gain better insights to potential human consequences and countries most prone to earthquakes and their drastic aftermath. Specifically, exploring how Human Development Index (HDI) could have an impact on earthquake consequences. In particular, we aim to design the visual to help aid in advocating and developing better disaster prevention policies, emergency responses, and educating the public."
  ));

  const sources = element("ul", "quake-caption quake-about-sources");
  for (const [name, url, description] of [
    ["USGS Earthquake Catalog", "https://earthquake.usgs.gov/earthquakes/search/", "Earthquake dates, locations, and magnitudes"],
    ["NOAA NCEI Significant Earthquake Database", "https://www.ncei.noaa.gov/products/natural-hazards/tsunamis-earthquakes-volcanoes/earthquakes", "Significant events and reported deaths, injuries, and economic damage"],
    ["UNDP Human Development Report 2025 data", "https://hdr.undp.org/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv", "Country-level HDI by year"],
    ["World Bank GDP", "https://data.worldbank.org/indicator/NY.GDP.MKTP.CD", "Country GDP in current US dollars"],
    ["Natural Earth", "https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries-2/", "Country boundaries"],
    ["U.S. Atlas", "https://github.com/topojson/us-atlas/tree/v3.0.1", "U.S. state boundaries from Census Bureau data"]
  ]) {
    const item = element("li");
    const link = element("a", null, name);
    link.href = url;
    item.append(link, element("span", "quake-about-source-note", description));
    sources.append(item);
  }
  const credits = element("div", "quake-about-credits");
  const dataSources = element("div");
  dataSources.append(element("h3", null, "Data sources"), sources);
  const projectCredits = element("div");
  projectCredits.append(
    element("h3", null, "Built with"),
    element("p", "quake-caption", "The website uses JavaScript, HTML, and CSS. D3.js powers the visualizations, GSAP handles scroll animations, and Vite builds the site. Python prepares the datasets.")
  );

  const teamHeading = element("h3", null, "Project team");
  const team = element("ul", "quake-caption quake-about-team");
  for (const name of ["Nyle Arora", "Emily Mader", "Michael Le", "Nolan Nguyen-Tran"]) {
    team.append(element("li", null, name));
  }

  projectCredits.append(teamHeading, team);
  credits.append(dataSources, projectCredits);
  content.append(heading, overview, credits);
  section.append(content);
  return section;
}

// A full-screen title page that opens each chapter.
function createChapter(name, index) {
  const number = ["I.", "II.", "III."][index];
  const section = element("section", "quake-chapter");
  section.id = "chapter-" + (index + 1);
  const heading = element("h2");
  heading.id = section.id + "-title";
  section.setAttribute("aria-labelledby", heading.id);
  heading.append(element("span", "quake-sr", "Chapter "), element("span", "quake-chapter-number", number),
    element("span", "quake-sr", " "), element("span", null, name));
  section.append(heading);
  return section;
}
const chapters = [
  "The human cost",
  "The earthquakes themselves",
  "How development changes the outcome"
].map(createChapter);

const opening = element("article", "quake-story");
const title = element("section", "quake-scene quake-title");
const startLink = element("a", null, "Scroll to begin ↓");
startLink.href = "#chapter-1";
title.append(
  element("p", "quake-kicker", "1990–2023"),
  element("h1", null, "Where an Earthquake Hits Decides Who Dies"),
  startLink
);
opening.append(title, chapters[0]);

const progress = element("div", "quake-page-progress");
progress.setAttribute("role", "progressbar");
progress.setAttribute("aria-label", "Page reading progress");
progress.setAttribute("aria-valuemin", "0");
progress.setAttribute("aria-valuemax", "100");
const fill = element("span");
progress.append(fill);

const storyStatus = element("p", "quake-load-status", "Loading earthquake data…");
storyStatus.id = "quake-deaths";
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
      element("h2", null, "A timelapse of earthquakes, 1990–2023"),
      mapStatus
    );

    story.element.prepend(title, chapters[0]);
    opening.replaceWith(story.element);
    storyStatus.replaceWith(chapters[1], panel);
    story.animate();
    if (location.hash === "#quake-deaths") {
      document.getElementById("quake-deaths")?.scrollIntoView();
    }

    async function loadExploreSections() {
      observer?.disconnect();
      try {
        const [
          { createTimelapse }, { createHDIIntro }, { createHDIComparison }, { createMagnitudeFilter },
          { createYearlyPattern, createDepthImpact },
          { createDamageVsDeaths, createDeathsPerMillion, createCountryExplorer }
        ] = await Promise.all([
          import("./timelapse.js"),
          import("./hdi-intro.js"),
          import("./hdi-comparison.js"),
          import("./magnitude-filter.js"),
          import("./earthquake-basics.js"),
          import("./earthquake-impact.js")
        ]);
        if (disposed) return;
        timelapse = createTimelapse({ earthquakes, countryYears, borders });
        const intro = createHDIIntro({ countryYears, earthquakes });
        const comparison = createHDIComparison({
          earthquakes,
          onSelectEvent: event => timelapse.selectEvent(event)
        });
        mapStatus.replaceWith(timelapse.element);
        panel.after(
          createMagnitudeFilter({ earthquakes }), createYearlyPattern({ earthquakes }),
          createDepthImpact({ earthquakes }),
          chapters[2], intro, comparison, createDamageVsDeaths({ earthquakes }),
          createDeathsPerMillion({ earthquakes, countryYears }), story.trend,
          createCountryExplorer({ earthquakes, countryYears }), createAboutProject());
        // Section 05's scroll animation was measured before it was placed.
        story.refresh();
        if (location.hash === "#hdi-comparison-chart") {
          document.getElementById("hdi-comparison-chart")?.scrollIntoView();
        }
      } catch (error) {
        mapStatus.textContent = "The interactive map and comparison couldn’t load.";
        if (!story.trend.isConnected) panel.after(chapters[2], story.trend);
        story.refresh();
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
