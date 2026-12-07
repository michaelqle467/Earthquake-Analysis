import "@fontsource/anton/latin-400.css";
import "./earthquake-story.css";
import earthquakesUrl from "../../data/earthquakes_master.csv?url";
import countryYearUrl from "../../data/country_year.csv?url";
import bordersUrl from "../../data/countries.geojson?url";
// Only the magnitude histogram uses these: the rest of the story keeps to the M5.5+ catalog.
import smallQuakesUrl from "../../data/earthquakes_below_m5.5.csv?url";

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

function createAboutProject(revealSequence) {
  const section = element("section", "quake-story quake-scene quake-about");
  const heading = element("h2", null, "About the Project");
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
  const goal = element("p", "quake-caption");
  goal.append(element("strong", null, "Goal"), document.createTextNode(
    "Build an interactive visualization exploring inequality in the human impact of earthquakes worldwide."
  ));
  overview.append(goal);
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
  dataSources.append(element("h3", null, "Data Sources"), sources);
  const projectCredits = element("div");
  projectCredits.append(
    element("h3", null, "Built With"),
    element("p", "quake-caption", "The website uses JavaScript, HTML, and CSS. D3.js powers the visualizations, GSAP handles scroll animations, and Vite builds the site. Python prepares the datasets.")
  );

  const teamHeading = element("h3", null, "Project Team");
  const course = element("p", "quake-caption",
  "UC Berkeley MIDS · DATASCI 209: Data Visualization");
  course.append(document.createElement("br"), "Instructor: Andrew Reagan, PhD");
  const team = element("ul", "quake-caption quake-about-team");
  for (const [name, email] of [
    ["Nyle Arora", "nna9298@berkeley.edu"],
    ["Emily Mader", "emilymader@berkeley.edu"],
    ["Michael Le", "michael_le1@berkeley.edu"],
    ["Nolan Nguyen-Tran", "nolannguyentran@berkeley.edu"]
  ]) {
    const item = element("li", null, name + " · ");
    const link = element("a", null, email);
    link.href = "mailto:" + email;
    item.append(link);
    team.append(item);
  }

  projectCredits.append(teamHeading, course, team);
  credits.append(dataSources, projectCredits);
  content.append(heading, overview, credits);
  section.append(content);
  revealSequence(overview, [...overview.children, dataSources, projectCredits]);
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
  "The Human Cost",
  "The Earthquakes Themselves",
  "How Development Changes the Outcome"
].map(createChapter);

const opening = element("article", "quake-story");
const title = element("section", "quake-scene quake-title");
const startLink = element("a", null, "Scroll to begin ↓");
startLink.href = "#chapter-1";
const titleText = element("div", "quake-title-text");
titleText.append(
  element("h1", null, "Where an Earthquake Hits Decides Its Tragedy"),
  element("p", "quake-title-sub", "Earthquakes and Human Development, 1990–2023"),
  element("p", "quake-caption quake-title-team", "Nyle Arora, Emily Mader, Michael Le, Nolan Nguyen-Tran"),
  startLink
);
// Fault-line logo from the presentation deck: land and water cut by a crack.
const logo = document.createElementNS("http://www.w3.org/2000/svg", "svg");
logo.setAttribute("class", "quake-title-logo");
logo.setAttribute("viewBox", "1095 20 850 932");
logo.setAttribute("aria-hidden", "true");
logo.innerHTML = `
  <path fill="#b9d7f2" d="M1095 950 L1210 340 L1380 145 L1580 70 L1940 22 L1940 950 Z"/>
  <path fill="#a3b694" d="M1197 412 L1210 340 L1380 145 L1580 70 L1940 22 L1940 252 L1810 285 L1750 318 L1625 335 L1410 385 L1355 378 Z"/>
  <path fill="#a3b694" d="M1530 705 L1590 705 L1795 635 L1940 680 L1940 950 L1680 950 Z"/>
  <path fill="#e86c45" d="M1095 950 L1235 700 L1330 690 L1395 697 L1460 830 L1530 950 Z"/>
  <path fill="#14295e" d="M1795 42 L1665 95 L1695 130 L1565 205 L1612 278 L1408 385 L1438 465 L1545 568 L1405 680 L1370 765 L1460 830 L1530 950 L1675 950 L1635 905 L1505 822 L1590 705 L1635 545 L1520 485 L1505 395 L1680 278 L1625 208 L1735 130 L1700 100 Z"/>`;
title.append(titleText, logo);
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
      element("h2", null, "A Timelapse of Earthquakes, 1990–2023"),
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
          { createYearlyPattern, createDepthImpact }, { createQuakePair },
          { createDamageVsDeaths, createDeathsPerMillion, createCountryExplorer }, { revealSequence },
          smallQuakes
        ] = await Promise.all([
          import("./timelapse.js"),
          import("./hdi-intro.js"),
          import("./hdi-comparison.js"),
          import("./magnitude-filter.js"),
          import("./earthquake-basics.js"),
          import("./quake-pair.js"),
          import("./earthquake-impact.js"),
          import("./scroll-reveal.js"),
          import("d3").then(d3 => d3.csv(smallQuakesUrl, d3.autoType)).catch(() => [])
        ]);
        if (disposed) return;
        timelapse = createTimelapse({ earthquakes, countryYears, borders });
        const intro = createHDIIntro({ countryYears, earthquakes });
        const comparison = createHDIComparison({
          earthquakes,
          onSelectEvent: event => timelapse.selectEvent(event),
          onClearEvent: () => timelapse.clearSelection()
        });
        mapStatus.replaceWith(timelapse.element);
        panel.after(
          createMagnitudeFilter({ earthquakes: [...smallQuakes, ...earthquakes] }), createYearlyPattern({ earthquakes }),
          createDepthImpact({ earthquakes }),
          chapters[2], intro, createQuakePair({ earthquakes, borders }), comparison,
          createDamageVsDeaths({ earthquakes }),
          createDeathsPerMillion({ earthquakes, countryYears }), story.trend,
          createCountryExplorer({ earthquakes, countryYears }), createAboutProject(revealSequence));
        // Section 05 was placed after the story's scroll triggers were set up.
        story.placed();
        if (location.hash === "#hdi-comparison-chart") {
          document.getElementById("hdi-comparison-chart")?.scrollIntoView();
        }
      } catch (error) {
        mapStatus.textContent = "The interactive map and comparison couldn’t load.";
        if (!story.trend.isConnected) panel.after(chapters[2], story.trend);
        story.placed();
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
