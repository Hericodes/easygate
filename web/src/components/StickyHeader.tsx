"use client";

import { useEffect, useState } from "react";

/**
 * The top bar's frame. Flat and borderless at the top of the page; once you scroll it turns to frosted
 * glass with a hairline and a soft shadow, so it reads as a bar floating over the content.
 */
export default function StickyHeader({ children }: { children: React.ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 4);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <header
      data-scrolled={scrolled}
      className="sticky top-0 z-40 border-b border-transparent bg-page transition-[background-color,border-color,box-shadow] duration-300 data-[scrolled=true]:border-line data-[scrolled=true]:bg-page/80 data-[scrolled=true]:shadow-[0_10px_30px_-18px_rgb(31_26_20/0.45)] data-[scrolled=true]:backdrop-blur-xl data-[scrolled=true]:backdrop-saturate-150"
    >
      {children}
      {/* Fairy lights in Detty December (styled in globals.css; hidden the rest of the year). */}
      <span aria-hidden className="fairy-lights" />
    </header>
  );
}
