/* ОКО-ШІ (EYE-AI) — аналіз відео з БпЛА у браузері. Працює офлайн після першого завантаження. */
'use strict';

// ------------------------------------------------------------ мови
const I18N = {
  uk: {
    subtitle: 'Аналіз відео з БпЛА', chooseSource: 'Оберіть джерело відео',
    chooseHint: 'ШІ підсвітить піхоту, техніку й дрони в небі',
    srcFile: 'Відеозапис', srcFileS: 'файл з дрона', srcScreen: 'Екран', srcScreenS: 'наживо, вікно пульта',
    srcCam: 'Камера', srcCamS: 'HDMI-грабер, вебкамера', demo: 'Демо:', demoDrone: 'дрон у небі', demoInf: 'піхота і техніка',
    loadingModel: 'Завантаження ШІ…', inf: 'ПІХОТА', veh: 'ТЕХНІКА', air: 'ДРОНИ', mov: 'РУХ',
    show: 'Показувати', smallInf: 'Дрібна піхота (з висоти)', sens: 'Піхота, техніка', sensAir: 'Дрони', sensH: 'Чутливість', log: 'Журнал виявлень',
    csv: 'CSV', clear: 'Очистити', logEmpty: 'Поки що нічого не виявлено', foot: 'Для внутрішнього користування. Рішення приймає оператор.', credit: 'Розробник: Юрій Мельничук, 158 навчальний центр, позивний «Композитор»',
    stReady: 'ШІ готовий', stLoad: 'Завантаження ШІ…', stErr: 'Помилка ШІ', stRun: 'Аналіз',
    lInf: 'ПІХОТА', lVeh: 'ТЕХНІКА', lAir: 'ДРОН', lMov: 'РУХ', hidden: 'схований?',
    tRecOn: 'Запис увімкнено', tRecSaved: 'Запис збережено', tShot: 'Знімок збережено', tEnd: 'Кінець запису',
    tNoCam: 'Немає доступу до камери', tNoScreen: 'Захоплення екрана скасовано', tCleared: 'Журнал очищено',
    tCsv: 'Журнал збережено', tSmallOn: 'Режим дрібної піхоти: точніше, але повільніше', tNothing: 'Журнал порожній',
    fps: 'к/с', pause: 'Пауза', rec: 'Запис', shot: 'Знімок', stop: 'Стоп', confirmClear: 'Очистити журнал виявлень?',
  },
  en: {
    subtitle: 'UAV video analysis', chooseSource: 'Choose a video source',
    chooseHint: 'AI highlights infantry, vehicles and drones in the sky',
    srcFile: 'Video file', srcFileS: 'drone recording', srcScreen: 'Screen', srcScreenS: 'live, controller window',
    srcCam: 'Camera', srcCamS: 'HDMI grabber, webcam', demo: 'Demo:', demoDrone: 'drone in the sky', demoInf: 'infantry & vehicles',
    loadingModel: 'Loading AI…', inf: 'INFANTRY', veh: 'VEHICLES', air: 'DRONES', mov: 'MOTION',
    show: 'Show', smallInf: 'Small infantry (high altitude)', sens: 'Infantry, vehicles', sensAir: 'Drones', sensH: 'Sensitivity', log: 'Detection log',
    csv: 'CSV', clear: 'Clear', logEmpty: 'Nothing detected yet', foot: 'For internal use. The operator makes the decision.', credit: 'Developer: Yuriy Melnychuk, 158th Training Centre, callsign “Kompozytor”',
    stReady: 'AI ready', stLoad: 'Loading AI…', stErr: 'AI error', stRun: 'Analysing',
    lInf: 'INFANTRY', lVeh: 'VEHICLE', lAir: 'DRONE', lMov: 'MOTION', hidden: 'hidden?',
    tRecOn: 'Recording', tRecSaved: 'Recording saved', tShot: 'Snapshot saved', tEnd: 'End of video',
    tNoCam: 'No camera access', tNoScreen: 'Screen capture cancelled', tCleared: 'Log cleared',
    tCsv: 'Log saved', tSmallOn: 'Small-infantry mode: more accurate, slower', tNothing: 'Log is empty',
    fps: 'fps', pause: 'Pause', rec: 'Record', shot: 'Snapshot', stop: 'Stop', confirmClear: 'Clear the detection log?',
  },
};
const CLS = ['INF', 'VEH', 'AIR', 'MOV'];
const COL = { INF: '#ff4b3e', VEH: '#ffcf33', AIR: '#45f07a', MOV: '#ff9a1f' };
const LBL = { INF: 'lInf', VEH: 'lVeh', AIR: 'lAir', MOV: 'lMov' };
// COCO → наші класи
const COCO = { 0: 'INF', 1: 'VEH', 2: 'VEH', 3: 'VEH', 5: 'VEH', 6: 'VEH', 7: 'VEH', 8: 'VEH', 4: 'AIR', 14: 'AIR', 33: 'AIR' };
const COCO_IDX = Object.keys(COCO).map(Number);

// ------------------------------------------------------------ налаштування
const S = { lang: 'uk', show: { INF: true, VEH: true, AIR: true, MOV: true }, small: false, sens: 25, sensAir: 15 };
try { Object.assign(S, JSON.parse(localStorage.getItem('oko.settings') || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem('oko.settings', JSON.stringify(S)); } catch (e) {} };
const t = k => (I18N[S.lang] && I18N[S.lang][k]) || I18N.uk[k] || k;

const $ = id => document.getElementById(id);
const canvas = $('canvas'), ctx = canvas.getContext('2d');
const video = $('video');

// ------------------------------------------------------------ ШІ-модель
let session = null, ep = 'CPU', modelPromise = null;
const IN = 640;
function setStatus(kind, text) { const c = $('status'); c.className = 'chip ' + kind; $('statusText').textContent = text; }
// ШІ працює у фоновому потоці (worker). Якщо GPU зависає — потік обриваємо і запускаємо CPU.
function makeWorker(epName) {
  return new Promise((resolve, reject) => {
    const w = new Worker('worker.js'); const pend = new Map(); let seq = 0;
    const api = {
      w, run(data) { return new Promise((res, rej) => { const id = ++seq; pend.set(id, { res, rej }); w.postMessage({ type: 'run', id, data, size: IN }, [data.buffer]); }); },
      kill() { w.terminate(); pend.forEach(p => p.rej(new Error('stopped'))); pend.clear(); },
    };
    const to = setTimeout(() => { api.kill(); reject(new Error('init timeout')); }, 60000);
    w.onmessage = e => {
      const m = e.data;
      if (m.type === 'ready') { clearTimeout(to); resolve(api); }
      else if (m.type === 'out') { const p = pend.get(m.id); if (p) { pend.delete(m.id); p.res(m); } }
      else if (m.type === 'error') { if (m.id && pend.has(m.id)) { pend.get(m.id).rej(new Error(m.msg)); pend.delete(m.id); } else { clearTimeout(to); api.kill(); reject(new Error(m.msg)); } }
    };
    w.onerror = e => { clearTimeout(to); api.kill(); reject(new Error(e.message || 'worker error')); };
    const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
    w.postMessage({ type: 'init', ep: epName, threads, base: new URL('./', location.href).href });
  });
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
async function loadModel() {
  if (modelPromise) return modelPromise;
  modelPromise = (async () => {
    setStatus('busy', t('stLoad'));
    let gpuBad = false; try { gpuBad = localStorage.getItem('oko.gpuBad') === '1'; } catch (e) {}
    const forceCpu = /[?&]cpu\b/.test(location.search) || gpuBad;
    if (navigator.gpu && !forceCpu) {
      let w = null;
      try {
        w = await makeWorker('webgpu');
        await withTimeout(w.run(new Float32Array(3 * IN * IN)), 20000);      // компіляція
        const t0 = performance.now();
        await withTimeout(w.run(new Float32Array(3 * IN * IN)), 3000);       // швидкість
        if (performance.now() - t0 > 900) throw new Error('GPU slow');
        session = w; ep = 'GPU';
      } catch (e) { console.warn('WebGPU → CPU:', e.message); if (w) w.kill(); try { localStorage.setItem('oko.gpuBad', '1'); } catch (x) {} }
    }
    if (!session) { session = await makeWorker('wasm'); ep = 'CPU'; await session.run(new Float32Array(3 * IN * IN)); }
    setStatus('ok', `${t('stReady')} · ${ep}`);
    return session;
  })().catch(e => { console.error(e); setStatus('err', t('stErr')); modelPromise = null; throw e; });
  return modelPromise;
}

const pre = document.createElement('canvas'); pre.width = pre.height = IN;
const pctx = pre.getContext('2d', { willReadFrequently: true });
async function inferRegion(src, sx, sy, sw, sh, conf) {
  const r = Math.min(IN / sw, IN / sh), nw = Math.round(sw * r), nh = Math.round(sh * r);
  const px = (IN - nw) >> 1, py = (IN - nh) >> 1;
  pctx.fillStyle = '#727272'; pctx.fillRect(0, 0, IN, IN);
  pctx.drawImage(src, sx, sy, sw, sh, px, py, nw, nh);
  const d = pctx.getImageData(0, 0, IN, IN).data, N = IN * IN, f = new Float32Array(3 * N);
  for (let i = 0, j = 0; i < N; i++, j += 4) { f[i] = d[j] / 255; f[i + N] = d[j + 1] / 255; f[i + 2 * N] = d[j + 2] / 255; }
  const o = await session.run(f);
  const a = o.data, A = o.dims[2]; // [1, 84, 8400]
  const res = [];
  for (let i = 0; i < A; i++) {
    let best = 0, bc = -1;
    for (const c of COCO_IDX) { const v = a[(4 + c) * A + i]; if (v > best) { best = v; bc = c; } }
    if (best < conf) continue;
    const cx = a[i], cy = a[A + i], w = a[2 * A + i], h = a[3 * A + i];
    const x1 = (cx - w / 2 - px) / r + sx, y1 = (cy - h / 2 - py) / r + sy;
    res.push({ cls: COCO[bc], box: [x1, y1, x1 + w / r, y1 + h / r], conf: best });
  }
  return res;
}
async function detect(src, W, H, conf, tiles) {
  let dets = await inferRegion(src, 0, 0, W, H, conf);
  if (tiles) {
    const tw = Math.round(W * 0.6), th = Math.round(H * 0.6);
    for (const oy of [0, H - th]) for (const ox of [0, W - tw]) dets = dets.concat(await inferRegion(src, ox, oy, tw, th, conf));
  }
  dets.sort((p, q) => q.conf - p.conf);
  const keep = [];
  for (const d of dets) if (keep.every(k => k.cls !== d.cls || iou(k.box, d.box) < 0.45)) keep.push(d);
  return keep;
}

// ------------------------------------------------------------ рух + небо (з компенсацією руху камери)
const MW = 256;
let lastSky = null;
const mcan = document.createElement('canvas'); const mctx = mcan.getContext('2d', { willReadFrequently: true });
let prevGray = null;
function grayOf(src, W, H) {
  const mh = Math.round(H * MW / W); mcan.width = MW; mcan.height = mh;
  mctx.drawImage(src, 0, 0, W, H, 0, 0, MW, mh);
  const d = mctx.getImageData(0, 0, MW, mh).data, g = new Uint8Array(MW * mh), c = new Int16Array(MW * mh);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) { g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; c[i] = d[j + 2] - d[j]; }
  return { g, c, w: MW, h: mh };
}
function skyMask(G) {
  const { g, w, h } = G, m = new Uint8Array(w * h);
  const sorted = Array.from(g).sort((a, b) => a - b), thrV = Math.max(90, sorted[(sorted.length * 0.55) | 0]);
  const cand = new Uint8Array(w * h);
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x;
    const gr = Math.abs(g[i + 2] - g[i - 2]) + Math.abs(g[i + 2 * w] - g[i - 2 * w]);
    cand[i] = (gr < 14 && g[i] > thrV && G.c[i] >= -6) ? 1 : 0; // світле, однорідне, холодного/нейтрального відтінку (не тепла стіна)
  }
  // по стовпцях: небо тягнеться від верху, дрібні "дірки" (дрон) теж небо
  for (let x = 0; x < w; x++) {
    let last = -1, gap = 0;
    for (let y = 2; y < h; y++) {
      if (cand[y * w + x]) { last = y; gap = 0; } else if (++gap > 10) break;
    }
    if (last > h * 0.04 && cand[3 * w + x]) for (let y = 0; y <= Math.min(last, h * 0.75); y++) m[y * w + x] = 1; // небо починається від верхнього краю
  }
  // небо — лише велика суцільна ділянка зверху (≥25% ширини, ≥6% кадру); інакше вважаємо, що неба в кадрі немає
  let cols = 0, tot = 0; for (let x = 0; x < w; x++) if (m[2 * w + x]) cols++; for (let i = 0; i < m.length; i++) tot += m[i];
  if (cols < w * 0.25 || tot < w * h * 0.06) m.fill(0);
  lastSky = { m, w, h };
  return m;
}
function estimateShift(a, b, w, h, R = 12) {
  let best = 1e18, bx = 0, by = 0;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    let s = 0;
    for (let y = R; y < h - R; y += 4) {
      const ry = y * w, py = (y - dy) * w;
      for (let x = R; x < w - R; x += 4) s += Math.abs(b[ry + x] - a[py + x - dx]);
    }
    if (s < best) { best = s; bx = dx; by = dy; }
  }
  return [bx, by];
}
function motion(src, W, H) {
  const G = grayOf(src, W, H), out = [];
  const sky = skyMask(G);
  if (prevGray && prevGray.w === G.w && prevGray.h === G.h) {
    const { w, h } = G, a = prevGray.g, b = G.g;
    const [dx, dy] = estimateShift(a, b, w, h);
    const bin = new Uint8Array(w * h);
    const sens = S.sens / 25; // більша чутливість → нижчий поріг
    const tS = 18 / Math.sqrt(Math.max(5, S.sensAir) / 15), tG = 28 / Math.sqrt(sens);
    for (let y = 1; y < h - 1; y++) {
      const sy = y - dy; if (sy < 1 || sy >= h - 1) continue;
      for (let x = 1; x < w - 1; x++) {
        const sx = x - dx; if (sx < 1 || sx >= w - 1) continue;
        const i = y * w + x, bi = b[i], q = sy * w + sx;
        let v = Math.abs(bi - a[q]);
        if (v > (sky[i] ? tS : tG)) { // стійкість до дрібного зсуву: беремо найменшу різницю серед сусідів
          for (let oy = -w; oy <= w && v > 0; oy += w) for (let ox = -1; ox <= 1; ox++) { const u = Math.abs(bi - a[q + oy + ox]); if (u < v) v = u; }
        }
        if (v > (sky[i] ? tS : tG)) bin[i] = 1;
      }
    }
    // злиття сусідніх пікселів + пошук плям
    const lab = new Int32Array(w * h), st = [];
    let id = 0;
    for (let i = 0; i < bin.length; i++) {
      if (!bin[i] || lab[i]) continue;
      id++; let x1 = 1e9, y1 = 1e9, x2 = -1, y2 = -1, n = 0, s = 0; st.push(i); lab[i] = id;
      while (st.length) {
        const k = st.pop(), x = k % w, y = (k / w) | 0; n++; s += sky[k];
        if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
        for (let yy = -3; yy <= 3; yy++) for (let xx = -3; xx <= 3; xx++) {
          const X = x + xx, Y = y + yy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const q = Y * w + X; if (bin[q] && !lab[q]) { lab[q] = id; st.push(q); }
        }
      }
      if (n < 3 || n > 0.04 * w * h) continue;
      const nearSky = s / n <= 0.5 && y1 > 0 && sky[Math.max(0, y1 - 3) * w + ((x1 + x2) >> 1)];
      if (nearSky) continue;
      const sc = W / w;
      out.push({ box: [x1 * sc, y1 * sc, (x2 + 1) * sc, (y2 + 1) * sc], sky: s / n > 0.5, n });
    }
  }
  prevGray = G;
  return out;
}


// ------------------------------------------------------------ злиття детектора й руху; суворі правила для дронів
function inSky(box, W, H) {
  if (!lastSky) return false;
  const { m, w, h } = lastSky, cx = Math.round((box[0] + box[2]) / 2 / W * w), cy = Math.round((box[1] + box[3]) / 2 / H * h);
  let n = 0, k = 0; for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) { if (x < 0 || y < 0 || x >= w || y >= h) continue; k++; n += m[y * w + x]; }
  return k > 0 && n / k > 0.7;
}
function fuse(dets, mots, W, H) {
  const airK = Math.max(5, S.sensAir) / 15;                       // 15% — стандарт; менше → суворіше
  // ПТАХ/ЛІТАК/ЗМІЙ від моделі — тільки на небі й з високою впевненістю
  dets = dets.filter(d => d.cls !== 'AIR' || (inSky(d.box, W, H) && d.conf >= Math.min(0.8, 0.55 / Math.sqrt(airK))));
  const people = dets.filter(d => d.cls === 'INF' || d.cls === 'VEH');
  for (const m of mots) {
    if (dets.some(d => iou(d.box, m.box) > 0.05 || cdist(d.box, m.box) < W / 40)) continue;
    const bw = m.box[2] - m.box[0], bh = m.box[3] - m.box[1], area = bw * bh;
    if (m.sky) {
      // рух на небі: маленька компактна точка, не поруч із людиною/технікою
      if (area > 0.012 * W * H || bw / bh > 4 || bh / bw > 1.6) continue; // дрон компактний і не «високий» (людина — висока й вузька)
      if (!inSky(m.box, W, H)) continue;                                 // довкола точки — справжнє небо
      if (people.some(p => cdist(p.box, m.box) < 3 * Math.max(p.box[2] - p.box[0], p.box[3] - p.box[1]))) continue;
      if (m.n < 4 / airK) continue;
      dets.push({ cls: 'AIR', box: m.box, conf: Math.min(0.7, 0.3 + m.n / 80), mot: true });
    } else if (area < 0.003 * W * H) dets.push({ cls: 'MOV', box: m.box, conf: Math.min(0.6, 0.2 + m.n / 80) });
  }
  return dets;
}

// ------------------------------------------------------------ трекер
function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[2], b[2]), y2 = Math.min(a[3], b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1), u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i;
  return u > 0 ? i / u : 0;
}
const cdist = (a, b) => Math.hypot((a[0] + a[2] - b[0] - b[2]) / 2, (a[1] + a[3] - b[1] - b[3]) / 2);
let nextId = 1, tracks = [];
function trackStep(dets, maxMiss) {
  for (const k of tracks) { k.box = k.box.map((v, i) => v + k.vel[i % 2]); }
  const pairs = [];
  tracks.forEach((k, ti) => dets.forEach((d, di) => {
    if (d.cls !== k.cls) return;
    const size = Math.max(d.cls === 'AIR' || d.cls === 'MOV' ? 40 : 20, (d.box[2] - d.box[0] + d.box[3] - d.box[1]) / 2), s = iou(k.box, d.box), dd = cdist(k.box, d.box);
    if (s > 0.1 || dd < 1.5 * size) pairs.push([s - dd / (10 * size), ti, di]);
  }));
  pairs.sort((p, q) => q[0] - p[0]);
  const tu = new Set(), du = new Set();
  for (const [, ti, di] of pairs) {
    if (tu.has(ti) || du.has(di)) continue;
    const k = tracks[ti], d = dets[di];
    const c0 = [(k.box[0] + k.box[2]) / 2, (k.box[1] + k.box[3]) / 2], c1 = [(d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2];
    k.vel = [0.6 * k.vel[0] + 0.4 * (c1[0] - c0[0]), 0.6 * k.vel[1] + 0.4 * (c1[1] - c0[1])];
    k.box = k.box.map((v, i) => 0.4 * v + 0.6 * d.box[i]);
    k.conf = k.hits > 1 ? 0.7 * k.conf + 0.3 * d.conf : d.conf;
    k.hits++; k.miss = 0; k.trail.push(c1); if (k.trail.length > 30) k.trail.shift(); if (!d.mot) k.mot = false;
    tu.add(ti); du.add(di);
  }
  tracks.forEach((k, ti) => { if (!tu.has(ti)) { k.miss++; k.vel = k.vel.map(v => v * 0.9); } });
  dets.forEach((d, di) => { if (!du.has(di)) tracks.push({ id: nextId++, cls: d.cls, box: d.box.slice(), conf: d.conf, vel: [0, 0], hits: 1, miss: 0, trail: [], logged: false, mot: !!d.mot, t0: performance.now() }); });
  tracks = tracks.filter(k => k.miss <= maxMiss);
}
const shownConf = k => Math.max(0, Math.min(0.99, (k.conf + Math.min(0.15, 0.02 * (k.hits - 1))) * Math.pow(0.85, k.miss)));
const flies = k => { if (k.trail.length < 5) return false; const a = k.trail[0], b = k.trail[k.trail.length - 1], sz = Math.max(k.box[2] - k.box[0], k.box[3] - k.box[1], 8); return Math.hypot(b[0] - a[0], b[1] - a[1]) > 1.2 * sz; };
const confirmed = k => (k.cls === 'AIR' && k.mot ? k.hits >= 6 && flies(k) : k.hits >= (k.cls === 'MOV' ? 4 : k.cls === 'AIR' ? 3 : 2)) && (k.miss === 0 || (k.cls !== 'MOV' && k.hits >= 5));

// ------------------------------------------------------------ журнал
let logRows = [];
function addLog(k) {
  const now = new Date(), ts = now.toTimeString().slice(0, 8), p = Math.round(shownConf(k) * 100);
  logRows.push({ ts, date: now.toISOString(), cls: k.cls, id: k.id, p, box: k.box.map(Math.round) });
  if (logRows.length > 5000) logRows.shift();
  const ul = $('log'); const empty = ul.querySelector('.empty'); if (empty) empty.remove();
  const li = document.createElement('li'); li.className = k.cls + ' fresh';
  li.innerHTML = `<span class="t">${ts}</span><span class="k">${t(LBL[k.cls])} #${k.id}</span><span class="p">${p}%</span>`;
  ul.prepend(li); while (ul.children.length > 200) ul.lastChild.remove();
  if (window.OKO_STATS) OKO_STATS.record(k, grab, srcLabel);
}
function renderLogEmpty() { $('log').innerHTML = `<li class="empty">${t('logEmpty')}</li>`; }

// ------------------------------------------------------------ малювання
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function drawOverlay(src = tracks) {
  const W = canvas.width, k2 = W / Math.max(1, canvas.clientWidth || W); // пікселів кадру на 1 CSS-піксель
  const fs = Math.round(Math.max(W / 75, 12 * k2)), lw = Math.max(2, Math.round(Math.max(W / 450, 2 * k2)));
  ctx.font = `700 ${fs}px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif`;
  ctx.textBaseline = 'middle';
  const vis = src.filter(k => confirmed(k) && S.show[k.cls]);
  const live = vis.filter(k => k.miss === 0);
  const list = vis.filter(k => k.miss === 0 || !live.some(v => v.cls === k.cls && (iou(v.box, k.box) > 0.05 || cdist(v.box, k.box) < 60)));
  list.sort((a, b) => (a.cls === 'INF' ? 1 : 0) - (b.cls === 'INF' ? 1 : 0)); // піхота малюється поверх
  const placed = [];
  for (const k of list) {
    const col = COL[k.cls], pad = (k.cls === 'AIR' || k.cls === 'MOV') ? 5 : 0;
    let [x1, y1, x2, y2] = k.box; x1 -= pad; y1 -= pad; x2 += pad; y2 += pad;
    const hid = k.miss > 0;
    ctx.save();
    ctx.strokeStyle = col; ctx.lineWidth = k.cls === 'MOV' ? 1.5 : lw; ctx.globalAlpha = hid ? 0.55 : 1;
    if (hid) ctx.setLineDash([8, 6]);
    if (!hid && k.cls !== 'MOV') { ctx.shadowColor = col; ctx.shadowBlur = 8; }
    ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
    // кутові мітки
    if (!hid && k.cls !== 'MOV') {
      ctx.setLineDash([]); ctx.lineWidth = lw + 1.5; const c = Math.min(14, (x2 - x1) / 3, (y2 - y1) / 3);
      ctx.beginPath();
      [[x1, y1, 1, 1], [x2, y1, -1, 1], [x1, y2, 1, -1], [x2, y2, -1, -1]].forEach(([x, y, sx, sy]) => { ctx.moveTo(x + sx * c, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * c); });
      ctx.stroke();
    }
    ctx.shadowBlur = 0; ctx.setLineDash([]);
    if (k.trail.length > 2 && k.cls !== 'MOV') {
      ctx.globalAlpha = 0.45; ctx.lineWidth = 1.5; ctx.beginPath();
      k.trail.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
    }
    if (k.cls !== 'MOV') {
      const main = `${t(LBL[k.cls])} ${Math.round(shownConf(k) * 100)}%`, sub = `  #${k.id}${hid ? ' · ' + t('hidden') : ''}`;
      const mw = ctx.measureText(main).width, sw = ctx.measureText(sub).width, tw = mw + sw + 16, th = fs + 8;
      let lx = Math.min(Math.max(2, x1), canvas.width - tw - 2), ly = y1 - th - 4; if (ly < 2) ly = y2 + 4;
      for (let n = 0; n < 6; n++) { // розсуваємо підписи, щоб не накладались
        const hit = placed.find(r => lx < r[0] + r[2] && lx + tw > r[0] && ly < r[1] + r[3] && ly + th > r[1]);
        if (!hit) break; ly = hit[1] + hit[3] + 2;
      }
      placed.push([lx, ly, tw, th]);
      ctx.globalAlpha = hid ? 0.7 : 0.92; ctx.fillStyle = 'rgba(8,12,9,.84)';
      roundRect(ctx, lx, ly, tw, th, th / 2); ctx.fill();
      ctx.globalAlpha = hid ? 0.75 : 1; ctx.fillStyle = col; ctx.fillText(main, lx + 8, ly + th / 2 + 1);
      ctx.fillStyle = 'rgba(220,228,215,.75)'; ctx.fillText(sub, lx + 8 + mw, ly + th / 2 + 1);
    }
    ctx.restore();
  }
}


// ------------------------------------------------------------ дозволи (камера, екран) і вибір камери
const PM = {
  uk: { camT: 'Немає доступу до камери', scrT: 'Потрібен дозвіл «Запис екрана»', nfT: 'Камеру не знайдено', busyT: 'Камера зайнята', pickT: 'Яку камеру використати?',
    openCam: 'Відкрити налаштування камери', openScr: 'Відкрити налаштування', retry: 'Спробувати знову', allowCam: 'Дозволити камеру', allowScr: 'Дозволити запис екрана', wsT: 'Екран не вдалося захопити', ws: '<p>Можливі причини:</p><ol><li><b>У вікні вибору натиснули «Скасувати»</b> — натисніть «Спробувати знову» й оберіть <b>вікно програми з відео</b> або весь екран, потім «Поділитися».</li><li><b>macOS не дозволяє браузеру записувати екран.</b> Відкрийте <b>Системні параметри → Конфіденційність і безпека → Запис екрана</b>, увімкніть свій браузер (Chrome або Safari) і <b>перезапустіть браузер</b>.</li></ol><p style="color:#9dbb63">Найзручніше — <b>програма ОКО-ШІ для Mac/Windows</b>: там просто обводите ділянку відео мишею, без цих вікон.</p>', wsTry: 'Спробувати знову', wsDl: 'Скачати програму', askT: 'Дозволити ОКО-ШІ використовувати камеру?', askB: '<p>Камера або HDMI-грабер потрібні, щоб ШІ аналізував відео з пульта.</p>', always: 'Завжди дозволяти', once: 'Тільки зараз', never: 'Ніколи', neverT: 'Камеру вимкнено', neverB: '<p>Раніше ви обрали «Ніколи». Дозволити камеру зараз?</p>', setT: 'Увімкніть OKO-AI у налаштуваннях', setB: '<p>Я вже відкрив потрібний розділ:<br><b>Системні параметри</b> (System Settings) → <b>Конфіденційність і безпека</b> (Privacy &amp; Security) → <b>Камера</b> (Camera).</p><p>Увімкніть перемикач навпроти <b>OKO-AI</b> — камера <b>запуститься сама</b>, повертатися й натискати нічого не треба.</p>', setBwin: '<p>Я вже відкрив потрібний розділ:<br><b>Параметри</b> (Settings) → <b>Конфіденційність і захист</b> (Privacy &amp; security) → <b>Камера</b> (Camera).</p><p>Увімкніть три перемикачі: <b>«Доступ до камери»</b> (Camera access), <b>«Дозволити програмам доступ до камери»</b> (Let apps access your camera) і <b>«Дозволити класичним програмам доступ до камери»</b> (Let desktop apps access your camera). Камера <b>запуститься сама</b>.</p>', scrB: '<p>Я вже викликав запит macOS і відкрив потрібний розділ:<br><b>Системні параметри</b> (System Settings) → <b>Конфіденційність і безпека</b> (Privacy &amp; Security) → <b>Запис екрана</b> (Screen Recording; у macOS 15 — «Запис екрана й системного аудіо»).</p><p>Увімкніть перемикач навпроти <b>OKO-AI</b> (macOS може попросити пароль або «Вийти й відкрити знову»). ОКО-ШІ <b>перезапуститься сама</b>, і зони запрацюють.</p>', scrT2: 'Дозвольте «Запис екрана» для OKO-AI', openScrAgain: 'Відкрити налаштування ще раз', setW: 'Чекаю, поки ви увімкнете…', openAgain: 'Відкрити налаштування ще раз', waiting: 'Чекаю на ваше «Дозволити» у вікні macOS…', restart: 'Перезапустити ОКО-ШІ', close: 'Закрити', ok: 'Зрозуміло',
    macCam: '<p>Натисніть <b>«Дозволити камеру»</b> — з\'явиться вікно macOS. Натисніть у ньому <b>«Дозволити»</b>, і камера одразу запрацює.</p><p style="color:#8c9a88;font-size:13px">Якщо вікно не з\'явилося — «Відкрити налаштування камери» і увімкніть OKO-AI.</p>',
    winCam: '<p>Windows не дає програмам камеру.</p><ol><li>Натисніть <b>«Відкрити налаштування камери»</b>.</li><li>Увімкніть <b>«Доступ до камери»</b> і <b>«Дозволити класичним програмам доступ до камери»</b>.</li><li>Натисніть <b>«Спробувати знову»</b>.</li></ol>',
    macScr: '<p>Щоб зони бачили відео на екрані, потрібен дозвіл «Запис екрана». Натисніть <b>«Дозволити запис екрана»</b> і у вікні macOS увімкніть <b>OKO-AI</b> — ОКО-ШІ перезапуститься сама.</p><p style="color:#8c9a88;font-size:13px">Якщо вікно не з\'явилося — «Відкрити налаштування» і увімкніть OKO-AI.</p>',
    andApp: '<p>Дозвольте камеру для застосунку:</p><ol><li>Відкрийте <b>Налаштування → Додатки → ОКО-ШІ → Дозволи</b>.</li><li><b>Камера → Дозволити</b>.</li><li>Поверніться й натисніть <b>«Спробувати знову»</b>.</li></ol>',
    iosWeb: '<p>Safari заблокував камеру.</p><ol><li>Натисніть <b>«аА»</b> (або значок ліворуч в адресному рядку) → <b>Параметри вебсайту → Камера → Дозволити</b>.</li><li>Або: <b>Параметри iPhone → Safari → Камера → Дозволити</b>.</li><li>Натисніть <b>«Спробувати знову»</b>.</li></ol>',
    andWeb: '<p>Браузер заблокував камеру.</p><ol><li>Натисніть <b>значок замка</b> ліворуч в адресному рядку → <b>Дозволи → Камера → Дозволити</b>.</li><li>Натисніть <b>«Спробувати знову»</b>.</li></ol>',
    deskWeb: '<p>Браузер заблокував камеру.</p><ol><li>Натисніть <b>значок камери або замка</b> в адресному рядку → <b>Камера → Дозволити</b>.</li><li>На Mac також: <b>Системні параметри → Конфіденційність і безпека → Камера</b> → увімкніть свій браузер.</li><li>Натисніть <b>«Спробувати знову»</b>.</li></ol>',
    nf: '<p>Пристрій не бачить жодної камери.</p><ol><li>Підключіть <b>HDMI-грабер</b> або вебкамеру (для грабера — кабелем від пульта).</li><li>Зачекайте кілька секунд і натисніть <b>«Спробувати знову»</b>.</li></ol>',
    busy: '<p>Камеру зараз використовує інша програма (Zoom, FaceTime, OBS, Telegram…). Закрийте її й натисніть <b>«Спробувати знову»</b>.</p>',
    pick: 'Знайдено кілька камер. Для відео з пульта оберіть <b>HDMI-грабер</b> (часто називається «USB Video», «Capture», «HDMI»).' },
  en: { camT: 'No camera access', scrT: 'Screen Recording permission needed', nfT: 'No camera found', busyT: 'Camera is busy', pickT: 'Which camera to use?',
    openCam: 'Open camera settings', openScr: 'Open settings', retry: 'Try again', allowCam: 'Allow camera', allowScr: 'Allow screen recording', wsT: 'Could not capture the screen', ws: '<p>Possible reasons:</p><ol><li><b>You pressed “Cancel” in the picker</b> — press “Try again” and choose the <b>window with the video</b> or the whole screen, then “Share”.</li><li><b>macOS does not let the browser record the screen.</b> Open <b>System Settings → Privacy & Security → Screen Recording</b>, enable your browser (Chrome or Safari) and <b>restart the browser</b>.</li></ol><p style="color:#9dbb63">Easiest — the <b>OKO-AI app for Mac/Windows</b>: just draw around the video with the mouse.</p>', wsTry: 'Try again', wsDl: 'Download the app', askT: 'Allow OKO-AI to use the camera?', askB: '<p>The camera or HDMI grabber lets the AI analyse the controller video.</p>', always: 'Always allow', once: 'Only this time', never: 'Never', neverT: 'Camera is off', neverB: '<p>You chose “Never” before. Allow the camera now?</p>', setT: 'Turn on OKO-AI in settings', setB: '<p>I opened the right page:<br><b>System Settings</b> → <b>Privacy &amp; Security</b> → <b>Camera</b>.</p><p>Turn on <b>OKO-AI</b> — the camera <b>starts by itself</b>.</p>', setBwin: '<p>I opened the right page:<br><b>Settings</b> → <b>Privacy &amp; security</b> → <b>Camera</b>.</p><p>Turn on <b>Camera access</b>, <b>Let apps access your camera</b> and <b>Let desktop apps access your camera</b>. The camera <b>starts by itself</b>.</p>', scrB: '<p>I triggered the macOS request and opened the right page:<br><b>System Settings</b> → <b>Privacy &amp; Security</b> → <b>Screen Recording</b> (macOS 15: “Screen &amp; System Audio Recording”).</p><p>Turn on <b>OKO-AI</b> (macOS may ask for your password or “Quit &amp; Reopen”). OKO-AI <b>restarts by itself</b> and the zones start working.</p>', scrT2: 'Allow “Screen Recording” for OKO-AI', openScrAgain: 'Open settings again', setW: 'Waiting for you to turn it on…', openAgain: 'Open settings again', waiting: 'Waiting for your “Allow” in the macOS window…', restart: 'Restart OKO-AI', close: 'Close', ok: 'OK',
    macCam: '<p>Press <b>Allow camera</b> — a macOS window appears. Press <b>Allow</b> there and the camera starts.</p><p style="color:#8c9a88;font-size:13px">If no window appears — Open camera settings and enable OKO-AI.</p>',
    winCam: '<p>Windows blocks camera access.</p><ol><li>Press <b>Open camera settings</b>.</li><li>Turn on <b>Camera access</b> and <b>Let desktop apps access your camera</b>.</li><li>Press <b>Try again</b>.</li></ol>',
    macScr: '<p>Zones need "Screen Recording". Press <b>Allow screen recording</b> and enable <b>OKO-AI</b> in the macOS window — OKO-AI restarts by itself.</p><p style="color:#8c9a88;font-size:13px">If no window appears — Open settings and enable OKO-AI.</p>',
    andApp: '<p>Allow the camera for the app:</p><ol><li>Open <b>Settings → Apps → OKO-AI → Permissions</b>.</li><li><b>Camera → Allow</b>.</li><li>Come back and press <b>Try again</b>.</li></ol>',
    iosWeb: '<p>Safari blocked the camera.</p><ol><li>Tap <b>aA</b> in the address bar → <b>Website Settings → Camera → Allow</b>.</li><li>Or: <b>Settings → Safari → Camera → Allow</b>.</li><li>Press <b>Try again</b>.</li></ol>',
    andWeb: '<p>The browser blocked the camera.</p><ol><li>Tap the <b>lock icon</b> in the address bar → <b>Permissions → Camera → Allow</b>.</li><li>Press <b>Try again</b>.</li></ol>',
    deskWeb: '<p>The browser blocked the camera.</p><ol><li>Click the <b>camera or lock icon</b> in the address bar → <b>Camera → Allow</b>.</li><li>On Mac also: <b>System Settings → Privacy & Security → Camera</b> → enable your browser.</li><li>Press <b>Try again</b>.</li></ol>',
    nf: '<p>No camera is connected.</p><ol><li>Connect an <b>HDMI grabber</b> or a webcam.</li><li>Wait a few seconds and press <b>Try again</b>.</li></ol>',
    busy: '<p>Another app is using the camera (Zoom, FaceTime, OBS, Telegram…). Close it and press <b>Try again</b>.</p>',
    pick: 'Several cameras found. For controller video choose the <b>HDMI grabber</b> (often "USB Video", "Capture", "HDMI").' },
};
const pm = k => (PM[S.lang] || PM.uk)[k];
const ICO_CAM = '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3z"/><path d="M3 3l18 18"/></svg>';
const ICO_SCR = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><circle cx="12" cy="10" r="2.2"/></svg>';
function permDialog(title, html, buttons, ico) {
  $('pmTitle').textContent = title;
  $('pmBody').innerHTML = (ico ? `<div class="pm-ico">${ico}</div>` : '') + html;
  $('pmBtns').innerHTML = '';
  buttons.forEach(([label, fn, pri]) => { const b = document.createElement('button'); b.className = 'pm-btn' + (pri ? ' pri' : ''); b.textContent = label; b.onclick = fn; $('pmBtns').appendChild(b); });
  $('perm').hidden = false;
}
const closePerm = () => { $('perm').hidden = true; };
$('pmClose').onclick = closePerm;
$('perm').onclick = e => { if (e.target.id === 'perm') closePerm(); };
function platformKind() {
  const cap = window.Capacitor; if (cap && cap.isNativePlatform && cap.isNativePlatform()) return cap.getPlatform() === 'ios' ? 'iosApp' : 'andApp';
  if (window.okoDesktop) return okoDesktop.platform === 'darwin' ? 'mac' : 'win';
  const ua = navigator.userAgent; if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iosWeb';
  return /Android/.test(ua) ? 'andWeb' : 'deskWeb';
}
function camHelp(errName) {
  const retry = () => { closePerm(); startSource('cam'); };
  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError' || errName === 'OverconstrainedError')
    return permDialog(pm('nfT'), pm('nf'), [[pm('retry'), retry, true], [pm('close'), closePerm]], ICO_CAM);
  if (errName === 'NotReadableError' || errName === 'TrackStartError' || errName === 'AbortError')
    return permDialog(pm('busyT'), pm('busy'), [[pm('retry'), retry, true], [pm('close'), closePerm]], ICO_CAM);
  const k = platformKind();
  if ((k === 'mac' || k === 'win') && window.okoDesktop && okoDesktop.cameraStatus) return camAutoSettings();
  const html = { mac: pm('macCam'), win: pm('winCam'), andApp: pm('andApp'), iosApp: pm('iosWeb'), iosWeb: pm('iosWeb'), andWeb: pm('andWeb'), deskWeb: pm('deskWeb') }[k];
  const allowMac = async () => {
    $('pmBtns').querySelector('.pri').textContent = pm('waiting');
    const st = await okoDesktop.cameraAllow();
    if (st === 'granted') { closePerm(); startSource('cam'); } else { $('pmBtns').querySelector('.pri').textContent = pm('allowCam'); }
  };
  const btns = k === 'mac' ? [[pm('allowCam'), allowMac, true], [pm('openCam'), () => okoDesktop.openCameraSettings()]]
    : k === 'win' ? [[pm('openCam'), () => okoDesktop.openCameraSettings(), true], [pm('retry'), retry]]
    : [[pm('allowCam'), retry, true], [pm('close'), closePerm]];
  permDialog(pm('camT'), html, btns, ICO_CAM);
}
function screenHelp() {
  if (!$('perm').hidden) return;
  // усе робимо самі: скидаємо стару відмову, викликаємо запит macOS, відкриваємо потрібний розділ, після дозволу — перезапуск
  okoDesktop.screenAllow();
  permDialog(pm('scrT2'), pm('scrB') + `<p style="color:#9dbb63">⏳ ${pm('setW')}</p>`, [[pm('openScrAgain'), () => okoDesktop.openScreenSettings(), true], [pm('restart'), () => okoDesktop.relaunch()], [pm('close'), closePerm]], ICO_SCR);
}
function pickCamera(cams, curId) {
  return new Promise(res => {
    permDialog(pm('pickT'), `<p>${pm('pick')}</p><div class="pm-cams">${cams.map((c, i) => `<button class="pm-cam${c.deviceId === curId ? ' cur' : ''}" data-id="${c.deviceId}"><svg viewBox="0 0 24 24"><rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3z"/></svg>${(c.label || ('Камера ' + (i + 1))).replace(/[<>&]/g, '')}</button>`).join('')}</div>`, [[pm('close'), () => { closePerm(); res(null); }]]);
    $('pmBody').querySelectorAll('.pm-cam').forEach(b => b.onclick = () => { closePerm(); res(b.dataset.id); });
  });
}

// згода на камеру (настільна програма): «Завжди / Тільки зараз / Ніколи». У браузері й на Android такий вибір показує сама система.
function camConsent() {
  return new Promise(res => {
    if (!window.okoDesktop || S.camPolicy === 'always') return res(true);
    const set = v => { S.camPolicy = v; save(); };
    if (S.camPolicy === 'never') return permDialog(pm('neverT'), pm('neverB'), [[pm('always'), () => { set('always'); closePerm(); res(true); }, true], [pm('once'), () => { set(undefined); closePerm(); res(true); }], [pm('close'), () => { closePerm(); res(false); }]], ICO_CAM);
    permDialog(pm('askT'), pm('askB'), [[pm('always'), () => { set('always'); closePerm(); res(true); }, true], [pm('once'), () => { closePerm(); res(true); }], [pm('never'), () => { set('never'); closePerm(); res(false); }]], '<svg viewBox="0 0 24 24"><rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3z"/></svg>');
  });
}
// система заблокувала камеру → одразу відкриваємо потрібні налаштування і самі запускаємо камеру, щойно її дозволять
let camWatch = null;
function camAutoSettings() {
  okoDesktop.openCameraSettings();
  permDialog(pm('setT'), (window.okoDesktop && okoDesktop.platform === 'win32' ? pm('setBwin') : pm('setB')) + `<p style="color:#9dbb63">⏳ ${pm('setW')}</p>`, [[pm('openAgain'), () => okoDesktop.openCameraSettings(), true], [pm('close'), () => { clearInterval(camWatch); closePerm(); }]], ICO_CAM);
  clearInterval(camWatch); let n = 0;
  camWatch = setInterval(async () => {
    const st = await okoDesktop.cameraStatus();
    if (st === 'granted') { clearInterval(camWatch); closePerm(); startSource('cam'); }
    if (++n > 120 || $('perm').hidden) clearInterval(camWatch);
  }, 1500);
}

async function openCamera() {
  if (window.okoDesktop && okoDesktop.cameraAccess) {
    const st = await okoDesktop.cameraAccess();
    if (st !== 'granted') { camAutoSettings(); return null; }
  }
  const cons = id => ({ video: Object.assign({ width: { ideal: 1920 }, height: { ideal: 1080 } }, id ? { deviceId: { exact: id } } : { facingMode: 'environment' }), audio: false });
  let st;
  try { st = await navigator.mediaDevices.getUserMedia(cons(S.camId)); }
  catch (e) { if (S.camId && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) { S.camId = null; st = await navigator.mediaDevices.getUserMedia(cons(null)); } else throw e; }
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  if (cams.length > 1) {
    const cur = st.getVideoTracks()[0].getSettings().deviceId;
    show('loading', false);
    const pick = await pickCamera(cams, cur);
    if (!pick) { st.getTracks().forEach(t => t.stop()); return null; }
    if (pick !== cur) { st.getTracks().forEach(t => t.stop()); st = await navigator.mediaDevices.getUserMedia(cons(pick)); }
    S.camId = pick; save(); show('loading', true);
  }
  return st;
}

// ------------------------------------------------------------ керування джерелом
let srcLabel = '';
let running = false, paused = false, srcKind = null, stream = null, aFps = 0, aBusy = false, lastA = 0;
const SRC_W_MAX = 1920;
function frameSize() { return [video.videoWidth, video.videoHeight]; }
function show(el, on) { const e = $(el); if (e) e.hidden = !on; }
function toast(msg) { const el = $('toast'); el.textContent = msg; el.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => el.hidden = true, 2200); }

async function startSource(kind, payload, label) {
  try {
    show('loading', true);
    const modelP = loadModel();
    stopSource(true);
    srcKind = kind;
    srcLabel = label || ({ screen: S.lang === 'en' ? 'screen' : 'екран', cam: S.lang === 'en' ? 'camera' : 'камера' }[kind]) || '';
    if (kind === 'file' || kind === 'demo') {
      video.srcObject = null; video.src = payload; video.loop = false;
    } else if (kind === 'screen') {
      // вкладка браузера пропонується першою: її аналіз іде, навіть коли ви працюєте в інших вкладках
      const opt = { video: { frameRate: 30 }, audio: false };
      if (!window.okoDesktop) Object.assign(opt, { video: { frameRate: 30, displaySurface: 'browser' }, selfBrowserSurface: 'exclude', surfaceSwitching: 'include', preferCurrentTab: false });
      stream = await navigator.mediaDevices.getDisplayMedia(opt);
      stream.getVideoTracks()[0].addEventListener('ended', () => stopSource());
      video.removeAttribute('src'); video.srcObject = stream;
    } else if (kind === 'cam') {
      show('loading', false);
      if (!(await camConsent())) { srcKind = null; return; }
      show('loading', true);
      stream = await openCamera();
      if (!stream) { show('loading', false); srcKind = null; return; }
      video.removeAttribute('src'); video.srcObject = stream;
    }
    await new Promise((res, rej) => { if (video.readyState >= 1) res(); else { video.onloadedmetadata = res; video.onerror = rej; } });
    await modelP;
    crop = null; fitCanvas(); updCrop();
    await video.play();
    show('start', false); show('loading', false); show('controls', true);
    running = true; paused = false; tracks = []; prevGray = null; nextId = 1; aFps = 0;
    updPause(); setStatus('ok', `${t('stRun')} · ${ep}`);
    requestAnimationFrame(render); analyse();
  } catch (e) {
    console.warn(e); show('loading', false);
    stopSource();
    if (kind === 'screen') permDialog(pm('wsT'), pm('ws'), [[pm('wsTry'), () => { closePerm(); startSource('screen'); }, true], [pm('wsDl'), () => { location.href = '../#guide'; }], [pm('close'), closePerm]], ICO_SCR); else if (kind === 'cam') camHelp(e && e.name); else toast(String(e.message || e));
  }
}
function stopSource(silent) {
  running = false; paused = false;
  if (typeof cropMode === 'function') { cropMode(false); crop = null; }
  if (recorder && recorder.state !== 'inactive') recorder.stop();
  if (stream) { stream.getTracks().forEach(x => x.stop()); stream = null; }
  if (typeof DT !== 'undefined') { DT.streams.forEach(v => v.stream.getTracks().forEach(x => x.stop())); DT.streams.clear(); show('tbar', false); }
  try { video.pause(); } catch (e) {}
  if (video.src && video.src.startsWith('blob:')) URL.revokeObjectURL(video.src);
  video.removeAttribute('src'); video.srcObject = null;
  tracks = []; updCounts();
  if (!silent) {
    show('controls', false); show('start', true);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (session) setStatus('ok', `${t('stReady')} · ${ep}`);
  }
}
video.addEventListener('ended', () => { if (running) { paused = true; updPause(); toast(t('tEnd')); } });

function render() {
  if (!running) return;
  if (srcKind === 'targets') { renderTargets(); requestAnimationFrame(render); return; }
  if (!paused || srcKind === 'file' || srcKind === 'demo') {
    if (video.readyState >= 2) ctx.drawImage(video, ...srcRect(), 0, 0, canvas.width, canvas.height);
  }
  drawOverlay();
  requestAnimationFrame(render);
}
const grab = document.createElement('canvas'); const gctx = grab.getContext('2d', { willReadFrequently: true });
async function analyse() {
  while (running) {
    if (paused || video.readyState < 2) { await nap(100); continue; }
    const t0 = performance.now();
    const W = canvas.width, H = canvas.height;
    grab.width = W; grab.height = H; gctx.drawImage(video, ...srcRect(), 0, 0, W, H);
    const thr = Math.max(0.08, (60 - S.sens) / 100);           // чутливість 25% → поріг 0.35; 60% → 0.08; 10% → 0.5
    let dets;
    if (window.OKO_DIAG_ON && (++window.OKO_DIAG_N % 10 === 1)) { const d = gctx.getImageData(0, 0, W, H).data; let m = 0; for (let j = 0; j < d.length; j += 400) m += d[j]; window.OKO_DIAG = { bright: Math.round(m / (d.length / 400)), vw: video.videoWidth, rs: video.readyState, t: video.currentTime.toFixed(1) }; }
    try { dets = await detect(grab, W, H, thr, S.small); if (window.OKO_DIAG) window.OKO_DIAG.raw = dets.length; } catch (e) { console.error(e); setStatus('err', t('stErr')); await nap(500); continue; }
    if (!running) break;
    const mots = motion(grab, W, H);
    dets = fuse(dets, mots, W, H);
    const dt = (performance.now() - t0) / 1000;
    aFps = aFps ? 0.8 * aFps + 0.2 / Math.max(dt, 0.001) : 1 / Math.max(dt, 0.001);
    trackStep(dets, Math.max(4, Math.round(aFps * 1.5)));
    for (const k of tracks) if (confirmed(k) && !k.logged && k.miss === 0) { k.logged = true; if (S.show[k.cls] && k.cls !== 'MOV') addLog(k); }
    alarmStep(tracks, srcLabel);
    updCounts();
    $('ctlInfo').textContent = `${aFps.toFixed(1)} ${t('fps')}${recorder && recorder.state === 'recording' ? ' · ● REC' : ''}`;
    await nap(0);
  }
}
function updCounts() {
  const n = { INF: 0, VEH: 0, AIR: 0, MOV: 0 };
  const all = srcKind === 'targets' ? DT.list.flatMap(x => x.tracks) : tracks;
  for (const k of all) if (confirmed(k) && k.miss === 0 && S.show[k.cls]) n[k.cls]++;
  $('cInf').textContent = n.INF; $('cVeh').textContent = n.VEH; $('cAir').textContent = n.AIR; $('cMov').textContent = n.MOV;
  $('stage').classList.toggle('alert', running && (n.INF > 0 || n.AIR > 0));
  $('tInf').classList.toggle('alert', n.INF > 0); $('tAir').classList.toggle('alert', n.AIR > 0); $('tVeh').classList.toggle('alert', n.VEH > 0);
}

// ------------------------------------------------------------ таймер, що не «засинає» у фоновій вкладці
// Браузер пригальмовує setTimeout у прихованій вкладці (до 1 разу на хвилину). Таймер у Worker — ні.
const nap = (() => {
  let w = null, seq = 0; const wait = new Map();
  try {
    w = new Worker(URL.createObjectURL(new Blob(['onmessage=e=>setTimeout(()=>postMessage(e.data[0]),e.data[1])'], { type: 'text/javascript' })));
    w.onmessage = e => { const f = wait.get(e.data); if (f) { wait.delete(e.data); f(); } };
  } catch (e) { w = null; }
  return ms => new Promise(r => { if (!w) { setTimeout(r, ms); return; } const id = ++seq; wait.set(id, r); w.postMessage([id, ms]); });
})();

// ------------------------------------------------------------ ЗВУКОВИЙ СИГНАЛ про ціль
// Для екіпажів, що чатують ціль: не треба весь час дивитися в монітор — програма подасть звук.
// Звучить і тоді, коли вікно згорнуте або відкрита інша вкладка.
const SND_DEF = { on: true, INF: true, VEH: true, AIR: true, MOV: false, vol: 80, hold: 1, rep: true };
S.snd = Object.assign({}, SND_DEF, S.snd || {});
const SNDX = {
  uk: { h: 'Звуковий сигнал', on: 'Сигнал, коли з’являється ціль', vol: 'Гучність', hold: 'Ціль тримається', rep: 'Нагадувати кожні 10 с, поки ціль у кадрі', test: 'Перевірити звук', more: 'Гучність, затримка, повтор', sec: 'с',
    help: 'Для чергування: не треба весь час дивитися в монітор. Коли ШІ бачить нову ціль — лунає сигнал, у кожного типу свій: <b style="color:#ff6a5e">піхота</b> — два різкі високі, <b style="color:#ffd955">техніка</b> — два низькі, <b style="color:#5cf58d">дрон</b> — сигнал, що наростає, <b style="color:#ff9a1f">рух</b> — тихе коротке «тік-ток».<br>Кнопками нижче оберіть, на що подавати сигнал. <b>РУХ</b> (за замовчуванням вимкнено) — сигнал на будь-який рух у кадрі, навіть коли ШІ не впізнав, що це. Корисно для нерухомої камери («ждун»): замаскована ціль може не розпізнатися, а рух видно. Але вітер, тіні й птахи теж дають рух — тому для руху сигнал звучить, лише якщо рух триває щонайменше 1 с. ▶ — прослухати звуки. ⚙ — гучність, затримка й повтор. «Ціль тримається» — сигнал лише якщо ціль видно стільки секунд: менше хибних тривог від птахів і шуму (рекомендовано 1–2 с).<br>Звук працює й тоді, коли вікно згорнуте чи відкрито іншу вкладку. Перевірте, що звук на ноутбуці не вимкнено, і натисніть ▶.',
    unlock: 'Натисніть будь-де, щоб увімкнути звук сигналу', title: n => `🔴 ${n} — ОКО-ШІ` },
  en: { h: 'Sound alert', on: 'Alert when a target appears', vol: 'Volume', hold: 'Target holds', rep: 'Remind every 10 s while target is in view', test: 'Test sound', more: 'Volume, delay, repeat', sec: 's',
    help: 'For watch duty: no need to stare at the monitor. When the AI sees a new target, an alert sounds — each type has its own: <b style="color:#ff6a5e">infantry</b> — two sharp high beeps, <b style="color:#ffd955">vehicle</b> — two low beeps, <b style="color:#5cf58d">drone</b> — a rising tone, <b style="color:#ff9a1f">motion</b> — a quiet short “tick-tock”.<br>Use the buttons below to choose what triggers it. <b>MOTION</b> (off by default) — alert on any movement in the frame, even when the AI does not recognise what it is. Useful with a static camera (ambush watch): a camouflaged target may not be recognised, but its movement is visible. Wind, shadows and birds also move — so the motion alert sounds only if movement lasts at least 1 s. ▶ — listen to the sounds. ⚙ — volume, delay and repeat. “Target holds” — alert only if the target stays visible that long: fewer false alarms from birds and noise (1–2 s recommended).<br>Works even when the window is minimised or another tab is open. Make sure the laptop is not muted and press ▶.',
    unlock: 'Click anywhere to enable the alert sound', title: n => `🔴 ${n} — OKO-AI` },
};
const sx = k => (SNDX[S.lang] || SNDX.uk)[k];
let actx = null;
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx;
}
['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => audio(), { capture: true, passive: true }));
// тони: [частота від, частота до, початок с, тривалість с]
const TONES = {
  INF: [[1250, 1250, 0, 0.13], [1650, 1650, 0.17, 0.13], [1250, 1250, 0.38, 0.13], [1650, 1650, 0.55, 0.13]],
  VEH: [[520, 520, 0, 0.2], [520, 520, 0.3, 0.2]],
  AIR: [[650, 1500, 0, 0.32], [650, 1500, 0.42, 0.32]],
  MOV: [[900, 900, 0, 0.07], [700, 700, 0.16, 0.09]],
};
const TTYPE = { VEH: 'triangle', MOV: 'sine' }, TGAIN = { VEH: 1, MOV: 0.8 };
function beep(cls, force) {
  if (!force && !S.snd.on) return false;
  const a = audio(); if (!a) return false;
  if (a.state !== 'running') { toast(sx('unlock')); return false; }
  const g0 = a.createGain(); g0.gain.value = Math.pow(S.snd.vol / 100, 1.6) * 0.9; g0.connect(a.destination);
  const now = a.currentTime + 0.02;
  for (const [f1, f2, st, d] of TONES[cls] || TONES.INF) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = TTYPE[cls] || 'square'; const gv = TGAIN[cls] || 0.55;
    o.frequency.setValueAtTime(f1, now + st); o.frequency.linearRampToValueAtTime(f2, now + st + d);
    g.gain.setValueAtTime(0, now + st); g.gain.linearRampToValueAtTime(gv, now + st + 0.012);
    g.gain.setValueAtTime(gv, now + st + d - 0.03); g.gain.linearRampToValueAtTime(0, now + st + d);
    o.connect(g); g.connect(g0); o.start(now + st); o.stop(now + st + d + 0.02);
  }
  return true;
}
const sndLast = { INF: 0, VEH: 0, AIR: 0, MOV: 0 };
const SPRI = ['INF', 'AIR', 'VEH', 'MOV']; // що важливіше, звучить першим
let titleBase = document.title, titleT = 0;
// викликається після кожного кроку аналізу; list — треки (одного джерела чи зони), name — назва джерела
function alarmStep(list, name) {
  if (!S.snd.on || !list) return;
  const now = performance.now(), hold = (S.snd.hold || 0) * 1000, alive = { INF: 0, VEH: 0, AIR: 0, MOV: 0 };
  let fire = null;
  for (const k of list) {
    if (!(k.cls in alive) || !S.snd[k.cls] || !S.show[k.cls] || k.miss !== 0 || !confirmed(k)) continue;
    if (now - (k.t0 || now) < (k.cls === 'MOV' ? Math.max(hold, 1000) : hold)) continue; // рух — щонайменше 1 с
    alive[k.cls]++;
    if (!k.beeped) { k.beeped = now; if (!fire || SPRI.indexOf(k.cls) < SPRI.indexOf(fire)) fire = k.cls; }
  }
  if (fire === 'MOV' && (alive.INF || alive.AIR || alive.VEH)) fire = null; // ціль уже розпізнано — «рух» не дублюємо
  if (!fire && S.snd.rep) for (const c of SPRI) if (alive[c] && now - sndLast[c] > 10000 && !(c === 'MOV' && (alive.INF || alive.AIR || alive.VEH))) { fire = c; break; }
  if (fire && now - sndLast[fire] > 2500) {
    sndLast[fire] = now; beep(fire);
    if (document.hidden) { document.title = sx('title')(`${t(LBL[fire])}${name ? ' · ' + name : ''}`); titleT = now; }
  }
  if (titleT && (!document.hidden || now - titleT > 15000)) { document.title = titleBase; titleT = 0; }
}
function sndUI() {
  const c = $('sndCard'); if (!c) return;
  $('sndH').textContent = sx('h'); $('sndOnT').textContent = sx('on'); $('sndVolL').textContent = sx('vol'); $('sndHoldL').textContent = sx('hold');
  $('sndRepT').textContent = sx('rep'); $('sndTest').title = sx('test'); $('sndMoreBtn').title = sx('more'); $('sndHelp').innerHTML = sx('help');
  $('sndOn').checked = !!S.snd.on; $('sndRep').checked = !!S.snd.rep; $('sndVol').value = S.snd.vol; $('sndVolV').textContent = S.snd.vol + '%';
  $('sndHold').value = S.snd.hold; $('sndHoldV').textContent = S.snd.hold + ' ' + sx('sec');
  c.querySelectorAll('.sc').forEach(b => { b.classList.toggle('on', !!S.snd[b.dataset.cls]); b.textContent = t(b.dataset.cls.toLowerCase()); });
  c.classList.toggle('off', !S.snd.on);
}
if ($('sndCard')) {
  $('sndOn').onchange = e => { S.snd.on = e.target.checked; save(); sndUI(); if (S.snd.on) beep('INF', true); };
  $('sndRep').onchange = e => { S.snd.rep = e.target.checked; save(); };
  $('sndVol').oninput = e => { S.snd.vol = +e.target.value; $('sndVolV').textContent = S.snd.vol + '%'; save(); };
  $('sndVol').onchange = () => beep('VEH', true);
  $('sndHold').oninput = e => { S.snd.hold = +e.target.value; $('sndHoldV').textContent = S.snd.hold + ' ' + sx('sec'); save(); };
  $('sndCard').querySelectorAll('.sc').forEach(b => b.onclick = () => { const c = b.dataset.cls; S.snd[c] = !S.snd[c]; save(); sndUI(); if (S.snd[c]) beep(c, true); });
  let ti = 0; $('sndTest').onclick = () => { const cs = ['INF', 'VEH', 'AIR', 'MOV']; const c = cs[ti++ % 4]; if (beep(c, true)) toast(`${sx('test')}: ${t(c.toLowerCase())}`); };
  $('sndHelpBtn').onclick = () => { const h = $('sndHelp'); h.hidden = !h.hidden; };
  $('sndMoreBtn').onclick = () => { const h = $('sndMore'); h.hidden = !h.hidden; $('sndMoreBtn').classList.toggle('on', !h.hidden); };
}

// ------------------------------------------------------------ ДІЛЯНКА: аналізувати лише частину кадру (вкладка, вікно, екран, файл, камера)
let crop = null; // частки кадру {x,y,w,h} або null
function srcRect() {
  const W = video.videoWidth, H = video.videoHeight;
  if (!crop) return [0, 0, W, H];
  return [crop.x * W, crop.y * H, Math.max(2, crop.w * W), Math.max(2, crop.h * H)];
}
function fitCanvas() {
  const [, , sw, sh] = srcRect(); if (!sw || !sh) return;
  const sc = Math.min(1, SRC_W_MAX / sw); canvas.width = Math.round(sw * sc); canvas.height = Math.round(sh * sc);
}
const CRX = {
  uk: { btn: 'Ділянка: аналізувати лише частину кадру', draw: 'Обведіть мишею ділянку з відео — аналіз піде лише в ній. Esc — скасувати', set: 'Аналіз лише у виділеній ділянці. Ще раз «Ділянка» — весь кадр', full: 'Аналіз усього кадру' },
  en: { btn: 'Area: analyse only part of the frame', draw: 'Draw around the video area — only it will be analysed. Esc — cancel', set: 'Analysing the selected area only. Press “Area” again for the full frame', full: 'Analysing the full frame' },
};
const crx = k => (CRX[S.lang] || CRX.uk)[k];
function cropMode(on) {
  let L = $('cropLayer');
  if (!on) { if (L) L.remove(); removeEventListener('keydown', cropKey, true); return; }
  crop = null; fitCanvas(); tracks = []; prevGray = null;
  L = document.createElement('div'); L.id = 'cropLayer'; L.className = 'crop-layer';
  L.innerHTML = `<div class="crop-hint">${crx('draw')}</div><div class="crop-box" hidden></div>`;
  $('stage').appendChild(L); addEventListener('keydown', cropKey, true);
  const box = L.querySelector('.crop-box'); let p0 = null;
  const disp = () => { const r = canvas.getBoundingClientRect(), k = Math.min(r.width / canvas.width, r.height / canvas.height), w = canvas.width * k, h = canvas.height * k; return { l: r.left + (r.width - w) / 2, t: r.top + (r.height - h) / 2, w, h }; };
  L.onpointerdown = e => { p0 = [e.clientX, e.clientY]; L.setPointerCapture(e.pointerId); box.hidden = false; L.onpointermove(e); };
  L.onpointermove = e => { if (!p0) return; const lr = L.getBoundingClientRect(); box.style.left = (Math.min(p0[0], e.clientX) - lr.left) + 'px'; box.style.top = (Math.min(p0[1], e.clientY) - lr.top) + 'px'; box.style.width = Math.abs(e.clientX - p0[0]) + 'px'; box.style.height = Math.abs(e.clientY - p0[1]) + 'px'; };
  L.onpointerup = e => {
    if (!p0) return; const d = disp(), cl = v => Math.max(0, Math.min(1, v));
    const x1 = cl((Math.min(p0[0], e.clientX) - d.l) / d.w), y1 = cl((Math.min(p0[1], e.clientY) - d.t) / d.h), x2 = cl((Math.max(p0[0], e.clientX) - d.l) / d.w), y2 = cl((Math.max(p0[1], e.clientY) - d.t) / d.h);
    p0 = null; cropMode(false);
    if (x2 - x1 > 0.05 && y2 - y1 > 0.05) { crop = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }; toast(crx('set')); } else toast(crx('full'));
    fitCanvas(); tracks = []; prevGray = null; updCrop();
  };
}
function cropKey(e) { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); cropMode(false); updCrop(); } }
function updCrop() { const b = $('btnCrop'); if (b) { b.classList.toggle('on', !!crop); b.title = crx('btn'); b.hidden = srcKind === 'targets'; } }
if ($('btnCrop')) $('btnCrop').onclick = () => { if ($('cropLayer')) { cropMode(false); updCrop(); return; } if (crop) { crop = null; fitCanvas(); tracks = []; prevGray = null; updCrop(); toast(crx('full')); return; } cropMode(true); };

// ------------------------------------------------------------ запис / знімок / CSV
let recorder = null, chunks = [];
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
function download(blob, name) {
  // Android/iOS-застосунок: зберігаємо файл і відкриваємо меню «Поділитися» (зберегти, надіслати)
  const cap = window.Capacitor, P = cap && cap.Plugins;
  if (cap && cap.isNativePlatform && cap.isNativePlatform() && P && P.Filesystem && P.Share) {
    const rd = new FileReader();
    rd.onload = async () => {
      try {
        const data = String(rd.result).split(',')[1];
        const w = await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE' });
        await P.Share.share({ title: name, files: [w.uri] });
      } catch (e) { console.warn('share', e); }
    };
    rd.readAsDataURL(blob);
    return;
  }
  if (window.okoDesktop && window.okoDesktop.save) { blob.arrayBuffer().then(b => window.okoDesktop.save(name, b)).then(p => toast((S.lang === 'en' ? 'Saved: ' : 'Збережено: ') + String(p).split(/[\\/]/).slice(-3).join('/'))); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function toggleRec() {
  if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
  const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
  const type = types.find(x => window.MediaRecorder && MediaRecorder.isTypeSupported(x)) || '';
  recorder = new MediaRecorder(canvas.captureStream(25), type ? { mimeType: type, videoBitsPerSecond: 6e6 } : {});
  chunks = [];
  recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
  recorder.onstop = () => {
    $('btnRec').classList.remove('on');
    if (chunks.length) { download(new Blob(chunks, { type: recorder.mimeType }), `oko_${stamp()}.${recorder.mimeType.includes('mp4') ? 'mp4' : 'webm'}`); toast(t('tRecSaved')); }
  };
  recorder.start(1000); $('btnRec').classList.add('on'); toast(t('tRecOn'));
}
function snapshot() { canvas.toBlob(b => { download(b, `oko_${stamp()}.png`); toast(t('tShot')); }, 'image/png'); }
function exportCsv() {
  if (!logRows.length) { toast(t('tNothing')); return; }
  const head = ['time', 'datetime', 'type', 'track', 'confidence_%', 'x1', 'y1', 'x2', 'y2'];
  const name = { INF: t('lInf'), VEH: t('lVeh'), AIR: t('lAir'), MOV: t('lMov') };
  const rows = logRows.map(r => [r.ts, r.date, name[r.cls], r.id, r.p, ...r.box].join(';'));
  download(new Blob(['﻿' + [head.join(';'), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' }), `oko_log_${stamp()}.csv`);
  toast(t('tCsv'));
}
function updPause() {
  $('icoPause').setAttribute('d', paused ? 'M8 5l11 7-11 7z' : 'M8 5v14M16 5v14');
  $('btnPause').classList.toggle('on', paused);
  $('btnPause').title = t('pause');
}

// ------------------------------------------------------------ мова й налаштування в UI
function applyLang() {
  document.documentElement.lang = S.lang;
  document.querySelectorAll('[data-i18n]').forEach(el => el.textContent = t(el.dataset.i18n));
  $('langUk').classList.toggle('on', S.lang === 'uk'); $('langEn').classList.toggle('on', S.lang === 'en');
  $('btnRec').title = t('rec'); $('btnShot').title = t('shot'); $('btnStop').title = t('stop'); $('btnPause').title = t('pause');
  if (session) setStatus('ok', `${running ? t('stRun') : t('stReady')} · ${ep}`);
  if (!logRows.length) renderLogEmpty();
  if (window.OKO_STATS) OKO_STATS.applyLang();
  if (window.okoDesktop) { okoDesktop.setLang(S.lang); if (typeof dtLang === 'function') dtLang(); }
  if (typeof renderHelp === 'function' && $('help') && !$('help').hidden) renderHelp();
  sndUI(); updCrop();
}
function applyToggles() {
  document.querySelectorAll('.tg:not(.sc)').forEach(b => b.classList.toggle('on', !!S.show[b.dataset.cls]));
  $('swSmall').checked = !!S.small; $('sens').value = S.sens; $('sensVal').textContent = S.sens + '%';
  if (S.sensAir == null) S.sensAir = 15; $('sensAir').value = S.sensAir; $('sensAirVal').textContent = S.sensAir + '%';
}

// ------------------------------------------------------------ події
$('btnFile').onclick = () => $('fileInput').click();
$('fileInput').onchange = e => { const f = e.target.files[0]; if (f) startSource('file', URL.createObjectURL(f), f.name); e.target.value = ''; };
$('btnScreen').onclick = () => startSource('screen');
$('btnCam').onclick = () => startSource('cam');
$('btnDemoDrone').onclick = () => startSource('demo', 'demo/drone.mp4', 'demo: drone.mp4');
$('btnDemoInf').onclick = () => startSource('demo', 'demo/infantry.mp4', 'demo: infantry.mp4');
$('btnPause').onclick = () => {
  paused = !paused;
  if (srcKind === 'file' || srcKind === 'demo') { if (paused) video.pause(); else { if (video.ended) { video.currentTime = 0; tracks = []; prevGray = null; } video.play(); } }
  updPause();
};
$('btnRec').onclick = toggleRec;
$('btnShot').onclick = snapshot;
$('btnStop').onclick = () => stopSource();
$('btnCsv').onclick = exportCsv;
$('btnClear').onclick = () => { if (!logRows.length) { toast(t('tNothing')); return; } if (!confirmClear()) return; logRows = []; renderLogEmpty(); toast(t('tCleared')); };
function confirmClear() { try { return window.confirm(t('confirmClear')); } catch (e) { return true; } }
document.querySelectorAll('.tg:not(.sc)').forEach(b => b.onclick = () => { S.show[b.dataset.cls] = !S.show[b.dataset.cls]; save(); applyToggles(); updCounts(); });
$('swSmall').onchange = e => { S.small = e.target.checked; save(); if (S.small) toast(t('tSmallOn')); };
$('sens').oninput = e => { S.sens = +e.target.value; $('sensVal').textContent = S.sens + '%'; save(); };
$('sensAir').oninput = e => { S.sensAir = +e.target.value; $('sensAirVal').textContent = S.sensAir + '%'; save(); };
$('langUk').onclick = () => { S.lang = 'uk'; save(); applyLang(); };
$('langEn').onclick = () => { S.lang = 'en'; save(); applyLang(); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('help').hidden) { closeHelp(); return; }
  if (e.key === 'Escape' && !$('perm').hidden) { closePerm(); return; }
  if (!running || e.target.tagName === 'INPUT' || !$('stats').hidden) return;
  if (e.code === 'Space') { e.preventDefault(); $('btnPause').click(); }
  else if (e.key === 'r' || e.key === 'к') $('btnRec').click();
  else if (e.key === 's' || e.key === 'і') $('btnShot').click();
  else if (e.key === 'Escape') $('btnStop').click();
});

// пристрої без захоплення екрана (iPhone, Android) — кнопку не показуємо
if (!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia)) { $('btnScreen').remove(); document.querySelector('.src-grid').style.gridTemplateColumns = 'repeat(2,minmax(140px,200px))'; }
if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) $('btnCam').setAttribute('disabled', '');


// ------------------------------------------------------------ довідка «Як користуватися»
const HELP = {
  uk: { t: 'Як користуватися', more: 'Повна інструкція для всіх пристроїв', steps: [
    'Оберіть джерело: <b>Відеозапис</b> (файл з дрона), <b>Екран</b> (вікно пульта), <b>Камера</b> (HDMI-грабер). Щоб спробувати — <b>Демо</b>.',
    'ШІ обводить цілі рамками з типом і <b>впевненістю у %</b>. Пунктир — ціль сховалась, показано, де вона може бути.',
    'Є <b>піхота або дрон</b> — край кадру й лічильник світяться червоним.',
    'Під відео: <b>пауза</b> (Пробіл), <b>запис</b> (R), <b>знімок</b> (S), <b>ділянка</b> — обведіть мишею лише відео з дрона (без меню пульта) і ШІ аналізуватиме тільки її, <b>стоп</b> (Esc).',
    '<b>Звуковий сигнал</b> (праворуч): коли з’являється ціль, лунає звук — у піхоти, техніки й дронів різний. Можна не дивитися весь час у монітор. Оберіть, на що сигналити, гучність, і «Ціль тримається 1–2 с», щоб було менше хибних тривог. Звук іде, навіть коли вікно згорнуте або відкрита інша вкладка.',
    '<b>Паралельна робота на ноутбуці.</b> У браузері: «Екран» → вкладка <b>«Вкладка Chrome»</b> → оберіть вкладку з відео — аналіз іде, поки ви працюєте в інших вкладках. У програмі для Mac/Windows: <b>«Вікно програми»</b> — ШІ дивиться обране вікно, навіть коли воно під іншими (тільки не згортайте його).',
    'Праворуч: які цілі показувати, <b>«Дрібна піхота»</b> для зйомки з висоти і дві <b>чутливості</b>: окремо для піхоти/техніки та для <b>дронів</b>. Вище — більше знаходить, але й більше хибних. Якщо «дронів» забагато — зменште повзунок «Дрони».',
    '<b>Журнал</b> — виявлення з часом (CSV для Excel). <b>Статистика</b> — 3 доби з фото кожної цілі та кнопкою <b>Звіт</b>.'],
    leg: [['ПІХОТА', '#ff4b3e', 'червона рамка'], ['ТЕХНІКА', '#ffcf33', 'жовта рамка'], ['ДРОН', '#45f07a', 'зелена рамка'], ['РУХ', '#ff9a1f', 'рух, тип не визначено']] },
  en: { t: 'How to use', more: 'Full guide for all devices', steps: [
    'Choose a source: <b>Video file</b>, <b>Screen</b> (controller window) or <b>Camera</b> (HDMI grabber). To try it — <b>Demo</b>.',
    'The AI boxes targets with type and <b>confidence %</b>. Dashed box — target hidden, likely position shown.',
    '<b>Infantry or a drone</b> present — the frame edge and counter glow red.',
    'Under the video: <b>pause</b> (Space), <b>record</b> (R), <b>snapshot</b> (S), <b>area</b> — draw around just the drone video (without controller menus) and the AI analyses only it, <b>stop</b> (Esc).',
    '<b>Sound alert</b> (right panel): when a target appears an alert sounds — different for infantry, vehicles and drones. No need to stare at the monitor. Choose what triggers it, the volume, and “Target holds 1–2 s” for fewer false alarms. It sounds even when the window is minimised or another tab is open.',
    '<b>Keep using the laptop.</b> In the browser: “Screen” → <b>“Chrome tab”</b> → pick the tab with the video — analysis continues while you work in other tabs. In the Mac/Windows app: <b>“App window”</b> — the AI watches the chosen window even when it is behind others (just do not minimise it).',
    'On the right: which targets to show, <b>Small infantry</b> for high altitude and two <b>sensitivities</b>: infantry/vehicles and <b>drones</b>. Higher finds more, with more false alarms. Too many "drones"? Lower the Drones slider.',
    '<b>Log</b> — detections with time (CSV for Excel). <b>Statistics</b> — 3 days with a photo of every target and a <b>Report</b> button.'],
    leg: [['INFANTRY', '#ff4b3e', 'red box'], ['VEHICLE', '#ffcf33', 'yellow box'], ['DRONE', '#45f07a', 'green box'], ['MOTION', '#ff9a1f', 'motion, type unknown']] },
};
function renderHelp() {
  const h = HELP[S.lang] || HELP.uk;
  $('hpTitle').textContent = h.t; $('hpMore').textContent = h.more; $('btnHelp').title = h.t;
  $('hpSteps').innerHTML = h.steps.map(x => `<li><span>${x}</span></li>`).join('');
  $('hpLeg').innerHTML = h.leg.map(([a, c, b]) => `<div style="border-left-color:${c}"><b style="color:${c}">${a}</b>${b}</div>`).join('');
}
$('btnHelp').onclick = () => { renderHelp(); $('help').hidden = false; };
const closeHelp = () => { $('help').hidden = true; try { localStorage.setItem('oko.helpSeen', '1'); } catch (e) {} };
$('hpClose').onclick = closeHelp;
$('help').onclick = e => { if (e.target.id === 'help') closeHelp(); };
// перший запуск — показати довідку, доки людина її не закриє
try { if (!localStorage.getItem('oko.helpSeen')) setTimeout(() => { if (!running && !localStorage.getItem('oko.helpSeen')) { renderHelp(); $('help').hidden = false; } }, 700); } catch (e) {}

// ------------------------------------------------------------ НАСТІЛЬНА ВЕРСІЯ: зони аналізу
const DT = { list: [], streams: new Map(), active: null, busy: false };
const DTX = {
  uk: { aim: 'Виділити зону', aimS: 'обвести ділянку відео на екрані', add: '＋ Зона', name: n => `Екран ${n}`, perm: 'Дозвольте ОКО-ШІ «Запис екрана» в Системних параметрах і перезапустіть програму', permBtn: 'Відкрити налаштування', hint: 'Натисніть «Виділити зону» (або «＋ Виділити зону» у смужці в правому нижньому кутку) й обведіть мишею ділянку з відео дрона. Зона горить зеленим, а коли ШІ бачить піхоту чи дрон — червоним. Зон може бути до 10. Хочете паралельно працювати на ноутбуці? Оберіть «Вікно програми» — ШІ дивитиметься саме це вікно, навіть коли воно під іншими.' },
  en: { aim: 'Select zone', aimS: 'draw around the video on screen', add: '＋ Zone', name: n => `Screen ${n}`, perm: 'Allow OKO-AI "Screen Recording" in System Settings and restart the app', permBtn: 'Open settings', hint: 'Press "Select zone" (or "＋ Select zone" in the strip at the bottom-right) and draw around the drone video. The zone glows green, and red when the AI sees infantry or a drone. Up to 10 zones. Want to keep using the laptop? Choose “App window” — the AI watches that window even when it is behind others.' },
};
const dx = k => (DTX[S.lang] || DTX.uk)[k];
// ---- прив'язка до вікна програми чи вкладки: аналіз іде, навіть коли вікно перекрите іншими
const WPX = {
  uk: { btn: 'Вікно програми', btnS: 'пульт, браузер, плеєр — можна працювати в інших', add: '＋ Вікно', title: 'Оберіть вікно для аналізу',
    note: 'ШІ дивитиметься саме це вікно — навіть коли воно під іншими вікнами, тож ноутбуком можна паралельно користуватися. <b>Не згортайте</b> це вікно в Dock / панель задач (згорнуте вікно система не показує). <b>Вкладка браузера:</b> перетягніть її в окреме вікно браузера і оберіть його тут — у вікні має бути відкрита саме ця вкладка.',
    none: 'Вікон не знайдено. Відкрийте пульт, браузер чи плеєр з відео й натисніть «Оновити».', refresh: 'Оновити список', cancel: 'Скасувати',
    t2: 'Ділянка у вікні', n2: 'Обведіть мишею ділянку з відео (без меню й кнопок) — так точніше. Або натисніть «Усе вікно».', whole: 'Усе вікно', ok: 'Готово — аналізувати ділянку', back: '← Інше вікно',
    lost: n => `${n}: вікно закрите — зону прибрано`, name: n => `Вікно ${n}` },
  en: { btn: 'App window', btnS: 'controller, browser, player — keep working in others', add: '＋ Window', title: 'Choose a window to analyse',
    note: 'The AI will watch this window even when it is behind other windows, so you can keep using the laptop. <b>Do not minimise</b> it to the Dock / taskbar (the system does not show minimised windows). <b>Browser tab:</b> drag it into its own browser window and pick that window here — that tab must stay open in it.',
    none: 'No windows found. Open the controller, browser or player with the video and press “Refresh”.', refresh: 'Refresh list', cancel: 'Cancel',
    t2: 'Area inside the window', n2: 'Draw around the video area (without menus and buttons) — more accurate. Or press “Whole window”.', whole: 'Whole window', ok: 'Done — analyse the area', back: '← Other window',
    lost: n => `${n}: window closed — zone removed`, name: n => `Window ${n}` },
};
const wpx = k => (WPX[S.lang] || WPX.uk)[k];
const zoneName = x => (x.kind === 'win' ? wpx('name')(x.n) : dx('name')(x.n));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let wpStream = null;
function wpClose() { if (wpStream) { wpStream.getTracks().forEach(x => x.stop()); wpStream = null; } const m = $('wpick'); if (m) m.hidden = true; }
async function pickWindow() {
  let m = $('wpick');
  if (!m) {
    m = document.createElement('div'); m.className = 'viewer help'; m.id = 'wpick';
    m.innerHTML = '<div class="hp-box pm-box wp-box"><div class="hp-head"><b id="wpT"></b><button class="rb sm" id="wpX"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div><div id="wpBody"></div><div class="pm-btns" id="wpBtns"></div></div>';
    document.body.appendChild(m);
    $('wpX').onclick = wpClose; m.onclick = e => { if (e.target === m) wpClose(); };
  }
  if (window.okoDesktop.platform === 'darwin') { const a = await okoDesktop.screenAccess(); if (a !== 'granted') { screenHelp(); return; } }
  m.hidden = false; $('wpT').textContent = wpx('title');
  $('wpBody').innerHTML = `<p class="wp-note">${wpx('note')}</p><div class="wp-grid" id="wpGrid"><div class="spin"></div></div>`;
  $('wpBtns').innerHTML = '';
  [[wpx('refresh'), () => pickWindow()], [wpx('cancel'), wpClose]].forEach(([l, f]) => { const b = document.createElement('button'); b.className = 'pm-btn'; b.textContent = l; b.onclick = f; $('wpBtns').appendChild(b); });
  let list = []; try { list = await okoDesktop.windowSources(); } catch (e) { console.warn(e); }
  $('wpGrid').innerHTML = list.length ? list.map((w, i) => `<button class="wp-it" data-i="${i}"><img class="th" src="${w.thumb}" alt=""><span>${w.icon ? `<img src="${w.icon}" alt="">` : ''}${esc(w.name)}</span></button>`).join('') : `<p class="wp-note">${wpx('none')}</p>`;
  $('wpGrid').querySelectorAll('.wp-it').forEach(b => b.onclick = () => pickArea(list[+b.dataset.i]));
}
async function pickArea(w) {
  $('wpT').textContent = wpx('t2');
  $('wpBody').innerHTML = `<p class="wp-note">${wpx('n2')}</p><div class="wp-prev" id="wpPrev"><video id="wpV" muted playsinline></video><div class="crop-box" hidden></div></div>`;
  let sel = null;
  const done = c => { wpClose(); okoDesktop.addWindowTarget({ sourceId: w.id, name: w.name, crop: c }); };
  $('wpBtns').innerHTML = '';
  [[wpx('back'), () => { wpClose(); pickWindow(); }], [wpx('whole'), () => done(null)], [wpx('ok'), () => done(sel), true]].forEach(([l, f, pri]) => { const b = document.createElement('button'); b.className = 'pm-btn' + (pri ? ' pri' : ''); b.textContent = l; b.onclick = f; if (pri) b.id = 'wpOk', b.disabled = true; $('wpBtns').appendChild(b); });
  try {
    wpStream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: w.id, maxWidth: 1920, maxHeight: 1200, maxFrameRate: 15 } } });
    const v = $('wpV'); v.srcObject = wpStream; await v.play();
  } catch (e) { console.warn(e); done(null); return; }
  const P = $('wpPrev'), box = P.querySelector('.crop-box'), v = $('wpV'); let p0 = null;
  const disp = () => { const r = v.getBoundingClientRect(), k = Math.min(r.width / v.videoWidth, r.height / v.videoHeight), ww = v.videoWidth * k, hh = v.videoHeight * k; return { l: r.left + (r.width - ww) / 2, t: r.top + (r.height - hh) / 2, w: ww, h: hh }; };
  P.onpointerdown = e => { p0 = [e.clientX, e.clientY]; P.setPointerCapture(e.pointerId); box.hidden = false; P.onpointermove(e); };
  P.onpointermove = e => { if (!p0) return; const r = P.getBoundingClientRect(); box.style.left = (Math.min(p0[0], e.clientX) - r.left) + 'px'; box.style.top = (Math.min(p0[1], e.clientY) - r.top) + 'px'; box.style.width = Math.abs(e.clientX - p0[0]) + 'px'; box.style.height = Math.abs(e.clientY - p0[1]) + 'px'; };
  P.onpointerup = e => {
    if (!p0) return; const d = disp(), cl = q => Math.max(0, Math.min(1, q));
    const x1 = cl((Math.min(p0[0], e.clientX) - d.l) / d.w), y1 = cl((Math.min(p0[1], e.clientY) - d.t) / d.h), x2 = cl((Math.max(p0[0], e.clientX) - d.l) / d.w), y2 = cl((Math.max(p0[1], e.clientY) - d.t) / d.h);
    p0 = null; sel = x2 - x1 > 0.05 && y2 - y1 > 0.05 ? { x: x1, y: y1, w: x2 - x1, h: y2 - y1 } : null;
    if (!sel) box.hidden = true; $('wpOk').disabled = !sel;
  };
}
function dtLang() {
  if (!window.okoDesktop) return;
  const b = $('btnScreen'); if (b) { b.querySelector('b').textContent = dx('aim'); b.querySelector('small').textContent = dx('aimS'); }
  if ($('tbAdd')) $('tbAdd').textContent = dx('add');
  if ($('tbWin')) $('tbWin').textContent = wpx('add');
  const bw = $('btnWin'); if (bw) { bw.querySelector('b').textContent = wpx('btn'); bw.querySelector('small').textContent = wpx('btnS'); }
  renderTbar();
}
function renderTbar() {
  const bar = $('tbar'); if (!bar) return;
  bar.querySelector('.tb-list').innerHTML = DT.list.map(x => {
    const n = x.tracks.filter(k => confirmed(k) && k.miss === 0 && (k.cls === 'INF' || k.cls === 'AIR')).length;
    return `<button class="tb${x.id === DT.active ? ' on' : ''}${n ? ' hot' : ''}" data-id="${x.id}" title="${esc(x.name || '')}">${zoneName(x)}${n ? ` · ${n}` : ''}</button>`;
  }).join('');
}
const keyOf = t => (t.kind === 'win' ? 'w:' + t.sourceId : String(t.displayId));
async function displayStream(t) {
  const key = keyOf(t);
  if (DT.streams.has(key)) return DT.streams.get(key);
  if (t.kind === 'win') {
    const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: t.sourceId, maxWidth: 3840, maxHeight: 2400, maxFrameRate: 30 } } });
    st.getVideoTracks()[0].addEventListener('ended', () => { DT.streams.delete(key); toast(wpx('lost')(zoneName(t))); okoDesktop.removeTarget(t.id); });
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = st; await v.play();
    const rec = { video: v, stream: st }; DT.streams.set(key, rec); return rec;
  }
  const srcs = await okoDesktop.sources();
  const src = srcs.find(x => x.displayId === key) || (srcs.length === 1 ? srcs[0] : srcs[DT.streams.size % Math.max(1, srcs.length)]);
  if (!src) throw new Error('no screen source');
  const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.id, maxWidth: Math.round(t.display.width * t.display.scale), maxHeight: Math.round(t.display.height * t.display.scale), maxFrameRate: 30 } } });
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = st; await v.play();
  const rec = { video: v, stream: st }; DT.streams.set(key, rec); return rec;
}
async function onTargets(list) {
  // оновити список, зберігши треки існуючих зон
  const old = new Map(DT.list.map(x => [x.id, x]));
  DT.list = list.map(t => Object.assign(old.get(t.id) || { tracks: [], prevGray: null, fresh: new Set() }, t));
  if (!DT.list.find(x => x.id === DT.active)) DT.active = DT.list.length ? DT.list[DT.list.length - 1].id : null;
  // прибрати потоки моніторів, де вже немає зон
  for (const [k, v] of DT.streams) if (!DT.list.some(x => keyOf(x) === k)) { v.stream.getTracks().forEach(z => z.stop()); DT.streams.delete(k); }
  if (DT.list.length && (srcKind !== 'targets' || !running)) {
    if (running) stopSource(true);
    if (window.okoDesktop.platform === 'darwin') { const a = await okoDesktop.screenAccess(); if (a === 'denied' || a === 'restricted') screenHelp(); }
    show('loading', true);
    try { await loadModel(); } catch (e) { show('loading', false); return; }
    srcKind = 'targets'; running = true; paused = false; prevGray = null;
    show('start', false); show('loading', false); show('controls', true); show('tbar', true);
    setStatus('ok', `${t('stRun')} · ${ep}`); updPause();
    requestAnimationFrame(render); analyseTargets();
  } else if (!DT.list.length && srcKind === 'targets') { stopSource(); }
  renderTbar(); updCounts();
}
function permBanner(on) {
  let b = $('permBanner');
  if (!b && on) { b = document.createElement('div'); b.id = 'permBanner'; b.className = 'toast perm'; $('stage').appendChild(b); }
  if (!b) return;
  if (!on) { b.remove(); return; }
  b.innerHTML = `${dx('perm')} <button class="mini" id="permOpen">${dx('permBtn')}</button>`; b.hidden = false;
  $('permOpen').onclick = () => okoDesktop.openScreenSettings();
}
function cropOf(x, rec) {
  const v = rec.video;
  if (x.kind === 'win') { const c = x.crop || { x: 0, y: 0, w: 1, h: 1 }; return [c.x * v.videoWidth, c.y * v.videoHeight, Math.max(2, c.w * v.videoWidth), Math.max(2, c.h * v.videoHeight)]; }
  const k = v.videoWidth / x.display.width;
  const sx = Math.max(0, (x.rect.x - x.display.x) * k), sy = Math.max(0, (x.rect.y - x.display.y) * k);
  const sw = Math.min(v.videoWidth - sx, x.rect.width * k), sh = Math.min(v.videoHeight - sy, x.rect.height * k);
  return [sx, sy, Math.max(2, sw), Math.max(2, sh)];
}
async function analyseTargets() {
  let i = 0, blackChecked = false;
  while (running && srcKind === 'targets') {
    if (paused || !DT.list.length) { await nap(120); continue; }
    const x = DT.list[i++ % DT.list.length];
    let rec; try { rec = await displayStream(x); } catch (e) { console.warn(e); if (x.kind === 'win' && okoDesktop.platform !== 'darwin') { toast(wpx('lost')(zoneName(x))); okoDesktop.removeTarget(x.id); } else if (okoDesktop.platform === 'darwin') screenHelp(); else permBanner(true); await nap(1500); continue; }
    if (rec.video.readyState < 2) { await nap(60); continue; }
    const t0 = performance.now();
    const [sx, sy, sw, sh] = cropOf(x, rec);
    const sc = Math.min(1, 1280 / sw), W = Math.round(sw * sc), H = Math.round(sh * sc);
    grab.width = W; grab.height = H; gctx.drawImage(rec.video, sx, sy, sw, sh, 0, 0, W, H);
    if (!blackChecked) { // Mac без дозволу віддає порожній (чорний) кадр
      blackChecked = true; const d = gctx.getImageData(0, 0, Math.min(W, 64), Math.min(H, 64)).data; let m = 0; for (let j = 0; j < d.length; j += 4) m = Math.max(m, d[j], d[j + 1], d[j + 2]);
      if (m < 3 && okoDesktop.platform === 'darwin') screenHelp();
    }
    x.W = W; x.H = H;
    const thr = Math.max(0.08, (60 - S.sens) / 100);
    let dets; try { dets = await detect(grab, W, H, thr, S.small); } catch (e) { console.error(e); await nap(300); continue; }
    if (!running || srcKind !== 'targets' || !DT.list.includes(x)) continue;
    // курсор миші над відео — не ціль
    if (x.kind === 'win') x.cur = null; else try {
      const c = await okoDesktop.cursor(), kx = W / x.rect.width, cx = (c.x - x.rect.x) * kx, cy = (c.y - x.rect.y) * kx;
      if (cx > -20 && cy > -20 && cx < W + 20 && cy < H + 20) dets = dets.filter(d => !(cx > d.box[0] - 25 && cx < d.box[2] + 25 && cy > d.box[1] - 25 && cy < d.box[3] + 25 && (d.box[2] - d.box[0]) * (d.box[3] - d.box[1]) < 0.02 * W * H));
      x.cur = [cx, cy];
    } catch (e) {}
    // свої треки й попередній кадр для кожної зони
    tracks = x.tracks; prevGray = x.prevGray;
    const mots = motion(grab, W, H);
    const mots2 = x.cur ? mots.filter(m => !(m.box[0] - 30 < x.cur[0] && x.cur[0] < m.box[2] + 30 && m.box[1] - 30 < x.cur[1] && x.cur[1] < m.box[3] + 30)) : mots;
    dets = fuse(dets, mots2, W, H);
    const dt = (performance.now() - t0) / 1000;
    aFps = aFps ? 0.85 * aFps + 0.15 / Math.max(dt, 0.001) : 1 / Math.max(dt, 0.001);
    trackStep(dets, Math.max(4, Math.round(aFps / DT.list.length * 1.5)));
    x.tracks = tracks; x.prevGray = prevGray;
    srcLabel = zoneName(x);
    const fresh = { inf: 0, air: 0 };
    for (const k of x.tracks) if (confirmed(k) && !k.logged && k.miss === 0) { k.logged = true; if (S.show[k.cls] && k.cls !== 'MOV') { addLog(k); if (k.cls === 'INF') fresh.inf++; if (k.cls === 'AIR') fresh.air++; } }
    const live = c => x.tracks.filter(k => confirmed(k) && k.miss === 0 && k.cls === c && S.show[c]).length;
    okoDesktop.status(x.id, { inf: live('INF'), veh: live('VEH'), air: live('AIR'), fresh });
    alarmStep(x.tracks, zoneName(x));
    tracks = [];
    updCounts(); renderTbar();
    $('ctlInfo').textContent = `${aFps.toFixed(1)} ${t('fps')} · ${DT.list.length}×${recorder && recorder.state === 'recording' ? ' · ● REC' : ''}`;
    await nap(0);
  }
}
function renderTargets() {
  const x = DT.list.find(z => z.id === DT.active); if (!x) return;
  const rec = DT.streams.get(keyOf(x)); if (!rec || rec.video.readyState < 2) return;
  const [sx, sy, sw, sh] = cropOf(x, rec);
  const sc = Math.min(1, 1280 / sw), W = Math.round(sw * sc), H = Math.round(sh * sc);
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  if (!paused) ctx.drawImage(rec.video, sx, sy, sw, sh, 0, 0, W, H);
  drawOverlay(x.tracks);
}
if (window.okoDesktop) {
  document.body.classList.add('desktop');
  // «Екран» → «Виділити зону»
  const b = $('btnScreen');
  if (b) {
    b.querySelector('svg').outerHTML = '<svg viewBox="0 0 24 24" style="stroke:#45f07a;filter:drop-shadow(0 0 6px rgba(69,240,122,.5))"><rect x="3" y="5" width="18" height="14" rx="2" stroke-dasharray="3.2 2.4"/><path d="M8 12h8M12 8v8" stroke-dasharray="none"/></svg>';
    b.onclick = () => okoDesktop.addAim();
  }
  // плашки зон над відео
  const bar = document.createElement('div'); bar.id = 'tbar'; bar.className = 'tbar'; bar.hidden = true;
  bar.innerHTML = '<div class="tb-list"></div><button class="tb add" id="tbAdd"></button><button class="tb add" id="tbWin"></button>';
  $('stage').appendChild(bar);
  bar.addEventListener('click', e => {
    const tb = e.target.closest('.tb'); if (!tb) return;
    if (tb.id === 'tbAdd') { okoDesktop.addAim(); return; }
    if (tb.id === 'tbWin') { pickWindow(); return; }
    DT.active = tb.dataset.id; renderTbar();
  });
  // кнопка «Вікно програми» на стартовому екрані
  const bw = document.createElement('button'); bw.className = 'src'; bw.id = 'btnWin';
  bw.innerHTML = '<svg viewBox="0 0 24 24" style="stroke:#7fd3ff;filter:drop-shadow(0 0 6px rgba(127,211,255,.45))"><rect x="3" y="4" width="18" height="15" rx="2"/><path d="M3 8h18"/><circle cx="6" cy="6" r=".6"/><path d="M9 13.5l2 2 4-4"/></svg><b></b><small></small>';
  bw.onclick = () => pickWindow();
  if (b) b.after(bw);
  okoDesktop.onPickWindow(() => pickWindow());
  const hint = document.createElement('div'); hint.className = 'start-s dt-hint'; hint.id = 'dtHint'; document.querySelector('.start').appendChild(hint);
  const _dtl = dtLang; dtLang = function () { _dtl(); $('dtHint').textContent = dx('hint'); };
  okoDesktop.onTargets(onTargets);
  okoDesktop.onFocusTarget(id => { DT.active = id; renderTbar(); });
  okoDesktop.targets().then(onTargets);
  // «Стоп» прибирає всі зони
  const st = $('btnStop').onclick; $('btnStop').onclick = () => { if (srcKind === 'targets') DT.list.forEach(x => okoDesktop.removeTarget(x.id)); st(); };
  okoDesktop.setLang(S.lang); dtLang();
}

applyLang(); applyToggles();
loadModel().catch(() => {});
// Service worker: офлайн-режим + заголовки ізоляції (вмикають багатопотоковий CPU-режим ШІ)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').then(() => {
    if (!self.crossOriginIsolated) {
      let tried = false; try { tried = sessionStorage.getItem('oko.coi') === '1'; } catch (e) {}
      if (!tried) navigator.serviceWorker.ready.then(() => { try { sessionStorage.setItem('oko.coi', '1'); } catch (e) {} if (!running) location.reload(); });
    }
  }).catch(() => {});
}

// ------------------------------------------------------------ самоперевірка (тільки тестова збірка з autotest.json)
fetch('autotest.json').then(r => r.ok ? r.json() : null).then(cfg => {
  if (!cfg || !cfg.autotest) return;
  const L = (tag, o) => console.log(tag + ' ' + JSON.stringify(o));
  try { localStorage.setItem('oko.helpSeen', '1'); } catch (e) {} $('help').hidden = true;
  const dpr = window.devicePixelRatio || 1;
  addEventListener('pointerdown', e => L('OKO_TOUCH', { x: e.clientX, y: e.clientY, dpr, t: e.target.id || e.target.className }), true);
  const ids = ['btnDemoInf', 'btnStop', 'btnStats', 'stClose', 'tgInf', 'langEn', 'langUk'];
  window.OKO_DIAG_ON = true; window.OKO_DIAG_N = 0;
  // перевірка ШІ на нерухомому кадрі (не залежить від відеодекодера пристрою)
  const still = async () => {
    try { await loadModel(); const im = new Image(); im.src = 'demo/infantry.jpg'; await im.decode();
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0);
      const t0 = performance.now(); const d = await detect(c, c.width, c.height, 0.35, false);
      L('OKO_STILL', { n: d.length, inf: d.filter(x => x.cls === 'INF').length, ms: Math.round(performance.now() - t0) });
    } catch (e) { L('OKO_STILL', { err: String(e) }); }
  };
  setTimeout(still, 1500);
  setInterval(() => {
    const el = {};
    for (const id of ids) { const e = $(id); if (!e) continue; const r = e.getBoundingClientRect(); if (r.width && r.height && e.offsetParent !== null) el[id] = [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; }
    L('OKO_EL', { dpr, w: innerWidth, h: innerHeight, el, ready: !!session, running, ep, ctl: $('controls').hidden, st: $('start').hidden, so: !$('stats').hidden, tg: $('tgInf').classList.contains('on'), sy: Math.round(scrollY) });
    if (running) L('OKO_RESULT', { inf: +$('cInf').textContent, veh: +$('cVeh').textContent, log: logRows.length, fps: aFps.toFixed(1), ep, diag: window.OKO_DIAG || null });
    if (!$('stats').hidden) L('OKO_STATS', { photos: document.querySelectorAll('#stGallery .ph').length });
  }, 2000);
}).catch(() => {});
