"use client";

import { useEffect } from "react";

/**
 * Page-wide motion: reading-progress bar, header state on scroll, reveal-on-scroll
 * for [data-reveal] elements, Bootstrap tooltips, and a back-to-top button.
 * Everything degrades to a static page when reduced motion is requested.
 */
export default function ScrollFX() {
  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Header and back-to-top state, plus a progress fallback for browsers without scroll timelines.
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        const max = Math.max(1, root.scrollHeight - window.innerHeight);
        root.style.setProperty("--scroll", String(Math.min(1, y / max)));
        root.toggleAttribute("data-scrolled", y > 8);
        root.toggleAttribute("data-scrolled-far", y > 600);
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    // Reveal on scroll. New elements (results render later) are picked up by a MutationObserver.
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.setAttribute("data-shown", "");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.08 },
    );
    // Tracked per effect run (not as a DOM flag) so a re-run after cleanup re-observes everything.
    const watched = new WeakSet<Element>();
    const scan = () => {
      document.querySelectorAll<HTMLElement>("[data-reveal]:not([data-shown])").forEach((el) => {
        if (reduce) return el.setAttribute("data-shown", "");
        if (watched.has(el)) return;
        watched.add(el);
        io.observe(el);
      });
      onScroll();
    };
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });

    // Bootstrap collapse (accordions) registers its data-bs-toggle handler on import.
    import("bootstrap/js/dist/collapse");

    // Bootstrap tooltips, delegated so elements rendered later get them too.
    let tooltip: { dispose: () => void } | null = null;
    import("bootstrap/js/dist/tooltip").then(({ default: Tooltip }) => {
      tooltip = new Tooltip(document.body, {
        selector: '[data-bs-toggle="tooltip"]',
        trigger: "hover focus",
        container: "body",
        animation: !reduce,
      });
    });

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      io.disconnect();
      mo.disconnect();
      tooltip?.dispose();
    };
  }, []);

  return (
    <>
      <div className="scroll-progress print:hidden" aria-hidden />
      <button
        type="button"
        aria-label="Back to top"
        onClick={() => window.scrollTo({ top: 0 })}
        className="to-top fixed bottom-6 right-6 z-40 grid size-11 place-items-center rounded-full border border-line bg-surface-2/90 text-ink shadow-lg shadow-black/40 backdrop-blur hover:border-brand hover:text-white print:hidden"
      >
        <i className="bi bi-arrow-up text-lg" aria-hidden />
      </button>
    </>
  );
}
