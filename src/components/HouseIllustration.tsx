// Warm, sunlit architectural house illustration (pure inline SVG, zero external URLs).
export function HouseIllustration() {
  return (
    <svg
      className="hero-house"
      viewBox="0 0 220 176"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Illustration of a sunlit residential house"
    >
      <defs>
        <linearGradient id="rf-wall" x1="58" y1="74" x2="182" y2="152" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDFBF5" />
          <stop offset="100%" stopColor="#EFEADE" />
        </linearGradient>
        <linearGradient id="rf-sidewall" x1="146" y1="84" x2="190" y2="152" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EAE4D6" />
          <stop offset="100%" stopColor="#DDD5C5" />
        </linearGradient>
        <linearGradient id="rf-roof" x1="48" y1="24" x2="164" y2="86" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8F9DA0" />
          <stop offset="100%" stopColor="#6D7B7F" />
        </linearGradient>
        <linearGradient id="rf-roof-dark" x1="126" y1="26" x2="198" y2="86" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#77868A" />
          <stop offset="100%" stopColor="#58666A" />
        </linearGradient>
        <linearGradient id="rf-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F5ECD7" />
          <stop offset="100%" stopColor="#D7E2DD" />
        </linearGradient>
        <radialGradient id="rf-ground" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#B8C2B8" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#B8C2B8" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft sunlit ground shadow */}
      <ellipse cx="116" cy="156" rx="88" ry="12" fill="url(#rf-ground)" />

      {/* Gentle wall-cast foliage shadow behind house */}
      <g opacity="0.16" fill="#6F8073">
        <ellipse cx="192" cy="54" rx="14" ry="6" transform="rotate(-24 192 54)" />
        <ellipse cx="204" cy="72" rx="12" ry="5" transform="rotate(-12 204 72)" />
        <ellipse cx="186" cy="70" rx="10" ry="4.5" transform="rotate(-38 186 70)" />
      </g>

      {/* Chimney */}
      <rect x="66" y="34" width="16" height="32" rx="2" fill="#E6DFD0" stroke="#C9C0AF" strokeWidth="1" />
      <rect x="63" y="31" width="22" height="5" rx="1.5" fill="#7D8B8E" />

      {/* Main house body */}
      <rect x="58" y="76" width="90" height="76" rx="2" fill="url(#rf-wall)" />
      {/* Right gable / side wing */}
      <path d="M148 76 L186 84 V152 H148 Z" fill="url(#rf-sidewall)" />

      {/* Roof main */}
      <path d="M46 80 L103 28 L160 80 Z" fill="url(#rf-roof)" />
      {/* Roof side overhang */}
      <path d="M103 28 L160 80 L194 86 L138 36 Z" fill="url(#rf-roof-dark)" />
      {/* Roof shingle texture lines */}
      <g stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1">
        <line x1="68" y1="60" x2="138" y2="60" />
        <line x1="80" y1="49" x2="126" y2="49" />
        <line x1="58" y1="71" x2="148" y2="71" />
      </g>
      {/* Roof fascia trim */}
      <path d="M45 81 L103 28 L161 81" stroke="#FAF7F0" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Upper attic gable window */}
      <rect x="94" y="54" width="18" height="18" rx="2" fill="url(#rf-glass)" stroke="#C8C1B2" strokeWidth="1.5" />
      <line x1="103" y1="54" x2="103" y2="72" stroke="#FAF7F0" strokeWidth="1.5" />
      <line x1="94" y1="63" x2="112" y2="63" stroke="#FAF7F0" strokeWidth="1.5" />

      {/* Left ground-floor window */}
      <rect x="69" y="96" width="24" height="30" rx="2" fill="url(#rf-glass)" stroke="#C8C1B2" strokeWidth="1.5" />
      <line x1="81" y1="96" x2="81" y2="126" stroke="#FAF7F0" strokeWidth="1.5" />
      <line x1="69" y1="111" x2="93" y2="111" stroke="#FAF7F0" strokeWidth="1.5" />
      <rect x="66" y="126" width="30" height="3.5" rx="1.5" fill="#DDD5C5" />

      {/* Side-wing window */}
      <rect x="158" y="98" width="18" height="26" rx="2" fill="url(#rf-glass)" stroke="#BFB8A9" strokeWidth="1.4" />
      <line x1="167" y1="98" x2="167" y2="124" stroke="#EFEADE" strokeWidth="1.3" />
      <line x1="158" y1="111" x2="176" y2="111" stroke="#EFEADE" strokeWidth="1.3" />

      {/* Front door */}
      <rect x="108" y="106" width="24" height="46" rx="2.5" fill="#8B9896" />
      <rect x="112" y="111" width="16" height="16" rx="1.5" fill="#9EAAA8" />
      <rect x="112" y="131" width="16" height="15" rx="1.5" fill="#7D8A88" />
      <circle cx="128" cy="130" r="1.8" fill="#E9DEC4" />

      {/* Charming front porch */}
      <path d="M100 104 L120 92 L140 104 Z" fill="#77868A" />
      <line x1="99" y1="104" x2="141" y2="104" stroke="#FAF7F0" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="102" y="105" width="3.5" height="47" fill="#FAF7F0" />
      <rect x="134.5" y="105" width="3.5" height="47" fill="#FAF7F0" />
      {/* Porch steps */}
      <rect x="101" y="149" width="38" height="4" rx="1.5" fill="#DCD4C4" />
      <rect x="98" y="152.5" width="44" height="3.5" rx="1.5" fill="#CEC5B4" />

      {/* Potted eucalyptus plant (left of house) */}
      <path d="M31 134 H49 L46 154 H34 Z" fill="#D2A987" />
      <rect x="29" y="131" width="22" height="4" rx="1.5" fill="#C49876" />
      <path d="M40 131 C38 112 34 94 35 72" stroke="#6E8F72" strokeWidth="2" strokeLinecap="round" />
      <path d="M40 131 C44 114 48 98 50 82" stroke="#7B9B7E" strokeWidth="1.8" strokeLinecap="round" />
      <g fill="#8EAD8C">
        <ellipse cx="30" cy="116" rx="6.5" ry="4.5" transform="rotate(-28 30 116)" />
        <ellipse cx="33" cy="100" rx="6.5" ry="4.5" transform="rotate(-18 33 100)" />
        <ellipse cx="35" cy="84" rx="6" ry="4.2" transform="rotate(-10 35 84)" />
        <ellipse cx="36" cy="70" rx="5" ry="3.8" />
        <ellipse cx="47" cy="110" rx="6.5" ry="4.5" transform="rotate(24 47 110)" />
        <ellipse cx="50" cy="95" rx="6" ry="4.2" transform="rotate(18 50 95)" />
        <ellipse cx="51" cy="81" rx="5" ry="3.6" transform="rotate(10 51 81)" />
      </g>
      <g fill="#A6C2A3">
        <ellipse cx="40" cy="122" rx="5.5" ry="4" transform="rotate(10 40 122)" />
        <ellipse cx="42" cy="104" rx="5.5" ry="3.8" transform="rotate(-8 42 104)" />
      </g>

      {/* Soft boxwood shrubs */}
      <circle cx="62" cy="148" r="8" fill="#89A882" />
      <circle cx="71" cy="150" r="6.5" fill="#9BB793" />
      <circle cx="152" cy="149" r="7" fill="#82A07B" />
      <circle cx="161" cy="151" r="5.5" fill="#98B390" />
    </svg>
  );
}
