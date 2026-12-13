/* Deckel-Grafiken der Spiele (eigene Zeichnungen). Gezeichnet für einen vollfarbigen Hintergrund. */
(function () {
const C = "#fff8ec", K = "#2b1f17", D = "var(--hd)";
const fadeOf = (id) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="var(--h)" stop-opacity="0"/><stop offset="1" stop-color="var(--h)" stop-opacity=".95"/></linearGradient></defs>`;
const ART = {
  dub: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid meet">
    <circle cx="300" cy="60" r="140" fill="${D}" opacity=".35"/>
    <g transform="translate(88 40) rotate(-14)"><rect width="78" height="120" rx="39" fill="${C}"/><g fill="${D}" opacity=".5">${Array.from({length:4},(_,r)=>Array.from({length:3},(_,c)=>`<circle cx="${21+c*18}" cy="${30+r*20}" r="4.5"/>`).join("")).join("")}</g><rect x="28" y="118" width="22" height="50" rx="8" fill="${K}"/><rect x="6" y="164" width="66" height="14" rx="7" fill="${K}"/></g>
    <g transform="translate(206 32) rotate(7)"><path d="M0 18a18 18 0 0 1 18-18h92a18 18 0 0 1 18 18v38a18 18 0 0 1-18 18H46l-22 22 3-22h-9A18 18 0 0 1 0 56z" fill="${K}"/><text x="64" y="48" text-anchor="middle" font-family="IBM Plex Sans" font-weight="700" font-size="30" fill="${C}">HÄ?!</text></g>
    <g fill="${C}">${[14,26,44,22,56,74,40,62,30,50,70,36,22,46,30,16].map((h,i)=>`<rect x="${196+i*11}" y="${180-h/2}" width="6" height="${h}" rx="3" opacity="${i<8?1:.45}"/>`).join("")}</g></svg>`,
  arena: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMin slice">${fadeOf("f-arena")}
    <ellipse cx="200" cy="112" rx="170" ry="84" fill="${D}" opacity=".55"/>
    <ellipse cx="200" cy="104" rx="150" ry="70" fill="${C}" opacity=".16"/>
    <path d="M70 104a130 60 0 0 1 260 0" fill="none" stroke="${C}" stroke-width="4" stroke-dasharray="2 12" stroke-linecap="round" opacity=".7"/>
    <g transform="translate(140 106)"><ellipse cy="26" rx="28" ry="7" fill="${K}" opacity=".25"/><circle r="26" fill="${C}"/><circle cx="9" cy="-4" r="4.5" fill="${K}"/><circle cx="-3" cy="-4" r="4.5" fill="${K}"/><path d="M-20-20 l8 -16 l10 12 l10 -14 l6 16z" fill="${K}"/></g>
    <g transform="translate(262 98)"><ellipse cy="26" rx="28" ry="7" fill="${K}" opacity=".25"/><circle r="26" fill="${K}"/><circle cx="-9" cy="-4" r="4.5" fill="${C}"/><circle cx="3" cy="-4" r="4.5" fill="${C}"/><rect x="-16" y="-38" width="32" height="12" rx="6" fill="${C}"/></g>
    <path d="M201 66l6 15 16 2-12 10 4 16-14-8-14 8 4-16-12-10 16-2z" fill="${C}"/>
    <g fill="${C}" opacity=".85"><circle cx="176" cy="104" r="5"/><circle cx="190" cy="102" r="3.5"/></g>
    <rect width="400" height="260" fill="url(#f-arena)"/></svg>`,
  race: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMin slice">${fadeOf("f-race")}
    <path d="M-30 210 C 70 120, 150 230, 240 120 S 360 30, 440 70" fill="none" stroke="${K}" stroke-width="64" stroke-linecap="round"/>
    <path d="M-30 210 C 70 120, 150 230, 240 120 S 360 30, 440 70" fill="none" stroke="${C}" stroke-width="4" stroke-dasharray="16 16" opacity=".8"/>
    <g transform="translate(232 128) rotate(-40)"><rect x="-40" y="-19" width="80" height="38" rx="13" fill="${C}"/><rect x="-6" y="-13" width="24" height="26" rx="7" fill="${D}"/><g fill="${K}"><rect x="-30" y="-27" width="16" height="9" rx="4"/><rect x="16" y="-27" width="16" height="9" rx="4"/><rect x="-30" y="18" width="16" height="9" rx="4"/><rect x="16" y="18" width="16" height="9" rx="4"/></g></g>
    <g stroke="${C}" stroke-width="6" stroke-linecap="round" opacity=".7"><path d="M120 120h46M106 142h52M132 98h30"/></g>
    <g transform="translate(318 22)"><rect x="-5" width="5" height="70" rx="2" fill="${C}"/>${[0,1,2,3].map(r=>[0,1,2].map(c=>`<rect x="${c*14}" y="${r*10}" width="14" height="10" fill="${(r+c)%2?K:C}"/>`).join("")).join("")}</g>
    <rect width="400" height="260" fill="url(#f-race)"/></svg>`,
  draw: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMin slice">${fadeOf("f-draw")}
    <g transform="translate(80 16) rotate(-5) scale(.9)"><rect width="200" height="150" rx="10" fill="${C}"/>
      <path d="M50 110c0-30 20-48 48-48s46 18 46 48" fill="none" stroke="${K}" stroke-width="6" stroke-linecap="round"/>
      <path d="M62 70l-6-26 22 14M132 70l8-26-22 14" fill="none" stroke="${K}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="84" cy="92" r="5" fill="${K}"/><circle cx="114" cy="92" r="5" fill="${K}"/>
      <path d="M150 104q18-4 30 6" fill="none" stroke="${D}" stroke-width="6" stroke-linecap="round"/></g>
    <g transform="translate(262 150) rotate(-38)"><rect x="0" y="-12" width="120" height="24" rx="6" fill="${K}"/><path d="M0-12L-26 0 0 12z" fill="${C}"/><path d="M-17-4L-26 0-17 4z" fill="${K}"/><rect x="104" y="-12" width="16" height="24" rx="4" fill="${D}"/></g>
    <g transform="translate(330 60)"><circle r="26" fill="${K}"/><text y="11" text-anchor="middle" font-family="IBM Plex Sans" font-weight="700" font-size="32" fill="${C}">?</text></g>
    <rect width="400" height="260" fill="url(#f-draw)"/></svg>`,
  koop: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMin slice">${fadeOf("f-koop")}
    <circle cx="200" cy="100" r="110" fill="${C}" opacity=".08"/><circle cx="200" cy="100" r="66" fill="${C}" opacity=".12"/>
    <g transform="translate(200 102)"><rect x="-18" y="-34" width="36" height="52" rx="10" fill="${C}"/><circle cy="-8" r="10" fill="#e5a630"/><rect x="-24" y="-42" width="48" height="10" rx="5" fill="${K}"/><rect x="-22" y="16" width="44" height="8" rx="4" fill="${K}"/></g>
    ${[[60,60],[90,190],[340,70],[320,180],[40,130],[360,125]].map(([x,y])=>`<g transform="translate(${x} ${y})"><path d="M-16 10Q0-26 16 10Q0 4-16 10z" fill="${K}"/><circle cx="-5" cy="-1" r="2.6" fill="${C}"/><circle cx="5" cy="-1" r="2.6" fill="${C}"/></g>`).join("")}
    <rect width="400" height="260" fill="url(#f-koop)"/></svg>`,
  td: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMin slice">${fadeOf("f-td")}
    <path d="M-10 190 H110 V80 H290 V190 H410" fill="none" stroke="${C}" stroke-opacity=".22" stroke-width="38" stroke-linejoin="round"/>
    ${[[70,128,C],[200,150,K],[330,128,C]].map(([x,y,f])=>`<g transform="translate(${x} ${y})"><ellipse cy="44" rx="28" ry="6" fill="${K}" opacity=".25"/><rect x="-20" y="-6" width="40" height="48" rx="8" fill="${f}"/><path d="M-24-6h48v-14h-9v7h-10v-7h-10v7h-10v-7h-9z" fill="${f}"/><rect x="-6" y="20" width="12" height="22" rx="4" fill="${f===C?K:C}"/></g>`).join("")}
    ${[150,190,230,270].map(x=>`<circle cx="${x}" cy="80" r="9" fill="${K}"/>`).join("")}
    <rect width="400" height="260" fill="url(#f-td)"/></svg>`,
};
Object.assign(ART, {
  size: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid meet">
    <circle cx="80" cy="60" r="120" fill="${D}" opacity=".3"/>
    <g transform="translate(110 70)"><rect width="72" height="130" rx="16" fill="${C}"/><circle cx="36" cy="36" r="14" fill="${D}" opacity=".5"/></g>
    <g transform="translate(220 120)"><rect width="110" height="80" rx="16" fill="${K}"/><circle cx="55" cy="40" r="18" fill="${C}" opacity=".85"/></g>
    <text x="204" y="110" text-anchor="middle" font-family="IBM Plex Sans" font-weight="700" font-size="44" fill="${C}">?</text>
    <path d="M110 222h220" stroke="${C}" stroke-width="6" stroke-linecap="round"/><path d="M110 212v20M330 212v20" stroke="${C}" stroke-width="6" stroke-linecap="round"/></svg>`,
  relay: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid meet">
    <g transform="translate(60 70) rotate(-8)"><rect width="110" height="84" rx="12" fill="${C}"/><path d="M22 58q20-36 40-10t30-20" fill="none" stroke="${K}" stroke-width="6" stroke-linecap="round"/></g>
    <path d="M184 120h40" stroke="${C}" stroke-width="8" stroke-linecap="round" stroke-dasharray="2 14"/><path d="M226 108l14 12-14 12" fill="none" stroke="${C}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
    <g transform="translate(250 72) rotate(6)"><rect width="110" height="84" rx="12" fill="${K}"/><rect x="18" y="26" width="74" height="9" rx="4.5" fill="${C}"/><rect x="18" y="46" width="50" height="9" rx="4.5" fill="${C}" opacity=".6"/></g></svg>`,
  golf: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid meet">
    <ellipse cx="200" cy="170" rx="170" ry="60" fill="${D}" opacity=".45"/>
    <ellipse cx="270" cy="172" rx="22" ry="9" fill="${K}"/>
    <path d="M270 170V60" stroke="${C}" stroke-width="6" stroke-linecap="round"/><path d="M272 62l52 16-52 16z" fill="${K}"/>
    <path d="M110 168q60-80 150 0" fill="none" stroke="${C}" stroke-width="5" stroke-dasharray="2 12" stroke-linecap="round"/>
    <circle cx="110" cy="166" r="13" fill="${C}"/></svg>`,
  typing: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid meet">
    <circle cx="320" cy="50" r="110" fill="${D}" opacity=".3"/>
    <g font-family="IBM Plex Mono" font-weight="600" font-size="30">${["T","I","P","P"].map((k,i)=>`<g transform="translate(${70+i*70} ${110+(i%2)*14})"><rect width="58" height="58" rx="12" fill="${i==2?K:C}"/><rect y="52" width="58" height="10" rx="5" fill="${i==2?K:D}" opacity=".6"/><text x="29" y="40" text-anchor="middle" fill="${i==2?C:K}">${k}</text></g>`).join("")}</g>
    <path d="M60 80h50M80 64h40" stroke="${C}" stroke-width="6" stroke-linecap="round" opacity=".7"/></svg>`,
  stack: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid meet">
    ${[[130,190,140],[140,160,124],[146,130,112],[150,100,104]].map(([x,y,w],i)=>`<rect x="${x}" y="${y}" width="${w}" height="26" rx="8" fill="${i%2?K:C}"/>`).join("")}
    <rect x="200" y="54" width="104" height="26" rx="8" fill="${C}" opacity=".9"/><path d="M316 67h40" stroke="${C}" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 12"/>
    <rect x="254" y="104" width="26" height="22" rx="6" fill="${C}" opacity=".5" transform="rotate(18 267 115)"/></svg>`,
  gap: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid meet">
    <rect x="20" y="180" width="140" height="60" rx="12" fill="${K}"/><rect x="236" y="180" width="160" height="60" rx="12" fill="${K}"/>
    <path d="M110 170q80-130 160 0" fill="none" stroke="${C}" stroke-width="5" stroke-dasharray="2 12" stroke-linecap="round"/>
    <g transform="translate(176 66) rotate(14)"><rect x="-20" y="-20" width="40" height="40" rx="10" fill="${C}"/><circle cx="6" cy="-4" r="4" fill="${K}"/></g>
    <circle cx="330" cy="70" r="26" fill="${D}" opacity=".5"/></svg>`,
  faker: `<svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid meet">
    ${[[52,64,-7],[150,50,2],[248,64,8]].map(([x,y,r],i)=>`<g transform="translate(${x} ${y}) rotate(${r})"><rect width="96" height="74" rx="10" fill="${C}"/>${i===1?`<path d="M24 52q12-34 24-14t24-12" fill="none" stroke="${K}" stroke-width="5" stroke-linecap="round"/><circle cx="48" cy="22" r="6" fill="${K}"/>`:`<circle cx="48" cy="34" r="16" fill="none" stroke="${K}" stroke-width="5"/><path d="M28 60h40" stroke="${K}" stroke-width="5" stroke-linecap="round"/>`}</g>`).join("")}
    <g transform="translate(200 186)"><path d="M-62 0q62-34 124 0q-62 34-124 0z" fill="${K}"/><circle cx="-26" cy="0" r="9" fill="${C}"/><circle cx="26" cy="0" r="9" fill="${C}"/></g></svg>`
});
window.GiGArt = ART;
})();
