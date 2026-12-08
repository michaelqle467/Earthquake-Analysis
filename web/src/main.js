import "@fontsource/anton/latin-400.css";
import "./earthquake-story.css";
import coverArtUrl from "./quake-cover-art.png?url";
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
// Closing page in the chapter style, before About the Project.
function createClosing() {
  const section = element("section", "quake-chapter quake-closing");
  const heading = element("h2", null, "Thank You");
  heading.id = "closing-title";
  section.setAttribute("aria-labelledby", heading.id);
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
const titleHeading = element("h1", null, "Where an Earthquake Hits Decides Its Tragedy");
const titleText = element("div", "quake-title-text");
titleText.append(
  element("p", "quake-title-sub", "Earthquakes and Human Development, 1990–2023"),
  element("p", "quake-caption quake-title-team", "Nyle Arora, Emily Mader, Michael Le, Nolan Nguyen-Tran"),
  startLink
);
// Use the original cover art and clip away the surrounding slide.
const svgNS = "http://www.w3.org/2000/svg";
const logo = document.createElementNS(svgNS, "svg");
logo.setAttribute("class", "quake-title-logo");
logo.setAttribute("viewBox", "998 103 640 745");
logo.setAttribute("preserveAspectRatio", "none");
logo.setAttribute("aria-hidden", "true");
logo.innerHTML = `
  <defs>
    <clipPath id="quake-title-rock-edge">
      <path d="M1086 340 L1216 187 L1378 129 L1637 104 L1637 847 L999 847 L1100 625 L1086 395 Z"/>
    </clipPath>
  </defs>`;
const coverImage = document.createElementNS(svgNS, "image");
coverImage.setAttribute("href", coverArtUrl);
coverImage.setAttribute("width", "1672");
coverImage.setAttribute("height", "941");
coverImage.setAttribute("clip-path", "url(#quake-title-rock-edge)");
logo.append(coverImage);
// Match the two pale-blue facets without extending the silhouette.
const blueFacets = document.createElementNS(svgNS, "path");
blueFacets.setAttribute("fill", "#bfd9e8");
blueFacets.setAttribute("d", [
  "M1086 395 L1186 373 L1229 378 L1252 441 L1340 520 L1228 608 L1221 625 L1163 619 L1100 625 Z",
  "M1303 387 L1388 340 L1493 327 L1543 298 L1637 275 L1637 608 L1527 577 L1385 626 L1343 629 L1378 605 L1407 501 L1312 455 Z"
].join(" "));
blueFacets.setAttribute("clip-path", "url(#quake-title-rock-edge)");
logo.append(blueFacets);
const titleArt = element("div", "quake-title-art");
titleArt.append(logo);
title.append(titleHeading, titleArt, titleText);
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
          { createDamageVsDeaths, createDeathsPerMillion, createCountryExplorer }, { revealSequence }
        ] = await Promise.all([
          import("./timelapse.js"),
          import("./hdi-intro.js"),
          import("./hdi-comparison.js"),
          import("./magnitude-filter.js"),
          import("./earthquake-basics.js"),
          import("./quake-pair.js"),
          import("./earthquake-impact.js"),
          import("./scroll-reveal.js")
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
          createMagnitudeFilter({ earthquakes }), createYearlyPattern({ earthquakes }),
          createDepthImpact({ earthquakes }),
          chapters[2], intro, createQuakePair({ earthquakes, borders }), comparison,
          createDamageVsDeaths({ earthquakes }),
          createDeathsPerMillion({ earthquakes, countryYears }), story.trend,
          createCountryExplorer({ earthquakes, countryYears }), createClosing(), createAboutProject(revealSequence));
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
