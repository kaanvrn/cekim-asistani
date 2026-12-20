'use strict';
{
/* =========================================================
   Çekim asistanı · araçlar
   neden ND · diyafram · ayar nerede · ışık yönü · lokasyon seti · kamerada güneş yolu
   app.js'in açtığı köprüyü (window.CA) kullanır.
   ========================================================= */
const CA = window.CA, $ = id => document.getElementById(id), R = Math.PI / 180;
const YONAD = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];
const yonAd = a => YONAD[Math.round((((a % 360) + 360) % 360) / 45) % 8];
let raf = 0;
const dur = () => { cancelAnimationFrame(raf); raf = 0; };
window.aracKapandi = dur;
function ac(baslik, html) {
  dur();
  $('aracAd').textContent = baslik;
  $('aracIcerik').innerHTML = html;
  CA.paneliAc('aracPanel');
  $('aracPanel').firstElementChild.scrollTop = 0;
}
const tuval = cv => {
  const d = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  const x = cv.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); return [x, w, h];
};
const renk = () => getComputedStyle(document.documentElement).getPropertyValue('--a').trim() || '#c58bff';

/* ---------- 1. neden ND: aynı hareket, iki enstantane ---------- */
const ENST = [50, 100, 250, 1000, 4000];
function enstAc() {
  ac('Neden ND?', `
    <p class="ap">25p'de her kare 1/25 sn sürer. Enstantane <b>1/50</b> olunca hareket kare içinde hafif iz bırakır ve akıcı görünür (<b>180° kuralı</b>). Güneşte ND yoksa kamera 1/2000'lere çıkar: her kare keskin, hareket <b>takılgan</b>.</p>
    <div class="ekr"><canvas id="cvA"></canvas><span>1/50 · ND ile</span></div>
    <div class="ekr"><canvas id="cvB"></canvas><span id="enstEt"></span></div>
    <input class="kay" type="range" id="enstIn" min="0" max="4" step="1" value="3" aria-label="ND'siz enstantane">
    <div class="olc">${ENST.map(v => `<span>1/${v}</span>`).join('')}</div>
    <p class="ap" id="enstNot"></p>`);
  const yaz = () => {
    const v = ENST[$('enstIn').value], k = Math.log2(v / 50);
    $('enstEt').textContent = `1/${v} · ND'siz`;
    $('enstNot').innerHTML = v === 50 ? 'İkisi aynı: ND ile 1/50.' : `1/${v}'den 1/50'ye inmek için <b>~ND${2 ** Math.round(k)}</b> (${k.toFixed(1)} kademe). Pervaneye ve topa bak: üstteki akıyor, alttaki kesik kesik.`;
  };
  $('enstIn').addEventListener('input', yaz); yaz();
  const sahne = (cv, sn, t) => {
    const [x, w, h] = tuval(cv), a = renk();
    x.globalCompositeOperation = 'source-over'; x.fillStyle = '#0b0d10'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#2a2e34'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, h - 18); x.lineTo(w, h - 18); x.stroke();
    const tf = Math.floor(t * 25) / 25, N = sn < 1 / 400 ? 1 : 18;
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < N; i++) {
      const tt = tf + (N === 1 ? 0 : sn * i / (N - 1)); x.globalAlpha = 1 / N * (N === 1 ? 1 : 1.15);
      const px = ((tt * .55) % 1.25 - .12) * w, py = h - 34 - Math.abs(Math.sin(tt * 4)) * 34;   /* zıplayan top */
      x.fillStyle = '#e8e8e6'; x.beginPath(); x.arc(px, py, 9, 0, 7); x.fill();
      const an = tt * 2 * Math.PI * 3.2, cx = 52, cy = h / 2 - 8;                                    /* pervane */
      x.strokeStyle = a; x.lineWidth = 7; x.lineCap = 'round';
      x.beginPath(); x.moveTo(cx - 32 * Math.cos(an), cy - 32 * Math.sin(an)); x.lineTo(cx + 32 * Math.cos(an), cy + 32 * Math.sin(an)); x.stroke();
    }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    x.fillStyle = '#3a3f46'; x.beginPath(); x.arc(52, h / 2 - 8, 6, 0, 7); x.fill();
  };
  const t0 = performance.now();
  const kare = now => { const t = (now - t0) / 1000; sahne($('cvA'), 1 / 50, t); sahne($('cvB'), 1 / ENST[$('enstIn').value], t); raf = requestAnimationFrame(kare); };
  raf = requestAnimationFrame(kare);
}

/* ---------- 2. diyafram: arka plan bulanıklığı ve net alan ---------- */
const FS = [1.2, 1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16];
const UZAK = [
  { m: 1, ad: 'Baş-omuz', f: 2.8, kart: 'baş-omuz <b>f/2.8</b>' },
  { m: 2, ad: 'Bel üstü', f: 1.8, kart: 'bel üstü <b>f/1.8</b>' },
  { m: 4, ad: 'Tam boy', f: 1.2, kart: 'tam boy <b>f/1.2</b>, gölgede' }
];
const ARKA_SVG = `<rect width="320" height="200" fill="#151a22"/><rect y="120" width="320" height="80" fill="#1d2129"/>
  <path d="M0 120V60h40V40h30v80M80 120V70h50v50M200 120V30h36v90M246 120V55h44v65" fill="#262c36"/>
  <circle cx="150" cy="90" r="28" fill="#28402c"/><circle cx="172" cy="80" r="24" fill="#2d4a31"/><circle cx="300" cy="96" r="30" fill="#28402c"/>
  ${[[30, 70, '#ffd28a'], [58, 84, '#ffc46b'], [100, 80, '#fff3c4'], [116, 96, '#ffd28a'], [215, 50, '#ffc46b'], [222, 74, '#fff3c4'], [262, 66, '#ffd28a'], [276, 90, '#ffc46b'], [190, 104, '#ff9f7a'], [10, 104, '#fff3c4']]
    .map(([x, y, c]) => `<circle class="isik" cx="${x}" cy="${y}" r="3" fill="${c}"/>`).join('')}`;
function diyaframAc() {
  ac('Diyafram farkı', `
    <div class="dsah"><svg id="dArka" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">${ARKA_SVG}</svg><svg class="don" id="dOn" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice"></svg></div>
    <div class="chips dchip">${UZAK.map((u, i) => `<button data-du="${i}">${u.ad}<small> ${u.m} m</small></button>`).join('')}</div>
    <input class="kay" type="range" id="dIn" min="0" max="9" step="1" aria-label="Diyafram">
    <div class="olc"><span>f/1.2</span><span>f/2.8</span><span>f/5.6</span><span>f/16</span></div>
    <p class="ap" id="dNot"></p>
    <p class="ap gri">50mm, A7 IV. Arka plan konudan ~10 m uzakta varsayıldı.</p>`);
  let u = 1;
  /* figür: baş üstü y=0, ayak y=178 (≈1.75 m). Her kadraj figürün bir dilimini 200 px yüksekliğe sığdırır:
     1 m baş-omuz ≈ 48 cm, 2 m bel üstü ≈ 96 cm, 4 m tam boy ≈ 1.9 m (50mm, tam kare) */
  const KADRAJ = { 1: [-5, 46], 2: [-9, 95], 4: [-12, 190] };
  const kisi = s => {
    const [y0, y1] = KADRAJ[s], k = 200 / (y1 - y0);
    return `<g transform="translate(160 ${-y0 * k}) scale(${k})" fill="#0e1014" stroke="#e8e8e6" stroke-width="${1.6 / k}" stroke-linejoin="round">
      <path d="M-5 20L5 20L6 27L20 31Q27 33 28 40L31 90L25 92L22 50L20 97L21 178L10 178L2 104L-2 104L-10 178L-21 178L-20 97L-22 50L-25 92L-31 90L-28 40Q-27 33 -20 31L-6 27Z"/>
      <ellipse cx="0" cy="11" rx="8.5" ry="10.5"/></g>`;
  };
  const ciz = () => {
    const N = FS[$('dIn').value], U = UZAK[u], s = U.m;
    const bl = Math.min(26, 30 / (N * s));
    $('dArka').style.filter = `blur(${bl.toFixed(1)}px)`;
    $('dArka').querySelectorAll('.isik').forEach(c => c.setAttribute('r', (3 + bl * .9).toFixed(1)));
    $('dOn').innerHTML = kisi(s);
    const dof = .024 * N * s * s;
    $('dNot').innerHTML = `<b>f/${N}</b> · ${s} m'de net alan ≈ <b>${dof < 1 ? Math.round(dof * 100) + ' cm' : dof.toFixed(1) + ' m'}</b><br>Kartta: ${U.kart}${N === U.f ? ' · <b>şu an bu</b>' : ''}`;
    document.querySelectorAll('[data-du]').forEach(b => b.classList.toggle('on', +b.dataset.du === u));
  };
  $('dIn').value = FS.indexOf(UZAK[u].f) < 0 ? 2 : FS.indexOf(UZAK[u].f);
  $('dIn').addEventListener('input', ciz);
  $('aracIcerik').querySelector('.dchip').addEventListener('click', e => {
    const b = e.target.closest('[data-du]'); if (!b) return;
    u = +b.dataset.du; const i = FS.indexOf(UZAK[u].f); $('dIn').value = i < 0 ? 2 : i; ciz();
  });
  ciz();
}

/* ---------- 3. ayar nerede: A7 IV gövdesi · Blackmagic Camera ekranı ---------- */
const A7_SVG = `<text x="10" y="14" class="gt">ÜSTTEN</text>
  <rect x="20" y="22" width="280" height="62" rx="16" class="gv"/><rect x="118" y="84" width="84" height="30" rx="6" class="gv"/>
  <circle cx="72" cy="46" r="16" class="gv"/><path d="M60 72h24" class="gv"/><circle cx="244" cy="40" r="9" class="gv"/><circle cx="268" cy="46" r="13" class="gv"/><circle cx="226" cy="64" r="11" class="gv"/><circle cx="282" cy="70" r="9" class="gv"/>
  <text x="10" y="138" class="gt">ARKADAN</text>
  <rect x="20" y="146" width="280" height="150" rx="18" class="gv"/><rect x="40" y="186" width="170" height="96" rx="8" class="gv"/><rect x="62" y="152" width="60" height="26" rx="6" class="gv"/>
  <circle cx="260" cy="236" r="26" class="gv"/><circle cx="260" cy="236" r="9" class="gv"/><circle cx="238" cy="170" r="8" class="gv"/><circle cx="276" cy="170" r="8" class="gv"/><circle cx="252" cy="282" r="7" class="gv"/><circle cx="34" cy="162" r="7" class="gv"/>`;
const A7_NOKTA = {
  mod: [72, 46, 'Mod tekeri · altında Foto/Video anahtarı'], on: [226, 64, 'Deklanşör + ön teker'], rec: [244, 40, 'REC (kayıt)'], telafi: [268, 46, 'Telafi tekeri'],
  arka: [282, 70, 'Arka teker'], menu: [34, 162, 'MENU'], fn: [252, 282, 'Fn'], iso: [286, 236, 'Kontrol tekeri · sağ = ISO']
};
const A7_AYAR = {
  foto: [['Mod <b>A</b>', 'mod'], ['Diyafram (f)', 'on'], ['ISO AUTO ≤ 6400 · Min. SS 1/250', 'menu', 'MENU › Pozlama/Renk › ISO AUTO'], ['Telafi ±0.7', 'telafi'],
    ['Focus Mode · Focus Area', 'fn'], ['WB Auto', 'fn'], ['RAW & JPEG', 'menu', 'MENU › Çekim › Görüntü kalitesi']],
  video: [['Mod <b>M</b> · MR1 / 2 / 3', 'mod', 'Anahtar Video\'da, teker 1·2·3'], ['Diyafram (f)', 'on'], ['Enstantane 1/50', 'arka'], ['ISO AUTO', 'iso'],
    ['WB Kelvin', 'fn'], ['AF-C', 'fn'], ['PP11 S-Cinetone', 'menu', 'MENU › Pozlama/Renk › Picture Profile'], ['25p 140M · 4:2:2 10bit', 'menu', 'MENU › Çekim › Video formatı'], ['Kayıt', 'rec'], ['ND', null, 'Lensin önündeki değişken ND\'yi çevir']]
};
const BM_SVG = `<rect x="6" y="40" width="308" height="160" rx="26" class="gv"/><rect x="22" y="52" width="276" height="136" rx="10" class="gv"/>
  <path d="M22 76h276" class="gv"/>${['FPS', 'SHUTTER', 'IRIS', 'ISO', 'WB', 'TINT'].map((t, i) => `<text x="${44 + i * 44}" y="68" class="gt" text-anchor="middle">${t}</text>`).join('')}
  <circle cx="270" cy="132" r="15" class="gv"/><circle cx="270" cy="170" r="8" class="gv"/><text x="10" y="24" class="gt">BLACKMAGIC CAMERA · YATAY</text>`;
const BM_NOKTA = { fps: [44, 64, 'FPS'], shutter: [88, 64, 'SHUTTER'], iso: [176, 64, 'ISO'], wb: [220, 64, 'WB'], rec: [270, 132, 'Kayıt'], ayar: [270, 170, 'Ayarlar (dişli)'] };
const BM_AYAR = [['25 fps', 'fps', 'Üst çubukta FPS\'e dokun'], ['Enstantane 1/50', 'shutter', 'Açı (180°) görünüyorsa ayarlardan hıza çevir'], ['ISO en düşük', 'iso'], ['WB Kelvin elle', 'wb'],
  ['4K · H.265', 'ayar', 'Ayarlar › Kayıt'], ['Zebra · odak yardımı', 'ayar', 'Ayarlar › Monitör'], ['Kayıt', 'rec']];
function neredeAc() {
  const S = CA.S, bm = S.cihaz === 'iphone';
  const NOK = bm ? BM_NOKTA : A7_NOKTA, AY = bm ? BM_AYAR : A7_AYAR[S.mod === 'video' ? 'video' : 'foto'];
  const noktalar = Object.entries(NOK).map(([k, [x, y]]) => `<g class="nk" data-nk="${k}"><circle cx="${x}" cy="${y}" r="13"/><circle cx="${x}" cy="${y}" r="4" class="ic"/></g>`).join('');
  ac(bm ? 'Ayar nerede · Blackmagic' : 'Ayar nerede · A7 IV', `
    <svg class="govde" viewBox="0 0 320 ${bm ? 210 : 304}">${bm ? BM_SVG : A7_SVG}${noktalar}</svg>
    <div class="aliste">${AY.map(([ad, k, alt], i) => `<button data-ay="${i}" ${k ? `data-k2="${k}"` : ''}><b>${ad}</b><small>${!k ? alt : !alt ? NOK[k][2] : alt.startsWith(NOK[k][2]) ? alt : NOK[k][2] + ' · ' + alt}</small></button>`).join('')}</div>
    <p class="ap gri">${bm ? 'Uygulamanın sürümüne göre yerler biraz değişebilir.' : 'Sony\'nin varsayılan tuş düzeni. Tuşları özelleştirdiysen seninki farklı olabilir.'}</p>`);
  const sec = k => {
    document.querySelectorAll('.govde .nk').forEach(g => g.classList.toggle('on', g.dataset.nk === k));
    document.querySelectorAll('.aliste button').forEach(b => b.classList.toggle('on', !!k && b.dataset.k2 === k));
  };
  $('aracIcerik').addEventListener('click', e => {
    const b = e.target.closest('[data-ay]'); if (b) { sec(b.dataset.k2 || null); return; }
    const g = e.target.closest('[data-nk]'); if (g) sec(g.dataset.nk);
  });
}

/* ---------- 4. ışık yönü: güneşe göre nerede durmalı ---------- */
const ISIK_SEC = [
  { id: 'arka', ad: 'Arkadan', fark: 180, etki: { kamera: 'Saçta ve omuzda parlak kenar, ten yumuşak. Yüze pozla ya da telafi <b>+0.7</b>. Altın saatte en güzeli; lens parlaması olabilir.', drone: 'Güneşe karşı: silüet ve parlayan su. Parlama ve pervane gölgesine dikkat, ekranda görmek zor.' } },
  { id: 'yan', ad: 'Yandan', fark: 90, etki: { kamera: 'Derinlik ve doku verir, yüzün yarısı gölgede kalır. Bulutlu havada yumuşar.', drone: 'Uzun gölgeler, tepeler ve doku belirginleşir. Manzarada en derinlikli ışık.' } },
  { id: 'on', ad: 'Önden', fark: 0, etki: { kamera: 'Düz ve canlı renk, gölge arkaya düşer; göz kısılabilir. Portre için en az tercih edilen.', drone: 'Renkler en doygun, deniz mavi görünür. Kendi gölgen ya da drone gölgesi kadraja girebilir.' } }
];
function isikAc() {
  let sec = 'arka';
  ac('Işık yönü', `<svg id="iSvg" class="isvg" viewBox="0 0 300 300" aria-label="Üstten güneş, konu ve kamera"></svg>
    <div class="seg iseg">${ISIK_SEC.map(s => `<button data-is="${s.id}">${s.ad}</button>`).join('')}</div>
    <p class="ap" id="iYer"></p><p class="ap" id="iEtki"></p><p class="ap gri" id="iSaat"></p>`);
  const ciz = () => {
    const son = CA.son; if (!son) return;
    const { g, t } = son, az = g.az, S = ISIK_SEC.find(s => s.id === sec), drone = CA.S.cihaz === 'drone';
    const kamAz = (az + S.fark) % 360, bakAz = (kamAz + 180) % 360, C = 150;
    const p = (a, r) => [C + r * Math.sin(a * R), C - r * Math.cos(a * R)];
    const [gx, gy] = p(az, 122), [kx, ky] = p(kamAz, 78);
    const isinlar = [-14, 0, 14].map(d => { const [x1, y1] = p(az + d, 104), [x2, y2] = p(az + d * .4, 34); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="isin"/>`; }).join('');
    const harf = ['K', 'D', 'G', 'B'].map((h, i) => { const [x, y] = p(i * 90, 140); return `<text x="${x}" y="${y + 5}" class="ht${i ? '' : ' kuz'}" text-anchor="middle">${h}</text>`; }).join('');
    $('iSvg').innerHTML = `<circle cx="${C}" cy="${C}" r="128" class="hal"/>${harf}${isinlar}
      <circle cx="${gx}" cy="${gy}" r="13" class="gun${g.alt < 0 ? ' alt' : ''}"/>
      <g transform="rotate(${az} ${C} ${C})"><circle cx="${C}" cy="${C}" r="17" class="konu"/><path d="M${C - 17} ${C}A17 17 0 0 1 ${C + 17} ${C}Z" class="konuIsik"/></g>
      <path d="M${kx} ${ky}L${p(bakAz, 0)[0] + (kx - C) * .35} ${p(bakAz, 0)[1] + (ky - C) * .35}" class="kbak"/>
      <g transform="translate(${kx} ${ky}) rotate(${bakAz})"><path d="M-9 -2L0 -16L9 -2Z" class="kkon"/><rect x="-11" y="-3" width="22" height="15" rx="4" class="kam"/></g>`;
    $('iYer').innerHTML = `Güneş <b>${yonAd(az)}</b> (${Math.round(az)}°) · Sen konunun <b>${yonAd(kamAz)}</b> tarafında dur, ${drone ? 'drone' : 'kamera'} <b>${yonAd(bakAz)}</b> yönüne baksın.`;
    $('iEtki').innerHTML = S.etki[drone ? 'drone' : 'kamera'];
    $('iSaat').innerHTML = `Saat <b>${CA.hm(t)}</b> için` + (g.alt < 0 ? ' · güneş ufkun altında; başka saat için üstten saat seç' : ` · güneş ${Math.round(g.alt)}° yukarıda`);
    document.querySelectorAll('[data-is]').forEach(b => b.classList.toggle('on', b.dataset.is === sec));
  };
  $('aracIcerik').querySelector('.iseg').addEventListener('click', e => { const b = e.target.closest('[data-is]'); if (b) { sec = b.dataset.is; ciz(); } });
  ciz();
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-arac]'); if (!b) return;
  ({ enst: enstAc, diyafram: diyaframAc, nerede: neredeAc, isik: isikAc })[b.dataset.arac]?.();
});

/* ---------- 5. lokasyon seti: her yerde bu dört plan ---------- */
const SET = [
  { ad: 'Açılış', alt: 'açılma · ileri · yükselme' },
  { ad: 'Tepeden', alt: 'tepeden · üstünden geçme' },
  { ad: 'Orbit / Takip', alt: 'orbit · takip · yandan' },
  { ad: 'Kapanış', alt: 'geri çekilme · aşağı eğme' }
];
const setAnahtar = () => { const y = CA.aktifYer(), p = CA.parca(new Date()); return `${y.lat.toFixed(2)},${y.lng.toFixed(2)}|${p.y}-${p.m}-${p.g}`; };
function setOku() {
  try { const v = JSON.parse(localStorage.getItem('cekim:set') || 'null'); if (v && v.k === setAnahtar()) return v; } catch (e) {}
  return { k: setAnahtar(), d: [0, 0, 0, 0] };
}
window.setCiz = () => {
  const el = $('setSerit'); if (!el) return;
  const v = setOku(), n = v.d.filter(Boolean).length;
  el.innerHTML = `<div class="setbas"><span>LOKASYON SETİ · <b>${n}/4</b></span>${n ? '<button data-setsil>Sıfırla</button>' : ''}</div>
    <div class="serit">${SET.map((s, i) => `<button data-set="${i}" class="${v.d[i] ? 'on' : ''}" aria-pressed="${!!v.d[i]}"><i>${v.d[i] ? '✓' : i + 1}</i><b>${s.ad}</b><small>${s.alt}</small></button>`).join('<span class="ok">›</span>')}</div>`;
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-set],[data-setsil]'); if (!b) return;
  const v = setOku();
  if (b.dataset.setsil != null) v.d = [0, 0, 0, 0]; else v.d[+b.dataset.set] = v.d[+b.dataset.set] ? 0 : 1;
  try { localStorage.setItem('cekim:set', JSON.stringify(v)); } catch (err) {}
  window.setCiz();
});
window.setCiz();

/* ---------- 6. kamerada güneş yolu ---------- */
const AR = { a: 0, b: 90, g: 0, var: false, kal: 0, akis: null };
function yonOku(e) {
  if (e.beta == null) return;
  let a = e.alpha ?? 0;
  if (e.webkitCompassHeading != null) a = 360 - e.webkitCompassHeading;
  AR.a = a; AR.b = e.beta; AR.g = e.gamma ?? 0; AR.var = true;
}
function matris() {
  const [cA, sA, cB, sB, cG, sG] = [AR.a, AR.b, AR.g].flatMap(v => [Math.cos(v * R), Math.sin(v * R)]);
  return [[cA * cG - sA * sB * sG, -sA * cB, cA * sG + sA * sB * cG], [sA * cG + cA * sB * sG, cA * cB, sA * sG - cA * sB * cG], [-cB * sG, sB, cB * cG]];
}
function kameraYonu(M) {   /* telefonun arkası (−z) nereye bakıyor */
  const f = [-M[0][2], -M[1][2], -M[2][2]];
  return { az: (Math.atan2(f[0], f[1]) / R + 360) % 360, el: Math.asin(Math.max(-1, Math.min(1, f[2]))) / R };
}
async function arAc() {
  const ar = $('ar'); ar.hidden = false; $('arNot').textContent = '';
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function')
      if (await DeviceOrientationEvent.requestPermission() !== 'granted') $('arNot').textContent = 'Hareket izni verilmedi: telefonu çevirince yol dönmez.';
  } catch (e) {}
  addEventListener('deviceorientationabsolute', yonOku); addEventListener('deviceorientation', yonOku);
  try {
    AR.akis = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    $('arVid').srcObject = AR.akis; await $('arVid').play().catch(() => {});
  } catch (e) { $('arNot').textContent = 'Kamera açılamadı: yol siyah zemin üstünde gösteriliyor.'; }
  setTimeout(() => { if (!AR.var && !$('ar').hidden) $('arNot').textContent = 'Bu cihaz yön bilgisi vermiyor: kuzeye bakıyormuş gibi çiziliyor.'; }, 2500);
  dur(); raf = requestAnimationFrame(arCiz);
}
function arKapat() {
  dur(); $('ar').hidden = true;
  removeEventListener('deviceorientationabsolute', yonOku); removeEventListener('deviceorientation', yonOku);
  if (AR.akis) AR.akis.getTracks().forEach(t => t.stop()); AR.akis = null; $('arVid').srcObject = null;
}
function arCiz() {
  raf = requestAnimationFrame(arCiz);
  const son = CA.son; if (!son) return;
  const cv = $('arCv'), [x, W, H] = tuval(cv), M = matris(), v = $('arVid');
  x.clearRect(0, 0, W, H);
  const vw = v.videoWidth || 3, vh = v.videoHeight || 4, olcek = Math.max(W / vw, H / vh);
  const f = Math.max(vw, vh) * olcek / 2 / Math.tan(32.5 * R);   /* iPhone geniş lens, uzun kenar ~65° */
  const ac0 = (screen.orientation?.angle || 0) * R, ca = Math.cos(ac0), sa = Math.sin(ac0);
  const izd = (az, alt) => {
    const a2 = (az - AR.kal) * R, e2 = alt * R, ve = [Math.cos(e2) * Math.sin(a2), Math.cos(e2) * Math.cos(a2), Math.sin(e2)];
    const d = [0, 1, 2].map(j => M[0][j] * ve[0] + M[1][j] * ve[1] + M[2][j] * ve[2]);
    if (d[2] > -0.05) return null;
    const sx = d[0] * ca + d[1] * sa, sy = -d[0] * sa + d[1] * ca;
    return [W / 2 + f * sx / -d[2], H / 2 - f * sy / -d[2]];
  };
  const yer = son.yer, bas = son.E.bas;
  /* ufuk */
  x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 1.5; x.setLineDash([6, 8]); x.beginPath();
  let ilk = true; for (let a = 0; a <= 360; a += 3) { const p = izd(a, 0); if (!p) { ilk = true; continue; } ilk ? x.moveTo(...p) : x.lineTo(...p); ilk = false; }
  x.stroke(); x.setLineDash([]);
  x.font = '700 15px system-ui'; x.textAlign = 'center';
  CA.YON_KISA.forEach((h, i) => { const p = izd(i * 45, 0); if (p) { x.fillStyle = i ? '#fff' : '#ff6b6b'; x.fillText(h, p[0], p[1] + 22); } });
  /* günün yolu: her 5 dk */
  let onceki = null;
  for (let k = 0; k <= 1440; k += 5) {
    const t = new Date(bas + k * 6e4), g = CA.gunes(t, yer.lat, yer.lng);
    if (g.alt < -6) { onceki = null; continue; }
    const p = izd(g.az, g.alt);
    if (p && onceki) { x.strokeStyle = g.alt < -4 ? '#6f8dff' : g.alt < 6 ? '#ffc46b' : 'rgba(255,255,255,.85)'; x.lineWidth = 4; x.beginPath(); x.moveTo(...onceki); x.lineTo(...p); x.stroke(); }
    onceki = p;
    if (p && k % 60 === 0 && g.alt > -1) { x.fillStyle = '#fff'; x.beginPath(); x.arc(p[0], p[1], 4, 0, 7); x.fill(); x.font = '600 13px system-ui'; x.fillText(String(k / 60).padStart(2, '0'), p[0], p[1] - 10); }
  }
  /* doğuş, batış, şimdiki güneş */
  [['doğuş', son.E.dogus], ['batış', son.E.batis]].forEach(([ad, t]) => {
    if (!t) return; const g = CA.gunes(t, yer.lat, yer.lng), p = izd(g.az, g.alt);
    if (p) { x.fillStyle = '#ff8f6b'; x.beginPath(); x.arc(p[0], p[1], 7, 0, 7); x.fill(); x.font = '700 13px system-ui'; x.fillText(`${ad} ${CA.hm(t)}`, p[0], p[1] + 24); }
  });
  const g = son.g, p = izd(g.az, g.alt);
  if (p) { x.fillStyle = '#ffc46b'; x.shadowColor = '#ffc46b'; x.shadowBlur = 20; x.beginPath(); x.arc(p[0], p[1], 15, 0, 7); x.fill(); x.shadowBlur = 0; x.fillStyle = '#0b0d10'; x.font = '800 12px system-ui'; x.fillText(CA.hm(son.t), p[0], p[1] + 4); }
  const k = kameraYonu(M), kaz = (k.az + AR.kal + 360) % 360;
  $('arBilgi').innerHTML = `Kamera <b>${Math.round(kaz)}°</b> ${yonAd(kaz)} · ${Math.round(k.el)}°`;
}
$('arAc').addEventListener('click', arAc);
$('arKapat').addEventListener('click', arKapat);
$('arHizala').addEventListener('click', () => {
  const son = CA.son; if (!son || son.g.alt < -2) { $('arNot').textContent = 'Hizalamak için güneş gökyüzünde olmalı.'; return; }
  AR.kal = son.g.az - kameraYonu(matris()).az;
  $('arNot').textContent = 'Hizalandı: pusula farkı düzeltildi.';
});
}
