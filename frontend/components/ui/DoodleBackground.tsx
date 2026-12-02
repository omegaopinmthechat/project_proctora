import React from "react";

const DOODLE_SVG = encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='360' height='360' viewBox='0 0 360 360' fill='none' stroke='%236a35d9' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round' opacity='0.08'><path d='M30 40c0-6.6 6.4-12 14.4-12h21.2C73.6 28 80 33.4 80 40v14c0 6.6-6.4 12-14.4 12H44l-10 8v-8c-2.4 0-4-2.4-4-5V40z'/><path d='M130 48h24v16c0 6-4.5 11-10 11h-4c-5.5 0-10-5-10-11V48z'/><path d='M154 53h4a4 4 0 0 1 0 8h-4'/><path d='M126 77h32'/><path d='M235 30l3 7 7 3-7 3-3 7-3-7-7-3 7-3z'/><path d='M95 140l2 4 4 2-4 2-2 4-2-4-4-2 4-2z'/><path d='M315 160l2 5 5 2-5 2-2 5-2-5-5-2 5-2z'/><path d='M290 55l28-12 28 12-28 12z'/><path d='M298 64v12c0 5 9 9 20 9s20-4 20-9V64'/><path d='M346 58v18'/><path d='M42 125a12 12 0 0 1 18-10 12 12 0 0 1 3 14c-2 3-3 5-3 8h-12c0-3-1-5-3-8a12 12 0 0 1-3-4z'/><path d='M48 141h6'/><path d='M49 144h4'/><path d='M175 125c-5-6-13-4-15 3-3 10 15 19 15 19s18-9 15-19c-2-7-10-9-15-3z'/><path d='M240 120l32 10-14 16-4-6-14-20z'/><path d='M258 146l-4 8 1-6'/><circle cx='50' cy='230' r='14'/><path d='M50 222v8l6 3'/><circle cx='140' cy='225' r='8'/><circle cx='165' cy='225' r='8'/><path d='M148 225h9'/><path d='M132 225l-8-4'/><path d='M173 225l8-4'/><path d='M235 240l20-20 7 7-20 20-9 2z'/><path d='M249 226l7 7'/><path d='M315 230c-5-2-12-2-17 1v18c5-3 12-3 17-1'/><path d='M315 230c5-2 12-2 17 1v18c-5-3-12-3-17-1'/><path d='M315 230v18'/><path d='M65 315v-18l15-4v18'/><circle cx='59' cy='317' r='6'/><circle cx='74' cy='313' r='6'/><path d='M150 305h10a4 4 0 0 1 8 0h10v10a4 4 0 0 1 0 8v10h-10a4 4 0 0 0-8 0h-10v-10a4 4 0 0 0 0-8v-10z'/><path d='M245 320a8 8 0 0 1 14-4 10 10 0 0 1 18 3 7 7 0 0 1-1 14h-28a6 6 0 0 1-3-13z'/></svg>`,
);

export default function DoodleBackground({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`min-h-screen bg-surface-container-low text-on-surface ${className}`}
      style={{
        backgroundColor: "rgb(246, 242, 251)",
        backgroundImage: `url("data:image/svg+xml,${DOODLE_SVG}")`,
        backgroundRepeat: "repeat",
        backgroundSize: "340px 340px",
      }}
    >
      {children}
    </div>
  );
}
