import * as d3 from "d3";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "./earthquake-story.css";

gsap.registerPlugin(ScrollTrigger);

const whole = d3.format(",.0f");
const dollars = value => "$" + whole(value);
const valid = value => Number.isFinite(value);
const label = event => [event.place || event.location_name || event.country,
  typeof event.time === "string" && /^\d{4}-\d{2}-\d{2}/.test(event.time) ? event.time.slice(0, 10) : event.year]
  .filter(Boolean).join(" · ");

export function createEarthquakeStory({ earthquakes, countryYears, borders }) {
  const events = earthquakes.filter(d => valid(d.year) && d.year >= 1990 && d.year <= 2023);
  const highest = field => d3.greatest(events.filter(d => valid(d[field]) && d[field] > 0), d => d[field]);
  const costliest = highest("damage_musd");
  const deadliest = highest("deaths");
  const story = d3.create("article").attr("class", "quake-story");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const counters = [];
  let drawMap;

  function scene(name) {
    return story.append("section").attr("class", "quake-scene " + name);
  }

  function statistic(id, heading, event, value, format) {
    const section = scene("quake-stat").attr("id", id);
    section.append("h2").text(heading);
    if (!event) {
      section.append("p").text("No reported value is available in the dataset.");
      return;
    }
    const number = section.append("p").attr("class", "quake-number");
    number.append("span").attr("class", "quake-sr").text(format(value));
    const display = number.append("span").attr("aria-hidden", "true").text(format(value));
    section.append("p").attr("class", "quake-caption").text(label(event));
    counters.push({ section: section.node(), display, value, format });
  }

  statistic("quake-deaths", "The highest reported death toll from a single earthquake",
    deadliest, deadliest?.deaths, whole);
  statistic("quake-damage", "The highest reported damage from a single earthquake",
    costliest, costliest?.damage_musd * 1e6, dollars);

  const largest = d3.greatest(events.filter(event => valid(event.mag)), (a, b) =>
    d3.ascending(a.mag, b.mag) ||
    d3.ascending(valid(a.deaths) ? a.deaths : -1, valid(b.deaths) ? b.deaths : -1));
  const epicenter = scene("quake-epicenter");
  epicenter.append("h2").text("The strongest recorded earthquake");
  if (largest) {
    epicenter.append("p").attr("class", "quake-caption").text(label(largest));
    epicenter.append("p").attr("class", "quake-caption")
      .text(valid(largest.deaths) ? `${whole(largest.deaths)} reported deaths` : "Death toll unavailable");
    epicenter.append("p").attr("class", "quake-magnitude")
      .text(valid(largest.mag) ? `Magnitude ${d3.format(".1f")(largest.mag)}` : "Magnitude unavailable");
  }

  if (largest && valid(largest.longitude) && valid(largest.latitude) &&
      Math.abs(largest.longitude) <= 180 && Math.abs(largest.latitude) <= 90) {
    const point = [largest.longitude, largest.latitude];
    const features = borders?.features ?? [];
    const country = largest.iso3 && features.find(feature => feature.properties?.iso3 === largest.iso3);
    const projection = d3.geoAzimuthalEquidistant()
      .rotate([-point[0], -point[1]]).translate([400, 225]).clipAngle(89);
    if (country && d3.geoDistance(d3.geoCentroid(country), point) < Math.PI / 3) {
      projection.fitExtent([[45, 30], [755, 420]], {
        type: "GeometryCollection",
        geometries: [country.geometry, { type: "Point", coordinates: point }]
      });
    } else {
      projection.scale(1150);
    }
    const svg = epicenter.append("svg").attr("viewBox", "0 0 800 450")
      .attr("role", "img").attr("aria-label", "Map of the recorded epicenter near " + label(largest));
    const path = d3.geoPath(projection);
    projection.clipExtent([[-800, -450], [1600, 900]]);
    const geography = svg.append("g");
    geography.selectAll("path").data(features).join("path")
      .attr("class", feature => feature === country ? "quake-country-focus" : null)
      .attr("d", path);
    const [x, y] = projection(point);
    const countryNames = new Map(countryYears.filter(row => row.iso3 && row.country)
      .map(row => [row.iso3, row.country]));
    const labels = features.map(feature => {
      const properties = feature.properties ?? {};
      const name = countryNames.get(properties.iso3) || properties.name ||
        properties.ADMIN || properties.NAME || properties.name_long ||
        (feature === country ? largest.country : null);
      const [labelX, labelY] = path.centroid(feature);
      return { name, x: labelX, y: labelY, area: path.area(feature), focus: feature === country };
    }).filter(label => label.name && label.x >= 35 && label.x <= 765 &&
      label.y >= 18 && label.y <= 432 && (label.focus || label.area > 450))
      .sort((a, b) => Number(b.focus) - Number(a.focus) || b.area - a.area);

    const placed = [];
    for (const label of labels) {
      const halfWidth = label.name.length * 4;
      if (label.x - halfWidth < 5 || label.x + halfWidth > 795) continue;
      if (Math.abs(label.x - x) < halfWidth + 12 && Math.abs(label.y - y) < 15) label.y += 21;
      if (label.y > 432 || placed.some(other =>
        Math.abs(label.x - other.x) < halfWidth + other.halfWidth + 8 &&
        Math.abs(label.y - other.y) < 20)) continue;
      placed.push({ ...label, halfWidth });
    }

    geography.selectAll(".quake-map-label").data(placed).join("text")
      .attr("class", label => label.focus ? "quake-map-label quake-map-label-focus" : "quake-map-label")
      .attr("x", label => label.x).attr("y", label => label.y)
      .attr("aria-hidden", "true").text(label => label.name);
    const marker = geography.append("g").attr("transform", `translate(${x},${y})`);
    marker.append("circle").attr("class", "quake-pulse").attr("r", 8);
    marker.append("circle").attr("class", "quake-marker").attr("r", 5);
    drawMap = progress => {
      const scale = 0.6 + 0.4 * progress;
      geography.attr("transform", `translate(${400 * (1 - scale)},${225 * (1 - scale)}) scale(${scale})`);
      marker.selectAll("circle").attr("r", (_, i) => (i === 0 ? 8 : 5) / scale);
    };
    epicenter.append("p").attr("class", "quake-caption")
      .text(`Recorded epicenter · ${point[1].toFixed(3)}°, ${point[0].toFixed(3)}° (latitude, longitude)`);
  } else {
    epicenter.append("p").text("Recorded epicenter coordinates are unavailable.");
  }

  const impact = scene("quake-impact");
  impact.append("h2").text("How much do death tolls vary at similar magnitudes?");
  const impactPoints = events.filter(event => valid(event.mag) && event.mag >= 0 &&
    valid(event.deaths) && event.deaths > 0).slice()
    .sort((a, b) => d3.ascending(a.year, b.year) ||
      d3.ascending(String(a.time ?? ""), String(b.time ?? "")) ||
      d3.ascending(String(a.id ?? ""), String(b.id ?? "")));
  let drawImpact;
  if (impactPoints.length) {
    const width = 820;
    const height = 510;
    const left = 90;
    const right = 790;
    const top = 25;
    const bottom = 430;
    // The catalog starts at magnitude 5.5, so the axis does too.
    const x = d3.scaleLinear().domain([5.5, Math.ceil(d3.max(impactPoints, event => event.mag) * 2) / 2])
      .range([left, right]);
    const y = d3.scaleLog().domain([1, Math.max(10, d3.max(impactPoints, event => event.deaths))])
      .nice().range([bottom, top]);
    const svg = impact.append("svg").attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "img")
      .attr("aria-label", "Earthquake magnitude versus reported deaths on a logarithmic scale, 1990 to 2023");
    const ticks = y.ticks().filter(value => Math.abs(Math.log10(value) - Math.round(Math.log10(value))) < 1e-8);
    svg.append("g").attr("class", "quake-impact-grid")
      .attr("transform", `translate(${left},0)`)
      .call(d3.axisLeft(y).tickValues(ticks).tickSize(-(right - left)).tickFormat(""))
      .call(group => group.select(".domain").remove());
    svg.append("g").attr("transform", `translate(0,${bottom})`)
      .call(d3.axisBottom(x).ticks(8).tickFormat(d3.format(".1f")));
    svg.append("g").attr("transform", `translate(${left},0)`)
      .call(d3.axisLeft(y).tickValues(ticks).tickFormat(whole));
    svg.append("text").attr("x", (left + right) / 2).attr("y", 486)
      .attr("text-anchor", "middle").text("Earthquake magnitude");
    svg.append("text").attr("transform", "translate(20,228) rotate(-90)")
      .attr("text-anchor", "middle").text("Reported deaths (log scale)");
    const points = svg.append("g").selectAll("circle").data(impactPoints).join("circle")
      .attr("class", "quake-impact-point").attr("cx", event => x(event.mag))
      .attr("cy", event => y(event.deaths)).attr("r", 3.8).attr("opacity", 0.48);
    points.append("title").text(event =>
      `${label(event)} · Magnitude ${event.mag} · ${whole(event.deaths)} reported deaths`);
    const progressLabel = impact.append("p").attr("class", "quake-caption")
      .text(`${whole(impactPoints.length)} earthquake entries · 1990–2023`);
    drawImpact = progress => {
      const fillProgress = Math.max(0, Math.min(1, (progress - 0.08) / 0.78));
      const population = fillProgress * (impactPoints.length + 12);
      points.attr("opacity", (_, index) => Math.max(0, Math.min(1, (population - index) / 12)) * 0.48)
        .attr("r", (_, index) => 3.8 * Math.max(0, Math.min(1, (population - index) / 12)));
      const revealed = Math.min(impactPoints.length, Math.floor(fillProgress * impactPoints.length));
      const last = impactPoints[revealed - 1];
      progressLabel.text(last
        ? `Through ${last.year} · ${whole(revealed)} of ${whole(impactPoints.length)} earthquake entries`
        : "Scroll to reveal earthquake entries from 1990–2023");
    };
  } else {
    impact.append("p").text("No earthquake entries have both a magnitude and a positive reported death toll.");
  }

  const impactContent = document.createElement("div");
  impactContent.className = "quake-impact-content";
  impactContent.append(...Array.from(impact.node().childNodes));
  impact.node().append(impactContent);
  if (!reducedMotion.matches && drawImpact) drawImpact(0);

  const comparison = scene("quake-trend");
  const groups = d3.group(events.filter(event => event.iso3), event => event.iso3);
  const busiest = d3.greatest(groups, ([, rows]) => rows.length);
  let drawTrend;
  let trendStarted = false;
  let trendTween;
  let trendControls;

  // The line draws over time (not scroll), so every country animates the same way.
  // The tween loops: after a short hold on the finished line it draws again.
  // Play/pause and the scrubber both drive it.
  function syncTrendControls() {
    if (!trendControls) return;
    const { toggle, scrub } = trendControls;
    const progress = trendTween?.progress() ?? 1;
    toggle.text(trendTween && !trendTween.paused() ? "❚❚ Pause" : "▶ Play");
    scrub.property("value", Math.round(progress * 1000));
  }

  function playTrend() {
    if (!trendTween) return;
    trendTween.restart();
    syncTrendControls();
  }

  function countryName(iso3, rows) {
    return rows.find(row => row.country)?.country ?? iso3;
  }

  function trendPoints(iso3, rows) {
    const totals = d3.rollup(rows.filter(row => valid(row.deaths) && row.deaths >= 0),
      yearRows => d3.sum(yearRows, row => row.deaths), row => row.year);
    const gdp = new Map(countryYears.filter(row => row.iso3 === iso3 && valid(row.gdp) && row.gdp > 0)
      .map(row => [row.year, row.gdp]));
    return Array.from(totals, ([year, deaths]) => ({ year, deaths, gdp: gdp.get(year) }))
      .filter(point => valid(point.gdp)).sort((a, b) => a.year - b.year);
  }

  if (busiest) {
    const heading = comparison.append("h2");
    const intro = comparison.append("p").attr("class", "quake-caption");
    // Countries with at least two years of GDP and reported deaths can be drawn.
    const choices = Array.from(groups, ([iso3, rows]) => ({ iso3, rows, name: countryName(iso3, rows) }))
      .filter(choice => choice.iso3 === busiest[0] || trendPoints(choice.iso3, choice.rows).length >= 2)
      .sort((a, b) => d3.ascending(a.name, b.name));
    const picker = comparison.append("label").attr("class", "quake-trend-picker");
    picker.append("span").text("Choose a country");
    const select = picker.append("select");
    select.selectAll("option").data(choices).join("option")
      .attr("value", choice => choice.iso3).text(choice => choice.name);
    select.property("value", busiest[0]);
    const controlRow = comparison.append("div").attr("class", "quake-playback quake-trend-controls");
    const toggle = controlRow.append("button").attr("type", "button");
    const scrub = comparison.append("input").attr("type", "range").attr("class", "quake-time-slider quake-trend-scrub")
      .attr("min", 0).attr("max", 1000).attr("step", 1).attr("aria-label", "Animation progress");
    trendControls = { toggle, scrub };
    toggle.on("click", () => {
      if (!trendTween) return;
      trendStarted = true;
      trendTween.paused(!trendTween.paused());
      syncTrendControls();
    });
    scrub.on("input", event => {
      if (!trendTween) return;
      trendStarted = true;
      trendTween.pause().progress(event.target.value / 1000);
      syncTrendControls();
    });
    const chart = comparison.append("div").attr("class", "quake-trend-chart");

    function renderTrend(iso3) {
      const rows = groups.get(iso3);
      const country = countryName(iso3, rows);
      heading.text(country + " over time");
      intro.text(iso3 === busiest[0]
        ? `${country} has the most earthquake entries in our dataset (${whole(rows.length)}). Choose another country to compare.`
        : `${country} has ${whole(rows.length)} earthquake entries in our dataset.`);
      chart.selectAll("*").remove();
      trendTween?.kill();
      trendTween = null;
      drawTrend = null;
      const points = trendPoints(iso3, rows);

      if (points.length < 2) {
        chart.append("p").text("There are too few years with both GDP and reported deaths to draw a trend.");
        syncTrendControls();
        return;
      }
      const x = d3.scaleLinear().domain(d3.extent(points, point => point.gdp)).nice().range([88, 680]);
      const y = d3.scaleSymlog().constant(10)
        .domain([0, Math.max(1, d3.max(points, point => point.deaths))]).nice().range([320, 25]);
      const svg = chart.append("svg").attr("viewBox", "0 0 720 390")
        .attr("role", "img").attr("aria-label", `Connected scatterplot of ${country}'s GDP and reported earthquake deaths by year`);
      svg.append("g").attr("transform", "translate(0,320)")
        .call(d3.axisBottom(x).ticks(4).tickFormat(d3.format("$.2s")));
      const deathTicks = [0, 1, 10, 100, 1000, 10000, 100000, 1000000]
        .filter(tick => tick <= y.domain()[1]);
      svg.append("g").attr("transform", "translate(88,0)")
        .call(d3.axisLeft(y).tickValues(deathTicks).tickFormat(whole));
      svg.append("text").attr("x", 384).attr("y", 374).attr("text-anchor", "middle").text("Total GDP (US$)");
      svg.append("text").attr("transform", "translate(20,172) rotate(-90)")
        .attr("text-anchor", "middle").text("Reported deaths (symlog scale)");
      const line = d3.line().x(point => x(point.gdp)).y(point => y(point.deaths));
      const path = svg.append("path").attr("class", "quake-trend-line").attr("d", line(points));
      const dots = svg.selectAll(".quake-trend-dot").data(points).join("circle")
        .attr("class", "quake-trend-dot").attr("r", 4)
        .attr("cx", point => x(point.gdp)).attr("cy", point => y(point.deaths));
      dots.append("title").text(point => `${point.year} · ${dollars(point.gdp)} GDP · ${whole(point.deaths)} reported deaths`);
      const endpointDot = svg.append("circle").attr("class", "quake-trend-endpoint").attr("r", 6)
        .attr("cx", x(points.at(-1).gdp)).attr("cy", y(points.at(-1).deaths));
      const endpointYear = svg.append("text").attr("class", "quake-trend-year")
        .attr("x", x(points.at(-1).gdp) + 10).attr("y", y(points.at(-1).deaths) - 12)
        .text(points.at(-1).year);
      const yearLabel = chart.append("p").attr("class", "quake-caption")
        .text(`${points[0].year}–${points.at(-1).year} · One point per year with GDP and reported deaths`);

      drawTrend = progress => {
        const step = progress * (points.length - 1);
        const index = Math.floor(step);
        const point = points[index];
        const next = points[index + 1] ?? point;
        const endpoint = {
          gdp: d3.interpolateNumber(point.gdp, next.gdp)(step - index),
          deaths: y.invert(d3.interpolateNumber(y(point.deaths), y(next.deaths))(step - index))
        };
        path.attr("d", line([...points.slice(0, index + 1), endpoint]));
        dots.attr("opacity", (_, i) => i <= index ? 1 : 0);
        const endpointX = x(endpoint.gdp);
        const endpointY = y(endpoint.deaths);
        endpointDot.attr("cx", endpointX).attr("cy", endpointY);
        endpointYear.attr("x", endpointX > 640 ? endpointX - 10 : endpointX + 10)
          .attr("text-anchor", endpointX > 640 ? "end" : "start")
          .attr("y", endpointY < 45 ? endpointY + 22 : endpointY - 12)
          .text(point.year);
        yearLabel.text(`${point.year} · One point per year with GDP and reported deaths`);
      };
      const state = { progress: 0 };
      trendTween = gsap.to(state, {
        progress: 1,
        duration: Math.min(6, Math.max(2.5, points.length * 0.3)),
        ease: "none",
        paused: true,
        repeat: -1,
        repeatDelay: 1.5,
        onUpdate: () => { drawTrend(state.progress); syncTrendControls(); }
      });
      // Before the reader reaches the chart, wait at the start; afterwards, replay for each country.
      // With reduced motion, show the finished line; the controls still play it on request.
      if (trendStarted && !reducedMotion.matches) playTrend();
      else {
        trendTween.progress(trendStarted || reducedMotion.matches ? 1 : 0);
        drawTrend(state.progress);
      }
      syncTrendControls();
    }

    select.on("change", event => renderTrend(event.target.value));
    renderTrend(busiest[0]);
  } else {
    comparison.append("h2").text("Country records are unavailable.");
  }

  // "One country over time" belongs in the development chapter, so the page places it there.
  comparison.classed("quake-story", true).remove();

  return {
    element: story.node(),
    trend: comparison.node(),
    // Call once "One country over time" is on the page: its start trigger needs a real position,
    // or it fires at once and the line is already drawn when the reader arrives.
    placed() {
      ScrollTrigger.refresh();
      if (!busiest || reducedMotion.matches) return;
      ScrollTrigger.create({
        trigger: comparison.select(".quake-trend-chart").node(),
        start: "top 70%",
        once: true,
        onEnter: () => { trendStarted = true; playTrend(); }
      });
    },
    animate() {
      if (reducedMotion.matches) return;
      for (const { section, display, value, format } of counters) {
        const count = { value: 0 };
        function replay() {
          gsap.killTweensOf(count);
          count.value = Math.floor(value * 0.75);
          display.text(format(count.value));
          gsap.to(count, {
            value, duration: 1.15, ease: "power2.out",
            onUpdate: () => display.text(format(count.value))
          });
        }
        ScrollTrigger.create({
          trigger: section,
          start: "top 65%",
          end: "bottom 35%",
          onEnter: replay,
          onEnterBack: replay
        });
      }
      if (drawMap) {
        const mapTrigger = ScrollTrigger.create({
          trigger: epicenter.node(), start: "top 75%", end: "top 15%",
          onUpdate: self => drawMap(self.progress),
          onRefresh: self => drawMap(self.progress)
        });
        drawMap(mapTrigger.progress);
      }
      if (drawImpact) {
        const impactTrigger = ScrollTrigger.create({
          trigger: impact.node(),
          start: window.innerHeight <= 650 ? "top 70%" : "top top",
          end: window.innerHeight <= 650 ? "top 5%" : "bottom bottom",
          onUpdate: self => drawImpact(self.progress),
          onRefresh: self => drawImpact(self.progress)
        });
        drawImpact(impactTrigger.progress);
      }

    }
  };
}
