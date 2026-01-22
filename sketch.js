// p5.js — Tear cloth with irregular crack fibers (less regular needle alignment)
// Controls: '+' sparser, '-' denser, 'r' reset

let pts = [];
let tears = [];

const phrase =
  "Title: Motherhood—Nourishment (汁)\n" +
  "Materials: Breast Milk, Latex, Rubber, Needle, Salt.\n" +
  "Motherhood—a fate threaded by pain and love—is an endurance drifting toward its own vanishing.\n" +
  "母职是一场痛苦与爱交织的宿命，是一场走向消逝的忍耐。";

let fontSize = 18;

// density control (default denser)
let densityLevel0 = -2;
let densityLevel = densityLevel0;
let cellWBase = 12;
let cellHBase = 22;

// cloth transform
const CLOTH_SCALE = 0.94;
const CLOTH_MARGIN = 0.04;
function clothTX() { return width * CLOTH_MARGIN; }
function clothTY() { return height * CLOTH_MARGIN; }

// look
const TEXT_GRAY = 70;
const GRID_ALPHA = 18;

// tear
const TEAR_STEP_MIN = 10;
const TEAR_STEP_MAX = 22;
const TEAR_TURN = 0.72;
const TEAR_LIFE = 240;
const TEAR_WIDTH = 30;
const TEAR_OPEN = 10;

// needle
const NEEDLE_MAXLEN = 100;
const NEEDLE_THICK_MAX = 2;

// crack band controls
const PATCH_FREQ = 0.075;
const PATCH_POWER = 0.75;

// near-click emphasis
const ORIGIN_BOOST_RADIUS = 220;
const ORIGIN_DENSE_GAIN = 0.30;
const ORIGIN_SPL_GAIN = 2.0;

// NEW: irregularity controls (break the "rows" feeling)
const FIBER_MISS_BASE = 0.1;    // base chance of no-needle (creates gaps)
const FIBER_MISS_FAR = 0.5;     // farther from click: more missing
const FIBER_OFF_TAN = 60;        // max tangent offset
const FIBER_OFF_NOR = 90;        // max normal offset
const FIBER_NOISE_FREQ = 0.55;  // spatial irregularity frequency

let colText, colBlood;

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);

  textFont("serif");
  textSize(fontSize);
  textAlign(LEFT, TOP);

  colText = color(TEXT_GRAY, TEXT_GRAY, TEXT_GRAY);
  colBlood = color(180, 0, 0);

  cellWBase = max(8, textWidth("M"));
  cellHBase = fontSize * 1.25;

  buildGridText();
}

function buildGridText() {
  pts = [];

  const stepMul = pow(1.15, densityLevel);
  const cellW = max(5, cellWBase * stepMul);
  const cellH = max(9, cellHBase * stepMul);

  const cols = max(1, floor(width / cellW));
  const rows = max(1, floor(height / cellH));

  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = phrase[idx % phrase.length];
      idx++;

      const x = c * cellW + 2;
      const y = r * cellH + 2;

      pts.push(new LetterPoint(ch, x, y, c, r));
    }
  }
}

class Tear {
  constructor(x, y) {
    this.id = random(1e9);
    this.origin = createVector(x, y);
    this.points = [createVector(x, y)];

    const a = noise(x * 0.01, y * 0.01, this.id * 0.000001) * TWO_PI * 2;
    this.dir = createVector(cos(a), sin(a));

    this.age = 0;
    this.maxAge = TEAR_LIFE;

    this.turnSeed = random(1000);
    this.width = TEAR_WIDTH;
    this.open = TEAR_OPEN;
  }

  grow(t) {
    if (this.age >= this.maxAge) return;

    const last = this.points[this.points.length - 1];

    const turn =
      (noise(this.turnSeed, t * 0.9, this.age * 0.06) - 0.5) * TEAR_TURN * TWO_PI;

    const grain =
      (noise(last.x * 0.006, last.y * 0.006, t * 0.25) - 0.5) * 0.38 * TWO_PI;

    this.dir.rotate(turn + grain);
    this.dir.normalize();

    const step = lerp(
      TEAR_STEP_MIN,
      TEAR_STEP_MAX,
      noise(this.turnSeed + 99, this.age * 0.07)
    );

    const next = p5.Vector.add(last, p5.Vector.mult(this.dir, step));

    if (next.x < 10 || next.x > width - 10) this.dir.x *= -1;
    if (next.y < 10 || next.y > height - 10) this.dir.y *= -1;

    const clamped = createVector(
      constrain(next.x, 10, width - 10),
      constrain(next.y, 10, height - 10)
    );

    this.points.push(clamped);
    if (this.points.length > 420) this.points.shift();

    this.age++;
  }

  closestInfo(px, py) {
    if (this.points.length < 2) return { hit: false };

    let bestD2 = Infinity;
    let best = null;

    for (let i = 0; i < this.points.length - 1; i++) {
      const a = this.points[i];
      const b = this.points[i + 1];

      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const wx = px - a.x;
      const wy = py - a.y;

      const vv = vx * vx + vy * vy;
      if (vv < 1e-8) continue;

      let t = (wx * vx + wy * vy) / vv;
      t = constrain(t, 0, 1);

      const cx = a.x + vx * t;
      const cy = a.y + vy * t;

      const dx = px - cx;
      const dy = py - cy;
      const d2 = dx * dx + dy * dy;

      if (d2 < bestD2) {
        const cross = vx * dy - vy * dx;
        const side = cross >= 0 ? 1 : -1;

        const mag = sqrt(vv);
        const tx = vx / mag;
        const ty = vy / mag;

        bestD2 = d2;
        best = {
          d: sqrt(d2),
          side,
          tangent: createVector(tx, ty),
          segIndex: i,
          tearId: this.id,
          origin: this.origin,
        };
      }
    }

    if (!best) return { hit: false };
    best.hit = true;
    return best;
  }
}

class LetterPoint {
  constructor(ch, bx, by, c, r) {
    this.ch = ch;
    this.base = createVector(bx, by);
    this.pos = createVector(bx, by);
    this.vel = createVector(0, 0);
    this.c = c;
    this.r = r;

    this.seed = random(100000);
    this.tearAmt = 0;
    this.alpha = 190;

    this.sizeRand = random(0.15, 1.3);
    this.nJit = random(0.8, 1.6);

    // NEW: stable per-letter offsets to break alignment
    this.offSeed = random(1000);
    this.offTan0 = random(-1, 1);
    this.offNor0 = random(-1, 1);

    this._tan = null;
    this._originK = 0;
    this._bestAmt = 0;
    this._bestTearId = 0;
  }

  update(t) {
    // cloth drift
    const d = clothDisplace(this.base.x, this.base.y, t);
    const target = p5.Vector.add(this.base, d);

    const k = 0.06;
    const damp = 0.86;
    const acc = p5.Vector.sub(target, this.pos).mult(k);

    this.vel.add(acc);
    this.vel.mult(damp);

    // best tear influence
    let bestAmt = 0;
    let bestSide = 1;
    let bestTan = null;
    let bestOrigin = null;
    let bestTearId = 0;

    for (const tr of tears) {
      const info = tr.closestInfo(this.pos.x, this.pos.y);
      if (!info.hit) continue;

      if (info.d < tr.width) {
        let u = 1.0 - info.d / tr.width;

        const od = dist(this.pos.x, this.pos.y, info.origin.x, info.origin.y);
        const originK = constrain(1.0 - od / ORIGIN_BOOST_RADIUS, 0, 1);

        let patch = noise(
          this.pos.x * PATCH_FREQ + info.tearId * 0.000001,
          this.pos.y * PATCH_FREQ + info.tearId * 0.000002,
          info.segIndex * 0.13
        );
        patch = pow(patch, PATCH_POWER);

        const gateThreshold = 0.46 - ORIGIN_DENSE_GAIN * originK;
        const gate = patch > gateThreshold ? 1 : 0;

        u *= gate;
        u = pow(u, 1.05);
        u *= (1.0 + 0.55 * originK);

        if (u > bestAmt) {
          bestAmt = u;
          bestSide = info.side;
          bestTan = info.tangent.copy();
          bestOrigin = info.origin.copy();
          bestTearId = info.tearId;
        }
      }
    }

    this._bestAmt = bestAmt;
    this._bestTearId = bestTearId;

    if (bestAmt > 0) {
      this.tearAmt = min(1, this.tearAmt + bestAmt * 0.34);
      this._tan = bestTan;

      const od = dist(this.pos.x, this.pos.y, bestOrigin.x, bestOrigin.y);
      const originK = constrain(1.0 - od / ORIGIN_BOOST_RADIUS, 0, 1);
      this._originK = originK;

      // open cloth
      const normal = createVector(-bestTan.y, bestTan.x).mult(bestSide);
      const openJ = (noise(this.seed + bestTearId * 0.00001, t * 1.0) - 0.5) * 0.75;
      const open = (TEAR_OPEN * (0.7 + 0.55 * openJ)) * this.tearAmt;
      this.vel.add(normal.mult(open * 0.04));

      // stress jitter
      const j = (0.85 + 0.65 * originK) * bestAmt;
      this.vel.x += (noise(this.seed + t * 3.0) - 0.5) * j;
      this.vel.y += (noise(this.seed + 99 + t * 3.0) - 0.5) * j;

      this.alpha = lerp(this.alpha, 120, bestAmt * 0.20);
    } else {
      this.tearAmt = max(0, this.tearAmt - 0.08);
      this.alpha = lerp(this.alpha, 190, 0.05);
      this._tan = null;
      this._originK = 0;
      this._bestTearId = 0;
    }

    this.vel.mult(lerp(1.0, 0.82, this.tearAmt));
    this.pos.add(this.vel);
  }

  draw(t) {
    const a = this.tearAmt;

    // base text
    if (a < 0.10) {
      noStroke();
      fill(TEXT_GRAY, TEXT_GRAY, TEXT_GRAY, this.alpha);
      text(this.ch, this.pos.x, this.pos.y);
      return;
    }

    // faint ghost
    if (a < 0.95) {
      noStroke();
      fill(TEXT_GRAY, TEXT_GRAY, TEXT_GRAY, this.alpha * (1.0 - a) * 0.55);
      text(this.ch, this.pos.x, this.pos.y);
    }

    const originK = this._originK;

    // blood redness: closer to origin => more red
    const kCol = constrain(pow(a, 0.55) * (0.3 + 0.99 * originK), 0, 1);
    const needleCol = lerpColor(colText, colBlood, kCol);

    // angle mostly aligned to tear tangent
    let baseAng;
    if (this._tan) baseAng = atan2(this._tan.y, this._tan.x);
    else baseAng = noise(this.pos.x * 0.012, this.pos.y * 0.012, t * 0.35) * TWO_PI * 2;

    // keep jitter small (tear-like, not spinning)
    const jitterMax = radians(20 + 30 * (1.0 - originK)); // tighter near origin
    const jitter = (noise(this.seed, t * 0.9) - 0.5) * 2.0 * jitterMax * this.nJit * a;
    const ang = baseAng + jitter;

    // ====== NEW: break the "regular grid rows" ======
    // compute local tangent/normal for offsets
    const tan = createVector(cos(ang), sin(ang));
    const nor = createVector(-tan.y, tan.x);

    // irregular offset fields (stable-ish, not flickery)
    const nOff = noise(
      this.pos.x * FIBER_NOISE_FREQ + this.offSeed,
      this.pos.y * FIBER_NOISE_FREQ + this.offSeed,
      this._bestTearId * 0.000001
    );

    // tangent/normal offsets (stronger farther from origin; near origin more "packed")
    const pack = 0.45 + 0.55 * originK; // 0.45..1.0
    const offTan = (this.offTan0 * 0.6 + (nOff - 0.5) * 1.2) * FIBER_OFF_TAN * (1.0 - pack * 0.35);
    const offNor = (this.offNor0 * 0.6 + (noise(this.offSeed + 9.9, this.pos.x * 0.03, this.pos.y * 0.03) - 0.5) * 1.2) * FIBER_OFF_NOR * (1.0 + 0.45 * (1.0 - originK));

    // “missing fibers” to create gaps and raggedness (less missing near origin)
    const missChance = lerp(FIBER_MISS_FAR, FIBER_MISS_BASE, originK);
    const missNoise = noise(this.seed + 77.7, this.pos.x * 0.06, this.pos.y * 0.06);
    const miss = missNoise < missChance ? 1 : 0;

    // center with offsets
    const cx = this.pos.x + tan.x * offTan + nor.x * offNor;
    const cy = this.pos.y + tan.y * offTan + nor.y * offNor;

    // size variation more obvious
    const sizePulse = 0.50 + 0.70 * noise(this.seed + 33.3, t * 1.6);
    let L =
      lerp(9, NEEDLE_MAXLEN, pow(a, 1.15)) *
      this.sizeRand *
      sizePulse *
      (0.85 + 0.35 * originK);

    // if "miss", keep only a short thorn sometimes (still not circles)
    if (miss) L *= (0.15 + 0.35 * noise(this.seed + 101.1));

    // width (<= max)
    const w =
      NEEDLE_THICK_MAX *
      lerp(0.50, 1.0, this.sizeRand) *
      (0.85 + 0.25 * noise(this.seed + 9.9, t * 1.2)) *
      (0.85 + 0.25 * originK);

    // draw main fiber needle (irregular tapered, not perfectly symmetric)
    drawTaperedFiber(cx, cy, ang, L, w, needleCol, 240, this.seed);

    // denser crack teeth near origin (but also irregularly offset)
    const splBase = 1 + floor(lerp(0, 2, pow(a, 1.1)));
    const splExtra = floor(ORIGIN_SPL_GAIN * originK);
    const splCount = splBase + splExtra;

    for (let i = 0; i < splCount; i++) {
      const si = this.seed + i * 71.7;

      const sJitMax = radians(14); // still tear-like
      const sAng = baseAng + (noise(si, t * 1.3) - 0.5) * 2.0 * sJitMax;

      const sL = min(L, L * (0.18 + 0.34 * noise(si + 9.9, t * 1.1)));
      const sW = w * (0.55 + 0.35 * noise(si + 19.2));

      // branch offset: irregular, not evenly spaced
      const branchOffTan = (noise(si + 22.2, this.pos.x * 0.07, this.pos.y * 0.07) - 0.5) * (10 + 18 * originK) * a;
      const branchOffNor = (noise(si + 33.3, this.pos.x * 0.08, this.pos.y * 0.08) - 0.5) * (8 + 22 * originK) * a;

      const bTan = createVector(cos(baseAng), sin(baseAng));
      const bNor = createVector(-bTan.y, bTan.x);

      const sx = cx + bTan.x * branchOffTan + bNor.x * branchOffNor;
      const sy = cy + bTan.y * branchOffTan + bNor.y * branchOffNor;

      const branchCol = lerpColor(needleCol, colBlood, 0.35);
      drawTaperedFiber(sx, sy, sAng, sL, sW, branchCol, 200, si);
    }
  }
}

// Irregular tapered “fiber needle” with pointed ends (less uniform than a diamond)
function drawTaperedFiber(cx, cy, ang, L, w, col, alpha, seed) {
  const tnx = cos(ang), tny = sin(ang);
  const nx = -tny, ny = tnx;

  // asymmetry: tips not equal
  const tipA = 0.55 + 0.35 * noise(seed + 1.1);
  const tipB = 0.55 + 0.35 * noise(seed + 2.2);

  const ax = cx - tnx * (L * 0.5 * tipA);
  const ay = cy - tny * (L * 0.5 * tipA);
  const bx = cx + tnx * (L * 0.5 * tipB);
  const by = cy + tny * (L * 0.5 * tipB);

  // thickness varies along fiber
  const wMid = w * (0.65 + 0.55 * noise(seed + 3.3));
  const wA = w * (0.15 + 0.20 * noise(seed + 4.4)); // very thin near tip
  const wB = w * (0.15 + 0.20 * noise(seed + 5.5));

  // mid points a bit offset to avoid perfect straightness
  const bend = (noise(seed + 6.6) - 0.5) * min(10, L * 0.25);
  const mx = cx + nx * bend * 0.35;
  const my = cy + ny * bend * 0.35;

  const m1x = mx + nx * (wMid * 0.5);
  const m1y = my + ny * (wMid * 0.5);
  const m2x = mx - nx * (wMid * 0.5);
  const m2y = my - ny * (wMid * 0.5);

  // tip-side points
  const a1x = ax + nx * (wA * 0.5);
  const a1y = ay + ny * (wA * 0.5);
  const a2x = ax - nx * (wA * 0.5);
  const a2y = ay - ny * (wA * 0.5);

  const b1x = bx + nx * (wB * 0.5);
  const b1y = by + ny * (wB * 0.5);
  const b2x = bx - nx * (wB * 0.5);
  const b2y = by - ny * (wB * 0.5);

  noStroke();
  fill(red(col), green(col), blue(col), alpha);

  // polygon fiber (pointed ends, irregular mid)
  beginShape();
  vertex(ax, ay);
  vertex(a1x, a1y);
  vertex(m1x, m1y);
  vertex(b1x, b1y);
  vertex(bx, by);
  vertex(b2x, b2y);
  vertex(m2x, m2y);
  vertex(a2x, a2y);
  endShape(CLOSE);

  // subtle center line (adds sharpness)
  stroke(red(col), green(col), blue(col), alpha * 0.55);
  strokeWeight(1);
  line(ax, ay, bx, by);
}

function clothDisplace(x, y, t) {
  const nx = x * 0.0035;
  const ny = y * 0.0035;

  const n1 = noise(nx, ny, t * 0.35);
  const n2 = noise(nx * 0.7 + 10.0, ny * 0.7 + 10.0, t * 0.18);

  const amp = 18 + 12 * (n2 - 0.5);
  const ang = TWO_PI * n1 * 2.0;

  return createVector(cos(ang), sin(ang)).mult(amp);
}

function draw() {
  background(250);
  const t = millis() * 0.001;

  for (const tr of tears) tr.grow(t);

  push();
  translate(clothTX(), clothTY());
  scale(CLOTH_SCALE);

  for (const pt of pts) pt.update(t);
  for (const pt of pts) pt.draw(t);

  drawWovenGrid(t);

  pop();
}

function drawWovenGrid(t) {
  stroke(40, GRID_ALPHA);
  strokeWeight(1);
  noFill();

  const stepMul = pow(1.15, densityLevel);
  const step = 56 * stepMul;
  const margin = 12;

  for (let y = margin; y <= height - margin; y += step) {
    beginShape();
    for (let x = margin; x <= width - margin; x += 20) {
      const d = clothDisplace(x, y, t);
      vertex(x + d.x * 0.25, y + d.y * 0.7);
    }
    endShape();
  }

  stroke(40, GRID_ALPHA * 0.7);
  for (let x = margin; x <= width - margin; x += step) {
    beginShape();
    for (let y = margin; y <= height - margin; y += 20) {
      const d = clothDisplace(x, y, t);
      vertex(x + d.x * 0.7, y + d.y * 0.25);
    }
    endShape();
  }
}

function mouseToCloth(mx, my) {
  const x = (mx - clothTX()) / CLOTH_SCALE;
  const y = (my - clothTY()) / CLOTH_SCALE;
  return createVector(x, y);
}

function mousePressed() {
  const p = mouseToCloth(mouseX, mouseY);
  tears.push(new Tear(p.x, p.y));
  if (tears.length > 8) tears.shift();
}

function keyPressed() {
  if (key === '+' || key === '=') {
    densityLevel = min(densityLevel + 1, 10);
    buildGridText();
  } else if (key === '-') {
    densityLevel = max(densityLevel - 1, -12);
    buildGridText();
  } else if (key === 'r' || key === 'R') {
    densityLevel = densityLevel0;
    tears = [];
    buildGridText();
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  cellWBase = max(8, textWidth("M"));
  cellHBase = fontSize * 1.25;
  buildGridText();
}
