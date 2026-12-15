// Shared limb geometry: the SVG portraits (menus) and the canvas fighters use
// the same shapes, so a fighter looks the same everywhere.
(function (SW) {
  'use strict';

  // Leg line runs straight down from the hip; the foot sits at the foot point.
  function legLine(leg, off) {
    return {
      x1: leg.hip[0],
      y1: leg.hip[1],
      x2: leg.hip[0] + off[0],
      y2: leg.foot[1] - 5 + off[1],
      fx: leg.foot[0] + off[0],
      fy: leg.foot[1] + off[1],
    };
  }

  // Arm: a curve from shoulder to hand, elbow pushed outward like the design.
  function armCurve(sh, hand) {
    return { x1: sh[0], y1: sh[1], cx: hand[0], cy: sh[1] + 4, x2: hand[0], y2: hand[1] };
  }

  function limbsSvg(def) {
    const ink = SW.INK;
    let lines = '';
    let ends = '';
    for (const leg of def.legs) {
      const l = legLine(leg, [0, 0]);
      lines += `<path d="M${l.x1} ${l.y1}L${l.x2} ${l.y2}"/>`;
      ends += `<ellipse cx="${l.fx}" cy="${l.fy}" rx="15" ry="8"/>`;
    }
    for (const arm of def.arms) {
      const a = armCurve(arm.sh, arm.hand);
      lines += `<path d="M${a.x1} ${a.y1}Q${a.cx} ${a.cy} ${a.x2} ${a.y2}"/>`;
      ends += `<circle cx="${a.x2}" cy="${a.y2}" r="10"/>`;
    }
    return (
      `<g fill="none" stroke="${ink}" stroke-width="${def.limbW}" stroke-linecap="round">${lines}</g>` +
      `<g fill="${SW.HAND}" stroke="${ink}" stroke-width="5">${ends}</g>`
    );
  }

  function svgDoc(inner, size) {
    const w = size ? size * 200 : 200;
    const h = size ? size * 220 : 220;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220" width="${w}" height="${h}">${inner}</svg>`;
  }

  // Full portrait with limbs, for menus.
  function portraitSvg(def, label) {
    const aria = label ? ` role="img" aria-label="${label}"` : ' aria-hidden="true"';
    return svgDoc(limbsSvg(def) + def.body).replace('<svg ', `<svg${aria} `);
  }

  // Body only (no limbs), rasterised at 2x for the canvas.
  function bodyDataUrl(def) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgDoc(def.body, 2));
  }

  SW.art = { legLine, armCurve, limbsSvg, portraitSvg, bodyDataUrl };
})((globalThis.SW = globalThis.SW || {}));
