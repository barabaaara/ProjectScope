export const logo = `<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
  <defs>
    <linearGradient id="mark" x1="0" y1="0" x2=".85" y2="1">
      <stop stop-color="#38d6ff"/><stop offset=".55" stop-color="#1476df"/><stop offset="1" stop-color="#3843bd"/>
    </linearGradient>
  </defs>
  <rect width="32" height="32" rx="8" fill="url(#mark)"/>
  <path d="M7.5 9h12M12.5 16H25M7.5 23H16" stroke="white" stroke-linecap="round" stroke-width="4"/>
  <circle cx="23.5" cy="23" r="2.6" fill="#73fada"/>
</svg>`;

// A small Gantt chart in the same colors as the app mark.
export const welcomeGraphic = `<svg class="welcomeGraphic" aria-hidden="true" viewBox="0 0 300 166" fill="none">
  <defs>
    <linearGradient id="sheet" x2=".92" y2="1">
      <stop stop-color="#83deff"/><stop offset=".5" stop-color="#3789f9"/><stop offset="1" stop-color="#6045db"/>
    </linearGradient>
    <linearGradient id="glass" x2=".7" y2="1">
      <stop stop-color="#fff"/><stop offset="1" stop-color="#e1efff"/>
    </linearGradient>
    <linearGradient id="blueBar" x2=".9" y2=".7">
      <stop stop-color="#39cbff"/><stop offset="1" stop-color="#1271ed"/>
    </linearGradient>
    <linearGradient id="purpleBar" x2=".95" y2=".7">
      <stop stop-color="#be8fff"/><stop offset="1" stop-color="#6552e5"/>
    </linearGradient>
    <linearGradient id="greenBar" x2="1" y2=".65">
      <stop stop-color="#45e3dc"/><stop offset="1" stop-color="#00a4aa"/>
    </linearGradient>
    <radialGradient id="done" cx=".28" cy=".08" r="1">
      <stop stop-color="#78f7cf"/><stop offset=".52" stop-color="#13cba9"/><stop offset="1" stop-color="#008e8c"/>
    </radialGradient>
    <filter id="float" x="-50%" y="-50%" width="200%" height="220%">
      <feDropShadow dx="0" dy="7" stdDeviation="6" flood-color="#345dde" flood-opacity=".22"/>
    </filter>
    <filter id="lift" x="-50%" y="-50%" width="200%" height="220%">
      <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#3159c0" flood-opacity=".24"/>
    </filter>
  </defs>
  <g filter="url(#float)">
    <rect x="71" y="20" width="166" height="110" rx="16" transform="rotate(9 154 75)" fill="url(#sheet)"/>
    <g transform="rotate(-6 145 86)">
      <rect x="60" y="35" width="166" height="108" rx="16" fill="#a5c3fa"/>
      <rect x="60" y="32" width="166" height="108" rx="16" fill="url(#glass)" stroke="white" stroke-width="2"/>
      <path d="M61 56h164M61 83h164M61 110h164M101 56v83M143 56v83M185 56v83" stroke="#ceddfa"/>
      <path d="M76 44h22" stroke="#9bbcf6" stroke-width="5" stroke-linecap="round"/>
      <circle cx="199" cy="44" r="3" fill="#9bbcf6"/><circle cx="210" cy="44" r="3" fill="#9bbcf6"/>
      <g filter="url(#lift)">
        <rect x="74" y="63" width="65" height="13" rx="6.5" fill="url(#blueBar)"/>
        <rect x="106" y="90" width="73" height="13" rx="6.5" fill="url(#purpleBar)"/>
        <rect x="148" y="117" width="55" height="13" rx="6.5" fill="url(#greenBar)"/>
      </g>
    </g>
  </g>
  <g filter="url(#lift)">
    <circle cx="221" cy="119" r="28" fill="url(#done)" stroke="#b5ffed" stroke-width="1.5"/>
    <path d="m208 119 9 9 17-19" stroke="white" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <path d="M39 45q2 12 13 14-11 2-13 14-2-12-13-14 11-2 13-14" fill="url(#purpleBar)"/>
  <path d="M259 43q1 8 9 10-8 1-9 10-2-9-10-10 8-2 10-10" fill="url(#blueBar)"/>
  <circle cx="42" cy="112" r="5" fill="url(#greenBar)"/><circle cx="269" cy="87" r="4" fill="#bfa2fb"/>
</svg>`;
