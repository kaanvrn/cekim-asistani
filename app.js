'use strict';
{
/* =========================================================
   Çekim asistanı · Kaan Varan
   Kaynak kartlar: drone/ucus_karti, kamera/cekim_karti
   ========================================================= */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- güneş (SunCalc formülleri) ---------- */
const R = Math.PI / 180, GUN = 864e5;
function gunes(date, lat, lng) {
  const d = date.valueOf() / GUN - 0.5 + 2440588 - 2451545, e = R * 23.4397;
  const M = R * (357.5291 + 0.98560028 * d);
  const L = M + R * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M)) + R * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.sin(L) * Math.cos(e), Math.cos(L));
  const H = R * (280.16 + 360.9856235 * d) + R * lng - ra, f = R * lat;
  const alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(f) - Math.tan(dec) * Math.cos(f));
  return { alt: alt / R, az: (az / R + 180 + 360) % 360 };
}
const YON = ['kuzeyde', 'kuzeydoğuda', 'doğuda', 'güneydoğuda', 'güneyde', 'güneybatıda', 'batıda', 'kuzeybatıda'];
const YON_KISA = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
const yon = a => YON[Math.round(a / 45) % 8];
const sure = ms => { const m = Math.round(ms / 6e4), s = Math.floor(m / 60); return s ? `${s} sa ${m % 60} dk` : `${m} dk`; };

/* ---------- saat dilimi: saatler hep konumun yerel saatinde ---------- */
const cihazTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const tz = () => aktifYer().tz || cihazTz;
function ofs(d) {
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz(), hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(d);
    const g = t => +p.find(x => x.type === t).value;
    return Math.round((Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - Math.floor(d / 6e4) * 6e4) / 6e4);
  } catch (e) { return -d.getTimezoneOffset(); }
}
function parca(d) { const x = new Date(d.getTime() + ofs(d) * 6e4); return { y: x.getUTCFullYear(), m: x.getUTCMonth(), g: x.getUTCDate(), h: x.getUTCHours(), dk: x.getUTCMinutes() }; }
function yerelden(y, m, g, h, dk) { const t = Date.UTC(y, m, g, h, dk); let o = ofs(new Date(t)); o = ofs(new Date(t - o * 6e4)); return new Date(t - o * 6e4); }
const iki = n => String(n).padStart(2, '0');
const hm = d => { if (!d) return '–'; const p = parca(d); return `${iki(p.h)}:${iki(p.dk)}`; };
const tarihYaz = p => `${p.y}-${iki(p.m + 1)}-${iki(p.g)}`;

/* gün eğrisi ve geçişler (konumun yerel günü) */
function gunEgrisi(t, yer) {
  const p = parca(t), bas = yerelden(p.y, p.m, p.g, 0, 0).getTime();
  const pts = [];
  for (let k = 0; k <= 1440; k += 3) { const z = new Date(bas + k * 6e4); pts.push({ t: z, alt: gunes(z, yer.lat, yer.lng).alt }); }
  const bul = (esik, yukari) => {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if ((a.alt - esik) * (b.alt - esik) < 0 && (b.alt > a.alt) === yukari)
        return new Date(a.t.getTime() + (esik - a.alt) / (b.alt - a.alt) * (b.t - a.t));
    }
  };
  return {
    bas, pts,
    dogus: bul(-0.833, true), batis: bul(-0.833, false),
    sabahAltinBas: bul(-4, true), sabahAltinBit: bul(6, true),
    aksamAltinBas: bul(6, false), aksamAltinBit: bul(-4, false),
    sabahMavi: bul(-6, true), aksamMaviBit: bul(-6, false)
  };
}
function faz(alt) {
  if (alt < -6) return { ad: 'Gece', renk: '#9aa6ff', isik: 'gece' };
  if (alt < -4) return { ad: 'Mavi saat', renk: 'var(--mavi)', isik: 'gece' };
  if (alt < 6) return { ad: 'Altın saat', renk: 'var(--altin)', isik: 'altin' };
  return { ad: 'Gündüz', renk: '#fff', isik: 'gunes' };
}

/* =========================================================
   KART VERİSİ
   ========================================================= */
const MODLAR = [{ id: 'foto', ad: 'Foto' }, { id: 'video', ad: 'Video' }];
const ISIK = [
  { id: 'gunes', ad: 'Güneşli', nd: 6, wb: '5500K' },
  { id: 'bulut', ad: 'Bulutlu', nd: 4, wb: '6500K' },
  { id: 'golge', ad: 'Gölge', nd: 4, wb: '7500K' },
  { id: 'altin', ad: 'Altın saat', nd: 3.5, wb: '5500K' },
  { id: 'gece', ad: 'Gece · iç mekân', nd: -9, wb: '3200K' }
];

/* --- Sony A7 IV + 50mm f/1.2 (foto_02_konu, video_02_isik) --- */
const FOTO = [
  { id: 'portre', ad: 'Portre', tanim: 'tek kişi, arka plandan ayır', f: 1.8, mode: 'AF-C', alan: 'Wide', not: '<b>Baş-omuz f/2.8</b> · bel üstü f/1.8 · tam boy f/1.2, gölgede' },
  { id: 'sokak', ad: 'Sokak · gezi', tanim: 'insan ve ortam birlikte, hızlı an', f: 5.6, mode: 'AF-C', alan: 'Wide', not: 'Derin sahne <b>f/8</b> · hareket varsa Min. SS <b>1/500</b>' },
  { id: 'manzara', ad: 'Manzara · mimari', tanim: 'önden arkaya her şey net', f: 8, mode: 'AF-S', alan: 'Spot: M', not: 'Netlemeyi <b>~10 m</b>\'ye koy · ön plan varsa <b>f/11</b>' },
  { id: 'detay', ad: 'Detay · ürün', tanim: 'yakın plan, küçük konu', f: 4, mode: 'AF-S', alan: 'Spot: S', not: 'En yakın <b>40 cm</b> · net alan ~1.5 cm, gerekirse <b>f/5.6+</b>' }
];
const VIDEO = [
  { id: 'tek', ad: 'Tek kişi', tanim: 'sakin, arka plan erisin', f: 1.8 },
  { id: 'ortam', ad: 'Kişi + ortam', tanim: 'varsayılan', f: 2.8 },
  { id: 'genis', ad: 'Geniş plan', tanim: 'her yer net', f: 5.6 }
];
const MR = [
  { id: 'MR1', ad: 'MR1 · normal', fmt: '4K 25p', ss: '1/50', kademe: 0, pr: '%100' },
  { id: 'MR2', ad: 'MR2 · slow', fmt: '4K 50p', ss: '1/100', kademe: 1, pr: '%50' },
  { id: 'MR3', ad: 'MR3 · süper slow', fmt: 'HD 100p', ss: '1/200', kademe: 2, pr: '%25' }
];
const KURULUM_KAMERA = {
  foto: ['Mod <b>A</b> · sen f seçersin', '<b>ISO AUTO</b> · Max 6400 · Min. SS 1/250', 'File Format: <b>RAW & JPEG</b> · Lossless Comp', 'White Balance: <b>Auto</b>', 'Face/Eye Prior. in AF: <b>On</b> · Human', 'SteadyShot: <b>On</b> · tripodda Off', 'Release w/o Card: <b>Disable</b>'],
  video: ['Mod <b>M</b> · ISO AUTO · tekerlekte MR1/2/3', 'Picture Profile: <b>PP11 S-Cinetone</b>', 'White Balance: <b>Kelvin</b> elle', '<b>AF-C</b> · Face/Eye Prior. in AF: On', 'Record: 25p 140M · 50p 200M <b>4:2:2 10bit</b> · HD 100p 4:2:0', 'Pozlama telafisi <b>0</b>']
};

/* --- DJI drone (ucus_karti 01, 02, 03, 05) --- */
const D_ISIK = [
  { id: 'gunes', ad: 'Güneşli', wb: '5500K', iso: '100' },
  { id: 'bulut', ad: 'Bulutlu', wb: '6000–6500K', iso: '100', nd: [2, 3] },
  { id: 'altin', ad: 'Altın saat', wb: '5000–6000K', iso: '100', nd: [2, 3] },
  { id: 'mavi', ad: 'Mavi saat', wb: '—', iso: '≤ 800', nd: null }
];
const D_PROFIL = [
  { id: 'dcine', ad: 'D-Cinelike 10-bit', tanim: 'renk verilecek çekimler', kural: 'Kırpmadan <b>parlak</b> pozla' },
  { id: 'normal', ad: 'Normal 8-bit', tanim: 'hazır görüntü · LUT: C_Canli_Dogal', kural: 'Şüphedeysen <b>bir kademe koyu</b>' }
];
const D_HIZ = [
  { id: 'n', ad: 'Normal · 25p', fps: '25p', ss: '1/50', eksi: 0, pr: '%100' },
  { id: 's', ad: 'Slow · 50p', fps: '50p', ss: '1/100', eksi: 1, pr: '%50' }
];
const D_NORMAL_NOT = {
  gunes: 'Kontrast yüksek: <b>parlak yerlere göre pozla</b>, gölge kararabilir',
  bulut: 'Normal\'in en rahat olduğu ışık',
  altin: 'Geniş gökyüzü geçişi varsa <b>D-Cinelike\'a geç</b>',
  mavi: 'Gök geçişi bantlaşabilir: <b>D-Cinelike</b> tercih et'
};
const KALKIS = ['Rüzgâr uygun', 'Düz, açık kalkış yeri · su ve tekne değil', 'Gimbal kapağı çıktı, <b>ND takılı</b>', 'Home point kaydedildi', 'Eve dönüş yüksekliği <b>60 m+</b>', '<b>Cine</b> mod', 'Netle, kayda bas · 2 kez dokun'];
const HAREKET = ['Tek hareket, <b>yavaş ve sabit hız</b> · başta ve sonda 3 sn boşluk · 10–15 sn, 2–3 kez', '<b>Açılış</b> › <b>Tepeden</b> › <b>Orbit / Takip</b> › <b>Kapanış</b>', 'İleri itme · geri çekilme · açılma (reveal) · yükselme', 'Orbit ve yandan kayma: <b>etraf açık olsun</b>', 'Tepeden 90° · üstünden geçme · gökten aşağı eğme (+60°)'];

/* --- iPhone 11 (geniş 26mm f/1.8 · ultra geniş 13mm f/2.4) --- */
const I_FOTO = [
  { id: 'portre', ad: 'Portre', tanim: 'tek kişi, arka plan bulanık', k: [['MOD', 'Portre'], ['LENS', '1x'], ['MESAFE', '≤ 2.5 m']], not: 'Işık efekti <b>Doğal Işık</b> · bulanıklık sonradan Fotoğraflar\'da da ayarlanır' },
  { id: 'sokak', ad: 'Sokak · gezi', tanim: 'hızlı an', k: [['MOD', 'Fotoğraf'], ['LENS', '1x'], ['IZGARA', 'Açık']], not: 'Hareketli anda deklanşörü <b>sola kaydır</b> = seri çekim' },
  { id: 'manzara', ad: 'Manzara · mimari', tanim: 'geniş, her yer net', k: [['MOD', 'Fotoğraf'], ['LENS', '0.5x / 1x'], ['IZGARA', 'Açık']], not: '<b>0.5x sadece gündüz</b> · ufku ızgaraya hizala, kenarlar eğilir' },
  { id: 'detay', ad: 'Detay · ürün', tanim: 'yakın plan', k: [['MOD', 'Fotoğraf'], ['LENS', '1x'], ['KİLİT', 'AE/AF']], not: 'Netlemeye <b>basılı tut</b> = AE/AF kilidi · bulanıksa biraz geri çekil' }
];
const I_APP = [{ id: 'kamera', ad: 'Kamera uygulaması' }, { id: 'bm', ad: 'Blackmagic Camera' }];
const I_HIZ = [
  { id: 'n', ad: 'Normal · 4K 25', fmt: '4K 25 fps' },
  { id: 's', ad: 'Ağır çekim 120', fmt: '1080p 120', pr: '%20.8' },
  { id: 'ss', ad: 'Ağır çekim 240', fmt: '1080p 240', pr: '%10.4' }
];
const BM_HIZ = [
  { id: 'n', ad: 'Normal · 25p', fps: '25p', ss: '1/50', eksi: 0, pr: '%100' },
  { id: 's', ad: 'Slow · 50p', fps: '50p', ss: '1/100', eksi: 1, pr: '%50' }
];
const BM_ND = { gunes: [6, 6], bulut: [4, 4], golge: [3, 3], altin: [1, 3], gece: null }; /* f/1.8 sabit, en düşük ISO: tahmini */
const KURULUM_IPHONE = {
  foto: ['Ayarlar › Kamera › <b>Izgara</b>: Açık', 'Netlemeye basılı tut = <b>AE/AF kilidi</b>', 'Güneş simgesini kaydır = <b>pozlama</b>', '<b>Gece modu</b> kendiliğinden açılır · sadece 1x lenste'],
  kamera: ['Ayarlar › Kamera › Video Kaydı: <b>4K 25 fps</b>', '<b>PAL formatlarını göster</b>: Açık (25 fps bununla çıkar)', 'Ağır Çekim Kaydı: <b>1080p 120 fps</b>', 'Formatlar: <b>Yüksek Verimlilik</b>', '<b>Kamerayı Kilitle</b>: Açık · çekimde lens atlamasın'],
  bm: ['App Store\'dan ücretsiz · iOS 17+', '4K · kodek <b>H.265</b>', 'Kare hızı <b>25</b> · enstantane <b>1/50</b>', 'WB <b>Kelvin</b> elle', '<b>Zebra</b> ve odak tepe noktası (peaking) açık', 'Lens: <b>1x</b> en temiz görüntü']
};

/* =========================================================
   DURUM
   ========================================================= */
const TR = 'Europe/Istanbul';
const YERLER0 = [
  { ad: 'İstanbul', lat: 41.0082, lng: 28.9784, tz: TR }, { ad: 'Ankara', lat: 39.9334, lng: 32.8597, tz: TR },
  { ad: 'İzmir', lat: 38.4237, lng: 27.1428, tz: TR }, { ad: 'Bodrum', lat: 37.0344, lng: 27.4305, tz: TR },
  { ad: 'Antalya', lat: 36.8969, lng: 30.7133, tz: TR }, { ad: 'Kapadokya', lat: 38.6431, lng: 34.8289, tz: TR }
];
const VARSAYILAN = { cihaz: null, mod: 'foto', konuF: 'portre', konuV: 'ortam', mr: 'MR1', profil: 'dcine', dhiz: 'n', iKonu: 'portre', iApp: 'kamera', iHiz: 'n', bmHiz: 'n', isik: null, yer: 'gps', gps: null, yerler: YERLER0, tarih: null, saat: null };
let S = { ...VARSAYILAN };
try { Object.assign(S, JSON.parse(localStorage.getItem('cekim:durum') || '{}')); } catch (e) {}
const kaydet = () => { try { localStorage.setItem('cekim:durum', JSON.stringify(S)); } catch (e) {} };
const aktifYer = () => (S.yer === 'gps' && S.gps) ? S.gps : (S.yerler[S.yer] || S.yerler[0] || YERLER0[0]);

function zaman() {
  const n = new Date();
  if (!S.tarih && !S.saat) return n;
  const p = parca(n);
  const [y, m, g] = S.tarih ? S.tarih.split('-').map(Number) : [p.y, p.m + 1, p.g];
  const [h, dk] = S.saat ? S.saat.split(':').map(Number) : [p.h, p.dk];
  return yerelden(y, m - 1, g, h, dk);
}

/* =========================================================
   HAVA DURUMU (Open-Meteo, anahtar gerekmez)
   ========================================================= */
let HAVA = null;
const havaKey = y => y.lat.toFixed(2) + ',' + y.lng.toFixed(2);
try { HAVA = JSON.parse(localStorage.getItem('cekim:hava') || 'null'); } catch (e) {}
let havaYukleniyor = false;
async function havaAl(zorla) {
  const y = aktifYer(), key = havaKey(y);
  if (!zorla && HAVA && HAVA.key === key && Date.now() - HAVA.t < 30 * 6e4) return;
  if (havaYukleniyor) return;
  havaYukleniyor = true;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${y.lat}&longitude=${y.lng}&hourly=cloud_cover,wind_speed_10m,wind_gusts_10m,weather_code,precipitation_probability&wind_speed_unit=kmh&timezone=auto&forecast_days=16`;
    const j = await (await fetch(u)).json();
    if (!j.hourly) throw new Error('hava yok');
    HAVA = { key, t: Date.now(), off: j.utc_offset_seconds * 1000, h: j.hourly };
    try { localStorage.setItem('cekim:hava', JSON.stringify(HAVA)); } catch (e) {}
    if (!y.tz && j.timezone) { y.tz = j.timezone; kaydet(); }
  } catch (e) {}
  havaYukleniyor = false;
  ciz();
}
function havaAn(t) {
  if (!HAVA || HAVA.key !== havaKey(aktifYer())) return null;
  const H = HAVA.h, ilk = Date.parse(H.time[0] + ':00Z') - HAVA.off;
  const i = Math.round((t - ilk) / 36e5);
  if (i < 0 || i >= H.time.length) return null;
  return { bulut: H.cloud_cover[i], ruzgar: H.wind_speed_10m[i], hamle: H.wind_gusts_10m[i], kod: H.weather_code[i], yagis: H.precipitation_probability?.[i] };
}
function havaAd(k) {
  if (k == null) return '';
  if (k === 0) return 'açık'; if (k <= 2) return 'az bulutlu'; if (k === 3) return 'kapalı';
  if (k <= 48) return 'sisli'; if (k <= 57) return 'çisenti'; if (k <= 67) return 'yağmurlu';
  if (k <= 77) return 'karlı'; if (k <= 82) return 'sağanak'; if (k <= 86) return 'kar sağanağı'; return 'fırtına';
}
const yagisli = w => w && (w.kod >= 51 || (w.yagis ?? 0) >= 60);

/* =========================================================
   ÇİZİM
   ========================================================= */
let son = null;
function ciz() {
  const yer = aktifYer(), t = zaman(), g = gunes(t, yer.lat, yer.lng), E = gunEgrisi(t, yer), F = faz(g.alt), w = havaAn(t);
  const planli = !!(S.tarih || S.saat);
  son = { yer, t, g, E, F, w };

  $('yerAd').textContent = yer.ad;
  $('yerBtn').classList.toggle('gps', S.yer === 'gps' && !!S.gps);
  const p = parca(t);
  if (document.activeElement !== $('tarihIn')) $('tarihIn').value = tarihYaz(p);
  if (document.activeElement !== $('saatIn')) $('saatIn').value = `${iki(p.h)}:${iki(p.dk)}`;
  $('simdiBtn').classList.toggle('on', !planli);

  /* hava */
  $('hava').innerHTML = w
    ? `<b>${esc(havaAd(w.kod))}</b> · bulut %${Math.round(w.bulut)}<br><span class="${w.hamle >= 38 ? 'u' : ''}">rüzgâr ${Math.round(w.ruzgar)} · hamle ${Math.round(w.hamle)} km/s</span>`
    : (navigator.onLine ? 'hava yükleniyor…' : 'hava: internet yok');

  /* faz */
  $('faz').style.setProperty('--fz', F.renk);
  $('fazAd').textContent = F.ad;
  const olaylar = [
    [E.sabahMavi, 'Mavi saat başlıyor'], [E.sabahAltinBas, 'Altın saat başlıyor'], [E.dogus, 'Gün doğuyor'],
    [E.sabahAltinBit, 'Altın saat bitiyor'], [E.aksamAltinBas, 'Altın saat başlıyor'], [E.batis, 'Gün batıyor'],
    [E.aksamAltinBit, 'Mavi saat başlıyor'], [E.aksamMaviBit, 'Hava kararıyor']
  ].filter(x => x[0] && x[0] - t > 6e4).sort((a, b) => a[0] - b[0]);
  const ust = g.alt > 0 ? `Güneş <b>${yon(g.az)}</b>, ${Math.round(g.alt)}° yukarıda` : `Güneş ufkun ${Math.round(-g.alt)}° altında`;
  const gun = planli ? `<b>${p.g}.${iki(p.m + 1)}</b> · ` : '';
  $('fazAlt').innerHTML = gun + ust + (olaylar[0] ? ` · ${olaylar[0][1].toLowerCase()} <b>${hm(olaylar[0][0])}</b> (${sure(olaylar[0][0] - t)})` : '');
  const o = (cls, ad, a) => `<div class="${cls}"><small>${ad}</small><b>${hm(a)}</b></div>`;
  $('olay').innerHTML = o('', 'Doğuş', E.dogus) + o('g', 'Altın sabah', E.sabahAltinBit) + o('g', 'Altın akşam', E.aksamAltinBas) + o('m', 'Mavi saat', E.aksamAltinBit);
  egriCiz();

  /* cihaz ve akış */
  const c = S.cihaz;
  document.documentElement.dataset.mod = c === 'drone' ? 'drone' : c === 'iphone' ? 'iphone' : c === 'kamera' ? S.mod : '';
  document.querySelectorAll('#cihazlar button').forEach(b => b.classList.toggle('on', b.dataset.v === c));
  $('bos').hidden = !!c;
  $('sonuc').hidden = !c;
  if (!c) { $('akis').innerHTML = ''; $('ekler').innerHTML = ''; return; }

  const oto = otoIsik(F, w, c);
  const isikler = c === 'drone' ? D_ISIK : ISIK;
  const isik = isikler.some(i => i.id === S.isik) ? S.isik : oto;
  const G = [];
  if (c === 'drone') G.push(['PROFİL', 'profil', D_PROFIL], ['HIZ', 'dhiz', D_HIZ]);
  if (c === 'kamera') {
    G.push(['', 'mod', MODLAR]);
    if (S.mod === 'foto') G.push(['NE ÇEKİYORSUN', 'konuF', FOTO]);
    else G.push(['NE ÇEKİYORSUN', 'konuV', VIDEO], ['HIZ', 'mr', MR]);
  }
  if (c === 'iphone') {
    G.push(['', 'mod', MODLAR]);
    if (S.mod === 'foto') G.push(['NE ÇEKİYORSUN', 'iKonu', I_FOTO]);
    else G.push(['UYGULAMA', 'iApp', I_APP], ['HIZ', S.iApp === 'bm' ? 'bmHiz' : 'iHiz', S.iApp === 'bm' ? BM_HIZ : I_HIZ]);
  }
  $('akis').innerHTML = G.map(([et, k, l]) => et
    ? `<div class="etiket">${et}</div><div class="chips">${l.map(x => `<button data-k="${k}" data-v="${x.id}" class="${x.id === S[k] ? 'on' : ''}">${x.ad}</button>`).join('')}</div>`
    : `<div class="seg">${l.map(x => `<button data-k="${k}" data-v="${x.id}" class="${x.id === S[k] ? 'on' : ''}">${x.ad}</button>`).join('')}</div>`).join('')
    + `<div class="etiket">IŞIK</div><div class="chips">${isikler.map(i => `<button data-k="isik" data-v="${i.id}" class="${i.id === isik ? 'on' : ''}">${i.ad}${i.id === oto ? `<span class="oneri">${planli ? 'o saatte' : 'şimdi'}</span>` : ''}</button>`).join('')}</div>`;

  const r = c === 'drone' ? droneSonuc(isik) : c === 'kamera' ? (S.mod === 'foto' ? fotoSonuc(isik) : videoSonuc(isik)) : (S.mod === 'foto' ? iFotoSonuc(isik) : S.iApp === 'bm' ? bmSonuc(isik) : iVideoSonuc(isik));
  r.notlar.unshift(...havaNotlari(w, c, isik));
  $('sonuc').innerHTML = `<h2>${r.baslik}</h2><div class="tanim">${r.tanim}</div>
    <div class="kutular">${r.kutular.map(([a, d]) => `<div class="kutu"><small>${a}</small><span class="${String(d).length > 6 ? 'uzun' : ''}">${d}</span></div>`).join('')}</div>
    <div class="sabit">${r.sabit.map(s => `<span>${s}</span>`).join('')}</div>
    <ul class="notlar">${r.notlar.map(n => typeof n === 'string' ? `<li>${n}</li>` : `<li class="${n[0]}">${n[1]}</li>`).join('')}</ul>`;

  const ek = [];
  if (c === 'drone') ek.push(['Kalkış öncesi', KALKIS], ['Hareketler · her lokasyonda bu set', HAREKET]);
  if (c === 'kamera') ek.push(['Kurulum · bir kez kontrol et', KURULUM_KAMERA[S.mod]]);
  if (c === 'iphone') ek.push(['Kurulum · bir kez kontrol et', S.mod === 'foto' ? KURULUM_IPHONE.foto : KURULUM_IPHONE[S.iApp]]);
  const acik = [...document.querySelectorAll('#ekler details')].map(d => d.open);
  $('ekler').innerHTML = ek.map(([b, l], i) => `<details${acik[i] ? ' open' : ''}><summary>${b}</summary><ul>${l.map(x => `<li>${x}</li>`).join('')}</ul></details>`).join('');
}

function otoIsik(F, w, c) {
  let i = F.isik;
  if (i === 'gunes' && w && w.bulut >= 70) i = 'bulut';
  if (c === 'drone' && i === 'gece') i = 'mavi';
  return i;
}
function havaNotlari(w, c, isik) {
  const n = [];
  if (!w) return n;
  if (c === 'drone') {
    if (w.hamle >= 38) n.push(['k', `Hamle <b>${Math.round(w.hamle)} km/s</b>: uçma ya da alçakta ve yakında kal`]);
    else if (w.hamle >= 28) n.push(['u', `Hamle <b>${Math.round(w.hamle)} km/s</b>: yüksekte rüzgâr daha sert, dönüş bataryasını ayır`]);
  }
  if (yagisli(w)) n.push(['u', `Hava <b>${havaAd(w.kod)}</b>${w.yagis != null ? ` · yağış ihtimali %${w.yagis}` : ''}${c === 'drone' ? ' · drone ıslanmasın' : ''}`]);
  if (isik === 'altin' && w.bulut >= 85) n.push(['u', 'Gök kapalı: altın ışık zayıf olabilir, ekrana bak']);
  return n;
}

/* --- sonuç üreticileri --- */
function fotoSonuc(isik) {
  const k = FOTO.find(x => x.id === S.konuF) || FOTO[0];
  let f = k.f; const n = [k.not];
  if (isik === 'gunes' && f < 2) { f = 2; n.unshift('<b>Tam güneşte f/2\'den açma:</b> 1/8000 yetmez, foto patlar'); }
  if (isik === 'gece' && k.id === 'sokak') { f = 2; n.unshift('Gece sokakta <b>f/2</b>'); }
  if (isik === 'gece') n.push('ISO 6400\'e dayanınca diyaframı aç', 'Karanlıkta parlak konu: telafi <b>−0.7</b>');
  if (isik === 'altin' || isik === 'gunes') n.push('Güneş konunun arkasındaysa telafi <b>+0.7</b>, sonra 0\'a al');
  if (isik === 'golge' || isik === 'bulut') n.push('Beyaz duvar, kum, kar varsa telafi <b>+0.7</b>');
  return { baslik: k.ad, tanim: k.tanim, kutular: [['DİYAFRAM', 'f/' + f], ['FOCUS MODE', k.mode], ['FOCUS AREA', k.alan]], sabit: ['Mod A', 'ISO AUTO ≤ 6400', k.id === 'sokak' ? 'Min. SS 1/250 (hareket 1/500)' : 'Min. SS 1/250', 'WB Auto · RAW'], notlar: n };
}
const ND = s => s <= 0.25 ? 'yok' : 'ND' + 2 ** Math.round(s);
function videoSonuc(isik) {
  const k = VIDEO.find(x => x.id === S.konuV) || VIDEO[1], m = MR.find(x => x.id === S.mr) || MR[0], I = ISIK.find(x => x.id === isik);
  const f = isik === 'gece' ? 1.4 : k.f, fark = 2 * Math.log2(2.8 / f) - m.kademe;
  let nd;
  if (isik === 'altin') { const a = 3 + fark, b = 4 + fark; nd = b <= 0.25 ? 'yok' : a <= 0.25 ? 'yok–' + ND(b) : ND(a) + '–' + ND(b).slice(2); }
  else nd = ND(I.nd + fark);
  const n = [];
  if (isik === 'gunes') n.push('ND yoksa <b>f/16 · 1/100</b> (sinematik his kaybolur)');
  if (isik === 'golge') n.push('En kolay portre ışığı · ten soğuk görünürse 6500K');
  if (isik === 'altin') n.push('Işık hızlı düşer · <b>her 10 dk ND\'ye bak</b>', 'Işığa eşitle = nötr · <b>5500K\'da bırak = sıcak kalır</b>');
  if (isik === 'gece') n.push('ISO 6400\'ü geçerse ışığa yaklaş · netlik incedir', 'Mavi saatte 5500K\'da bırak = mavi kalır');
  if (isik === 'gece' && m.kademe) n.push(`<b>${m.ss}</b> gece ışık ister · ISO çok yükselirse MR1'e dön`);
  if (m.id === 'MR2') n.push('1.5x kırpma: kadraj yakınlaşır (50→75mm)');
  if (m.id === 'MR3') n.push('HD · 4:2:0 · sadece kısa anlar, rengini az zorla');
  n.push('Önce f\'yi seç · sonra ISO <b>100</b>\'e inene kadar ND\'yi çevir');
  return { baslik: `${k.ad} · ${I.ad}`, tanim: k.tanim, kutular: [['DİYAFRAM', 'f/' + f], ['ND', nd], ['WB', I.wb]], sabit: [`${m.id} · ${m.fmt}`, m.ss, 'Mod M · ISO AUTO', 'S-Cinetone', 'Premiere ' + m.pr], notlar: n };
}
function droneSonuc(isik) {
  const P = D_PROFIL.find(p => p.id === S.profil) || D_PROFIL[0], Hz = D_HIZ.find(h => h.id === S.dhiz) || D_HIZ[0], I = D_ISIK.find(i => i.id === isik);
  const yer = aktifYer(), ay = parca(son.t).m;
  const yaz = (ay >= 3 && ay <= 8) === (yer.lat >= 0);
  const nd = I.id === 'gunes' ? (yaz ? [5, 6] : [4, 5]) : I.nd;
  const n = [];
  if (I.id === 'gunes') n.push(`Mevsim <b>${yaz ? 'yaz' : 'kış'}</b> · ${yaz ? 'yaz ND32–64' : 'kış ND16–32'} (normal hızda)`);
  if (I.id === 'altin') n.push('WB <b>ekrana bak</b> · ışık hızlı düşer, ND\'yi sık kontrol et');
  if (I.id === 'mavi') n.push('ISO <b>800 temiz</b> · 1600 idare eder · 3200+ yok');
  if (Hz.eksi && nd) n.push('Slow: ND <b>bir kademe az</b> · Premiere %50');
  if (P.id === 'normal') n.push(D_NORMAL_NOT[I.id]);
  n.push(P.kural + ' · histogram ve zebraya bak');
  return { baslik: `${P.ad} · ${I.ad}`, tanim: P.tanim, kutular: [['ND', nd ? `ND${2 ** (nd[0] - Hz.eksi)}–${2 ** (nd[1] - Hz.eksi)}` : 'yok'], ['WB', I.wb], ['ISO', I.iso]], sabit: [`4K · ${Hz.fps}`, Hz.ss, 'H.265', 'Manuel WB', 'Keskinlik −2', 'Premiere ' + Hz.pr], notlar: n };
}
function iFotoSonuc(isik) {
  const k = I_FOTO.find(x => x.id === S.iKonu) || I_FOTO[0], n = [k.not];
  if (isik === 'gunes') n.push('Parlak yerler patlarsa güneş simgesini <b>aşağı kaydır</b> (−0.3 / −0.7)');
  if (isik === 'altin') n.push('Güneşe karşı: netlemeye dokun, pozlamayı aşağı kaydır = <b>silüet</b>');
  if (isik === 'bulut' || isik === 'golge') n.push('Yumuşak ışık · <b>en kolay portre</b>');
  if (isik === 'gece') n.push('<b>Gece modu</b> kendiliğinden açılır · 1x lens, telefonu sabit tut', '0.5x gece çok gürültülü: kullanma');
  return { baslik: k.ad, tanim: k.tanim + ' · iPhone 11', kutular: k.k, sabit: ['Kamera uygulaması', 'Akıllı HDR', 'WB otomatik'], notlar: n };
}
function iVideoSonuc(isik) {
  const h = I_HIZ.find(x => x.id === S.iHiz) || I_HIZ[0], I = ISIK.find(x => x.id === isik);
  const poz = { gunes: '−0.3', bulut: '0', golge: '0', altin: '−0.3', gece: '0' }[isik];
  const n = [];
  if (isik === 'gunes') n.push(['u', 'Güneşte enstantane çok hızlanır: hareket <b>sert ve takılgan</b> görünebilir · yumuşak görüntü için Blackmagic + ND']);
  if (isik === 'altin') n.push('Işık hızlı değişir · her planda <b>AE/AF kilidini</b> yeniden koy');
  if (isik === 'gece') n.push('Işığa yaklaş · <b>1x lens</b> · 0.5x gece çok gürültülü');
  n.push('WB elle ayarlanmaz: plan içinde ışık değişmesin, rengi Premiere\'de eşitle');
  if (h.pr) n.push(`Premiere: <b>Görüntüyü Yorumla › 25 fps</b> = ${h.pr} hız · kamerada <b>AĞIR ÇEKİM</b> modu`);
  return { baslik: `${h.ad} · ${I.ad}`, tanim: 'iPhone 11 · Kamera uygulaması', kutular: [['FORMAT', h.fmt], ['POZLAMA', poz], ['KİLİT', 'AE/AF']], sabit: ['Lens 1x', 'Yüksek Verimlilik', 'Kamerayı Kilitle', 'Izgara'], notlar: n };
}
function bmSonuc(isik) {
  const h = BM_HIZ.find(x => x.id === S.bmHiz) || BM_HIZ[0], I = ISIK.find(x => x.id === isik), r = BM_ND[isik];
  const a = r ? r[0] - h.eksi : 0, b = r ? r[1] - h.eksi : 0;
  const nd = !r || b <= 0 ? 'yok' : a === b ? 'ND' + 2 ** a : a <= 0 ? 'yok–ND' + 2 ** b : `ND${2 ** a}–${2 ** b}`;
  const n = [];
  if (r) n.push(['u', 'ND değerleri <b>tahmini</b> (f/1.8 sabit, en düşük ISO) · ND gelince doğrula']);
  if (r) n.push('ND yoksa: enstantaneyi <b>Auto</b>\'ya al, görüntü biraz sertleşir');
  if (isik === 'altin') n.push('Işığa eşitle = nötr · <b>5500K\'da bırak = sıcak kalır</b>');
  if (isik === 'gece') n.push('ISO <b>800</b>\'ü geçme · ışığa yaklaş', 'Mavi saatte 5500K\'da bırak = mavi kalır');
  if (h.eksi) n.push('Uygulamada 50 yoksa <b>60p · 1/120</b> seç');
  return { baslik: `${h.ad} · ${I.ad}`, tanim: 'iPhone 11 · Blackmagic Camera', kutular: [['ND', nd], ['WB', I.wb], ['ISO', isik === 'gece' ? '≤ 800' : 'en düşük']], sabit: [`4K · ${h.fps}`, h.ss, 'H.265', 'Lens 1x', 'Premiere ' + h.pr], notlar: n };
}

/* --- gün eğrisi --- */
const svg = $('yay');
function egriCiz() {
  if (!son) return;
  const W = svg.clientWidth || 340, H = 140, ust = 10, alt = 20;
  const { pts, bas } = son.E;
  const max = Math.max(10, ...pts.map(p => p.alt)), min = Math.min(-10, ...pts.map(p => p.alt));
  const y = a => ust + (max - a) / (max - min) * (H - ust - alt), x = i => i / (pts.length - 1) * W;
  const bant = (a, b, renk, op) => `<rect x="0" y="${y(b)}" width="${W}" height="${y(a) - y(b)}" fill="${renk}" opacity="${op}"/>`;
  const yol = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.alt).toFixed(1)}`).join('');
  const nx = (son.t - bas) / GUN * W, ny = y(son.g.alt);
  const saatler = [0, 6, 12, 18, 24].map(h => `<text x="${Math.min(W - 14, Math.max(0, h / 24 * W - 6))}" y="${H - 3}" fill="#5d6268" font-size="12" font-weight="700">${iki(h % 24)}</text>`).join('');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `${bant(-4, 6, '#ffc46b', .16)}${bant(-6, -4, '#6f8dff', .22)}
    <line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="#2a2e34" stroke-width="2"/>
    <path d="${yol}" fill="none" stroke="#c9cdd2" stroke-width="2.5"/>
    <line x1="${nx}" x2="${nx}" y1="${ust}" y2="${H - alt}" stroke="#ffffff22" stroke-width="2"/>
    <circle cx="${nx}" cy="${ny}" r="9" fill="${son.g.alt > 6 ? '#fff' : son.g.alt > -4 ? '#ffc46b' : '#6f8dff'}" stroke="#0b0d10" stroke-width="3"/>
    <text x="4" y="${y(6) - 4}" fill="#ffc46b" font-size="12" font-weight="700">altın</text>
    <text x="4" y="${y(-6) + 13}" fill="#6f8dff" font-size="12" font-weight="700">mavi</text>${saatler}`;
}
const ro = new ResizeObserver(egriCiz); ro.observe(svg);

/* =========================================================
   KONUM: GPS, arama, kayıtlı yerler
   ========================================================= */
function gpsAl() {
  if (!navigator.geolocation) { $('gpsDurum').textContent = 'Bu tarayıcı konum vermiyor. Yer ara ya da listeden seç.'; return; }
  $('gpsDurum').textContent = 'Konum alınıyor…';
  navigator.geolocation.getCurrentPosition(async pos => {
    const { latitude: lat, longitude: lng } = pos.coords;
    const eski = S.gps;
    S.gps = { ad: eski && Math.abs(eski.lat - lat) < 0.02 && Math.abs(eski.lng - lng) < 0.02 ? eski.ad : 'Konumum', lat, lng, tz: cihazTz };
    S.yer = 'gps'; S.isik = null; kaydet();
    $('gpsDurum').textContent = '';
    paneliKapat(); ciz(); havaAl(true);
    try {
      const j = await (await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=tr`)).json();
      const ad = j.locality || j.city || j.principalSubdivision;
      if (ad && S.gps) { S.gps.ad = ad; kaydet(); ciz(); }
    } catch (e) {}
  }, err => {
    $('gpsDurum').textContent = err.code === 1
      ? 'Konum izni kapalı. iPhone: Ayarlar › Gizlilik › Konum Servisleri › Safari › "Kullanırken". Şimdilik yer ara.'
      : 'Konum alınamadı. Yer ara ya da listeden seç.';
    if (S.yer === 'gps' && !S.gps) { S.yer = 0; kaydet(); ciz(); }
  }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 5 * 6e4 });
}
function yerListe() {
  const gps = S.gps ? `<div class="s"><button class="sec ${S.yer === 'gps' ? 'on' : ''}" data-yer="gps">${esc(S.gps.ad)}<small>GPS · ${S.gps.lat.toFixed(3)}, ${S.gps.lng.toFixed(3)}</small></button></div>` : '';
  $('yerListe').innerHTML = gps + S.yerler.map((y, i) => `<div class="s"><button class="sec ${S.yer === i ? 'on' : ''}" data-yer="${i}">${esc(y.ad)}<small>${y.lat.toFixed(3)}, ${y.lng.toFixed(3)}</small></button><button class="sil" data-sil="${i}" aria-label="${esc(y.ad)} sil">✕</button></div>`).join('');
}
let araSonuclari = [];
$('araForm').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('araIn').value.trim(); if (!q) return;
  $('araSonuc').innerHTML = '<p>Aranıyor…</p>';
  try {
    const j = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=tr&format=json`)).json();
    araSonuclari = (j.results || []).map(x => ({ ad: x.name, alt: [x.admin1, x.country].filter(Boolean).join(', '), lat: x.latitude, lng: x.longitude, tz: x.timezone }));
    $('araSonuc').innerHTML = araSonuclari.length
      ? araSonuclari.map((y, i) => `<div class="s"><button class="sec" data-bulunan="${i}">${esc(y.ad)}<small>${esc(y.alt)}</small></button></div>`).join('')
      : '<p>Bulunamadı. Koordinatla eklemeyi dene.</p>';
  } catch (err) { $('araSonuc').innerHTML = '<p class="hata">Arama için internet gerekiyor.</p>'; }
});
function yerEkle(y) {
  const i = S.yerler.findIndex(x => Math.abs(x.lat - y.lat) < 0.005 && Math.abs(x.lng - y.lng) < 0.005);
  if (i >= 0) S.yer = i; else { S.yerler.push({ ad: y.ad, lat: y.lat, lng: y.lng, tz: y.tz }); S.yer = S.yerler.length - 1; }
  S.isik = null; kaydet(); paneliKapat(); ciz(); havaAl(true);
}
$('koordForm').addEventListener('submit', e => {
  e.preventDefault();
  const s = ($('koordIn').value.match(/-?\d+(?:[.,]\d+)?/g) || []).map(v => parseFloat(v.replace(',', '.')));
  if (s.length < 2 || Math.abs(s[0]) > 90 || Math.abs(s[1]) > 180) { $('koordHata').textContent = 'Koordinat okunamadı. Örnek: 41.0082, 28.9784'; return; }
  $('koordHata').textContent = ''; $('koordIn').value = '';
  yerEkle({ ad: `Nokta ${s[0].toFixed(2)}, ${s[1].toFixed(2)}`, lat: s[0], lng: s[1] });
});
$('yerPanel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.yer) { S.yer = b.dataset.yer === 'gps' ? 'gps' : +b.dataset.yer; S.isik = null; kaydet(); paneliKapat(); ciz(); havaAl(); }
  else if (b.dataset.bulunan) yerEkle(araSonuclari[+b.dataset.bulunan]);
  else if (b.dataset.sil) {
    const i = +b.dataset.sil; S.yerler.splice(i, 1);
    if (typeof S.yer === 'number' && S.yer >= i) S.yer = Math.max(0, S.yer - 1);
    kaydet(); yerListe(); ciz(); havaAl();
  }
});
$('gpsBtn').addEventListener('click', gpsAl);

/* =========================================================
   PANELLER
   ========================================================= */
let acikPanel = null;
function paneliAc(id) { acikPanel = $(id); acikPanel.classList.add('ac'); }
function paneliKapat() { if (acikPanel) acikPanel.classList.remove('ac'); acikPanel = null; }
document.querySelectorAll('.panel').forEach(p => p.addEventListener('click', e => {
  if (e.target === p || e.target.closest('[data-kapat]')) paneliKapat();
}));
addEventListener('keydown', e => { if (e.key === 'Escape') paneliKapat(); });
$('yerBtn').addEventListener('click', () => { yerListe(); $('gpsDurum').textContent = ''; $('araSonuc').innerHTML = ''; paneliAc('yerPanel'); });

/* --- güneş pusulası --- */
let baslik = null, pusulaIzin = false, cizBekliyor = false;
function pusulaCiz() {
  cizBekliyor = false;
  if (!son || acikPanel !== $('pusulaPanel')) return;
  const { g, E, yer } = son;
  const dogAz = E.dogus ? gunes(E.dogus, yer.lat, yer.lng).az : null, batAz = E.batis ? gunes(E.batis, yer.lat, yer.lng).az : null;
  const don = baslik == null ? 0 : -baslik, C = 150, r = 118;
  const nokta = (az, rr) => [C + rr * Math.sin(az * R), C - rr * Math.cos(az * R)];
  const isaret = (az, renk, yazi) => { if (az == null) return ''; const [x, y] = nokta(az, r), [tx, ty] = nokta(az, r - 26); return `<circle cx="${x}" cy="${y}" r="9" fill="${renk}"/><text x="${tx}" y="${ty + 4}" fill="${renk}" font-size="12" font-weight="700" text-anchor="middle" transform="rotate(${-don} ${tx} ${ty})">${yazi}</text>`; };
  const ticks = Array.from({ length: 36 }, (_, i) => { const a = i * 10, [x1, y1] = nokta(a, 140), [x2, y2] = nokta(a, i % 9 ? 134 : 126); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${i % 9 ? '#3a3f46' : '#8a8f96'}" stroke-width="2"/>`; }).join('');
  const harf = YON_KISA.filter((_, i) => i % 2 === 0).map((h, i) => { const [x, y] = nokta(i * 90, 112); return `<text x="${x}" y="${y + 6}" fill="${i ? '#8a8f96' : '#ff6b6b'}" font-size="17" font-weight="800" text-anchor="middle" transform="rotate(${-don} ${x} ${y})">${h}</text>`; }).join('');
  const [sx, sy] = nokta(g.az, 92);
  $('pusula').innerHTML = `<g transform="rotate(${don} ${C} ${C})">
      <circle cx="${C}" cy="${C}" r="140" fill="#14171b"/>${ticks}${harf}
      ${isaret(dogAz, '#ffd166', 'doğuş')}${isaret(batAz, '#ff8f6b', 'batış')}
      ${g.alt > -6 ? `<line x1="${C}" y1="${C}" x2="${sx}" y2="${sy}" stroke="#ffc46b" stroke-width="6" stroke-linecap="round"/><circle cx="${sx}" cy="${sy}" r="13" fill="#ffc46b"/>` : ''}
    </g>
    <path d="M${C} 4 l-9 14 h18z" fill="#fff"/><circle cx="${C}" cy="${C}" r="6" fill="#fff"/>`;
  $('pusulaNot').innerHTML = `Güneş <b>${Math.round(g.az)}°</b> (${yon(g.az)}) · ${g.alt > 0 ? Math.round(g.alt) + '° yukarıda' : 'ufkun altında'}<br>`
    + `Doğuş <b>${hm(E.dogus)}</b> ${dogAz != null ? Math.round(dogAz) + '°' : ''} · Batış <b>${hm(E.batis)}</b> ${batAz != null ? Math.round(batAz) + '°' : ''}`;
}
function yonAl(e) {
  let h = e.webkitCompassHeading;
  if (h == null && e.absolute && e.alpha != null) h = 360 - e.alpha;
  if (h == null) return;
  baslik = (h + (screen.orientation?.angle || 0)) % 360;
  if (!cizBekliyor) { cizBekliyor = true; requestAnimationFrame(pusulaCiz); }
}
$('pusulaAc').addEventListener('click', async () => {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      if (await DeviceOrientationEvent.requestPermission() !== 'granted') throw new Error('izin');
    }
    if (!pusulaIzin) { addEventListener('deviceorientationabsolute', yonAl); addEventListener('deviceorientation', yonAl); pusulaIzin = true; }
    $('pusulaAc').hidden = true;
    $('pusulaDurum').textContent = 'Telefonu yere paralel tut. Üstteki beyaz üçgen telefonun baktığı yön.';
    setTimeout(() => { if (baslik == null) $('pusulaDurum').textContent = 'Bu cihaz pusula bilgisi vermiyor. Kuzey yukarıda sabit gösteriliyor.'; }, 2500);
  } catch (err) { $('pusulaDurum').textContent = 'Pusula izni verilmedi. Kuzey yukarıda sabit gösteriliyor.'; }
});
$('pusulaBtn').addEventListener('click', () => { paneliAc('pusulaPanel'); pusulaCiz(); });

/* --- çekim planlayıcı: 7 gün --- */
function planCiz() {
  const yer = aktifYer(), bugun = parca(new Date());
  $('planYer').innerHTML = `<b>${esc(yer.ad)}</b> · saatler yerel saatle` + (HAVA && HAVA.key === havaKey(yer) ? ` · tahmin ${sure(Date.now() - HAVA.t)} önce alındı` : ' · hava tahmini yok');
  const gunAd = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  let html = '';
  for (let k = 0; k < 7; k++) {
    const ogle = yerelden(bugun.y, bugun.m, bugun.g + k, 12, 0), p = parca(ogle), E = gunEgrisi(ogle, yer);
    const gAd = k === 0 ? 'Bugün' : k === 1 ? 'Yarın' : gunAd[new Date(Date.UTC(p.y, p.m, p.g)).getUTCDay()];
    const kutu = (ad, bas, ref) => {
      if (!bas) return `<button disabled>${ad}<br>–</button>`;
      const w = havaAn(ref || bas);
      const hv = w ? `bulut %${Math.round(w.bulut)}${w.hamle >= 38 ? ' · rüzgâr!' : ''}${yagisli(w) ? ' · yağış' : ''}` : '';
      return `<button data-plan="${tarihYaz(p)}|${hm(bas)}">${ad} <b>${hm(bas)}</b><br>${hv}</button>`;
    };
    html += `<div class="gun"><b>${gAd} · ${p.g}.${iki(p.m + 1)}</b><div class="iki">${kutu('Sabah', E.sabahAltinBas, E.dogus)}${kutu('Akşam', E.aksamAltinBas, E.batis)}</div></div>`;
  }
  $('planListe').innerHTML = html;
}
$('planListe').addEventListener('click', e => {
  const b = e.target.closest('[data-plan]'); if (!b) return;
  const [t, s] = b.dataset.plan.split('|');
  S.tarih = t; S.saat = s; S.isik = null; kaydet(); paneliKapat(); ciz(); scrollTo({ top: 0, behavior: 'smooth' });
});
$('planBtn').addEventListener('click', () => { planCiz(); paneliAc('planPanel'); havaAl(); });

/* =========================================================
   SEÇİMLER, ZAMAN, PAYLAŞ
   ========================================================= */
document.querySelector('main').addEventListener('click', e => {
  const b = e.target.closest('[data-k]'); if (!b) return;
  S[b.dataset.k] = b.dataset.v;
  kaydet(); ciz();
});
$('simdiBtn').addEventListener('click', () => { S.tarih = null; S.saat = null; S.isik = null; kaydet(); ciz(); });
$('tarihIn').addEventListener('change', e => { S.tarih = e.target.value || null; S.isik = null; kaydet(); ciz(); });
$('saatIn').addEventListener('change', e => { S.saat = e.target.value || null; S.isik = null; kaydet(); ciz(); });
$('paylasBtn').addEventListener('click', async () => {
  const url = location.href.split('#')[0];
  try { if (navigator.share) { await navigator.share({ title: 'Çekim asistanı', text: 'Konuma ve saate göre drone, kamera ve iPhone ayarları', url }); return; } } catch (err) { if (err.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(url); $('paylasNot').textContent = 'Link kopyalandı.'; }
  catch (err) { $('paylasNot').textContent = url; }
});

/* açılış */
ciz();
if (S.yer === 'gps') gpsAl();
havaAl();
setInterval(() => { if (!S.tarih && !S.saat) ciz(); }, 60000);
addEventListener('online', () => havaAl(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden) { ciz(); havaAl(); } });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
