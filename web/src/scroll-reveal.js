const motion = () => window.matchMedia("(prefers-reduced-motion: reduce)");

export function revealOnce(target, show) {
  const preference = motion();
  if (preference.matches || !("IntersectionObserver" in window)) {
    show(false);
    return;
  }

  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    show(!preference.matches);
  }, { rootMargin: "0px 0px -12% 0px" });
  observer.observe(target);
}

export function revealBarsOnce(target, bars, axis, labels = []) {
  const marks = [...bars];
  const captions = [...labels];
  [...marks, ...captions].forEach(mark => { mark.style.visibility = "hidden"; });
  revealOnce(target, animate => {
    marks.forEach((mark, index) => {
      mark.style.visibility = "";
      if (!animate || !mark.animate) return;
      mark.style.transformBox = "fill-box";
      mark.style.transformOrigin = axis === "X" ? "left center" : "center bottom";
      mark.animate([{ transform: `scale${axis}(0)` }, { transform: `scale${axis}(1)` }], {
        duration: 580,
        delay: Math.min(index * 30, 230),
        easing: "cubic-bezier(.2,.75,.25,1)",
        fill: "backwards"
      });
    });
    captions.forEach(mark => {
      mark.style.visibility = "";
      if (animate) mark.animate?.([{ opacity: 0 }, { opacity: 1 }], {
        duration: 280, delay: 380, fill: "backwards"
      });
    });
  });
}

export function scrollReveal(target, draw) {
  const preference = motion();
  let frame = null;
  let previous;
  function update() {
    frame = null;
    if (!target.isConnected) {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      preference.removeEventListener("change", schedule);
      return;
    }
    const height = window.innerHeight;
    const top = target.getBoundingClientRect().top;
    const progress = preference.matches ? 1 : Math.max(0, Math.min(1, (height * .88 - top) / (height * .45)));
    if (progress !== previous) draw(progress);
    previous = progress;
  }
  function schedule() {
    if (frame == null) frame = requestAnimationFrame(update);
  }
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  preference.addEventListener("change", schedule);
  schedule();
}

export function scrollRevealBars(target, bars, axis, labels = []) {
  const marks = [...bars];
  const captions = [...labels];
  for (const mark of marks) {
    mark.style.transformBox = "fill-box";
    mark.style.transformOrigin = axis === "X" ? "left center" : "center bottom";
  }
  scrollReveal(target, progress => {
    marks.forEach((mark, index) => {
      const start = marks.length > 1 ? .25 * index / (marks.length - 1) : 0;
      const amount = Math.max(0, Math.min(1, (progress - start) / .75));
      mark.style.transform = `scale${axis}(${amount})`;
    });
    captions.forEach(mark => { mark.style.opacity = Math.max(0, (progress - .55) / .45); });
  });
}

export function revealSequence(target, blocks) {
  if (motion().matches || !("IntersectionObserver" in window)) return;
  blocks.forEach(block => { block.style.opacity = "0"; });
  revealOnce(target, animate => {
    blocks.forEach((block, index) => {
      block.style.opacity = "";
      if (!animate) return;
      block.animate?.(
        [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "translateY(0)" }],
        { duration: 420, delay: index * 85, easing: "ease-out", fill: "backwards" }
      );
    });
  });
}
