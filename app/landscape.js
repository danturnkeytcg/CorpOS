export default function Landscape() {
  return (
    <svg
      className="scene"
      viewBox="0 0 960 250"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#cbded7" />
          <stop offset=".72" stopColor="#fff0cd" />
        </linearGradient>
        <linearGradient id="mist">
          <stop stopColor="#edf2e4" />
          <stop offset=".34" stopColor="#edf2e4" stopOpacity=".98" />
          <stop offset=".69" stopColor="#edf2e4" stopOpacity="0" />
        </linearGradient>
        <path
          id="fir"
          d="M0 0l-6 20 3-2-6 14 5-2-8 16 10-3v6h4v-6l10 3-8-16 5 2-6-14 3 2z"
        />
      </defs>
      <path fill="url(#sky)" d="M0 0h960v250H0z" />
      <circle cx="760" cy="88" r="41" fill="#ffb978" />
      <path
        fill="#bbcbbc"
        d="M0 180L420 112 514 132 625 63 646 77 675 72 762 134 866 62 950 109 960 95V250H0Z"
      />
      <path
        fill="#8cae9f"
        d="M0 200L382 124 424 154 549 98 585 109 627 95 681 136 760 152 862 97 913 119 960 85V250H0Z"
      />
      <path
        fill="#608d80"
        d="M0 220L368 127 500 173 570 146 687 178 784 162 890 119 960 150V250H0Z"
      />
      <path fill="#c3d8c6" d="M500 178h460v72H500z" />
      <path
        d="M675 187h92m-68 6h118m-134 16h63m-45 5h79"
        stroke="#f3e2bf"
        strokeWidth="2"
      />
      {[0, 1].map((i) => (
        <g key={i} fill={i ? "#154e45" : "#357064"}>
          <path d={i ? "M716 250L960 162V250Z" : "M0 135L522 164 751 213H0Z"} />
          {Array.from({ length: 91 }, (_, n) => {
            const x = i ? 741 + n * 2.6 : 436 + n * 3.25,
              y = i ? 250 - (x - 716) * 0.36 : 164 + (x - 522) * 0.21;
            const s =
              (0.15 + ((n * 37) % 19) / 21) *
              (i ? 0.38 + (x - 741) / 117 : 0.15 + (736 - x) / 310);
            return (
              <use
                key={n}
                href="#fir"
                transform={`translate(${x},${y - 42 * s}) scale(${s})`}
              />
            );
          })}
        </g>
      ))}
      <path d="M0 186Q465 143 785 250H0" fill="#245e51" />
      <path
        d="M651 48q6-2 11 4 2-7 10-8m10-12q5-2 8 3 2-5 7-6m-2 33q4-1 7 3 2-5 6-5"
        stroke="#315c54"
        strokeWidth="1.7"
        fill="none"
      />
      <path fill="url(#mist)" d="M0 0h960v250H0z" />
    </svg>
  );
}
