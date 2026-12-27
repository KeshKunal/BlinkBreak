import sharp from "sharp";

// Draw the same lake at two sizes. The small copy travels in the isolated
// content script so no website needs access to extension resources.
let seed = 42;
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const width = 1080,
  height = 688;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="688">
<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#c6c1fb"/><stop offset=".42" stop-color="#f2d6ec"/><stop offset=".61" stop-color="#ffba98"/><stop offset=".77" stop-color="#ffdb98"/></linearGradient>
<linearGradient id="lake" x2="0" y2="1"><stop stop-color="#ffd2ad"/><stop offset=".47" stop-color="#da95b1"/><stop offset="1" stop-color="#7465ac"/></linearGradient>
<radialGradient id="glow"><stop stop-color="#fff4b2"/><stop offset="1" stop-color="#ffcf96" stop-opacity="0"/></radialGradient>
</defs><rect width="1080" height="688" fill="url(#sky)"/>
<circle cx="540" cy="458" r="218" fill="url(#glow)"/>
<circle cx="540" cy="449" r="66" fill="#fff8d6"/>`;
function path(d, fill, opacity = 1) {
  svg += '<path d="' + d + '" fill="' + fill + '" opacity="' + opacity + '"/>';
}
for (const [x, y, w] of [
  [-80, 245, 300],
  [57, 274, 224],
  [850, 155, 360],
  [756, 176, 165],
  [745, 320, 365],
  [-60, 358, 490],
  [302, 368, 149],
  [612, 406, 160],
]) {
  path(
    `M${x} ${y} q${w * 0.28} -10 ${w * 0.34} -8 c${w * 0.1} -20 ${w * 0.16} -10 ${w * 0.25} -9 q${w * 0.12} 0 ${w * 0.15} 9 L${x + w} ${y}Z`,
    "#fff4eb",
    0.48,
  );
}
for (const [x, y, s] of [
  [805, 284, 1.2],
  [852, 250, 0.86],
  [889, 293, 0.59],
  [251, 342, 0.72],
  [220, 314, 0.44],
]) {
  svg += `<path transform="translate(${x} ${y}) scale(${s}) rotate(-10)" d="M-21 -7Q-11 -9 0 -1Q7 -12 23 -11Q8 -7 1 5Q-8 -4 -21 -7" fill="#554377"/>`;
}
function pine(x, y, h, fill) {
  let d = `M${x} ${y - h}`;
  for (const side of [1, -1]) {
    for (let i = 1; i < 16; i++) {
      const p = i / 17,
        a = h * (0.018 + p * 0.16) * side;
      const b = y - h + p * h;
      d += `L${x + a * (0.67 + random() * 0.52)} ${b}l${-a * 0.27} -${h * 0.016} l${a * 0.1} ${h * 0.018} L${x + a * 0.33} ${b - h * 0.029}`;
    }
    d += `L${x + h * 0.014 * side} ${y}H${x}V${y - h}`;
  }
  path(d, fill);
}
function ridge(points, color, rough, trees = 0) {
  const profile = [];
  function walk(x, y, end, last, noise) {
    if (end - x <= 2) {
      profile.push([x, y]);
      return;
    }
    const mid = (x + end) >> 1,
      peak = (y + last) / 2 + (random() - 0.5) * noise;
    walk(x, y, mid, peak, noise * 0.62);
    walk(mid, peak, end, last, noise * 0.62);
  }
  for (let i = 2; i < points.length; i += 2) walk(...points.slice(i - 2, i + 2), rough);
  const [end, last] = points.slice(-2);
  path(
    "M" +
      profile.map(([x, y]) => x + " " + Math.round(y)).join("L") +
      "L" +
      end +
      " " +
      last +
      "V" +
      (end === 1080 && points[0] === 0 ? 688 : points[0] === 0 ? last : points[1]) +
      "H" +
      points[0] +
      "Z",
    color,
  );
  if (trees)
    for (const [x, y] of profile)
      if (random() < 0.45) pine(x, y + 4, trees * (0.26 + random() * 0.94), color);
}
ridge(
  [
    0, 343, 115, 382, 218, 368, 345, 437, 411, 421, 540, 478, 665, 435, 734, 449, 885, 374, 960,
    390, 1080, 322,
  ],
  "#dd8b97",
  29,
);
ridge(
  [
    0, 310, 107, 337, 191, 404, 290, 419, 380, 476, 487, 482, 564, 500, 738, 454, 830, 437, 1007,
    344, 1080, 322,
  ],
  "#ae73a4",
  26,
);
ridge(
  [0, 356, 220, 439, 301, 463, 494, 505, 590, 512, 724, 480, 855, 446, 1080, 387],
  "#825e9d",
  20,
  10,
);
svg += '<rect y="509" width="1080" height="185" fill="url(#lake)"/>';
for (let i = 0; i < 470; i++) {
  const x = random() * 1080,
    y = 510 + random() * 178;
  path(
    `M${x} ${y}h${10 + random() * 90}l-11 1.6Z`,
    random() < 0.5 ? "#ffe2be" : "#7b599a",
    random() * 0.53,
  );
}
for (let i = 0; i < 86; i++) {
  const y = 509 + random() * 165,
    w = random() * (20 + (y - 509) * 0.45);
  path(
    `M${540 - w / 2 + (random() - 0.5) * (48 + y * 0.09)} ${y}h${w}l-10 3Z`,
    "#fff2b6",
    0.3 + random() * 0.65,
  );
}
ridge([0, 405, 125, 438, 255, 503, 372, 525, 424, 535], "#564787", 14, 28);
ridge([676, 555, 753, 534, 859, 516, 960, 445, 1080, 419], "#53417e", 19, 29);
ridge([0, 465, 169, 552, 333, 585, 458, 655, 510, 688], "#403568", 22, 42);
ridge([624, 688, 756, 610, 893, 581, 1080, 476], "#392e66", 21, 39);
for (const [x, y, h] of [
  [1052, 520, 206],
  [1000, 550, 150],
  [954, 584, 205],
  [920, 606, 127],
  [883, 605, 81],
  [82, 552, 167],
  [138, 572, 105],
  [186, 605, 136],
  [222, 620, 87],
])
  pine(x, y, h, "#3d326a");
ridge([0, 540, 125, 614, 273, 634, 369, 688], "#261f50", 12, 39);
ridge([735, 688, 902, 642, 1080, 562], "#261f50", 16, 52);
for (const [x, y, h] of [
  [37, 611, 308],
  [98, 629, 195],
  [128, 637, 122],
  [241, 664, 110],
  [284, 679, 75],
  [1044, 606, 228],
  [982, 632, 143],
  [882, 676, 103],
  [856, 671, 63],
])
  pine(x, y, h, "#261f50");
svg += "</svg>";
const pixels = await sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer();
for (let i = 0; i < pixels.length; i += 3) {
  const noise = (random() + random() - 1) * 8;
  for (let k = 0; k < 3; k++) pixels[i + k] = Math.max(0, Math.min(255, pixels[i + k] + noise));
}
const scene = sharp(pixels, { raw: { width, height, channels: 3 } });
await scene.clone().webp({ quality: 78 }).toFile("public/lake.webp");
await scene.clone().resize(600).webp({ quality: 79 }).toFile("src/content/lake.webp");
