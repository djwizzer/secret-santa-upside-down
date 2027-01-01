// Icônes SVG (trait 2px, style homogène) pour la navigation : pas d'emoji comme icône.
const svg = (d) => `<svg class="ico" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
export const ICONS = {
  home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>'),
  gift: svg('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v9H5v-9"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/>'),
  torch: svg('<path d="M18 6c0 2-2 2-2 4v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V10c0-2-2-2-2-4V2h12z"/><path d="M6 6h12"/><path d="M12 12v2"/>'),
  radio: svg('<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M7 8 17 3"/><circle cx="8.5" cy="14.5" r="2.5"/><path d="M14 13h3M14 16h3"/>'),
  arcade: svg('<path d="M7 21V5a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v16"/><path d="M5 21h14"/><rect x="9" y="5" width="6" height="5" rx="1"/><path d="M7 13h10"/><circle cx="10" cy="16.5" r="1"/><path d="M14 15.5v2"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
};
