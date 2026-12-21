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
  { id: 'portre', ad: 'Portre', tanim: 'tek kişi, arka plandan ayır', f: 1.8, mode: 'AF-C', alan: 'Wide', h: ['sabit', 'yuru', 'kos'], d: 'sabit', not: '<b>Baş-omuz f/2.8</b> · bel üstü f/1.8 · tam boy f/1.2, gölgede' },
  { id: 'sokak', ad: 'Sokak · gezi', tanim: 'insan ve ortam birlikte, hızlı an', f: 5.6, mode: 'AF-C', alan: 'Wide', h: ['sabit', 'yuru', 'kos', 'hizli', 'cok'], d: 'yuru', not: 'Derin sahne <b>f/8</b>' },
  { id: 'manzara', ad: 'Manzara · mimari', tanim: 'önden arkaya her şey net', f: 8, mode: 'AF-S', alan: 'Spot: M', ek: 'Kadrajdan geçen insan ya da araç varsa <b>Sokak</b>\'a geç', not: 'Netlemeyi <b>~10 m</b>\'ye koy · ön plan varsa <b>f/11</b>' },
  { id: 'detay', ad: 'Detay · ürün', tanim: 'yakın plan, küçük konu', f: 4, mode: 'AF-S', alan: 'Spot: S', ek: 'Rüzgârda sallanan çiçek, yaprak varsa en az <b>1/500</b>', not: 'En yakın <b>40 cm</b> · net alan ~1.5 cm, gerekirse <b>f/5.6+</b>' }
];
/* foto hareketi → en düşük enstantane (Min. SS); Manzara ve Detay'da satır yok */
const FOTO_HAREKET = [
  { id: 'sabit', ad: 'Sabit', ss: 125 }, { id: 'yuru', ad: 'Yürüyen', ss: 250 }, { id: 'kos', ad: 'Koşan', ss: 500 },
  { id: 'hizli', ad: 'Hızlı', ss: 1000 }, { id: 'cok', ad: 'Çok hızlı', ss: 2000 }
];
const fotoHareket = k => k.h ? (k.h.includes(S.hareket) ? S.hareket : k.d) : 'sabit';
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
  foto: ['Mod <b>A</b> · sen f seçersin', '<b>ISO AUTO</b> · Max 6400 · Min. SS <b>1/125</b> · hareket varsa karttaki değere çek', 'File Format: <b>RAW & JPEG</b> · Lossless Comp', 'White Balance: <b>Auto</b>', 'Face/Eye Prior. in AF: <b>On</b> · Human', 'SteadyShot: <b>On</b> · tripodda Off', 'Release w/o Card: <b>Disable</b>'],
  video: ['Mod <b>M</b> · ISO AUTO · tekerlekte MR1/2/3', 'Picture Profile: <b>PP11 S-Cinetone</b>', 'White Balance: <b>Kelvin</b> elle', '<b>AF-C</b> · Face/Eye Prior. in AF: On', 'Record: 25p 140M · 50p 200M <b>4:2:2 10bit</b> · HD 100p 4:2:0', 'Pozlama telafisi <b>0</b>']
};

/* --- DJI drone (ucus_karti 01, 02, 03, 05) --- */
const D_ISIK = [
  { id: 'gunes', ad: 'Güneşli', wb: '5500K', iso: '100' },
  { id: 'bulut', ad: 'Bulutlu', wb: '6000–6500K', iso: '100', nd: [2, 3] },
  { id: 'altin', ad: 'Altın saat', wb: '5000–6000K', iso: '100', nd: [2, 3] },
  { id: 'mavi', ad: 'Mavi saat', wb: '5500K', iso: '≤ 800', nd: null }
];
const D_PROFIL = [
  { id: 'dcine', ad: 'D-Cinelike 10-bit', kisa: 'D-Cinelike', tanim: 'renk verilecek çekimler', kural: 'Kırpmadan <b>parlak</b> pozla' },
  { id: 'normal', ad: 'Normal 8-bit', kisa: 'Normal', tanim: 'hazır görüntü · LUT: C_Canli_Dogal', kural: 'Şüphedeysen <b>bir kademe koyu</b>' }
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
const VARSAYILAN = { cihaz: null, mod: 'foto', konuF: 'portre', hareket: 'sabit', konuV: 'ortam', mr: 'MR1', profil: 'dcine', dhiz: 'n', iKonu: 'portre', iApp: 'kamera', iHiz: 'n', bmHiz: 'n', isik: null, yer: 'gps', gps: null, yerler: YERLER0, tarih: null, saat: null };
let S = { ...VARSAYILAN };
try { Object.assign(S, JSON.parse(localStorage.getItem('cekim:durum') || '{}')); } catch (e) {}
const kaydet = () => { try { localStorage.setItem('cekim:durum', JSON.stringify(S)); } catch (e) {} };
const aktifYer = () => (S.yer === 'gps' && S.gps) ? S.gps : (S.yerler[S.yer] || S.yerler[0] || YERLER0[0]);

/* seçilen saat geçmişte kaldıysa (dünden kalan gibi) şimdiye dön: açılışta ve uzun aradan sonra dönünce */
function eskiPlaniSil() {
  if ((S.tarih || S.saat) && zaman() < Date.now() - 30 * 6e4) { S.tarih = null; S.saat = null; S.isik = null; kaydet(); return true; }
  return false;
}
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
  if (!zorla && HAVA && HAVA.key === key && HAVA.h.temperature_2m && Date.now() - HAVA.t < 30 * 6e4) return;
  if (havaYukleniyor) return;
  havaYukleniyor = true;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${y.lat}&longitude=${y.lng}&hourly=cloud_cover,temperature_2m,relative_humidity_2m,dew_point_2m,wind_speed_10m,wind_gusts_10m,weather_code,precipitation_probability&wind_speed_unit=kmh&timezone=auto&forecast_days=16`;
    const j = await (await fetch(u)).json();
    if (!j.hourly) throw new Error('hava yok');
    HAVA = { key, t: Date.now(), off: j.utc_offset_seconds * 1000, h: j.hourly };
    try { localStorage.setItem('cekim:hava', JSON.stringify(HAVA)); } catch (e) {}
    if (!y.tz && j.timezone) { y.tz = j.timezone; kaydet(); }
  } catch (e) {}
  havaYukleniyor = false;
  ciz();
  if (!$('s-plan').hidden) planCiz();
}
function havaAn(t) {
  if (!HAVA || HAVA.key !== havaKey(aktifYer())) return null;
  const H = HAVA.h, ilk = Date.parse(H.time[0] + ':00Z') - HAVA.off;
  const i = Math.round((t - ilk) / 36e5);
  if (i < 0 || i >= H.time.length) return null;
  return { sic: H.temperature_2m?.[i], nem: H.relative_humidity_2m?.[i], ciy: H.dew_point_2m?.[i], bulut: H.cloud_cover[i], ruzgar: H.wind_speed_10m[i], hamle: H.wind_gusts_10m[i], kod: H.weather_code[i], yagis: H.precipitation_probability?.[i] };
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
    ? `<span>${IK.bulut}<b>${esc(havaAd(w.kod))}</b> %${Math.round(w.bulut)}</span>`
      + (w.sic != null ? `<span>${IK.sic}<b>${Math.round(w.sic)}°C</b></span>` : '')
      + `<span class="${w.hamle >= 38 ? 'k' : w.hamle >= 28 ? 'u' : ''}">${IK.ruzgar}Rüzgâr <b>${Math.round(w.ruzgar)} km/sa</b> · en sert esinti ${Math.round(w.hamle)}</span>`
      + (w.nem != null ? `<span>${IK.nem}<b>%${Math.round(w.nem)}</b></span>` : '')
      + (Date.now() - HAVA.t > 3 * 36e5 ? `<span class="eski">hava ${sure(Date.now() - HAVA.t).replace(/ \d+ dk$/, '')} önce${navigator.onLine ? '' : ' · internet yok'}</span>` : '')
    : `<span>${navigator.onLine ? 'hava yükleniyor…' : 'hava: internet yok'}</span>`;
  const hf = F.ad === 'Gece' ? 'gece' : F.ad === 'Mavi saat' ? 'mavi' : F.ad === 'Altın saat' ? 'altin' : 'gunduz';
  $('hero').dataset.f = hf;
  $('fazIk').innerHTML = FAZ_IK[hf];
  $('hero').style.setProperty('--himg', GORSEL.has('faz-' + hf) ? `url(faz-${hf}.jpg)` : 'none');

  /* faz */
  $('faz').style.setProperty('--fz', F.renk);
  $('fazAd').textContent = F.ad;
  const olaylar = [
    [E.sabahMavi, 'Mavi saat başlıyor'], [E.sabahAltinBas, 'Altın saat başlıyor'], [E.dogus, 'Gün doğuyor'],
    [E.sabahAltinBit, 'Altın saat bitiyor'], [E.aksamAltinBas, 'Altın saat başlıyor'], [E.batis, 'Gün batıyor'],
    [E.aksamAltinBit, 'Mavi saat başlıyor'], [E.aksamMaviBit, 'Hava kararıyor']
  ].filter(x => x[0] && x[0] - t > 6e4).sort((a, b) => a[0] - b[0]);
  const KISA = { 'Mavi saat başlıyor': 'Mavi saate', 'Altın saat başlıyor': 'Altın saate', 'Gün doğuyor': 'Doğuşa', 'Altın saat bitiyor': 'Altın saatin bitmesine', 'Gün batıyor': 'Batışa', 'Hava kararıyor': 'Karanlığa' };
  /* kısa: sıradaki an + (gündüzse) güneşin yönü; tarih/saat zaten altta yazıyor */
  const siradaki = olaylar[0] ? `${KISA[olaylar[0][1]] || olaylar[0][1]} <b>${sure(olaylar[0][0] - t)}</b>` : E.dogus ? `Yarın doğuş <b>${hm(E.dogus)}</b> civarı` : '';
  const planEt = planli ? `<span class="planEt">Planlı · ${p.g}.${iki(p.m + 1)} ${hm(t)}</span>` : '';
  $('fazAlt').innerHTML = planEt + [siradaki, g.alt > 0 ? `güneş ${yon(g.az)}, ${Math.round(g.alt)}° yukarıda` : ''].filter(Boolean).join(' · ');
  const o = (cls, ad, a) => `<div class="${cls}"><small>${ad}</small><b>${hm(a)}</b></div>`;
  $('olay').innerHTML = o('', 'Doğuş', E.dogus) + o('g', 'Altın', E.aksamAltinBas) + o('', 'Batış', E.batis) + o('m', 'Mavi', E.aksamAltinBit);
  egriCiz();

  /* cihaz ve akış */
  const c = S.cihaz;
  document.documentElement.dataset.cihaz = c || '';
  document.documentElement.dataset.mod = c === 'drone' ? 'drone' : c === 'iphone' ? 'iphone' : c === 'kamera' ? S.mod : '';
  document.querySelectorAll('#cihazlar button').forEach(b => b.classList.toggle('on', b.dataset.v === c));
  $('bos').hidden = !!c;
  $('sonuc').hidden = !c;
  ucusCiz(w, F, t);
  if (!c) { $('akis').innerHTML = ''; $('ekler').innerHTML = ''; return; }

  const oto = otoIsik(F, w, c);
  const isikler = c === 'drone' ? D_ISIK : ISIK;
  const isik = isikler.some(i => i.id === S.isik) ? S.isik : oto;
  const G = [];
  if (c === 'drone') G.push(['PROFİL', 'profil', D_PROFIL], ['HIZ', 'dhiz', D_HIZ]);
  if (c === 'kamera') {
    G.push(['', 'mod', MODLAR]);
    if (S.mod === 'foto') {
      const kF = FOTO.find(x => x.id === S.konuF) || FOTO[0];
      G.push(['NE ÇEKİYORSUN', 'konuF', FOTO]);
      if (kF.h) { S.hareket = fotoHareket(kF); G.push(['HAREKET', 'hareket', FOTO_HAREKET.filter(x => kF.h.includes(x.id))]); }
    }
    else G.push(['NE ÇEKİYORSUN', 'konuV', VIDEO], ['HIZ', 'mr', MR]);
  }
  if (c === 'iphone') {
    G.push(['', 'mod', MODLAR]);
    if (S.mod === 'foto') G.push(['NE ÇEKİYORSUN', 'iKonu', I_FOTO]);
    else G.push(['UYGULAMA', 'iApp', I_APP], ['HIZ', S.iApp === 'bm' ? 'bmHiz' : 'iHiz', S.iApp === 'bm' ? BM_HIZ : I_HIZ]);
  }
  $('akis').innerHTML = G.map(([et, k, l]) => KONU_KEY.includes(k)
    ? `<div class="etiket">${et}</div><div class="kartlar" style="--n:${l.length}">${l.map(x => konuKart(k, x)).join('')}</div>`
    : et
    ? `<div class="etiket">${et}</div><div class="chips">${l.map(x => `<button data-k="${k}" data-v="${x.id}" class="${x.id === S[k] ? 'on' : ''}">${x.ad}</button>`).join('')}</div>`
    : `<div class="seg">${l.map(x => `<button data-k="${k}" data-v="${x.id}" class="${x.id === S[k] ? 'on' : ''}">${x.ad}</button>`).join('')}</div>`).join('')
    + `<div class="etiket">IŞIK</div><div class="chips">${isikler.map(i => `<button data-k="isik" data-v="${i.id}" class="${i.id === isik ? 'on' : ''}">${i.ad}${i.id === oto ? `<span class="oneri">${planli ? 'o saatte' : 'şimdi'}</span>` : ''}</button>`).join('')}</div>`;

  const r = c === 'drone' ? droneSonuc(isik) : c === 'kamera' ? (S.mod === 'foto' ? fotoSonuc(isik) : videoSonuc(isik)) : (S.mod === 'foto' ? iFotoSonuc(isik) : S.iApp === 'bm' ? bmSonuc(isik) : iVideoSonuc(isik));
  r.notlar.unshift(...havaNotlari(w, c, isik));
  SONUC = r;
  $('sonuc').innerHTML = `<div class="shead"><div><h2>${r.baslik}</h2><div class="tanim">${r.tanim}</div></div><button class="kaydetBtn" id="kaydetBtn" aria-label="Ayarı kaydet" title="Kaydet">${IK.yer}</button></div>
    <div class="kutular">${r.kutular.map(([a, d]) => `<div class="kutu"><small>${a}</small>${d === 'yok' ? `<span class="yok"><i></i><em>${a === 'ND' ? 'takma' : 'gerek yok'}</em></span>` : `<span class="${String(d).length > 6 ? 'uzun' : ''}">${d}</span>`}</div>`).join('')}</div>
    <div class="sabit">${r.sabit.map(s => `<span>${s}</span>`).join('')}</div>
    <ul class="notlar">${r.notlar.map(n => typeof n === 'string' ? `<li>${n}</li>` : `<li class="${n[0]}">${n[1]}</li>`).join('')}</ul>
    <div class="arac-link">${aracListesi(c).map(k => `<button data-arac="${k}">${ARAC_AD[k]}</button>`).join('')}</div>`;

  const ek = [];
  if (c === 'drone') ek.push(['Kalkış öncesi', KALKIS]);
  if (c === 'kamera') ek.push(['Kurulum · bir kez kontrol et', KURULUM_KAMERA[S.mod]]);
  if (c === 'iphone') ek.push(['Kurulum · bir kez kontrol et', S.mod === 'foto' ? KURULUM_IPHONE.foto : KURULUM_IPHONE[S.iApp]]);
  const acik = [...document.querySelectorAll('#ekler details')].map(d => d.open);
  $('ekler').innerHTML = ek.map(([b, l], i) => `<details${acik[i] ? ' open' : ''}><summary>${b}</summary><ul>${l.map(x => `<li>${x}</li>`).join('')}</ul></details>`).join('');
}

const KUTU_AD = { ND: 'ND filtre', WB: 'Beyaz dengesi', ENSTANTANE: 'Enstantane', 'DİYAFRAM': 'Diyafram', 'MIN. SS': 'En yavaş enstantane', 'FOCUS MODE': 'Odak modu', FORMAT: 'Format', POZLAMA: 'Pozlama', 'KİLİT': 'Kilit', MOD: 'Mod', LENS: 'Lens', MESAFE: 'Mesafe', IZGARA: 'Izgara' };
const ARAC_AD = { enst: 'Neden ND?', diyafram: 'Diyafram farkı', nerede: 'Ayar nerede?', isik: 'Işık yönü' };
function aracListesi(c) {
  const video = S.mod === 'video';
  if (c === 'drone') return ['enst', 'isik'];
  if (c === 'kamera') return video ? ['enst', 'diyafram', 'nerede', 'isik'] : ['diyafram', 'nerede', 'isik'];
  if (!video) return ['isik'];
  return S.iApp === 'bm' ? ['enst', 'nerede', 'isik'] : ['enst', 'isik'];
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
    if (w.hamle >= 38) n.push(['k', `Ani esintiler <b>${Math.round(w.hamle)} km/sa</b> olabilir: uçma ya da alçakta ve yakında kal`]);
    else if (w.hamle >= 28) n.push(['u', `Ani esintiler <b>${Math.round(w.hamle)} km/sa</b> olabilir: yüksekte rüzgâr daha sert, dönüş bataryasını ayır`]);
  }
  if (yagisli(w)) n.push(['u', `Hava <b>${havaAd(w.kod)}</b>${w.yagis != null ? ` · yağış ihtimali %${w.yagis}` : ''}${c === 'drone' ? ' · drone ıslanmasın' : ''}`]);
  if (isik === 'altin' && w.bulut >= 85) n.push(['u', 'Gök kapalı: altın ışık zayıf olabilir, ekrana bak']);
  if (w.sic != null && w.ciy != null && w.sic - w.ciy <= 2.5) n.push(['u', `Nem yüksek (%${Math.round(w.nem)}): <b>lens buğulanabilir</b> · sıcak arabadan çıkınca 10–15 dk bekle, bez yanında olsun`]);
  if (c === 'drone' && w.sic != null && w.sic <= 5) n.push(['u', `Hava <b>${Math.round(w.sic)}°C</b>: batarya hızlı düşer · cepte sıcak tut, kalkışta 1 dk alçakta beklet`]);
  return n;
}

/* --- uçuş durumu (Mini 3 Pro): en kötü kontrol kazanır --- */
const UCUS = [{ ad: 'Uygun', renk: '#4ade80', ik: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' }, { ad: 'Dikkat', renk: '#ff9a3c', ik: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/>' }, { ad: 'Uçma', renk: '#ff5a4f', ik: '<path d="M6 6l12 12M18 6L6 18"/>' }];
function ucusDurumu(w, F) {
  const k = []; // [seviye, kısa, açıklama]
  if (w) {
    const e = Math.round(w.hamle), r = Math.round(w.ruzgar);
    k.push(w.hamle >= 38 ? [2, `Esinti ${e} km/sa`, `Ani esinti <b>${e} km/sa</b>: Mini 3 Pro sınırında (~38)`] : w.hamle >= 28 ? [1, `Esinti ${e} km/sa`, `Ani esinti <b>${e} km/sa</b>: yüksekte daha sert, dönüş bataryasını ayır`] : [0, `Esinti ${e}`, `Ani esinti <b>${e} km/sa</b>`]);
    k.push(w.ruzgar >= 30 ? [2, `Rüzgâr ${r} km/sa`, `Ortalama rüzgâr <b>${r} km/sa</b>: drone rüzgâra karşı zor döner`] : w.ruzgar >= 20 ? [1, `Rüzgâr ${r} km/sa`, `Ortalama rüzgâr <b>${r} km/sa</b>: rüzgâra karşı dönüş uzun sürer`] : [0, `Rüzgâr ${r} km/sa`, `Ortalama rüzgâr <b>${r} km/sa</b>`]);
    const y = w.yagis ?? 0, yag = w.kod >= 51 && w.kod !== 45 && w.kod !== 48;
    k.push(yag || y >= 70 ? [2, yag ? havaAd(w.kod) : `Yağış %${y}`, `Hava <b>${havaAd(w.kod)}</b>, yağış ihtimali %${y}: drone suya dayanıksız`] : y >= 40 ? [1, `Yağış %${y}`, `Yağış ihtimali <b>%${y}</b>: hava değişebilir`] : [0, 'yağış yok', `Yağış ihtimali %${y}`]);
    if (w.kod === 45 || w.kod === 48) k.push([1, 'sis', '<b>Sis</b>: görüş zayıf, drone\'u gözünle takip edemeyebilirsin']);
    if (w.sic != null) { const s = Math.round(w.sic); k.push(w.sic < 0 || w.sic > 40 ? [2, `${s}°C`, `<b>${s}°C</b>: çalışma aralığı dışında (0–40°C)`] : w.sic <= 5 ? [1, `${s}°C`, `<b>${s}°C</b>: batarya hızlı düşer`] : [0, `${s}°C`, `Sıcaklık <b>${s}°C</b>`]); }
  }
  if (F.isik === 'gece') k.push([1, F.ad === 'Mavi saat' ? 'mavi saat' : 'gece', `<b>${F.ad}</b>: görüş ve engel algılama zayıf, alçak ve yakın uç`]);
  const sev = k.length ? Math.max(...k.map(x => x[0])) : -1;
  const kisa = sev > 0 ? k.filter(x => x[0] === sev).concat(k.filter(x => x[0] > 0 && x[0] < sev)).map(x => x[1]) : k.filter(x => !/^\d/.test(x[1])).map(x => x[1]);
  return { sev, kisa: (w ? kisa : ['hava verisi yok']).slice(0, 3), kontrol: k };
}
function ucusCiz(w, F, t) {
  const el = $('ucus');
  el.hidden = S.cihaz !== 'drone';
  if (el.hidden) return;
  const d = ucusDurumu(w, F), yer = aktifYer();
  /* önümüzdeki saatler: çubuk boyu en sert esinti, rengi o saatin durumu */
  const saat0 = Math.floor(t.getTime() / 36e5) * 36e5, cub = [];
  let degisim = null;
  for (let k = 0; k < 6; k++) {
    const z = new Date(saat0 + k * 36e5), wz = havaAn(z);
    if (!wz) break;
    const dz = ucusDurumu(wz, faz(gunes(z, yer.lat, yer.lng).alt));
    if (k && dz.sev > d.sev && !degisim) degisim = [z, dz.sev];
    cub.push(`<div style="--c:${UCUS[Math.max(0, dz.sev)].renk}"><i style="height:${Math.round(Math.min(30, 6 + wz.hamle * .55))}px"></i><span>${iki(parca(z).h)}</span></div>`);
  }
  const not = degisim ? `<span class="deg"><b>${hm(degisim[0])}</b> sonrası ${degisim[1] === 2 ? 'uçma' : 'dikkat'}</span>` : '';
  el.style.setProperty('--u', d.sev >= 0 ? UCUS[d.sev].renk : 'transparent');
  el.setAttribute('aria-label', `Uçuş durumu: ${d.sev >= 0 ? UCUS[d.sev].ad : 'bilinmiyor'}. Ayrıntı için dokun`);
  el.innerHTML = `<div class="bas"><span>Uçuş durumu · ${hm(t)}</span><span>Mini 3 Pro · ayrıntı ›</span></div>
    <div class="ls">${UCUS.map((u, i) => `<span class="${i === d.sev ? 'on' : ''}"><svg viewBox="0 0 24 24">${u.ik}</svg>${u.ad}</span>`).join('')}</div>
    ${cub.length > 1 ? `<div class="saatler" aria-hidden="true">${cub.join('')}</div>` : ''}
    <div class="nd">${d.kisa.map(x => `<span>${esc(x)}</span>`).join('')}${not}</div>
    <ul class="kl">${d.kontrol.map(([s, , a]) => `<li class="s${s}"><i>${['✓', '!', '✕'][s]}</i><span>${a}</span></li>`).join('')}<li class="dip">Çubuklar: önümüzdeki saatlerin en sert esintisi · sadece hava ve ışık · uçuş yasağı bölgeleri ve izinler için DJI Fly'a bak · sahada kumandanın rüzgâr uyarısı önce gelir</li></ul>`;
}

/* --- sonuç üreticileri --- */
function fotoSonuc(isik) {
  const k = FOTO.find(x => x.id === S.konuF) || FOTO[0];
  const hId = fotoHareket(k), hr = FOTO_HAREKET.find(x => x.id === hId);
  const odak = hId === 'sabit' ? k.mode : 'AF-C';
  let f = k.f; const n = [k.not];
  if (isik === 'gunes' && f < 2) { f = 2; n.unshift('<b>Tam güneşte f/2\'den açma:</b> 1/8000 yetmez, foto patlar'); }
  if (isik === 'gece' && k.id === 'sokak') { f = 2; n.unshift('Gece sokakta <b>f/2</b>'); }
  if (isik === 'gece' && hr.ss >= 500) n.unshift(`<b>1/${hr.ss}</b> gece ISO 6400'ü aşar, kamera enstantaneyi kendisi düşürür · diyaframı aç ya da bir kademe yavaş seç`);
  if (k.h && hId !== 'sabit') n.push('Yandan geçiyorsa <b>bir kademe hızlı</b> · sana geliyorsa bir kademe yavaş');
  if (k.ek) n.push(k.ek);
  if (isik === 'gece') n.push('ISO 6400\'e dayanınca diyaframı aç', 'Karanlıkta parlak konu: telafi <b>−0.7</b>');
  if (isik === 'altin' || isik === 'gunes') n.push('Güneş konunun arkasındaysa telafi <b>+0.7</b>, sonra 0\'a al');
  if (isik === 'golge' || isik === 'bulut') n.push('Beyaz duvar, kum, kar varsa telafi <b>+0.7</b>');
  return { baslik: k.ad, tanim: k.tanim, kutular: [['DİYAFRAM', 'f/' + f], ['MIN. SS', '1/' + hr.ss], ['FOCUS MODE', odak]], sabit: ['Mod A', 'ISO AUTO ≤ 6400', 'Focus area: ' + k.alan, 'WB Auto · RAW'], notlar: n };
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
  if (I.id === 'mavi') n.push('ISO <b>800 temiz</b> · 1600 idare eder · 3200+ yok', 'WB <b>5500K</b>\'da bırak = gök mavi kalır · ışıklara eşitlersen mavi kaybolur');
  if (Hz.eksi && nd) n.push('Slow: ND <b>bir kademe az</b> · Premiere %50');
  if (P.id === 'normal') n.push(D_NORMAL_NOT[I.id]);
  n.push(P.kural + ' · histogram ve zebraya bak');
  return { baslik: `${P.kisa} · ${I.ad}`, tanim: P.ad.split(' ').pop() + ' · ' + P.tanim, kutular: [['ND', nd ? `ND${2 ** (nd[0] - Hz.eksi)}–${2 ** (nd[1] - Hz.eksi)}` : 'yok'], ['WB', I.wb], ['ISO', I.iso]], sabit: [`4K · ${Hz.fps}`, Hz.ss, 'H.265', 'Manuel WB', 'Keskinlik −2', 'Premiere ' + Hz.pr], notlar: n };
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

/* --- güneş yolu: topu kaydır, saat değişsin --- */
const FAZ_IK = {
  gunduz: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>',
  altin: '<svg viewBox="0 0 24 24"><path d="M7 16a5 5 0 0 1 10 0M2 16h20M5 20h14M12 4v3M4.9 8.9l1.6 1.6M19.1 8.9l-1.6 1.6"/></svg>',
  mavi: '<svg viewBox="0 0 24 24"><path d="M2 16h20M5 20h14M8 16a4 4 0 0 1 8 0"/><path d="M18 4.5a3 3 0 1 0 2.5 4.6A3.6 3.6 0 0 1 18 4.5z"/></svg>',
  gece: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>'
};
const svg = $('yay');
let yolAralik = null, surukle = false;
function egriCiz() {
  if (!son) return;
  const W = svg.clientWidth || 340, H = 120, ust = 22, alt = 16;
  const { pts, E } = { pts: son.E.pts, E: son.E };
  /* aralık: doğuştan 90 dk önce → batıştan 90 dk sonra (kutup günlerinde tüm gün) */
  let t0 = E.dogus ? E.dogus.getTime() - 90 * 6e4 : son.E.bas, t1 = E.batis ? E.batis.getTime() + 90 * 6e4 : son.E.bas + GUN;
  t0 = Math.max(t0, son.E.bas); t1 = Math.min(t1, son.E.bas + GUN);
  yolAralik = { t0, t1, W };
  const sec = pts.filter(p => p.t >= t0 && p.t <= t1);
  const max = Math.max(8, ...sec.map(p => p.alt)), min = Math.min(-10, ...sec.map(p => p.alt));
  const ufuk = H - alt - 26;
  const y = a => a >= 0 ? ufuk - a / max * (ufuk - ust) : ufuk + (a / min) * 22;
  const pd = 14, x = t => pd + (t - t0) / (t1 - t0) * (W - 2 * pd);
  const yol = f => { let d = '', ac = false; sec.forEach(p => { if (f(p.alt)) { d += `${ac ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.alt).toFixed(1)}`; ac = true; } else ac = false; }); return d; };
  const disari = !surukle && (son.t.getTime() < t0 || son.t.getTime() > t1);
  const nt = Math.min(t1, Math.max(t0, son.t.getTime())), na = gunes(new Date(nt), son.yer.lat, son.yer.lng).alt;
  const nx = x(nt), ny = y(na), renk = na > 6 ? '#ffd28a' : na > -4 ? '#ff9a3c' : na > -6 ? '#7d95ff' : '#9aa6ff';
  const isaret = (t, ad) => t && t >= t0 && t <= t1 ? `<circle cx="${x(t)}" cy="${y(gunes(t, son.yer.lat, son.yer.lng).alt)}" r="3.5" fill="#fff" opacity=".8"/>` : '';
  const etiket = surukle ? `<g transform="translate(${Math.min(W - 26, Math.max(26, nx))} ${Math.max(12, ny - 22)})"><rect x="-25" y="-12" width="50" height="22" rx="11" fill="#f4f4f4"/><text y="4" text-anchor="middle" font-size="12.5" font-weight="600" fill="#0b0b0c">${hm(new Date(nt))}</text></g>` : '';
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('aria-valuetext', hm(new Date(nt)));
  svg.innerHTML = `<defs><linearGradient id="yolG" x1="0" x2="1"><stop offset="0" stop-color="#ff9a3c"/><stop offset=".5" stop-color="#ffd28a"/><stop offset="1" stop-color="#ff7a2a"/></linearGradient></defs>
    <line x1="0" x2="${W}" y1="${ufuk}" y2="${ufuk}" stroke="rgba(255,255,255,.35)" stroke-width="1.2" stroke-dasharray="4 5"/>
    <path d="${yol(a => a <= 0.2)}" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1.6" stroke-dasharray="3 5"/>
    <path d="${yol(a => a >= -0.2)}" fill="none" stroke="url(#yolG)" stroke-width="3" stroke-linecap="round"/>
    ${isaret(E.dogus)}${isaret(E.aksamAltinBas)}${isaret(E.batis)}
    ${disari ? '' : `<line x1="${nx}" x2="${nx}" y1="${ny}" y2="${ufuk}" stroke="${renk}" stroke-opacity=".35" stroke-width="1.2"/>
    <circle cx="${nx}" cy="${ny}" r="${surukle ? 20 : 15}" fill="${renk}" opacity=".22"/>
    <circle cx="${nx}" cy="${ny}" r="9" fill="${renk}" stroke="#fff" stroke-width="2.5"/>`}
    ${etiket}
    <text x="0" y="${H - 2}" font-size="11" fill="rgba(255,255,255,.5)">${hm(new Date(t0))}</text>
    <text x="${W}" y="${H - 2}" font-size="11" fill="rgba(255,255,255,.5)" text-anchor="end">${hm(new Date(t1))}</text>
    <text x="${W / 2}" y="${H - 2}" font-size="11" fill="rgba(255,255,255,.5)" text-anchor="middle">${surukle ? '' : disari ? 'Gece · saat seçmek için yola dokun' : '← topu kaydır, saati değiştir →'}</text>`;
}
/* sürükleme: x → saat; önemli anlara 6 dk yakınsa oraya otur */
let yolRaf = 0, yolX = 0;
function yolSaat(clientX) {
  if (!yolAralik || !son) return;
  const r = svg.getBoundingClientRect(), pd = 14 * r.width / yolAralik.W, u = Math.min(1, Math.max(0, (clientX - r.left - pd) / (r.width - 2 * pd)));
  let t = yolAralik.t0 + u * (yolAralik.t1 - yolAralik.t0);
  const E = son.E;
  for (const k of [E.dogus, E.sabahAltinBit, E.aksamAltinBas, E.batis, E.aksamAltinBit, E.aksamMaviBit]) if (k && Math.abs(k - t) < 6 * 6e4) { t = k.getTime(); break; }
  const p = parca(new Date(t));
  S.tarih = tarihYaz(p); S.saat = `${iki(p.h)}:${iki(p.dk)}`; S.isik = null;
  ciz();
}
svg.addEventListener('pointerdown', e => { surukle = true; svg.classList.add('tut'); svg.setPointerCapture(e.pointerId); yolSaat(e.clientX); });
svg.addEventListener('pointermove', e => { if (!surukle) return; yolX = e.clientX; if (!yolRaf) yolRaf = requestAnimationFrame(() => { yolRaf = 0; yolSaat(yolX); }); });
const yolBit = () => { if (!surukle) return; surukle = false; svg.classList.remove('tut'); kaydet(); egriCiz(); };
svg.addEventListener('pointerup', yolBit); svg.addEventListener('pointercancel', yolBit);
svg.addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault(); const t = new Date(son.t.getTime() + (e.key === 'ArrowRight' ? 10 : -10) * 6e4), p = parca(t);
  S.tarih = tarihYaz(p); S.saat = `${iki(p.h)}:${iki(p.dk)}`; S.isik = null; kaydet(); ciz();
});
svg.setAttribute('tabindex', '0');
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
function paneliKapat() { if (acikPanel) acikPanel.classList.remove('ac'); acikPanel = null; window.aracKapandi?.(); if (!$('s-plan').hidden) planCiz(); }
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

/* --- çekim planlayıcı: 7 gün (Planla sekmesi) --- */
function planCiz() {
  const yer = aktifYer(), bugun = parca(new Date());
  $('planYerAd').textContent = yer.ad;
  $('planYer').innerHTML = 'Saatler konumun yerel saati' + (HAVA && HAVA.key === havaKey(yer) ? ` · tahmin ${sure(Date.now() - HAVA.t)} önce alındı` : navigator.onLine ? ' · hava yükleniyor…' : ' · hava tahmini yok (internet)');
  const gunAd = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  let html = '';
  for (let k = 0; k < 7; k++) {
    const ogle = yerelden(bugun.y, bugun.m, bugun.g + k, 12, 0), p = parca(ogle), E = gunEgrisi(ogle, yer);
    const gAd = gunAd[new Date(Date.UTC(p.y, p.m, p.g)).getUTCDay()];
    const kutu = (ad, bas, bit, cls, gunbatimi) => {
      if (!bas || !bit) return `<button disabled><small>${ad}</small><b>–</b></button>`;
      const w = havaAn(new Date((bas.getTime() + bit.getTime()) / 2));
      let hv = '', rz = '';
      if (w) {
        hv = `<span>bulut %${Math.round(w.bulut)}</span><span>rüzgâr ${Math.round(w.ruzgar)}</span>`;
        if (w.hamle >= 38) rz = '<i class="r k">RÜZGÂR</i>';
        else if (yagisli(w)) rz = '<i class="r u">YAĞIŞ</i>';
        else if (gunbatimi && w.bulut >= 25 && w.bulut <= 70) rz = '<i class="r iyi">RENKLİ</i>';
        else if (w.bulut < 25) rz = '<i class="r iyi">AÇIK</i>';
      }
      return `<button class="${cls}" data-plan="${tarihYaz(p)}|${hm(bas)}"><small>${ad}</small><b>${hm(bas)}–${hm(bit)}</b>${hv}${rz}</button>`;
    };
    html += `<div class="gun"><b>${p.g} ${AY[p.m]} ${gAd}<small>${k === 0 ? 'Bugün' : k === 1 ? 'Yarın' : ''}</small></b><div class="uc">`
      + kutu('Sabah altın', E.sabahAltinBas, E.sabahAltinBit, '', true)
      + kutu('Akşam altın', E.aksamAltinBas, E.aksamAltinBit, '', true)
      + kutu('Mavi saat', E.aksamAltinBit, E.aksamMaviBit, 'm', false) + '</div></div>';
  }
  $('planListe').innerHTML = html;
}
$('planListe').addEventListener('click', e => {
  const b = e.target.closest('[data-plan]'); if (!b) return;
  const [t, s] = b.dataset.plan.split('|');
  S.tarih = t; S.saat = s; S.isik = null; kaydet(); ciz(); location.hash = '#cekim';
});

/* =========================================================
   DRONE HAREKETLERİ · kumanda (Mod 2) + animasyon
   ========================================================= */
/* hız profili: yavaş başla, sabit git, yavaş dur → v: çubuk ne kadar itili, p: yol */
function seg(t, a, b) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a))), r = .18;
  const v = u <= 0 || u >= 1 ? 0 : u < r ? u / r : u > 1 - r ? (1 - u) / r : 1;
  const yol = u < r ? u * u / (2 * r) : u > 1 - r ? (1 - r) - (1 - u) * (1 - u) / (2 * r) : u - r / 2;
  return { v, p: yol / (1 - r) };
}
const ZEMIN = '<path class="zm" d="M0 130H320"/>';
const HAREKETLER = [
  { id: 'ileri', z: 0, ad: 'İleri itme', tanim: 'Konuya doğru yavaşça yaklaş. En temel plan.', gor: 'yan', R: [0, -1],
    sahne: ZEMIN + '<rect class="ko" x="262" y="78" width="26" height="52" rx="3"/><path class="ko" d="M270 92h10M270 106h10"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 40 + 150 * s.p, y: 72, a: 14, R: [0, -s.v] }; } },
  { id: 'geri', z: 0, ad: 'Geri çekilme', tanim: 'Konudan uzaklaşıp çevreyi aç. İyi kapanış.', gor: 'yan', R: [0, 1],
    sahne: ZEMIN + '<rect class="ko" x="262" y="78" width="26" height="52" rx="3"/><path class="ko" d="M270 92h10M270 106h10"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 190 - 150 * s.p, y: 72, a: 14, R: [0, s.v] }; } },
  { id: 'acilma', z: 1, ad: 'Açılma', alt: 'reveal', tanim: 'Tepe, duvar ya da ağacın arkasından çıkıp manzarayı göster.', gor: 'yan', L: [0, -1], R: [0, -1],
    sahne: ZEMIN + '<path class="uz" d="M200 130L245 70L275 100L300 62L320 84"/><circle class="gn" cx="282" cy="34" r="10"/><path class="ko" d="M95 130L150 48L190 130Z"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 40 + 105 * s.p, y: 112 - 82 * s.p, a: 8, L: [0, -s.v], R: [0, -s.v] }; } },
  { id: 'yukselme', z: 0, ad: 'Yükselme', tanim: 'Kamera sabit, dikey çık. Ön plan aşağı kayar, manzara açılır.', gor: 'yan', L: [0, -1],
    sahne: ZEMIN + '<path class="uz" d="M210 130L250 76L280 104L304 70L320 86"/><path class="ko" d="M170 130V100M170 100c-12 0-14-20 0-26c14 6 12 26 0 26"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 90, y: 116 - 88 * s.p, a: 0, L: [0, -s.v] }; } },
  { id: 'orbit', z: 1, ad: 'Orbit', tanim: 'Konunun etrafında, <b>geniş ve yavaş.</b> Yan sensör yok, etraf açık olsun.', gor: 'ust', L: [1, 0], R: [-1, 0],
    sahne: '<circle class="iz" cx="160" cy="75" r="54"/><rect class="ko" x="149" y="64" width="22" height="22" rx="3"/>',
    f: t => { const s = seg(t, 0, 1), th = (90 + 270 * s.p) * Math.PI / 180; return { x: 160 + 54 * Math.cos(th), y: 75 + 54 * Math.sin(th), a: 90 + 270 * s.p + 180, L: [s.v, 0], R: [-s.v, 0] }; } },
  { id: 'yandan', z: 0, ad: 'Yandan kayma', tanim: 'Kamera önüne bakarken yana kay. Önde direk ya da palmiye varsa derinlik verir. <b>Yan sensör yok.</b>', gor: 'ust', R: [1, 0],
    sahne: '<path class="uz" d="M0 30L40 16L80 28L130 10L180 26L230 12L280 24L320 14"/><circle class="ko" cx="160" cy="80" r="7"/><path class="ko" d="M160 73v-9M153 80h-9M167 80h9"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 60 + 200 * s.p, y: 122, a: -90, R: [s.v, 0] }; } },
  { id: 'tepeden', z: 0, ad: 'Tepeden', alt: 'gimbal 90°', tanim: 'Marina ve tekne desenleri. Yükselme ya da yavaş dönüşle birleştir.', gor: 'yan', L: [0, -1], g: 1,
    sahne: ZEMIN + '<path class="ko" d="M126 126h16M150 126h16M174 126h16M138 120h16M162 120h16"/>',
    f: t => { const a = seg(t, 0, .32), b = seg(t, .4, 1); return { x: 160, y: 96 - 66 * b.p, a: 90 * a.p, L: [0, -b.v], g: a.v }; } },
  { id: 'takip', z: 1, ad: 'Takip', tanim: 'Konunun arkasından, aynı hızda ve aynı mesafede izle. Slow motion için elle.', gor: 'ust', R: [0, -1],
    sahne: '<path class="iz" d="M0 75H320"/>',
    tekne: 1, f: t => { const s = seg(t, 0, 1), bx = 120 + 170 * s.p; return { x: bx - 75, y: 75, a: 0, R: [0, -s.v], bx, by: 75, ba: 0 }; } },
  { id: 'ustunden', z: 1, ad: 'Üstünden geçme', tanim: 'Konunun üstünden geç, gimbali yavaşça aşağı eğ.', gor: 'yan', R: [0, -1], g: 1,
    sahne: ZEMIN + '<rect class="ko" x="146" y="96" width="28" height="34" rx="3"/>',
    f: t => { const s = seg(t, 0, 1), g = seg(t, .25, .8); return { x: 30 + 250 * s.p, y: 40, a: 28 + 62 * g.p, R: [0, -s.v], g: g.v }; } },
  { id: 'egme', z: 0, ad: 'Yukarıdan aşağı eğme', tanim: 'Gökyüzüne bakarak başla, aşağı eğip manzarayı aç. <b>Gimbal +60°</b>', gor: 'yan', g: 1,
    sahne: ZEMIN + '<path class="uz" d="M150 130L200 70L235 100L270 58L320 92"/><circle class="gn" cx="250" cy="26" r="9"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 70, y: 70, a: -60 + 82 * s.p, g: s.v }; } },
  { id: 'pan', z: 0, ad: 'Yerinde dönme', alt: 'pan', tanim: 'Drone yerinde durur, sadece döner. <b>Çok yavaş</b> ve tek yöne.', gor: 'ust', L: [1, 0],
    sahne: '<path class="uz" d="M20 34L56 14L92 34M228 30L264 10L300 30"/><rect class="ko" x="34" y="104" width="22" height="22" rx="3"/><circle class="ko" cx="276" cy="114" r="9"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 160, y: 84, a: 210 + 120 * s.p, L: [s.v, 0] }; } },
  { id: 'gimbalac', z: 0, ad: 'Gimbal açılış', tanim: 'Kamera yere bakarken başla, yavaşça ufka kaldır. Manzara açılır.', gor: 'yan', g: 1, gYon: -1,
    sahne: ZEMIN + '<path class="uz" d="M170 130L218 78L250 104L284 66L320 92"/><path class="ko" d="M262 130V104h8v6h6v-6h8v6h6v-6h8v26Z"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 80, y: 60, a: 86 - 82 * s.p, g: s.v }; } },
  { id: 'paralel', z: 1, ad: 'Paralel takip', tanim: 'Teknenin ya da aracın yanında, <b>aynı hızda</b> uç. Yan sensör yok, yol açık olsun.', gor: 'ust', R: [1, 0],
    sahne: '<path class="iz" d="M0 48H320"/>',
    tekne: 1, f: t => { const s = seg(t, 0, 1); return { x: 50 + 200 * s.p, y: 118, a: -90, R: [s.v, 0], bx: 50 + 200 * s.p, by: 48, ba: 0 }; } },
  { id: 'paralaks', z: 1, ad: 'Paralaks', tanim: 'Yana kayarken yavaşça dön, konu ortada kalsın. Ön plan kayar, derinlik verir.', gor: 'ust', L: [-1, 0], R: [1, 0],
    sahne: '<path class="ko" d="M148 50V34l12-9 12 9v16Z"/><circle class="ko" cx="70" cy="94" r="6"/><circle class="ko" cx="135" cy="94" r="6"/><circle class="ko" cx="200" cy="94" r="6"/><circle class="ko" cx="265" cy="94" r="6"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 50 + 220 * s.p, y: 130, hx: 160, hy: 40, L: [-s.v * .6, 0], R: [s.v, 0] }; } },
  { id: 'vinc', z: 1, ad: 'Vinç', tanim: 'Yükselirken gimbali aşağı eğ, konu kadrajda kalsın.', gor: 'yan', L: [0, -1], g: 1,
    sahne: ZEMIN + '<path class="ko" d="M224 130V108l18-14 18 14v22Z"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 100, y: 112 - 84 * s.p, hx: 242, hy: 116, L: [0, -s.v], g: s.v }; } },
  { id: 'yukgeri', z: 1, ad: 'Yükselerek geri', alt: 'elle dronie', tanim: 'Geri ve yukarı birlikte, kamera konuya bakar. İyi kapanış.', gor: 'yan', L: [0, -1], R: [0, 1],
    sahne: ZEMIN + '<path class="ko" d="M244 130V108l18-14 18 14v22Z"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 205 - 145 * s.p, y: 104 - 74 * s.p, hx: 262, hy: 116, L: [0, -s.v], R: [0, s.v] }; } },
  { id: 'yorbit', z: 2, ad: 'Yükselen orbit', tanim: 'Orbit yaparken yavaşça yüksel. <b>Üç eksen birden</b>: önce düz orbiti otur.', gor: 'ust', L: [.7, -.7], R: [-1, 0],
    sahne: '<circle class="iz" cx="160" cy="75" r="54"/><rect class="ko" x="149" y="64" width="22" height="22" rx="3"/>',
    f: t => { const s = seg(t, 0, 1), th = (90 + 270 * s.p) * Math.PI / 180; return { x: 160 + 54 * Math.cos(th), y: 75 + 54 * Math.sin(th), hx: 160, hy: 75, olcek: .8 + .55 * s.p, L: [.7 * s.v, -.7 * s.v], R: [-s.v, 0] }; } },
  { id: 'ondengeri', z: 2, ad: 'Önden geri takip', tanim: 'Konunun önünden, ona bakarak geri uç. <b>Arkanı göremezsin</b>: yolu önceden kontrol et.', gor: 'ust', R: [0, 1],
    sahne: '<path class="iz" d="M0 75H320"/>',
    tekne: 1, f: t => { const s = seg(t, 0, 1), bx = 40 + 170 * s.p; return { x: bx + 90, y: 75, a: 180, R: [0, s.v], bx, by: 75, ba: 0 }; } },
  { id: 'engel', z: 2, ad: 'Engel arkasından açılma', tanim: 'Ağaç ya da duvarın arkasından yana kayarak çık. <b>Yan sensör yok</b>: mesafeyi geniş tut.', gor: 'ust', R: [1, 0],
    sahne: '<circle class="ko" cx="80" cy="88" r="24"/><circle class="ko" cx="72" cy="82" r="7"/><circle class="ko" cx="89" cy="95" r="6"/><path class="ko" d="M208 34V20l12-9 12 9v14Z"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 80 + 150 * s.p, y: 132, a: -90, R: [s.v, 0] }; } },
  { id: 'alcak', z: 2, ad: 'Alçak geçiş', tanim: 'Su ya da zeminin üstünden alçak ve hızlı. Su üstünde <b>en az 3–5 m</b>: aşağı sensör yanılabilir.', gor: 'yan', R: [0, -1],
    sahne: '<path class="uz" d="M0 130' + 'q10 -5 20 0t20 0'.repeat(8) + '"/><path class="ko" d="M290 130V92l12-8 12 8v38"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 30 + 230 * s.p, y: 116, a: 10, R: [0, -s.v] }; } }
];
const HAREKET_KURAL = '<b>Tek hareket, yavaş ve sabit hız</b> · başta ve sonda 3 sn boşluk · 10–15 sn, 2–3 kez';

const KISI = '<circle class="ko" cx="0" cy="-22" r="5"/><path class="ko" d="M0 -17V-6M-6 -12H6M0 -6L-5 0M0 -6L5 0"/>';
const AKILLI = [
  { grup: 'FocusTrack', grupNot: 'En fazla <b>4K 30p</b> · yan sensör yok' },
  { id: 'poi', ad: 'POI', rozet: 'ÖNERİ', tanim: 'Noktanın etrafında sabit hızda döner. Elle bu kadar düzgün olmaz. Kale, değirmen.', gor: 'ust', oto: 1,
    sahne: '<circle class="iz" cx="160" cy="75" r="56"/><path class="ko" d="M150 86V66l10-8 10 8v20Z"/>',
    f: t => { const th = (90 + 360 * t) * Math.PI / 180; return { x: 160 + 56 * Math.cos(th), y: 75 + 56 * Math.sin(th), hx: 160, hy: 75 }; } },
  { id: 'spot', ad: 'Spotlight', tanim: '<b>Sen uçarsın</b>, kamera konuya kilitli kalır. En güvenlisi.', gor: 'ust', R: [1, 0],
    sahne: '<rect class="ko" x="150" y="34" width="20" height="20" rx="3"/><path class="iz" d="M30 116H290"/>',
    f: t => { const s = seg(t, 0, 1); return { x: 40 + 240 * s.p, y: 116, hx: 160, hy: 44, R: [s.v, 0] }; } },
  { id: 'active', ad: 'ActiveTrack', tanim: 'Konuyu kendisi takip eder. Açık deniz iyi, direkli marina riskli.', gor: 'ust', oto: 1, tekne: 1,
    sahne: '<polyline class="iz" points="70.0,75.0 75.5,80.1 81.0,85.0 86.5,89.8 92.0,94.3 97.5,98.5 103.0,102.3 108.5,105.6 114.0,108.3 119.5,110.4 125.0,112.0 130.5,112.8 136.0,113.0 141.5,112.5 147.0,111.3 152.5,109.5 158.0,107.1 163.5,104.1 169.0,100.6 174.5,96.6 180.0,92.3 185.5,87.6 191.0,82.7 196.5,77.7 202.0,72.6 207.5,67.6 213.0,62.7 218.5,58.0 224.0,53.6 229.5,49.6 235.0,46.1 240.5,43.1 246.0,40.6 251.5,38.8 257.0,37.6 262.5,37.0 268.0,37.2 273.5,38.0 279.0,39.5 284.5,41.6 290.0,44.3"/>',
    f: t => { const s = seg(t, 0, 1), u = s.p, k = 2 * Math.PI * .85;
      const bx = 70 + 220 * u, by = 75 + 38 * Math.sin(u * k), ba = Math.atan2(38 * k * Math.cos(u * k), 220);
      return { bx, by, ba: ba * 180 / Math.PI, x: bx - 60 * Math.cos(ba), y: by - 60 * Math.sin(ba), hx: bx, hy: by }; } },
  { grup: 'QuickShots', grupNot: 'Hız hazır, biraz hızlı · <b>kendini çekerken ideal</b>' },
  { id: 'dronie', ad: 'Dronie', tanim: 'Geri ve yukarı açılır.', gor: 'yan', oto: 1,
    sahne: ZEMIN + `<g transform="translate(250 130)">${KISI}</g>`,
    f: t => { const s = seg(t, 0, 1); return { x: 225 - 170 * s.p, y: 108 - 80 * s.p, hx: 250, hy: 112 }; } },
  { id: 'rocket', ad: 'Rocket', tanim: 'Dik yükselir, kamera aşağı.', gor: 'yan', oto: 1,
    sahne: ZEMIN + `<g transform="translate(160 130)">${KISI}</g>`,
    f: t => { const s = seg(t, 0, 1); return { x: 160, y: 96 - 70 * s.p, a: 90 }; } },
  { id: 'circle', ad: 'Circle', tanim: 'Etrafında çember. <b>Yana uçar, etraf açık olsun.</b>', gor: 'ust', oto: 1,
    sahne: `<circle class="iz" cx="160" cy="75" r="50"/><circle class="ko" cx="160" cy="75" r="7"/>`,
    f: t => { const s = seg(t, 0, 1), th = (90 + 360 * s.p) * Math.PI / 180; return { x: 160 + 50 * Math.cos(th), y: 75 + 50 * Math.sin(th), hx: 160, hy: 75 }; } },
  { id: 'helix', ad: 'Helix', tanim: 'Dönerek yükselir ve uzaklaşır. <b>Yana uçar, etraf açık olsun.</b>', gor: 'ust', oto: 1,
    sahne: '<path class="iz" d="M160 97A22 22 0 1 1 160 98M160 133A58 58 0 1 1 160 134"/><circle class="ko" cx="160" cy="75" r="7"/>',
    f: t => { const s = seg(t, 0, 1), th = (90 + 360 * s.p) * Math.PI / 180, r = 20 + 38 * s.p; return { x: 160 + r * Math.cos(th), y: 75 + r * Math.sin(th), hx: 160, hy: 75, olcek: .8 + .5 * s.p }; } }
];
const AKILLI_KURAL = '<b>Kalite elle çekimle aynı</b>: sensör ve kayıt aynı, fark fps, hız ve yolda · ayarlar yukarıdaki gibi<br>Acil durumda kumandadaki <b>Duraklat</b> tuşu · ilk kullanımda dosyanın çözünürlüğüne bak';

/* kumanda: sol çubuk yükseklik/dönüş, sağ çubuk ileri-geri/yana, sol üst teker gimbal (DJI Mod 2) */
function ok(cx, cy, [dx, dy]) {
  if (!dx && !dy) return '';
  const ex = cx + 15 * dx, ey = cy + 15 * dy, px = -dy, py = dx;
  return `<path class="ok" d="M${cx} ${cy}L${ex} ${ey}M${ex - 7 * dx + 6 * px} ${ey - 7 * dy + 6 * py}L${ex} ${ey}L${ex - 7 * dx - 6 * px} ${ey - 7 * dy - 6 * py}"/>`;
}
function kumanda(m) {
  const L = m.L || [0, 0], R = m.R || [0, 0], c = (v, cx) => `<circle class="${v[0] || v[1] ? 'cb' : 'cb pasif'}" cx="${cx}" cy="55" r="22"/>`;
  return `<svg class="kum" viewBox="0 0 170 92" aria-hidden="true"><rect class="gv" x="3" y="22" width="164" height="66" rx="20"/>
    <rect class="${m.g ? 'tk' : 'tk pasif'}" x="20" y="3" width="34" height="14" rx="7"/>${m.g ? `<path class="ok" d="${m.gYon < 0 ? 'M66 18V2M60 8L66 2L72 8' : 'M66 2V18M60 12L66 18L72 12'}"/>` : ''}
    ${c(L, 52)}${c(R, 118)}${ok(52, 55, L)}${ok(118, 55, R)}
    <circle class="tut" data-c="L" cx="52" cy="55" r="6"/><circle class="tut" data-c="R" cx="118" cy="55" r="6"/></svg>`;
}
function droneSekil(gor) {
  return gor === 'ust'
    ? '<g class="dr"><path d="M-9 -9L9 9M-9 9L9 -9"/><circle cx="-9" cy="-9" r="5"/><circle cx="9" cy="-9" r="5"/><circle cx="-9" cy="9" r="5"/><circle cx="9" cy="9" r="5"/><rect x="-4" y="-4" width="8" height="8" rx="2" class="dolu"/></g>'
    : '<g class="dr"><rect x="-9" y="-3" width="18" height="7" rx="3" class="dolu"/><path d="M-14 -8h10M4 -8h10M-9 -8v5M9 -8v5"/></g>';
}
/* --- senaryolar: ne çekiyorsun → hareketler çekim sırasıyla --- */
const ZR = ['var(--kolay)', 'var(--orta)', 'var(--zor)'], ZAD = ['Kolay', 'Orta', 'Zor'], OTO_RENK = '#6f645d';
const SEN_IK = {
  emlak: '<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  tarihi: '<path d="M5 20V9h2.5v2.5H10V9h4v2.5h2.5V9H19v11z"/><path d="M10.5 20v-3.5h3V20"/>',
  doga: '<path d="M3 19l6.5-11 4 6.5 2.5-3.5L21 19z"/>',
  deniz: '<path d="M3 10c2.5-2.5 4.5 2.5 7 0s4.5 2.5 7 0 3 0 4 0"/><path d="M3 15c2.5-2.5 4.5 2.5 7 0s4.5 2.5 7 0 3 0 4 0"/>',
  sehir: '<path d="M4 20V10h5v10M9 20V4h6v16M15 20v-7h5v7"/>',
  kisi: '<circle cx="12" cy="7" r="3.2"/><path d="M5.5 20c0-4 2.9-6.5 6.5-6.5s6.5 2.5 6.5 6.5"/>',
  insaat: '<path d="M4 20h16M7 20V5l10 3M7 5l-3 3M17 8v4"/><path d="M15.5 12h3v2.5h-3z"/>'
};
const SENARYO = [
  { id: 'emlak', ad: 'Emlak', uyari: 'Komşu bahçe ve pencerelere kadraj verme · altın saat ya da hafif bulutlu',
    a: [['tepeden', 'Arsa ve çatı'], ['acilma', 'Ev arkadan çıkar'], ['ileri', 'Cepheye yavaşça yaklaş'], ['paralaks', 'Cephe boyunca, eve kilitli'], ['orbit', 'Evin çevresinde yarım tur'], ['vinc', 'Yükselirken kamera eve bakar'], ['yukgeri', 'Kapanış: çevre ve konum']] },
  { id: 'tarihi', ad: 'Tarihi yer · kale', uyari: 'Ören yerlerinde çoğunlukla ayrıca izin gerekir · kalabalığın üstünden geçme',
    a: [['gimbalac', 'Yerden ufka, kale görünür'], ['acilma', 'Surların arkasından çık'], ['ustunden', 'Kalenin üstünden geç'], ['paralaks', 'Sur boyunca, kaleye kilitli'], ['orbit', 'Ya da POI ile otomatik'], ['yorbit', 'Yükselerek tur'], ['geri', 'Kapanış']] },
  { id: 'doga', ad: 'Doğa · manzara', uyari: 'Yükseklikte rüzgâr yerdekinden sert · güneşte ND takılı olsun',
    a: [['gimbalac', 'Yerden ufka'], ['ileri', 'Manzaraya doğru'], ['yukselme', 'Tepenin arkası açılır'], ['pan', 'Yavaş, tek yöne'], ['tepeden', 'Desen ve doku'], ['engel', 'Ağacın arkasından çık']] },
  { id: 'deniz', ad: 'Deniz · sahil', uyari: 'Su üstünde en az 3–5 m · eve dönüş için batarya payını fazla bırak',
    a: [['tepeden', 'Dalga ve kıyı, kayarak'], ['yandan', 'Kıyı boyunca'], ['paralel', 'Teknenin yanında'], ['orbit', 'Teknenin çevresinde'], ['alcak', 'Su üstü, alçak'], ['geri', 'Kapanış']] },
  { id: 'sehir', ad: 'Şehir', uyari: 'Merkezlerin çoğu yasak ya da izinli bölge: DJI Fly\'a bak · insanların üstünden geçme',
    a: [['yukselme', 'Açılış'], ['vinc', 'Meydan ya da bina'], ['paralaks', 'Bina önünde'], ['ustunden', 'Cadde üstünden'], ['tepeden', 'Kavşak, desen']] },
  { id: 'kisi', ad: 'Kişi · araç takibi', uyari: 'Yolu önceden konuşun · konu drone\'un altından geçmesin',
    a: [['takip', 'Arkadan, aynı hızda'], ['paralel', 'Yanından'], ['ondengeri', 'Önünden, ona bakarak'], ['orbit', 'Durunca çevresinde'], ['active', 'Ya da otomatik takip'], ['dronie', 'Kapanış']] },
  { id: 'insaat', ad: 'İnşaat ilerleme', uyari: 'Her ziyarette aynı nokta, yükseklik, yön ve saat · vinç ve çalışanların üstünden geçme',
    a: [['tepeden', 'Aynı nokta, aynı yükseklik'], ['yukselme', 'Aynı köşeden'], ['orbit', 'Ya da POI ile otomatik'], ['paralaks', 'Cephe boyunca'], ['yukgeri', 'Kapanış: çevre']] }
];
/* elle hareketin akıllı mod karşılığı: [mod, artısı, dikkat] (Mini 3 Pro, kılavuz v1.6) */
const AK_IP = {
  orbit: ['POI', 'Sabit hızda döner, elle bu kadar düzgün olmaz', 'Yan sensör yok: etraf açık olsun'],
  paralaks: ['Spotlight', 'Sen yana uç, kamera konuya kilitli kalır', ''],
  takip: ['ActiveTrack · Trace', 'Konuyu arkadan kendisi izler', 'Slow 50p\'de çalışmaz: slow için elle'],
  paralel: ['ActiveTrack · Parallel', 'Yanından sabit mesafede kendisi izler', 'Yan sensör yok: yol açık olsun'],
  yukgeri: ['Dronie', 'Tek dokunuşla aynı hareket', 'Hızı hazır, elle daha yavaş olur'],
  yorbit: ['Helix', 'Üç ekseni drone yapar', 'Dönerken uzaklaşır: sadece yükselsin istiyorsan elle']
};
const akIp = id => { const p = AK_IP[id]; return p ? `<div class="aip"><b>Akıllı mod: ${p[0]}</b> · ${p[1]}${p[2] ? `<em>${p[2]}</em>` : ''}</div>` : ''; };
const AK_NOT = '<p class="hnot">Akıllı modlar 4K 48/50/60p\'de çalışmaz: slow için elle</p>';
const hBul = id => HAREKETLER.concat(AKILLI).find(x => x.id === id);
const hRenk = m => m.z == null ? OTO_RENK : ZR[m.z];
let SEN_DURUM = (() => { try { return JSON.parse(localStorage.getItem('cekim:senaryo')) || {}; } catch (e) { return {}; } })();
const senYaz = () => { try { localStorage.setItem('cekim:senaryo', JSON.stringify(SEN_DURUM)); } catch (e) {} };
const SAG = '<svg class="ok" viewBox="0 0 8 13"><path d="M1.5 1.5l5 5-5 5"/></svg>';

function hSatir(m) {
  const yan = m.oto ? '<span class="oto">OTOMATİK</span>' : kumanda(m);
  return `<div class="hr${m.z != null ? ' z' : ''}" id="h-${m.id}" style="--c:${hRenk(m)}"><button class="hbas" data-h="${m.id}" aria-expanded="false"><span><b>${m.ad}</b>${m.alt ? `<small>${m.alt}</small>` : ''}${m.rozet ? `<i class="rozet">${m.rozet}</i>` : ''}<em>${m.tanim}</em></span>${yan}</button>${akIp(m.id)}<div class="hdetay" hidden></div></div>`;
}
let hSekme = 'senaryo', hAlt = 'elle', hSen = null;
const LEJ = `<div class="lej">${ZAD.map((a, i) => `<span><i style="background:${ZR[i]}"></i>${a}</span>`).join('')}</div>`;
function hareketlerCiz() {
  hAcik = null; cancelAnimationFrame(hRaf);
  const ust = $('s-hareket').querySelector('.sbas');
  ust.hidden = !!hSen;
  if (hSen) return senaryoCiz();
  const seg = `<div class="seg hseg"><button data-hs="senaryo" class="${hSekme === 'senaryo' ? 'on' : ''}">Senaryo</button><button data-hs="tum" class="${hSekme === 'tum' ? 'on' : ''}">Tüm hareketler</button></div>`;
  if (hSekme === 'senaryo') {
    $('hareketler').innerHTML = seg + '<div class="etiket">Ne çekiyorsun?</div>' + SENARYO.map(sn => {
      const ms = sn.a.map(([id]) => hBul(id)), zor = ms.filter(m => m.z === 2).length;
      const sirali = [0, 1, 2, null].flatMap(z => ms.filter(m => (m.z ?? null) === z));
      return `<button class="sen" data-sen="${sn.id}"><span class="ik"><svg viewBox="0 0 24 24">${SEN_IK[sn.id]}</svg></span><span><b>${sn.ad}</b><small><span class="mini">${sirali.map(m => `<i style="--c:${hRenk(m)}"></i>`).join('')}</span>${ms.length} plan${zor ? ` · ${zor} zor` : ''}</small></span>${SAG}</button>`;
    }).join('') + `<p class="hnot" style="margin-top:12px">Çizgiler planların zorluğu</p>${LEJ}`;
    return;
  }
  const elle = hAlt === 'elle';
  const sirali = [0, 1, 2].flatMap(z => HAREKETLER.filter(m => m.z === z));
  $('hareketler').innerHTML = seg + `<div class="seg hseg"><button data-ha="elle" class="${elle ? 'on' : ''}">Elle</button><button data-ha="akilli" class="${elle ? '' : 'on'}">Akıllı mod</button></div>
    <p class="hkural">${elle ? HAREKET_KURAL : AKILLI_KURAL}</p>${elle ? LEJ + '<div id="setSerit"></div>' : ''}`
    + (elle ? sirali.map(hSatir).join('') : AKILLI.map(m => m.grup ? `<div class="hgrup"><b>${m.grup}</b> ${m.grupNot}</div>` : hSatir(m)).join(''))
    + (elle ? AK_NOT + '<p class="hnot">Kumanda <b>Mod 2</b> (DJI varsayılan): sol çubuk yükseklik ve dönüş, sağ çubuk ileri-geri ve yana · sol üstteki teker gimbal</p>' : '');
  window.setCiz?.();
}
function senaryoCiz() {
  const sn = SENARYO.find(x => x.id === hSen), bitti = SEN_DURUM[sn.id] || [];
  const sira = sn.a.findIndex(([id]) => !bitti.includes(id)), n = sn.a.length, d = sn.a.filter(([id]) => bitti.includes(id)).length;
  $('hareketler').innerHTML = `<div class="sbar"><button class="sgeri" data-sgeri aria-label="Senaryolara dön"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>${d ? '<button class="sifir" data-sifir>Sıfırla</button>' : ''}</div>
    <div class="sbas sen-bas"><h2>${sn.ad}</h2></div>
    <div class="ilerle">${d}/${n}<span><i style="width:${Math.round(d / n * 100)}%"></i></span></div>
    <div class="uyk"><svg viewBox="0 0 24 24"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.3v.1"/></svg><span>${sn.uyari}</span></div>`
    + sn.a.map(([id, not], i) => {
      const m = hBul(id), ok = bitti.includes(id);
      return `<div class="adim${ok ? ' bitti' : i === sira ? ' sira' : ''}" style="--c:${hRenk(m)}"><span class="no">${i + 1}</span>
        <div class="hr" id="h-${id}"><button class="hbas k" data-h="${id}" aria-expanded="false"><span class="bar"></span><span>${i === sira ? '<i class="sir">SIRADAKİ</i>' : ''}<b>${m.ad}</b><em>${not}${m.oto ? ' · otomatik' : ''}</em></span>${m.oto ? '' : kumanda(m)}</button><button class="ck" data-adim="${id}" aria-pressed="${ok}" aria-label="${m.ad}: çekildi">${IK.tik}</button>${akIp(id)}<div class="hdetay" hidden></div></div></div>`;
    }).join('')
    + `<button class="sbtn" data-senliste>Çekim listeme ekle</button><p class="hnot">Plana dokun: nasıl yapıldığını gör · daireye dokun: çekildi</p>${AK_NOT}`;
}
let hAcik = null, hRaf = 0;
function hareketAc(id) {
  cancelAnimationFrame(hRaf);
  document.querySelectorAll('#hareketler .hr').forEach(el => {
    const ac = el.id === 'h-' + id && hAcik !== id;
    el.classList.toggle('acik', ac);
    el.querySelector('.hbas').setAttribute('aria-expanded', ac);
    const d = el.querySelector('.hdetay'); d.hidden = !ac; if (!ac) d.innerHTML = '';
    el.querySelectorAll('.tut').forEach(k => { k.setAttribute('cx', k.dataset.c === 'L' ? 52 : 118); k.setAttribute('cy', 55); });
    el.querySelector('.tk')?.classList.remove('on');
  });
  hAcik = hAcik === id ? null : id;
  if (!hAcik) return;
  const m = HAREKETLER.concat(AKILLI).find(x => x.id === id), el = $('h-' + id), d = el.querySelector('.hdetay');
  d.innerHTML = `<svg class="sahne" viewBox="0 0 320 150" role="img" aria-label="${m.ad} animasyonu">
    <defs><clipPath id="gok"><rect width="320" height="${m.gor === 'yan' ? 130 : 150}"/></clipPath></defs>
    <path class="kon" clip-path="url(#gok)"/><text x="8" y="16" class="gt">${m.gor === 'yan' ? 'YANDAN GÖRÜNÜM' : 'ÜSTTEN GÖRÜNÜM'}</text>${m.sahne}
    ${m.tekne ? '<g class="tekne"><path class="ko" d="M-16 -6H8L16 0L8 6H-16Z"/><path class="iz" d="M-20 -3H-34M-20 3H-34"/></g>' : ''}
    ${droneSekil(m.gor)}</svg><div class="hfaz"></div><button class="ekle" data-listeye="Drone · ${m.ad.replace(/"/g, '')}">+ Çekim listeme ekle</button>`;
  const sv = d.querySelector('.sahne'), dr = sv.querySelector('.dr'), kon = sv.querySelector('.kon'), tk = sv.querySelector('.tekne'), fz = d.querySelector('.hfaz');
  const tut = { L: el.querySelector('[data-c=L]'), R: el.querySelector('[data-c=R]') }, teker = el.querySelector('.tk');
  const BEK = 1300, HAR = 5200, SON = 1300, TUR = BEK + HAR + SON + 400, t0 = performance.now();
  const kare = now => {
    const z = (now - t0) % TUR, t = z < BEK ? 0 : z < BEK + HAR ? (z - BEK) / HAR : 1, s = m.f(t);
    const yaz = z < BEK ? (m.oto ? 'Başlat' : 'Bekle · 3 sn') : z < BEK + HAR ? (m.oto ? 'Drone kendisi uçuyor' : m.id === 'spot' ? 'Sen uçuyorsun · kamera konuya kilitli' : 'Hareket · yavaş, sabit') : 'Bekle · 3 sn';
    if (fz.textContent !== yaz) fz.textContent = yaz;
    sv.style.opacity = z > TUR - 400 ? (TUR - z) / 400 : z < 300 ? z / 300 : 1;
    if (s.hx != null) s.a = Math.atan2(s.hy - s.y, s.hx - s.x) * 180 / Math.PI;
    dr.setAttribute('transform', `translate(${s.x} ${s.y})${m.gor === 'ust' ? ` rotate(${s.a + 90})` : ''}${s.olcek ? ` scale(${s.olcek})` : ''}`);
    const r = s.a * Math.PI / 180, uz = 150, ac = .34;
    kon.setAttribute('d', `M${s.x} ${s.y}L${s.x + uz * Math.cos(r - ac)} ${s.y + uz * Math.sin(r - ac)}L${s.x + uz * Math.cos(r + ac)} ${s.y + uz * Math.sin(r + ac)}Z`);
    if (tk) tk.setAttribute('transform', `translate(${s.bx} ${s.by}) rotate(${s.ba || 0})`);
    for (const k of ['L', 'R']) { if (!tut[k]) continue; const v = s[k] || [0, 0]; tut[k].setAttribute('cx', (k === 'L' ? 52 : 118) + 14 * v[0]); tut[k].setAttribute('cy', 55 + 14 * v[1]); }
    if (teker) teker.classList.toggle('on', (s.g || 0) > .05);
    hRaf = requestAnimationFrame(kare);
  };
  hRaf = requestAnimationFrame(kare);
}
function hareketKapat() { if (hAcik) hareketAc(hAcik); }

/* =========================================================
   SEÇİMLER, ZAMAN, PAYLAŞ
   ========================================================= */
$('hareketler').addEventListener('click', e => {
  const s = e.target.closest('[data-hs]');
  if (s) { if (s.dataset.hs !== hSekme) { hareketKapat(); hSekme = s.dataset.hs; hareketlerCiz(); } return; }
  const ha = e.target.closest('[data-ha]');
  if (ha) { if (ha.dataset.ha !== hAlt) { hareketKapat(); hAlt = ha.dataset.ha; hareketlerCiz(); } return; }
  const sn = e.target.closest('[data-sen]');
  if (sn) { hSen = sn.dataset.sen; hareketlerCiz(); scrollTo(0, 0); return; }
  if (e.target.closest('[data-sgeri]')) { hareketKapat(); hSen = null; hareketlerCiz(); scrollTo(0, 0); return; }
  if (e.target.closest('[data-sifir]')) { hareketKapat(); delete SEN_DURUM[hSen]; senYaz(); hareketlerCiz(); return; }
  const ck = e.target.closest('[data-adim]');
  if (ck) {
    const l = SEN_DURUM[hSen] = SEN_DURUM[hSen] || [], id = ck.dataset.adim, i = l.indexOf(id);
    if (i >= 0) l.splice(i, 1); else l.push(id);
    senYaz(); hareketKapat(); hareketlerCiz(); return;
  }
  const sl = e.target.closest('[data-senliste]');
  if (sl) { const sn2 = SENARYO.find(x => x.id === hSen); sn2.a.forEach(([id]) => listeEkle(`${sn2.ad.split(' · ')[0]} · ${hBul(id).ad}`)); sl.textContent = '✓ Çekim listende'; sl.classList.add('ok'); sl.disabled = true; return; }
  const le = e.target.closest('[data-listeye]');
  if (le) { listeEkle(le.dataset.listeye); le.textContent = '✓ Listede'; le.classList.add('ok'); return; }
  const b = e.target.closest('[data-h]'); if (b) hareketAc(b.dataset.h);
});
document.querySelector('main').addEventListener('click', e => {
  if (e.target.closest('#kaydetBtn')) { ayarKaydet(); return; }
  if (e.target.closest('[data-yerac]')) { $('yerBtn').click(); return; }
  const u = e.target.closest('#ucus'); if (u) { u.setAttribute('aria-expanded', u.getAttribute('aria-expanded') === 'true' ? 'false' : 'true'); return; }
  const b = e.target.closest('[data-k]'); if (!b) return;
  S[b.dataset.k] = b.dataset.v;
  if (b.dataset.k === 'konuF') S.hareket = (FOTO.find(x => x.id === S.konuF) || {}).d || 'sabit';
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

/* =========================================================
   GÖRSELLER, KONU KARTLARI
   ========================================================= */
/* eklenen fotoğraflar: dosya gelince adını buraya yaz */
const GORSEL = new Set(['faz-gece', 'faz-mavi', 'faz-altin', 'faz-gunduz', 'konu-portre', 'konu-sokak', 'konu-manzara', 'konu-detay']);
const IK = {
  bulut: '<svg viewBox="0 0 24 24"><path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.5 4.3 4.3 0 0 0 7 18z"/></svg>',
  sic: '<svg viewBox="0 0 24 24"><path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/></svg>',
  ruzgar: '<svg viewBox="0 0 24 24"><path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3M3 12h7"/></svg>',
  nem: '<svg viewBox="0 0 24 24"><path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/></svg>',
  yer: '<svg viewBox="0 0 24 24"><path d="M6 4h12v17l-6-4-6 4z"/></svg>',
  tik: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
};
const KONU_KEY = ['konuF', 'konuV', 'iKonu'];
const KONU_RESIM = { portre: 'portre', sokak: 'sokak', manzara: 'manzara', detay: 'detay', tek: 'portre', ortam: 'sokak', genis: 'manzara' };
const KONU_RENK = { portre: '#5a3a3f,#2a1c22', sokak: '#3f4a5a,#1e232c', manzara: '#2f5a5a,#18282c', detay: '#5a4a32,#2a2218' };
const KONU_IK = {
  portre: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  sokak: '<path d="M4 21V9l5-4 5 4v12M14 21V12h6v9M7 13h4M7 17h4"/>',
  manzara: '<path d="M2 19l6-8 4 5 3-3 7 6z"/><circle cx="17" cy="7" r="2.5"/>',
  detay: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5M11 8v6M8 11h6"/>'
};
function konuKart(k, x) {
  const ad = KONU_RESIM[x.id] || 'portre', var_ = GORSEL.has('konu-' + ad);
  const kisa = x.ad.split(' · ')[0];
  return `<button data-k="${k}" data-v="${x.id}" class="${x.id === S[k] ? 'on' : ''}${var_ ? ' resim' : ''}" style="--kg:linear-gradient(160deg,${KONU_RENK[ad]})${var_ ? `;--kimg:url(konu-${ad}.jpg)` : ''}" aria-label="${esc(x.ad)}">`
    + `<i class="tik">${IK.tik}</i><span class="ik"><svg viewBox="0 0 24 24">${KONU_IK[ad]}</svg></span><span>${esc(kisa)}</span></button>`;
}

/* =========================================================
   SEKMELER
   ========================================================= */
const SEKMELER = ['cekim', 'plan', 'hareket', 'liste'];
function sekmeGoster() {
  const h = location.hash.slice(1), s = SEKMELER.includes(h) ? h : 'cekim';
  SEKMELER.forEach(x => { $('s-' + x).hidden = x !== s; });
  document.querySelectorAll('#tabbar a').forEach(a => { a.classList.toggle('on', a.dataset.t === s); if (a.dataset.t === s) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  if (s !== 'hareket') hareketKapat();
  if (s === 'plan') { planCiz(); havaAl(); }
  if (s === 'liste') listeCiz();
  if (s === 'cekim') egriCiz();
  scrollTo(0, 0);
}
addEventListener('hashchange', sekmeGoster);
$('arBtn').addEventListener('click', () => $('arAc').click());
/* araç simgeleri: uzun basınca adı görünür, o basış butonu açmaz */
document.querySelectorAll('.araclar button').forEach(b => {
  let zam = 0, uzun = false;
  const kapat = () => { clearTimeout(zam); setTimeout(() => b.classList.remove('etk'), uzun ? 1200 : 0); };
  b.addEventListener('pointerdown', () => { uzun = false; zam = setTimeout(() => { uzun = true; b.classList.add('etk'); }, 450); });
  b.addEventListener('pointerup', kapat); b.addEventListener('pointerleave', kapat); b.addEventListener('pointercancel', kapat);
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', e => { if (uzun) { e.stopImmediatePropagation(); uzun = false; } }, true);
});

/* =========================================================
   ÇEKİM LİSTESİ VE KAYITLI AYARLAR
   ========================================================= */
let SONUC = null;
const oku = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const yaz = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let LISTE = oku('cekim:liste', []), KAYIT = oku('cekim:kayit', []);
const HAZIR = ['Açılış · geniş plan', 'Yer tanıtımı · orta plan', 'Detay · doku, tabela, el', 'İnsan · çevresiyle birlikte', 'Hareket · yandan kayma ya da takip', 'Kapanış · gün batımı ya da geri çekilme'];
const yeniId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function listeEkle(ad) { ad = ad.trim(); if (!ad) return; LISTE.push({ id: yeniId(), ad, ok: false }); yaz('cekim:liste', LISTE); }
function listeCiz() {
  const biten = LISTE.filter(x => x.ok).length;
  $('listeSay').textContent = `${biten} / ${LISTE.length}`;
  $('listeYer').innerHTML = `<b>${esc(aktifYer().ad)}</b> · dokun, işaretle · Hareketler'den de eklenir`;
  $('cListe').innerHTML = LISTE.length
    ? LISTE.map(x => `<div class="cl${x.ok ? ' ok' : ''}"><button class="ch" data-li="${x.id}"><i class="kut">${IK.tik}</i><span>${esc(x.ad)}</span></button><button class="sil" data-lsil="${x.id}" aria-label="Sil">✕</button></div>`).join('')
    : '<div class="bosk">Liste boş. Aşağıdan plan yaz ya da hazır listeyi ekle.</div>';
  $('bitenBtn').hidden = !biten;
  $('kListe').innerHTML = KAYIT.length
    ? KAYIT.map(x => `<div class="cl"><button class="ch" data-ka="${x.id}"><span>${esc(x.baslik)}<small>${esc(x.ozet)}</small><small>${esc(x.alt)}</small></span></button><button class="sil" data-ksil="${x.id}" aria-label="Sil">✕</button></div>`).join('')
    : '<div class="bosk">Çekim ekranındaki sonuç kartında <b>Kaydet</b>\'e bas, ayar burada durur.</div>';
}
const AYAR_KEY = ['cihaz', 'mod', 'konuF', 'hareket', 'konuV', 'mr', 'profil', 'dhiz', 'iKonu', 'iApp', 'iHiz', 'bmHiz', 'isik'];
const CIHAZ_AD = { drone: 'Mini 3 Pro', kamera: 'A7 IV', iphone: 'iPhone 11' };
function ayarKaydet() {
  if (!SONUC || !S.cihaz) return;
  const t = son.t, p = parca(t), duz = s => s.replace(/<[^>]+>/g, '');
  const ayar = {}; AYAR_KEY.forEach(k => { ayar[k] = S[k]; });
  ayar.isik = document.querySelector('#akis [data-k=isik].on')?.dataset.v || S.isik;
  KAYIT.unshift({ id: yeniId(), baslik: `${CIHAZ_AD[S.cihaz]} · ${duz(SONUC.baslik)}`, ozet: SONUC.kutular.map(([a, d]) => `${a} ${duz(String(d))}`).join(' · '), alt: `${aktifYer().ad} · ${p.g}.${iki(p.m + 1)} ${hm(t)}`, ayar });
  KAYIT = KAYIT.slice(0, 30); yaz('cekim:kayit', KAYIT);
  const b = $('kaydetBtn'); b.classList.add('ok'); b.innerHTML = IK.tik; b.setAttribute('aria-label', 'Kaydedildi');
}
$('s-liste').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.li) { const x = LISTE.find(x => x.id === b.dataset.li); if (x) x.ok = !x.ok; yaz('cekim:liste', LISTE); listeCiz(); }
  else if (b.dataset.lsil) { LISTE = LISTE.filter(x => x.id !== b.dataset.lsil); yaz('cekim:liste', LISTE); listeCiz(); }
  else if (b.dataset.ksil) { KAYIT = KAYIT.filter(x => x.id !== b.dataset.ksil); yaz('cekim:kayit', KAYIT); listeCiz(); }
  else if (b.dataset.ka) { const x = KAYIT.find(x => x.id === b.dataset.ka); if (x) { Object.assign(S, x.ayar); kaydet(); ciz(); location.hash = '#cekim'; } }
  else if (b.id === 'hazirBtn') { HAZIR.forEach(listeEkle); listeCiz(); }
  else if (b.id === 'bitenBtn') { LISTE = LISTE.filter(x => !x.ok); yaz('cekim:liste', LISTE); listeCiz(); }
});
$('listeForm').addEventListener('submit', e => { e.preventDefault(); listeEkle($('listeIn').value); $('listeIn').value = ''; listeCiz(); });

/* araclar.js için köprü */
window.CA = { get son() { return son; }, get S() { return S; }, aktifYer, gunes, hm, parca, yon, paneliAc, YON_KISA };

/* açılış */
{ const q = new URLSearchParams(location.search).get('cihaz'); if (['drone', 'kamera', 'iphone'].includes(q)) S.cihaz = q; }
hareketlerCiz();
eskiPlaniSil();
ciz();
sekmeGoster();
let gizlendi = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { gizlendi = Date.now(); return; }
  if (gizlendi && Date.now() - gizlendi > 15 * 6e4 && eskiPlaniSil()) ciz();
});
if (S.yer === 'gps') gpsAl();
havaAl();
setInterval(() => { if (!S.tarih && !S.saat) ciz(); }, 60000);
addEventListener('online', () => havaAl(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden) { ciz(); havaAl(); } });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  /* yeni sürüm: uygulamaya her dönüşte kontrol et, yeni sürüm devreye girince sayfayı bir kez yenile */
  const ilkKontrol = !!navigator.serviceWorker.controller;
  let yenilendi = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (ilkKontrol && !yenilendi) { yenilendi = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
}
