// ==========================================
// BATEOLIVE STANDALONE - JS MODULE (versione per uso esterno al TPL)
// Mappa live dei mezzi ACTV, GPS personale con velocità, bussola e orologio, rewind dello storico.
// Nessun accesso e nessun navigatore di turno: il nome della barca si imposta dal tasto "nave" e resta salvato
// su questo dispositivo.
// Grafica: tema chiaro/scuro (segue il sistema, o il tasto sole/luna), tasto + per i pulsanti, pannelli unità/fermate.
// ==========================================

const API_URL = 'https://bateolivebe.homeserver.foo'; // backend BateoLive (cartella BateoLive-backend)

// ---------- Limiti di velocità nei canali (da /api/limiti/<profilo>, vedi limiti.js del backend) ----------
// Il confronto posizione/canale si fa qui, a ogni punto GPS: nessuna richiesta al server oltre al download iniziale.
const LIMITI_PROFILO = 'normale';   // 'normale' = limiti ordinari, 'actv' = limiti in deroga per ACTV
let bvLimitiDati = null; // dati grezzi dei limiti: servono anche alle etichette dei nomi dei canali
let bvLimiti = null, bvLimitiInCorso = false, bvLimitiTentativo = 0, bvLimiteMostrato = null;

function bvLimitiCostruisci(dati) {
    const CELLA = 0.01; // gradi (~1 km): la griglia riduce i poligoni da controllare a pochi
    const inAnello = (x, y, a) => {
        let dentro = false;
        for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
            const xi = a[i][0], yi = a[i][1], xj = a[j][0], yj = a[j][1];
            if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
        }
        return dentro;
    };
    const inPoligono = (x, y, p) => { if (!inAnello(x, y, p[0])) return false; for (let k = 1; k < p.length; k++) if (inAnello(x, y, p[k])) return false; return true; };
    const parti = [], griglia = new Map();
    for (const c of (dati && dati.canali) || []) for (const poly of c.g) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of poly[0]) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
        const idx = parti.push({ b: [x0, y0, x1, y1], poly, v: c.v, n: c.n }) - 1;
        for (let ix = Math.floor(x0 / CELLA); ix <= Math.floor(x1 / CELLA); ix++)
            for (let iy = Math.floor(y0 / CELLA); iy <= Math.floor(y1 / CELLA); iy++) {
                const k = ix + ',' + iy;
                (griglia.get(k) || griglia.set(k, []).get(k)).push(idx);
            }
    }
    const alla = (lat, lon) => {
        const cand = griglia.get(Math.floor(lon / CELLA) + ',' + Math.floor(lat / CELLA));
        if (!cand) return null;
        let meglio = null, senzaLimite = null;
        for (const i of cand) {
            const p = parti[i];
            if (lon < p.b[0] || lon > p.b[2] || lat < p.b[1] || lat > p.b[3] || !inPoligono(lon, lat, p.poly)) continue;
            if (p.v <= 0) { if (!senzaLimite) senzaLimite = { limite: 0, nome: p.n }; continue; } // tratto senza limite nel dato: si tiene solo il nome
            if (!meglio || p.v < meglio.limite) meglio = { limite: p.v, nome: p.n }; // tratti sovrapposti: vale il limite più basso
        }
        return meglio || senzaLimite;
    };
    // con il GPS ogni tanto si esce per un attimo dal canale (rive, precisione): per 10 s resta l'ultimo limite noto
    let ultimo = null, ultimoT = 0;
    return { stabile(lat, lon, adesso) {
        const r = alla(lat, lon);
        if (r) { ultimo = r; ultimoT = adesso; return r; }
        return ultimo && adesso - ultimoT < 10000 ? ultimo : null;
    } };
}

function caricaLimitiVelocita() {
    if (bvLimiti || bvLimitiInCorso || Date.now() - bvLimitiTentativo < 60000) return; // se fallisce, riprova al massimo una volta al minuto
    bvLimitiInCorso = true; bvLimitiTentativo = Date.now();
    fetch(API_URL + '/api/limiti/' + LIMITI_PROFILO)
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(d => { bvLimitiDati = d; bvLimiti = bvLimitiCostruisci(d); })
        .catch(e => console.warn('Limiti di velocità non disponibili:', e.message))
        .finally(() => { bvLimitiInCorso = false; });
}

function aggiornaLimiteVelocita(lat, lon, now) {
    const coord = document.getElementById('bv-coord');
    if (coord) coord.textContent = Math.abs(lat).toFixed(5) + '° ' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lon).toFixed(5) + '° ' + (lon >= 0 ? 'E' : 'W');
    const el = document.getElementById('bv-limite'), nomeEl = document.getElementById('bv-canale');
    if (!el || !nomeEl) return;
    if (!bvLimiti) { caricaLimitiVelocita(); return; }
    const r = bvLimiti.stabile(lat, lon, now);
    const v = r && r.limite > 0 ? r.limite : null;   // 0 = nel dato non c'è un limite: niente cartello
    const nome = r ? r.nome : '';
    const chiave = v + '|' + nome;
    if (chiave === bvLimiteMostrato) return;
    bvLimiteMostrato = chiave;
    if (v === null) { el.hidden = true; el.textContent = ''; el.removeAttribute('title'); }
    else { el.textContent = String(v); el.title = 'Limite di velocità' + (nome ? ' · ' + nome : ''); el.hidden = false; }
    nomeEl.textContent = nome;
    nomeEl.hidden = !nome;
}

function azzeraLimiteVelocita() {
    bvLimiteMostrato = null;
    for (const id of ['bv-limite', 'bv-canale', 'bv-coord']) {
        const e = document.getElementById(id);
        if (e) { e.textContent = ''; if (id !== 'bv-coord') e.hidden = true; }
    }
}

let globalBoats = [];
// Posizioni simulate dall'orario (corse non rilevate dal GPS): disattivate di base, la scelta resta salvata
let bvMostraSimulate = (() => { try { return localStorage.getItem('bv_mostra_simulate') === '1'; } catch (e) { return false; } })();
let globalStops = [];
let map = null;
let oms = null;
let boatMarkers = {};
let otherUsersMarkers = {};
let userMarker = null;
let filtroMezzi = { nav: { off: false, nascoste: new Set() }, bus: { off: false, nascoste: new Set() } }; // filtro per categoria: interruttore generale + linee nascoste
let fetchInterval = null;
let mapDepsLoaded = false;
let activeSelection = null;
// Telecamere in diretta (elenco dal server, solo visione)
let webcams = [];
const webcamMarkers = {};
// Nomi unità (normalizzati) inseriti manualmente da altri utenti: le unità ACTV corrispondenti vengono nascoste
let hiddenActvUnitNames = new Set();

// Livelli Mappa e Stile
let bvTemaScuroAttivo = false;   // flavor attualmente usato dalla mappa vettoriale
let currentMapMode = 0; // 0: Base, 1: Satellitare

// Opzioni della mappa (finestra "Stile mappa"): salvate sul dispositivo e riapplicate alle aperture successive.
// Nessun account in questa versione: le opzioni sono uguali per tutti e "Info briccole" è spenta di base.
const BV_OPZ_CHIAVE = 'bv_opzioni_mappa';
const BV_OPZ_DEFAULT = { nautico: true, cam: true, canali: false, briccole: false };
const opzMappa = (() => {
    let o = {};
    try { o = JSON.parse(localStorage.getItem(BV_OPZ_CHIAVE) || '{}') || {}; } catch (e) { /* si parte dai valori di base */ }
    const r = {};
    for (const k of Object.keys(BV_OPZ_DEFAULT)) r[k] = typeof o[k] === 'boolean' ? o[k] : BV_OPZ_DEFAULT[k];
    return r;
})();

// Segnali (briccole): elenco dal server (data/segnali.json), solo visione. Si modificano dalla versione completa di BateoLive.
let segnali = [];
let segnaliCaricati = false;
let segnaliInCaricamento = false;

// Variabili GPS, Identità e Unità Personalizzata
let watchId = null;
let speedHistory = [];
const SMOOTHING_WINDOW_MS = 2000;
let lastValidHeading = null;
let currentUserId = null;
let customUnitName = '';

// Identità locale: nome della barca e id anonimo sono salvati sul dispositivo (mai nome o dati personali dell'utente)
const LS_UNIT_NAME = 'bv_custom_unit';
const LS_USER_ID = 'bv_user_id';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage non disponibile: si va avanti senza */ } };

function caricaIdentitaLocale() {
    customUnitName = (lsGet(LS_UNIT_NAME) || '').trim();
    let id = lsGet(LS_USER_ID);
    if (!id) {
        id = 'user_' + Math.random().toString(36).slice(2, 11);
        lsSet(LS_USER_ID, id);
    }
    currentUserId = id;
}

// Variabili Controllo Vista Mappa
let followUser = false; 
let courseUp = false;

// Modalità Rewind (replay dello storico): vedi sezione REWIND in fondo al file
const rewind = {
    attivo: false, apertura: false, giorni: new Map(), date: null, min: 0, max: 0, t: 0,
    playing: false, speed: 10, speedIdx: 3, dragging: false, editing: false,
    boats: new Map(), markers: {}, layer: null, nVisibili: 0,
    loaded: new Set(), loading: new Set(), pending: 0, sessione: 0, errore: false,
    raf: null, lastTs: 0, lastDraw: 0, lastPota: 0, dirty: true, dt: null,
    cal: { y: 0, m: 0 }
};

const ACTV_COLORS = {
    '1': { bg: '#ffffff', text: '#000000', border: '#000000' },
    '2': { bg: '#e3001b', text: '#ffffff', border: '#e3001b' },
    '2/': { bg: '#e3001b', text: '#ffffff', border: '#e3001b' },
    '3': { bg: '#ff8c00', text: '#000000', border: '#ff8c00' },
    '4.1': { bg: '#bd429b', text: '#ffffff', border: '#bd429b' },
    '4.2': { bg: '#bd429b', text: '#ffffff', border: '#bd429b' },
    '5.1': { bg: '#60b9a6', text: '#000000', border: '#60b9a6' },
    '5.2': { bg: '#60b9a6', text: '#000000', border: '#60b9a6' },
    '6': { bg: '#0070bc', text: '#ffffff', border: '#0070bc' },
    '7': { bg: '#008b54', text: '#ffffff', border: '#008b54' },
    '8': { bg: '#6d4c41', text: '#ffffff', border: '#6d4c41' },
    '9': { bg: '#797b3a', text: '#ffffff', border: '#797b3a' },
    '10': { bg: '#00c1d5', text: '#000000', border: '#00c1d5' },
    '11': { bg: '#f49ab4', text: '#000000', border: '#f49ab4' },
    '12': { bg: '#fced22', text: '#000000', border: '#fced22' },
    '13': { bg: '#583f99', text: '#ffffff', border: '#583f99' },
    '14': { bg: '#f36e21', text: '#000000', border: '#f36e21' },
    '15': { bg: '#fced22', text: '#e3001b', border: '#e3001b' },
    '17': { bg: '#8a8c8e', text: '#ffffff', border: '#8a8c8e' },
    '18': { bg: '#fced22', text: '#000000', border: '#e3001b' },
    '20': { bg: '#cbb3d5', text: '#000000', border: '#cbb3d5' },
    '22': { bg: '#c4d82d', text: '#006600', border: '#006600' },
    'N':  { bg: '#1c355e', text: '#ffffff', border: '#1c355e' },
    'NMU':  { bg: '#1c355e', text: '#ffffff', border: '#1c355e' },
    'NLN':  { bg: '#1c355e', text: '#ffffff', border: '#1c355e' },
    'SA': { bg: '#ff7000', text: '#000000', border: '#ff7000' }
 };

function getLineColors(lineId) {
    if (lineId === '-') return { bg: '#000000', text: '#ffffff', border: '#ffffff' };
    return ACTV_COLORS[lineId] || { bg: '#888888', text: '#ffffff', border: '#888888' };
}

const loadScript = (src) => new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
});

// ---- Statistiche Umami: il tracker parte solo quando si apre questo modulo ----
// ogni apertura viene registrata come pagina virtuale con un URL proprio del modulo.
const UMAMI_SRC = 'https://bateolivebe.homeserver.foo/stats/script.js';
const UMAMI_ID = '2b1a80cf-f9e6-4173-9ff3-0c1adefe19e3';
const UMAMI_HOST = 'https://bateolivebe.homeserver.foo/stats';

function tracciaApertura(urlVirtuale, titolo) {
    const invia = () => window.umami && window.umami.track((p) => ({ ...p, url: urlVirtuale, title: titolo }));
    try {
        if (window.umami) { invia(); return; }
        const esistente = document.querySelector(`script[src="${UMAMI_SRC}"]`);
        if (esistente) { esistente.addEventListener('load', invia); return; }
        const s = document.createElement('script');
        s.defer = true;
        s.src = UMAMI_SRC;
        s.dataset.websiteId = UMAMI_ID;
        s.dataset.hostUrl = UMAMI_HOST;
        s.dataset.autoTrack = 'false';
        s.onload = invia;
        document.head.appendChild(s);
    } catch (e) { /* il tracciamento non deve mai rompere l'app */ }
}

// ==========================================
// MAPLIBRE GL: stili della mappa, helper e marker
// ==========================================
// MapLibre (tile da 512 px) ha lo zoom pari a quello di Leaflet meno 1. Per non toccare tutte le soglie
// BV_ZOOM_* e i calcoli in metri, il resto del file ragiona ancora in "zoom Leaflet": bvZoom() e bvVaiA()
// fanno la conversione.
const BV_ZOFF = 1;
const BV_PMTILES_URL = `${API_URL}/tiles/actv_venezia.pmtiles`;
const BV_OFM_STILE_CHIARO = 'https://tiles.openfreemap.org/styles/liberty';
const BV_OFM_STILE_SCURO = 'https://tiles.openfreemap.org/styles/dark';
// font e sprite degli stili Protomaps (per ora dal CDN di Protomaps; si possono ospitare sul backend)
const BV_PROTOMAPS_ASSETS = 'https://protomaps.github.io/basemaps-assets';

let bvSorgenteBase = 'pmtiles';                 // 'pmtiles' (archivio sul backend) oppure 'ofm' (OpenFreeMap)
const bvFallback = { pmtiles: false, ofm: false };   // true = sorgente risultata irraggiungibile in questa sessione
const bvOfmStili = {};                          // cache degli stili OpenFreeMap scaricati
const bvErroriSorgente = { protomaps: 0, openmaptiles: 0 };
let bvStileToken = 0;

function bvGeoVuoto() { return { type: 'FeatureCollection', features: [] }; }
// dati dei layer vettoriali sopra la mappa (fermate bus, rotta): restano qui e rientrano in ogni nuovo stile
const bvGeo = { fermate: bvGeoVuoto(), rotta: bvGeoVuoto() };

function bvImpostaGeo(chiave, fc) {
    bvGeo[chiave] = fc || bvGeoVuoto();
    const src = map && map.getSource && map.getSource('bv-' + chiave);
    if (src) src.setData(bvGeo[chiave]);
}

// ---- helper di zoom, spostamento e riquadro visibile (in "zoom Leaflet")
function bvZoom() { return map.getZoom() + BV_ZOFF; }
function bvZoomMax() { return map.getMaxZoom() + BV_ZOFF; }
function bvZoomMin() { return map.getMinZoom() + BV_ZOFF; }

// p: [lat, lon] oppure {lat, lng}; zoom (opzionale) in zoom Leaflet; bearing (opzionale) in gradi
function bvVaiA(p, zoom, bearing) {
    if (!map) return;
    const o = { center: Array.isArray(p) ? [p[1], p[0]] : [p.lng !== undefined ? p.lng : p.lon, p.lat], duration: 250, essential: true };
    if (typeof zoom === 'number') o.zoom = Math.min(bvZoomMax(), Math.max(bvZoomMin(), zoom)) - BV_ZOFF;
    if (typeof bearing === 'number') o.bearing = bearing;
    map.easeTo(o);
}

// Riquadro visibile allargato di "pad" (0,25 = 25% per lato), come getBounds().pad() di Leaflet
function bvRiquadro(pad) {
    const b = map.getBounds();
    const w = b.getEast() - b.getWest(), h = b.getNorth() - b.getSouth();
    const o = { s: b.getSouth() - h * pad, n: b.getNorth() + h * pad, w: b.getWest() - w * pad, e: b.getEast() + w * pad };
    return {
        contains(p) {
            const lat = Array.isArray(p) ? p[0] : p.lat;
            const lon = Array.isArray(p) ? p[1] : (p.lng !== undefined ? p.lng : p.lon);
            return lat >= o.s && lat <= o.n && lon >= o.w && lon <= o.e;
        }
    };
}

// ---- stili: archivio PMTiles (Protomaps), OpenFreeMap, satellite
function bvStileSfondo(scuro) {
    return { version: 8, sources: {}, layers: [{ id: 'bv-sfondo', type: 'background', paint: { 'background-color': scuro ? '#0f1a26' : '#cfe3f0' } }] };
}

function bvStileSatellite() {
    return {
        version: 8,
        sources: { 'bv-sat': { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19 } },
        layers: [{ id: 'bv-sat', type: 'raster', source: 'bv-sat' }]
    };
}

function bvStilePmtiles(scuro) {
    if (!(window.maplibregl && window.pmtiles && window.basemaps)) return null;
    try {
        const flavor = scuro ? 'dark' : 'light';
        return {
            version: 8,
            glyphs: `${BV_PROTOMAPS_ASSETS}/fonts/{fontstack}/{range}.pbf`,
            sprite: `${BV_PROTOMAPS_ASSETS}/sprites/v4/${flavor}`,
            sources: { protomaps: { type: 'vector', url: 'pmtiles://' + BV_PMTILES_URL } },
            layers: basemaps.layers('protomaps', basemaps.namedFlavor(flavor), { lang: 'it' })
        };
    } catch (e) { return null; }
}

async function bvStileOfm(scuro) {
    const url = scuro ? BV_OFM_STILE_SCURO : BV_OFM_STILE_CHIARO;
    if (!bvOfmStili[url]) {
        const r = await fetch(url);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        bvOfmStili[url] = await r.json();
    }
    return JSON.parse(JSON.stringify(bvOfmStili[url]));
}

// Stile completo: mappa base (o satellite) + nautico + layer vettoriali di BateoLive
async function bvCostruisciStile() {
    const scuro = bvTemaScuroAttivo;
    let stile = null;
    if (currentMapMode === 1) {
        stile = bvStileSatellite();
    } else {
        const ordine = bvSorgenteBase === 'ofm' ? ['ofm', 'pmtiles'] : ['pmtiles', 'ofm'];
        for (const s of ordine) {
            if (stile) break;
            if (bvFallback[s]) continue;
            try { stile = s === 'pmtiles' ? bvStilePmtiles(scuro) : await bvStileOfm(scuro); } catch (e) { stile = null; }
            if (stile) bvSorgenteBase = s;
        }
    }
    if (!stile) stile = bvStileSfondo(scuro);   // niente rete e niente archivio: sfondo piatto, i mezzi si vedono comunque

    stile.sources['bv-nautico'] = { type: 'raster', tiles: ['https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 18 };
    stile.layers.push({ id: 'bv-nautico', type: 'raster', source: 'bv-nautico', layout: { visibility: opzMappa.nautico ? 'visible' : 'none' } });

    /*BV_STILE_EXTRA*/
    stile.sources['bv-fermate'] = { type: 'geojson', data: bvGeo.fermate };
    stile.layers.push({
        id: 'bv-fermate-bus', type: 'circle', source: 'bv-fermate',
        paint: { 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#E31E24' }
    });
    return stile;
}

function bvAggiornaNautico() {
    try {
        if (map && map.getLayer('bv-nautico')) map.setLayoutProperty('bv-nautico', 'visibility', opzMappa.nautico ? 'visible' : 'none');
    } catch (e) { /* lo stile si sta ancora caricando: lo riapplica bvApplicaStile */ }
}

// Ricostruisce e applica lo stile (cambio tema, cambio base/satellite, fallback di sorgente)
async function bvApplicaStile() {
    if (!map) return;
    const tok = ++bvStileToken;
    const stile = await bvCostruisciStile();
    if (!map || tok !== bvStileToken) return;   // nel frattempo è partita un'altra richiesta
    map.setStyle(stile, { diff: false });
    map.once('style.load', () => {
        for (const k of Object.keys(bvGeo)) { const s = map.getSource('bv-' + k); if (s) s.setData(bvGeo[k]); }
        bvAggiornaNautico();
    });
}

// Se una sorgente della base non risponde per 3 tile di fila si passa all'altra (PMTiles <-> OpenFreeMap)
function bvErroreMappa(e) {
    if (!e || !navigator.onLine || currentMapMode !== 0) return;
    const id = e.sourceId;
    if (!(id in bvErroriSorgente)) return;
    if (++bvErroriSorgente[id] < 3) return;
    bvErroriSorgente[id] = 0;
    if (id === 'protomaps' && bvSorgenteBase === 'pmtiles' && !bvFallback.pmtiles) {
        bvFallback.pmtiles = true; bvSorgenteBase = 'ofm'; bvApplicaStile();
    } else if (id === 'openmaptiles' && bvSorgenteBase === 'ofm' && !bvFallback.ofm) {
        bvFallback.ofm = true; bvSorgenteBase = 'pmtiles'; bvApplicaStile();
    }
}
function bvTileCaricata(e) {
    if (e && e.dataType === 'source' && e.tile) { bvErroriSorgente.protomaps = 0; bvErroriSorgente.openmaptiles = 0; }
}

// ---- Marker e gruppi: stessa interfaccia usata finora (addTo, setLatLng, setIcon, bindPopup, on...), ma sopra MapLibre
const BvGL = (() => {
    const lngLat = (p) => Array.isArray(p) ? [p[1], p[0]] : [p.lng !== undefined ? p.lng : p.lon, p.lat];

    function divIcon(o) {
        return { html: o.html || '', className: o.className || '', iconSize: o.iconSize || [12, 12], iconAnchor: o.iconAnchor || null };
    }

    class Marker {
        constructor(p, o = {}) {
            this._o = o;
            this._map = null;
            this._group = null;
            this._popup = null;
            this._h = {};
            this._html = null;
            this._cls = [];
            this._off = [0, 0];
            this._h2 = 12;
            this._trascinato = false;
            this._el = document.createElement('div');
            const el = this._el;
            this.options = { get title() { return el.title; }, set title(v) { el.title = v; } };
            if (o.interactive === false) this._el.style.pointerEvents = 'none';
            else this._el.style.cursor = o.draggable ? 'grab' : 'pointer';
            if (o.title) this._el.title = o.title;
            if (o.zIndexOffset !== undefined) this._el.style.zIndex = String(1000 + o.zIndexOffset);
            this._m = new maplibregl.Marker({
                element: this._el,
                anchor: 'center',
                draggable: !!o.draggable,
                // mapAligned: il marker ruota con la mappa (frecce GPS: la direzione è quella geografica)
                rotationAlignment: o.mapAligned ? 'map' : 'viewport',
                pitchAlignment: 'viewport'
            }).setLngLat(lngLat(p));
            this.setIcon(o.icon || divIcon({}));
            if (o.draggable) {
                this._m.on('dragstart', () => { this._trascinato = true; });
                this._m.on('dragend', () => { setTimeout(() => { this._trascinato = false; }, 0); });
            }
        }
        // attiva/disattiva il trascinamento a marker già creato (come marker.dragging di Leaflet)
        get dragging() {
            return {
                enable: () => { this._m.setDraggable(true); if (this._el.style.pointerEvents !== 'none') this._el.style.cursor = 'grab'; },
                disable: () => { this._m.setDraggable(false); if (this._el.style.pointerEvents !== 'none') this._el.style.cursor = 'pointer'; }
            };
        }
        setIcon(icon) {
            const [w, h] = icon.iconSize;
            const a = icon.iconAnchor || [w / 2, h / 2];
            const el = this._el;
            if (this._html !== icon.html) { el.innerHTML = icon.html; this._html = icon.html; }
            this._cls.forEach(c => el.classList.remove(c));
            this._cls = String(icon.className || '').split(/\s+/).filter(Boolean);
            this._cls.forEach(c => el.classList.add(c));
            el.style.width = w + 'px';
            el.style.height = h + 'px';
            // il punto "iconAnchor" dell'icona sta sulla coordinata: il centro dell'elemento si sposta di conseguenza
            this._off = [w / 2 - a[0], h / 2 - a[1]];
            this._h2 = h / 2;
            this._m.setOffset(this._off);
            return this;
        }
        addTo(t) {
            if (t && t._isGroup) t.addLayer(this); else this._attach(t);
            return this;
        }
        _attach(mappa) {
            if (this._map) return;
            this._map = mappa;
            this._m.addTo(mappa);
        }
        _detach() {
            if (!this._map) return;
            this._m.remove();
            this._map = null;
        }
        remove() {
            if (this._group) this._group._items.delete(this);
            this._group = null;
            this._detach();
            return this;
        }
        setLatLng(p) { this._m.setLngLat(lngLat(p)); return this; }
        getLatLng() { const p = this._m.getLngLat(); return { lat: p.lat, lng: p.lng }; }
        on(ev, fn) {
            let h;
            if (ev === 'click') {
                h = (e) => { if (this._trascinato) return; fn.call(this, e); };
                this._el.addEventListener('click', h);
            } else {
                h = fn;
                this._m.on(ev, h);
            }
            (this._h[ev] = this._h[ev] || []).push(h);
            return this;
        }
        off(ev) {
            (this._h[ev] || []).forEach(h => { if (ev === 'click') this._el.removeEventListener('click', h); else this._m.off(ev, h); });
            this._h[ev] = [];
            return this;
        }
        bindPopup(html) {
            if (!this._popup) {
                this._popup = new maplibregl.Popup({ offset: [this._off[0], this._off[1] - this._h2], closeButton: true, maxWidth: '260px' });
                this._m.setPopup(this._popup);
            }
            this._popup.setHTML(html);
            return this;
        }
        getPopup() {
            const p = this._popup;
            return p ? { setContent: (html) => { p.setHTML(html); } } : null;
        }
        unbindPopup() {
            if (this._popup) { this._m.setPopup(null); this._popup.remove(); this._popup = null; }
            return this;
        }
    }

    function marker(p, o) { return new Marker(p, o); }

    function layerGroup() {
        const g = {
            _isGroup: true,
            _items: new Set(),
            _map: null,
            addTo(m) { g._map = m; g._items.forEach(i => i._attach(m)); return g; },
            addLayer(i) { g._items.add(i); i._group = g; if (g._map) i._attach(g._map); return g; },
            removeLayer(i) { g._items.delete(i); i._group = null; i._detach(); return g; },
            clearLayers() { g._items.forEach(i => { i._group = null; i._detach(); }); g._items.clear(); return g; },
            remove() { g._items.forEach(i => i._detach()); g._map = null; return g; },
            getLayers() { return [...g._items]; }
        };
        return g;
    }

    return { divIcon, marker, layerGroup };
})();

// Spiderfier (marker sovrapposti che si aprono a ventaglio): su MapLibre non esiste, da rifare.
// I punti di aggancio (addMarker/removeMarker) restano nel codice e per ora non fanno nulla.
const bvSpiderfierVuoto = { addMarker() {}, removeMarker() {} };

async function loadMapDependencies() {
    if (mapDepsLoaded) return;
    if (!document.getElementById('maplibre-css')) {
        const css = document.createElement('link');
        css.id = 'maplibre-css';
        css.rel = 'stylesheet';
        css.href = 'https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.css';
        document.head.appendChild(css);
    }
    await loadScript('https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.js');
    // archivio PMTiles sul backend: se le librerie non si caricano si usa OpenFreeMap
    try {
        await loadScript('https://unpkg.com/pmtiles@4.5.0/dist/pmtiles.js');
        await loadScript('https://unpkg.com/@protomaps/basemaps@5.7.2/dist/basemaps.js');
        if (!window.bvPmtilesProtocollo) {
            window.bvPmtilesProtocollo = new pmtiles.Protocol();
            maplibregl.addProtocol('pmtiles', window.bvPmtilesProtocollo.tile);
        }
    } catch (e) { /* fallback OpenFreeMap */ }
    mapDepsLoaded = true;
}

// ==========================================
// INIEZIONE UI Mappa Completa
// ==========================================
export function initUIBateoLive() {
    if (document.getElementById('modal-bateolive-main')) return;

    const uiHTML = `
    <style>
        /* ---------- Tema: usa le stesse variabili dell'app (come dashboard), chiaro/scuro automatico ---------- */
        #modal-bateolive-main {
            --bv-surface: #ffffff;
            --bv-glass: var(--bv-surface);
            --bv-text: #1e293b;
            --bv-muted: #64748b;
            --bv-border: #e2e8f0;
            --bv-primary: #00529b;
            --bv-danger: #dc3545;
            --bv-ok: #28a745;
            --bv-ok-t: #15803d;
            --bv-bad-t: #b42318;
            --bv-warn-t: #b45309;
            --bv-fill: rgba(128, 128, 128, 0.08);
            --bv-fill-2: rgba(128, 128, 128, 0.16);
            --bv-tint: rgba(0, 82, 155, 0.1);
            --bv-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
            --bv-radius: 14px;
            --bv-sea: #aad3df;
        }
        @supports (color: color-mix(in srgb, red, blue)) {
            #modal-bateolive-main {
                --bv-glass: color-mix(in srgb, var(--bv-surface) 92%, transparent);
                --bv-tint: color-mix(in srgb, var(--bv-primary) 12%, transparent);
            }
        }
        #modal-bateolive-main.bv-dark {
            color-scheme: dark;
            --bv-ok-t: #4ade80;
            --bv-bad-t: #ff7b72;
            --bv-warn-t: #fbbf24;
            --bv-shadow: 0 4px 18px rgba(0, 0, 0, 0.55);
            --bv-sea: #1b2733;
        }

        /* Tema scuro: segue il sistema oppure il tasto sole/luna (solo per la sessione) */
        #modal-bateolive-main.bv-dark { color-scheme: dark; --bv-surface: #1c2430; --bv-text: #e8edf3; --bv-muted: #9aa7b8; --bv-border: #334155; --bv-primary: #3b82f6; --bv-danger: #ef4444; --bv-ok: #22c55e; }
        .bv-fab-tema i.swap { animation: bv-tema-swap 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.2); }
        @keyframes bv-tema-swap {
            0% { transform: rotate(-90deg) scale(0.3); opacity: 0; }
            100% { transform: none; opacity: 1; }
        }

        #modal-bateolive-main { position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 9999; background: var(--bv-surface); color: var(--bv-text); display: none; flex-direction: column; font-family: inherit; overflow: hidden; }
        #modal-bateolive-main button, #modal-bateolive-main input { font-family: inherit; }
        #modal-bateolive-main button:focus-visible { outline: 2px solid var(--bv-primary); outline-offset: 2px; }

        #bv-map-wrapper { flex-grow: 1; position: relative; overflow: hidden; background: var(--bv-sea); z-index: 1; }
        #bv-map { width: 100%; height: 100%; position: absolute; top: 0; left: 0; z-index: 1; background: var(--bv-sea); font-family: inherit; }

        /* Popup MapLibre (altri utenti) */
        #modal-bateolive-main .maplibregl-popup { z-index: 5000; }
        #modal-bateolive-main .maplibregl-popup-content { background: var(--bv-surface); color: var(--bv-text); box-shadow: var(--bv-shadow); padding: 10px 14px; font-size: 13px; line-height: 1.4; border-radius: 12px; }
        #modal-bateolive-main .maplibregl-popup-anchor-bottom .maplibregl-popup-tip, #modal-bateolive-main .maplibregl-popup-anchor-bottom-left .maplibregl-popup-tip, #modal-bateolive-main .maplibregl-popup-anchor-bottom-right .maplibregl-popup-tip { border-top-color: var(--bv-surface); }
        #modal-bateolive-main .maplibregl-popup-anchor-top .maplibregl-popup-tip, #modal-bateolive-main .maplibregl-popup-anchor-top-left .maplibregl-popup-tip, #modal-bateolive-main .maplibregl-popup-anchor-top-right .maplibregl-popup-tip { border-bottom-color: var(--bv-surface); }
        #modal-bateolive-main .maplibregl-popup-anchor-left .maplibregl-popup-tip { border-right-color: var(--bv-surface); }
        #modal-bateolive-main .maplibregl-popup-anchor-right .maplibregl-popup-tip { border-left-color: var(--bv-surface); }
        #modal-bateolive-main .maplibregl-popup-close-button { color: var(--bv-muted); }

        /* Marker */
        .bv-boat-icon { border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 11px; box-shadow: 0 2px 8px rgba(0,0,0,0.45); cursor: pointer; transform: rotate(var(--marker-rotation, 0deg)); transition: transform 0.2s linear, scale 0.2s ease; }
        .bv-boat-icon:hover { scale: 1.15; }
        /* Mezzi live: goccia (battelli) e pillola (bus). La forma ruota verso la direzione di marcia (--h), il numero di linea resta dritto.
           Con la mappa ruotata (bearing di MapLibre) i marker restano dritti e la forma compensa con --bv-bearing, cosi' la direzione resta quella vera. */
        .bv-veh { position: relative; display: flex; align-items: center; justify-content: center; cursor: pointer; transform: rotate(var(--marker-rotation, 0deg)); transition: scale 0.2s ease; }
        .bv-veh:hover { scale: 1.15; }
        .bv-veh-shape { position: absolute; inset: 0; transform: rotate(calc(var(--h, 0deg) - var(--bv-bearing, 0deg))); transition: transform 0.3s linear; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.45)); }
        .bv-veh-shape svg { display: block; width: 100%; height: 100%; overflow: visible; }
        .bv-veh-sim .bv-veh-shape { filter: drop-shadow(0 0 3px rgba(47, 129, 247, 0.7)) drop-shadow(0 2px 4px rgba(0,0,0,0.45)); }
        .bv-veh-txt { position: relative; font-weight: 700; font-size: 11px; line-height: 1; pointer-events: none; }
        .bv-veh .bv-sim-badge { top: 3px; right: 3px; }
        /* Telecamere in diretta (YouTube) */
        .bv-cam-icon { width: 21px; height: 21px; box-sizing: border-box; border-radius: 50%; background: #b91c1c; color: #fff; border: 1.5px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; font-size: 9px; transform: rotate(var(--marker-rotation, 0deg)); }
        .bv-cam-badge { width: 26px; height: 26px; border-radius: 50%; background: #b91c1c; color: #fff; display: flex; align-items: center; justify-content: center; font-size: 12px; flex-shrink: 0; }
        .bv-cam-player { position: relative; width: 100%; aspect-ratio: 16 / 9; background: #000; border-radius: 12px; overflow: hidden; }
        .bv-cam-player iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
        .bv-cam-link { display: block; margin-top: 12px; text-align: center; font-size: 13px; font-weight: 600; color: var(--bv-primary); text-decoration: none; }

        /* ---------- Stile mappa e opzioni ---------- */
        .bv-modal-btn.secondario { background: transparent; color: var(--bv-text); border: 1px solid var(--bv-border); margin-top: 10px; }
        .bv-stile-scelte { display: flex; gap: 10px; margin-bottom: 14px; flex-shrink: 0; }
        .bv-stile-opz { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px 6px; border-radius: 12px; border: 2px solid var(--bv-border); background: var(--bv-fill); color: var(--bv-text); font-size: 13px; font-weight: 700; cursor: pointer; }
        .bv-stile-opz i { font-size: 20px; color: var(--bv-muted); }
        .bv-stile-opz.active { border-color: var(--bv-primary); background: var(--bv-tint); color: var(--bv-primary); }
        .bv-stile-opz.active i { color: var(--bv-primary); }
        .bv-opz { border-top: 1px solid var(--bv-border); padding-top: 4px; overflow-y: auto; min-height: 0; }
        .bv-opz > summary { cursor: pointer; padding: 10px 2px; font-size: 14px; font-weight: 700; color: var(--bv-text); list-style: none; display: flex; align-items: center; justify-content: space-between; }
        .bv-opz > summary::-webkit-details-marker { display: none; }
        .bv-opz > summary::after { content: ''; width: 7px; height: 7px; border-right: 2px solid var(--bv-muted); border-bottom: 2px solid var(--bv-muted); transform: rotate(45deg); margin: -3px 4px 0 0; transition: transform 0.2s; }
        .bv-opz[open] > summary::after { transform: rotate(-135deg); margin-top: 3px; }
        .bv-opz-riga { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 2px; font-size: 14px; color: var(--bv-text); cursor: pointer; }
        .bv-opz-dx { display: flex; align-items: center; gap: 12px; }
        .bv-opz-pdf { width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--bv-border); background: var(--bv-fill); color: var(--bv-danger); font-size: 14px; cursor: pointer; display: flex; align-items: center; justify-content: center; padding: 0; }
        .bv-opz-pdf:disabled { opacity: 0.5; }
        .bv-sw { position: relative; width: 42px; height: 24px; flex-shrink: 0; display: inline-block; }
        .bv-sw input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; z-index: 1; }
        .bv-sw i { position: absolute; inset: 0; border-radius: 12px; background: var(--bv-border); transition: background 0.2s; pointer-events: none; }
        .bv-sw i::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.3); transition: transform 0.2s; }
        .bv-sw input:checked + i { background: var(--bv-primary); }
        .bv-sw input:checked + i::after { transform: translateX(18px); }
        /* ---------- Impostazioni ---------- */
        .bv-imp-lista { overflow-y: auto; min-height: 0; border-top: 1px solid var(--bv-border); margin-top: 4px; }
        .bv-imp-riga { display: flex; align-items: center; gap: 12px; padding: 12px 2px; font-size: 14px; color: var(--bv-text); cursor: pointer; border-bottom: 1px solid var(--bv-border); -webkit-tap-highlight-color: transparent; }
        .bv-imp-riga:last-child { border-bottom: none; }
        .bv-imp-riga > i:first-child, .bv-imp-riga > svg:first-child { width: 22px; flex-shrink: 0; text-align: center; font-size: 17px; color: var(--bv-primary); }
        .bv-imp-lbl { flex: 1; font-weight: 600; }
        .bv-imp-riga .bv-sw { pointer-events: none; }
        .bv-imp-riga.active .bv-sw i { background: var(--bv-primary); }
        .bv-imp-riga.active .bv-sw i::after { transform: translateX(18px); }
        .bv-imp-freccia { color: var(--bv-muted); font-size: 12px; }
        .bv-imp-azione.active .bv-imp-lbl { color: var(--bv-primary); }

        /* ---------- Nomi dei canali ---------- */
        .bv-canale-lbl { position: absolute; left: 0; top: 0; transform: translate(-50%, -50%) rotate(var(--marker-rotation, 0deg)); white-space: nowrap; pointer-events: none; font-size: 11px; font-weight: 700; font-style: italic; color: #0b3c6e; text-shadow: 0 0 3px #fff, 0 0 3px #fff, 0 0 5px #fff, 0 0 5px #fff; }
        .bv-tiles-sat-attivo .bv-canale-lbl { color: #fff; text-shadow: 0 0 3px #000, 0 0 3px #000, 0 0 5px #000; }

        /* ---------- Segnali (briccole) ---------- */
        .bv-seg-dot-wrap { width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; cursor: pointer; }
        .bv-seg-dot { width: 13px; height: 13px; border-radius: 50%; background: #000; border: 2px solid #fff; box-sizing: border-box; box-shadow: 0 1px 4px rgba(0,0,0,0.6); }
        .bv-seg-badge { width: 26px; height: 26px; border-radius: 50%; background: #000; flex-shrink: 0; border: 2px solid #fff; box-sizing: border-box; box-shadow: 0 1px 4px rgba(0,0,0,0.4); }
        .bv-seg-riga { display: flex; justify-content: space-between; gap: 12px; padding: 11px 2px; border-bottom: 1px solid var(--bv-border); font-size: 14px; color: var(--bv-text); }
        .bv-seg-riga span { color: var(--bv-muted); }
        .bv-seg-note { margin-top: 12px; font-size: 13px; line-height: 1.45; color: var(--bv-text); white-space: pre-wrap; word-break: break-word; }
        .bv-seg-sez { margin-top: 14px; font-size: 12px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--bv-muted); }
        .bv-fab-s { font-weight: 800; font-size: 19px; line-height: 1; font-family: inherit; }
        /* Unità simulata dall'orario (non rilevata dal GPS): contorno blu e badge S */
        .bv-boat-sim { position: relative; border: 2.5px solid #2f81f7; box-shadow: 0 0 0 2px rgba(47, 129, 247, 0.35), 0 2px 8px rgba(0,0,0,0.45); }
        .bv-sim-badge { position: absolute; top: -8px; right: -8px; width: 15px; height: 15px; box-sizing: border-box; border-radius: 50%; background: #2f81f7; color: #fff; border: 1.5px solid #fff; font-size: 9px; font-weight: 800; line-height: 1; display: flex; align-items: center; justify-content: center; }
        .bv-sim-note { margin: 0 0 10px; padding: 8px 10px; border-radius: 10px; font-size: 12px; line-height: 1.4; color: var(--bv-muted); background: color-mix(in srgb, #2f81f7 12%, transparent); border: 1px solid color-mix(in srgb, #2f81f7 35%, transparent); }

        .bv-stop-icon-wrap { width: 14px; height: 14px; }
        .bv-stop-icon-inner { background: var(--bv-surface); border: 2.5px solid var(--bv-primary); border-radius: 50%; width: 14px; height: 14px; box-sizing: border-box; box-shadow: 0 1px 5px rgba(0,0,0,0.4); cursor: pointer; transition: scale 0.2s ease; }
        .bv-stop-icon-inner:hover { scale: 1.4; }

        /* Badge linea (stessi colori ACTV ovunque) */
        .bv-line-dot.bv-line-bus { min-width: 40px; padding: 0 8px; }
        .bv-line-dot { min-width: 24px; height: 24px; padding: 0 4px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; border: 2px solid; flex-shrink: 0; box-sizing: border-box; line-height: 1; }

        /* ---------- Tasti fluttuanti ---------- */
        .bv-profile-btn, .bv-fab { width: 45px; height: 45px; border-radius: 50%; background: var(--bv-glass); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border: 1px solid var(--bv-border); box-shadow: var(--bv-shadow); display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--bv-primary); transition: transform 0.2s, background 0.2s, color 0.2s; }
        .bv-profile-btn { position: absolute; top: calc(20px + env(safe-area-inset-top, 0px)); left: 20px; z-index: 3000; padding: 0; font-size: 18px; }
        #bv-rw-back { display: none; }
        #modal-bateolive-main.rewind-on #bv-rw-back { display: flex; }
        .bv-fab { font-size: 18px; }
        .bv-fab.active { background: var(--bv-primary); border-color: var(--bv-primary); color: #fff; }
        .bv-fab:hover { transform: scale(1.05); }
        .bv-fab-container { position: absolute; bottom: calc(90px + env(safe-area-inset-bottom, 0px)); left: 20px; z-index: 1000; display: flex; flex-direction: column; flex-wrap: wrap; justify-content: flex-end; max-height: calc(100% - 165px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)); gap: 15px; pointer-events: none; }
        /* Colonna tasti richiudibile: a cascata dal basso quando si apre, dall'alto quando si chiude */
        .bv-fab-container .bv-fab { pointer-events: auto; opacity: 1; transform: none; transition: transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1.15), opacity 0.22s ease, background 0.2s, color 0.2s; }
        .bv-fab-container.chiuso .bv-fab { opacity: 0; transform: translateY(26px) scale(0.5); pointer-events: none; transition: transform 0.22s ease-in, opacity 0.18s ease, background 0.2s, color 0.2s; }
        .bv-fab-container:not(.chiuso) .bv-fab:hover { transform: scale(1.05); }
        /* Etichette accanto ai tasti */
        .bv-fab-container .bv-fab { position: relative; }
        .bv-fab-lbl { display: none; position: absolute; top: 50%; left: calc(100% + 8px); transform: translateY(-50%); padding: 4px 10px; border-radius: 999px; background: var(--bv-surface); border: 1px solid var(--bv-border); box-shadow: var(--bv-shadow); color: var(--bv-text); font-size: 12px; font-weight: 700; line-height: 1.25; font-family: inherit; white-space: nowrap; max-width: min(170px, calc(50vw - 85px)); overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
        .bv-fab-container .bv-fab-lbl { display: block; }
        /* Due lati dello schermo: i tasti non stanno più in una colonna, si alternano a sinistra e a destra, sfalsati in altezza (la posizione la calcola aggiornaFabLayout) */
        .bv-fab-container.due-colonne { left: 20px; right: 20px; height: 0; display: block; }
        .bv-fab-container.due-colonne .bv-fab { position: absolute; }
        .bv-fab-container.due-colonne .bv-fab-sx { left: 0; }
        .bv-fab-container.due-colonne .bv-fab-dx { right: 0; }
        .bv-fab-container.due-colonne .bv-fab-dx .bv-fab-lbl { left: auto; right: calc(100% + 8px); }
        .bv-fab-menu { position: absolute; bottom: calc(30px + env(safe-area-inset-bottom, 0px)); left: 20px; z-index: 1000; font-size: 18px; }
        .bv-fab-menu i { transition: transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2); }
        .bv-fab-menu.active i { transform: rotate(180deg); }
        /* ---------- Tasti zoom (in basso a destra, sopra l'HUD velocità se visibile) ---------- */
        .bv-zoom { position: absolute; right: 20px; bottom: calc(30px + env(safe-area-inset-bottom, 0px)); z-index: 1000; display: flex; flex-direction: column; gap: 10px; }
        .bv-zoom .bv-fab { font-size: 18px; user-select: none; -webkit-user-select: none; touch-action: manipulation; }
        .bv-zoom .bv-fab.disabled { opacity: 0.35; pointer-events: none; }
        #modal-bateolive-main.hud-box .bv-zoom { bottom: calc(30px + env(safe-area-inset-bottom, 0px) + var(--bv-hud-box-h, 0px) + 12px); }

        .bv-error-banner { position: absolute; top: calc(20px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%) translateY(-20px); z-index: 1500; background: var(--bv-danger); color: #fff; padding: 10px 18px; border-radius: 12px; font-size: 13px; font-weight: 600; box-shadow: var(--bv-shadow); display: flex; align-items: center; gap: 8px; opacity: 0; pointer-events: none; transition: opacity 0.25s ease, transform 0.25s ease; max-width: 85%; text-align: center; }
        .bv-error-banner.active { opacity: 1; transform: translateX(-50%) translateY(0); }

        /* ---------- HUD bussola ---------- */
        .bv-hud-compass { display: none !important; position: absolute; top: calc(15px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); width: 250px; height: 60px; background: var(--bv-glass); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border-radius: 12px; border: 1px solid var(--bv-border); box-shadow: var(--bv-shadow); overflow: hidden; z-index: 1000; align-items: center; justify-content: center; display: none; }
        .bv-compass-tape { position: absolute; top: 10px; left: 0; height: 100%; display: flex; transition: transform 0.15s linear; }
        .bv-compass-mark { display: flex; flex-direction: column; align-items: center; justify-content: flex-start; width: 60px; flex-shrink: 0; }
        .bv-tick { width: 2px; height: 8px; background: var(--bv-muted); opacity: 0.7; margin-bottom: 4px; border-radius: 2px; }
        .bv-tick.major { height: 16px; background: var(--bv-primary); opacity: 1; width: 3px; }
        .bv-compass-label { color: var(--bv-muted); font-size: 12px; font-weight: 600; }
        .bv-compass-label.major { color: var(--bv-text); font-size: 14px; font-weight: 900; }
        .bv-compass-center-line { position: absolute; left: 50%; top: 0; width: 3px; height: 30px; background: var(--bv-danger); transform: translateX(-50%); z-index: 10; border-radius: 2px; }

        /* ---------- HUD velocità + navigatore (compatto, stessa struttura di prima) ---------- */
        .bv-hud-speed { position: absolute; bottom: calc(30px + env(safe-area-inset-bottom, 0px)); right: 20px; background: var(--bv-glass); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); padding: 12px 18px; border-radius: 16px; border: 1px solid var(--bv-border); box-shadow: var(--bv-shadow); z-index: 1000; display: none; }
        .bv-speed-wrapper { display: flex; align-items: baseline; justify-content: center; gap: 5px; }
        .bv-speed-val { font-size: 42px; font-weight: 900; color: var(--bv-primary); line-height: 0.9; font-variant-numeric: tabular-nums; }
        .bv-speed-unit { font-size: 16px; font-weight: bold; color: var(--bv-muted); }
        /* ---------- limite di velocità del canale: cartello di divieto (cerchio bianco, bordo rosso) a sinistra della velocità ---------- */
        .bv-limite { flex: none; align-self: center; display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; box-sizing: border-box; border-radius: 50%; border: 5px solid #d3151c; background: #fff; color: #111; font-size: 22px; font-weight: 800; line-height: 1; letter-spacing: -0.5px; font-variant-numeric: tabular-nums; box-shadow: 0 1px 4px rgba(0,0,0,0.3); }
        .bv-limite[hidden] { display: none !important; }
        /* nome del canale e coordinate sotto la velocità */
        .bv-hud-geo { margin-top: 6px; text-align: center; line-height: 1.3; }
        .bv-canale { max-width: 200px; margin: 0 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 700; letter-spacing: 0.3px; color: var(--bv-text); }
        .bv-canale[hidden] { display: none !important; }
        .bv-coord { font-size: 11px; font-weight: 600; color: var(--bv-muted); font-variant-numeric: tabular-nums; }
        .bv-coord:empty { display: none; }

        .bv-clock { display: block; margin-top: 6px; text-align: center; font-size: 17px; font-weight: 800; color: var(--bv-muted); font-variant-numeric: tabular-nums; letter-spacing: 0.5px; line-height: 1; }

        .bv-hud-status { position: absolute; top: calc(15px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); z-index: 1500; background: rgba(0,0,0,0.6); color: white; padding: 6px 16px; border-radius: 20px; font-size: 13px; font-weight: bold; display: none; box-shadow: 0 4px 10px rgba(0,0,0,0.3); }

        /* ---------- Pannello dettagli (unità e fermate) ---------- */
        #bv-drawer { position: absolute; top: calc(15px + env(safe-area-inset-top, 0px)); right: 15px; width: 360px; max-height: calc(100% - 30px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)); background: var(--bv-surface); border: 1px solid var(--bv-border); border-radius: 18px; box-shadow: 0 10px 34px rgba(0,0,0,0.3); z-index: 1000; display: flex; flex-direction: column; overflow: hidden; opacity: 0; visibility: hidden; transform: translateX(24px); transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.25s ease, visibility 0s linear 0.3s; }
        #bv-drawer.open { opacity: 1; visibility: visible; transform: none; transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.25s ease, visibility 0s; }
        #bv-drawer-header { display: flex; align-items: center; gap: 12px; padding: 14px 14px 12px 16px; border-bottom: 1px solid var(--bv-border); flex-shrink: 0; }
        #bv-drawer-badge { flex: none; display: flex; align-items: center; justify-content: center; }
        #bv-drawer-badge:empty { display: none; }
        #bv-drawer-badge .bv-line-dot { min-width: 38px; height: 38px; border-radius: 19px; font-size: 14px; }
        .bv-dh-ico { width: 38px; height: 38px; border-radius: 12px; background: var(--bv-tint); color: var(--bv-primary); display: flex; align-items: center; justify-content: center; font-size: 17px; }
        .bv-dh-text { flex: 1; min-width: 0; }
        #bv-drawer-title { margin: 0; font-size: 17px; font-weight: 800; line-height: 1.2; color: var(--bv-text); overflow-wrap: anywhere; }
        #bv-drawer-sub { margin-top: 2px; font-size: 12px; font-weight: 500; color: var(--bv-muted); }
        #bv-close-btn { flex: none; width: 34px; height: 34px; border: none; border-radius: 50%; background: var(--bv-fill-2); color: var(--bv-text); font-size: 15px; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: background 0.2s; }
        #bv-close-btn:hover { background: var(--bv-border); }
        #bv-drawer-content { padding: 0; overflow-y: auto; flex-grow: 1; overscroll-behavior: contain; }
        .bv-drawer-section { padding: 14px 16px 18px; }
        /* Riquadro fisso sotto l'intestazione: la lista sotto scorre da sola */
        #bv-drawer-pinned { flex-shrink: 0; padding: 14px 16px 12px; border-bottom: 1px solid var(--bv-border); }
        #bv-drawer-pinned:empty { display: none; }
        #bv-drawer-pinned .bv-sum { margin-bottom: 0; }
        #bv-drawer-pinned:not(:empty) + #bv-drawer-content .bv-drawer-section { padding-top: 10px; }

        .bv-sum { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; margin-bottom: 14px; border-radius: 12px; background: var(--bv-fill); border: 1px solid var(--bv-border); }
        .bv-sum-txt { flex: 1; min-width: 0; }
        .bv-sum-lbl { font-size: 12px; font-weight: 600; color: var(--bv-muted); }
        .bv-sum-val { margin-top: 2px; font-size: 15px; font-weight: 800; color: var(--bv-text); overflow-wrap: anywhere; }
        .bv-sum-right { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
        .bv-sum-time { font-size: 22px; font-weight: 900; line-height: 1; color: var(--bv-primary); font-variant-numeric: tabular-nums; }
        .bv-timeline-title { font-size: 13px; font-weight: 700; color: var(--bv-muted); margin: 0 0 6px; }

        .bv-empty { margin: 0; padding: 22px 8px; text-align: center; font-size: 14px; color: var(--bv-muted); }
        .bv-empty.err { color: var(--bv-bad-t); }

        /* Percorso corsa: linea verticale con nodi, come nella finestra corse della dashboard */
        .bv-tl { position: relative; }
        .bv-st { position: relative; display: flex; align-items: flex-start; gap: 12px; padding: 10px 0; }
        .bv-st::before { content: ''; position: absolute; left: 6px; top: 0; bottom: 0; width: 2px; background: var(--bv-border); }
        .bv-st:first-child::before { top: 18px; }
        .bv-st:last-child::before { bottom: calc(100% - 18px); }
        .bv-st-node { position: relative; z-index: 1; flex: none; width: 14px; height: 14px; margin-top: 2px; box-sizing: border-box; border-radius: 50%; background: var(--bv-surface); border: 2.5px solid var(--bv-primary); }
        .bv-st-name { flex: 1; min-width: 0; font-size: 14px; font-weight: 600; color: var(--bv-text); overflow-wrap: anywhere; }
        .bv-st-time { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; text-align: right; font-variant-numeric: tabular-nums; }
        .bv-st-line { font-size: 12px; color: var(--bv-muted); white-space: nowrap; }
        .bv-st-lbl { margin-right: 5px; font-size: 11px; }
        .bv-st-main { font-size: 13px; font-weight: 800; color: var(--bv-text); }
        .bv-st-big { font-size: 15px; }
        .bv-st-here { color: var(--bv-primary); }
        .bv-st-strike { margin-right: 5px; font-size: 12px; font-weight: 400; color: var(--bv-muted); text-decoration: line-through; }
        .bv-st.passata { opacity: 0.55; }
        .bv-st.passata .bv-st-node { background: var(--bv-muted); border-color: var(--bv-muted); }
        .bv-st.passata .bv-st-name { font-weight: 500; color: var(--bv-muted); }
        .bv-st.corrente { margin: 0 -8px; padding: 10px 8px; border-radius: 10px; background: var(--bv-tint); }
        .bv-st.corrente::before { left: 14px; }
        .bv-st.corrente .bv-st-node { background: #ff4757; border-color: var(--bv-surface); box-shadow: 0 0 0 0 rgba(255, 71, 87, 0.45); animation: bv-pulse 1.5s infinite; }
        .bv-st.corrente .bv-st-name { font-weight: 800; }
        @keyframes bv-pulse {
            0% { box-shadow: 0 0 0 0 rgba(255, 71, 87, 0.45); }
            70% { box-shadow: 0 0 0 8px rgba(255, 71, 87, 0); }
            100% { box-shadow: 0 0 0 0 rgba(255, 71, 87, 0); }
        }

        /* Badge ritardo/anticipo: sfondo trasparente + testo colorato, leggibile in entrambi i temi */
        .bv-pill { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 11px; font-weight: 700; line-height: 1.4; background: var(--bv-fill-2); white-space: nowrap; }
        .bv-pill-ok { color: var(--bv-ok-t); }
        .bv-pill-bad { color: var(--bv-bad-t); }
        .bv-pill-warn { color: var(--bv-warn-t); }
        @supports (color: color-mix(in srgb, red, blue)) {
            .bv-pill { background: color-mix(in srgb, currentColor 15%, transparent); }
        }

        /* Partenze da una fermata */
        .bv-dep { display: flex; align-items: center; gap: 10px; padding: 10px 12px; margin-bottom: 8px; border: 1px solid var(--bv-border); border-radius: 12px; cursor: pointer; transition: background 0.2s; }
        .bv-dep:active { background: var(--bv-fill); }
        .bv-dep.passata { opacity: 0.55; }
        .bv-dep.corrente { border-left: 4px solid var(--bv-primary); background: var(--bv-tint); }
        .bv-dep-txt { flex: 1; min-width: 0; }
        .bv-dep-dest { font-size: 14px; font-weight: 700; color: var(--bv-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .bv-dep-sub { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; font-weight: 600; color: var(--bv-muted); }
        .bv-dep-sub:empty { display: none; }
        .bv-dep-sub .here { color: var(--bv-primary); }
        .bv-dep-msg { margin-left: auto; font-size: 11px; font-weight: 600; }
        .bv-dep-time { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; font-variant-numeric: tabular-nums; }
        .bv-dep-time .bv-st-main { font-size: 16px; }
        .bv-dep-live { flex: none; display: inline-flex; align-items: center; gap: 5px; margin-left: auto; font-size: 11px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: var(--bv-ok-t); }
        .bv-dep-live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--bv-ok); box-shadow: 0 0 0 0 rgba(40, 167, 69, 0.55); animation: bv-live-pulse 1.5s infinite; }
        @keyframes bv-live-pulse {
            0% { box-shadow: 0 0 0 0 rgba(40, 167, 69, 0.55); }
            70% { box-shadow: 0 0 0 6px rgba(40, 167, 69, 0); }
            100% { box-shadow: 0 0 0 0 rgba(40, 167, 69, 0); }
        }

        /* ---------- Finestre (ricerca, filtri, unità) ---------- */
        .bv-modal-overlay { display: none; position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); z-index: 2000; align-items: center; justify-content: center; backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); opacity: 0; transition: opacity 0.2s ease; padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); box-sizing: border-box; }
        .bv-modal-overlay.active { display: flex; opacity: 1; }

        .bv-modal { background: var(--bv-surface); color: var(--bv-text); padding: 20px; border-radius: 18px; border: 1px solid var(--bv-border); width: 90%; max-width: 320px; max-height: 80vh; display: flex; flex-direction: column; box-shadow: 0 10px 34px rgba(0,0,0,0.35); position: relative; }
        .bv-modal h3 { margin: 0 0 15px; color: var(--bv-text); font-size: 17px; font-weight: 800; flex-shrink: 0; }
        .bv-label { display: block; margin-bottom: 6px; font-size: 12px; font-weight: 600; color: var(--bv-muted); }

        .bv-search-container { position: relative; flex-shrink: 0; }
        .bv-modal input[type="text"] { width: 100%; padding: 12px; border-radius: 10px; border: 1px solid var(--bv-border); background: var(--bv-fill); color: var(--bv-text); margin-bottom: 15px; box-sizing: border-box; outline: none; font-size: 14px; }
        .bv-modal input[type="text"]::placeholder { color: var(--bv-muted); opacity: 0.8; }
        .bv-modal input[type="text"]:focus { border-color: var(--bv-primary); box-shadow: 0 0 0 3px var(--bv-tint); }
        .bv-modal-btn { background: var(--bv-primary); color: #fff; border: none; padding: 12px; width: 100%; border-radius: 10px; cursor: pointer; font-weight: 700; font-size: 14px; transition: filter 0.2s; flex-shrink: 0; margin-top: 15px; }
        .bv-modal-btn:hover { filter: brightness(0.92); }
        .bv-modal-btn.error { background: var(--bv-danger); }

        .bv-suggestions-dropdown { position: absolute; top: 48px; left: 0; right: 0; background: var(--bv-surface); border-radius: 12px; box-shadow: var(--bv-shadow); max-height: 220px; overflow-y: auto; z-index: 10; display: none; border: 1px solid var(--bv-border); }
        .bv-suggestions-dropdown.active { display: block; }
        .bv-suggestion-item { padding: 12px 15px; border-bottom: 1px solid var(--bv-border); cursor: pointer; display: flex; align-items: center; gap: 10px; font-size: 13px; font-weight: 500; color: var(--bv-text); }
        .bv-suggestion-item:last-child { border-bottom: none; }
        .bv-suggestion-item:hover { background: var(--bv-tint); color: var(--bv-primary); }
        .bv-sugg-ico { width: 18px; text-align: center; color: var(--bv-primary); font-size: 14px; }
        .bv-suggestion-item.vuoto { justify-content: center; color: var(--bv-muted); cursor: default; }
        .bv-suggestion-item.vuoto:hover { background: transparent; color: var(--bv-muted); }

        .bv-filter-list { display: flex; flex-direction: column; overflow-y: auto; padding-right: 5px; flex-grow: 1; }
        .bv-toggle-row { display: flex; align-items: center; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid var(--bv-border); }
        .bv-toggle-row:last-child { border-bottom: none; }
        .bv-toggle-info { display: flex; align-items: center; gap: 12px; font-weight: 600; font-size: 14px; color: var(--bv-text); }

        .bv-switch { position: relative; display: inline-block; width: 44px; height: 24px; }
        .bv-switch input { opacity: 0; width: 0; height: 0; }
        .bv-slider { position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(128, 128, 128, 0.4); transition: .3s; border-radius: 34px; }
        .bv-slider:before { position: absolute; content: ""; height: 18px; width: 18px; left: 3px; bottom: 3px; background-color: white; transition: .3s; border-radius: 50%; box-shadow: 0 2px 4px rgba(0,0,0,0.25); }
        .bv-switch input:checked + .bv-slider { background-color: var(--bv-ok); }
        .bv-switch input:checked + .bv-slider:before { transform: translateX(20px); }
        .bv-switch input:focus-visible + .bv-slider { outline: 2px solid var(--bv-primary); outline-offset: 2px; }
        /* Filtri: categorie collassabili (Vaporetti / Bus) */
        .bv-fcat { border: 1px solid var(--bv-border); border-radius: 12px; margin-bottom: 10px; overflow: hidden; flex-shrink: 0; }
        .bv-fcat-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 12px 4px 2px; }
        .bv-fcat-btn { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; background: transparent; border: none; color: var(--bv-text); font: inherit; font-weight: 800; font-size: 15px; padding: 10px; text-align: left; cursor: pointer; }
        .bv-fcat-chev { font-size: 12px; color: var(--bv-muted); transition: transform 0.2s; }
        .bv-fcat.aperta .bv-fcat-chev { transform: rotate(90deg); }
        .bv-fcat-n { margin-left: auto; font-size: 12px; font-weight: 700; color: var(--bv-muted); }
        .bv-fcat-body { display: none; padding: 0 12px 4px; border-top: 1px solid var(--bv-border); }
        .bv-fcat.aperta .bv-fcat-body { display: block; }
        .bv-fcat-body .bv-empty { margin: 10px 0; }

        #modal-bateolive-main ::-webkit-scrollbar { width: 6px; }
        #modal-bateolive-main ::-webkit-scrollbar-track { background: transparent; }
        #modal-bateolive-main ::-webkit-scrollbar-thumb { background: rgba(128, 128, 128, 0.4); border-radius: 10px; }

        /* ---------- Rewind ---------- */
        #modal-bateolive-main.rewind-on .bv-fab-container,
        #modal-bateolive-main.rewind-on .bv-fab-menu,
        #modal-bateolive-main.rewind-on .bv-zoom,
        #modal-bateolive-main.rewind-on .bv-hud-compass,
        #modal-bateolive-main.rewind-on .bv-hud-speed,
        #modal-bateolive-main.rewind-on .bv-hud-status,
        #modal-bateolive-main.rewind-on .bv-error-banner { display: none !important; }
        #modal-bateolive-main.rewind-on #bv-drawer { top: calc(78px + env(safe-area-inset-top, 0px)); max-height: calc(100% - 78px - 190px - env(safe-area-inset-top, 0px)); }

        .bv-rw-datebar { display: none; position: absolute; top: calc(20px + env(safe-area-inset-top, 0px)); left: 75px; right: 20px; max-width: 420px; height: 45px; z-index: 1500; align-items: center; justify-content: center; gap: 10px; padding: 0 16px; box-sizing: border-box; border: 1px solid var(--bv-border); border-radius: 22px; background: var(--bv-glass); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); box-shadow: var(--bv-shadow); color: var(--bv-primary); font-size: 14px; font-weight: 700; line-height: 1; font-family: inherit; cursor: pointer; }
        .bv-rw-datebar span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .bv-rw-datebar i:last-child { font-size: 11px; opacity: 0.7; }
        #modal-bateolive-main.rewind-on .bv-rw-datebar { display: flex; }

        .bv-rw-panel { display: none; position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(16px + env(safe-area-inset-bottom, 0px)); width: min(560px, calc(100% - 24px)); box-sizing: border-box; z-index: 1500; padding: 10px 16px 12px; border-radius: 20px; background: var(--bv-glass); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border: 1px solid var(--bv-border); box-shadow: var(--bv-shadow); font-family: inherit; }
        #modal-bateolive-main.rewind-on .bv-rw-panel { display: block; }
        .bv-rw-slider-wrap { position: relative; padding-top: 40px; }
        .bv-rw-bubble { position: absolute; top: 0; left: 0; transform: translateX(-50%); background: var(--bv-primary); border-radius: 10px; padding: 4px 6px; box-shadow: 0 3px 10px rgba(0,0,0,0.3); z-index: 2; }
        .bv-rw-bubble::after { content: ''; position: absolute; top: 100%; left: calc(50% + var(--arrow, 0px)); transform: translateX(-50%); border: 6px solid transparent; border-top-color: var(--bv-primary); }
        .bv-rw-bubble input { width: 96px; border: 0; background: transparent; color: #fff; text-align: center; font-size: 16px; font-weight: 800; font-family: inherit; font-variant-numeric: tabular-nums; outline: none; padding: 2px 0; margin: 0; box-sizing: border-box; }
        .bv-rw-bubble input:focus { background: rgba(255,255,255,0.18); border-radius: 6px; }
        .bv-rw-range { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 28px; margin: 0; background: transparent; cursor: pointer; }
        .bv-rw-range:focus { outline: none; }
        .bv-rw-range::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(to right, var(--bv-primary) var(--p, 0%), var(--bv-fill-2) var(--p, 0%)); }
        .bv-rw-range::-webkit-slider-thumb { -webkit-appearance: none; width: 22px; height: 22px; margin-top: -8px; border-radius: 50%; background: #fff; border: 3px solid var(--bv-primary); box-shadow: 0 2px 6px rgba(0,0,0,0.3); }
        .bv-rw-range::-moz-range-track { height: 6px; border-radius: 3px; background: var(--bv-fill-2); }
        .bv-rw-range::-moz-range-progress { height: 6px; border-radius: 3px; background: var(--bv-primary); }
        .bv-rw-range::-moz-range-thumb { width: 16px; height: 16px; border-radius: 50%; background: #fff; border: 3px solid var(--bv-primary); box-shadow: 0 2px 6px rgba(0,0,0,0.3); }
        .bv-rw-ends { display: flex; justify-content: space-between; font-size: 11px; font-weight: 600; color: var(--bv-muted); margin-top: 2px; font-variant-numeric: tabular-nums; }
        .bv-rw-controls { display: flex; align-items: center; justify-content: center; gap: 22px; margin-top: 8px; }
        .bv-rw-controls button { border: 0; border-radius: 50%; cursor: pointer; display: flex; align-items: center; justify-content: center; width: 46px; height: 46px; font-size: 18px; color: var(--bv-primary); background: var(--bv-tint); }
        .bv-rw-controls button:disabled { opacity: 0.35; cursor: default; }
        #bv-rw-play { width: 58px; height: 58px; font-size: 22px; background: var(--bv-primary); color: #fff; box-shadow: 0 4px 12px rgba(0,0,0,0.3); }
        .bv-rw-speed { text-align: center; margin-top: 6px; font-size: 12px; font-weight: 700; color: var(--bv-muted); }

        .bv-rw-cal { max-width: 340px; }
        .bv-rw-cal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
        .bv-rw-cal-head button { width: 36px; height: 36px; border: 0; border-radius: 50%; background: var(--bv-tint); color: var(--bv-primary); cursor: pointer; }
        .bv-rw-cal-head button:disabled { opacity: 0.3; cursor: default; }
        .bv-rw-cal-title { font-weight: 800; color: var(--bv-text); font-size: 15px; }
        .bv-rw-cal-dow, .bv-rw-cal-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; text-align: center; }
        .bv-rw-cal-dow span { font-size: 11px; font-weight: 700; color: var(--bv-muted); padding: 4px 0; }
        .bv-rw-day { aspect-ratio: 1; border: 0; border-radius: 50%; padding: 0; background: transparent; color: var(--bv-muted); opacity: 0.45; font-size: 14px; font-weight: 600; font-family: inherit; cursor: default; }
        .bv-rw-day.has { color: var(--bv-primary); background: var(--bv-tint); opacity: 1; font-weight: 800; cursor: pointer; }
        .bv-rw-day.sel { background: var(--bv-primary); color: #fff; opacity: 1; }

        /* ---------- Schermi stretti: il pannello diventa un foglio dal basso, la mappa resta visibile ---------- */
        @media (max-width: 599px) {
            #bv-drawer { top: auto; left: 10px; right: 10px; width: auto; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); max-height: 60%; transform: translateY(24px); }
            #bv-drawer.open { transform: none; }
            #modal-bateolive-main:has(#bv-drawer.open) .bv-zoom { opacity: 0; pointer-events: none; }
            #modal-bateolive-main.rewind-on #bv-drawer { top: auto; bottom: 190px; max-height: calc(100% - 78px - 190px - env(safe-area-inset-top, 0px)); }
        }

        @media (prefers-reduced-motion: reduce) {
            #bv-drawer, #bv-drawer.open { transition: none; }
            .bv-st.corrente .bv-st-node { animation: none; }
            .bv-dep-live-dot { animation: none; }
            .bv-fab-container .bv-fab, .bv-fab-container.chiuso .bv-fab, .bv-fab-menu i { transition: none; }
            .bv-fab-tema i.swap { animation: none; }
        }
    </style>

    <div id="modal-bateolive-main">

        <!-- Indietro (visibile solo in rewind) -->
        <button id="bv-rw-back" class="bv-profile-btn" type="button" onclick="chiudiRewind()" title="Torna alla mappa" aria-label="Torna alla mappa">
            <i class="fa-solid fa-arrow-left"></i>
        </button>

        <div id="bv-map-wrapper">
            <div id="bv-map"></div>
        </div>

        <!-- HUD Bussola e Stato -->
        <div id="bv-hud-compass" class="bv-hud-compass">
            <div class="bv-compass-center-line"></div>
            <div id="bv-compass-tape" class="bv-compass-tape"></div>
        </div>

        <div id="bv-hud-status" class="bv-hud-status">Acquisizione GPS...</div>

        <!-- HUD Velocità -->
        <div id="bv-hud-speed" class="bv-hud-speed">
            <div class="bv-speed-wrapper">
                <span id="bv-limite" class="bv-limite" hidden aria-label="Limite di velocità"></span>
                <span id="bv-speed-val" class="bv-speed-val">0.0</span>
                <span class="bv-speed-unit">km/h</span>
            </div>
            <div class="bv-hud-geo">
                <div id="bv-canale" class="bv-canale" hidden></div>
                <div id="bv-coord" class="bv-coord"></div>
            </div>
            <div id="bv-clock" class="bv-clock">--:--:--</div>
        </div>

        <!-- Tasti Fluttuanti (FAB) -->
        <div id="bv-error-banner" class="bv-error-banner">
            <i class="fa-solid fa-triangle-exclamation"></i>
            <span id="bv-error-banner-text">Impossibile collegarsi al server. Verifica la connessione.</span>
        </div>

        <div class="bv-fab-container chiuso">
            <div id="bv-fab-gps" class="bv-fab" onclick="toggleBvGPS()" title="Attiva/Disattiva GPS">
                <i class="fa-solid fa-satellite-dish"></i>
            <span class="bv-fab-lbl">GPS</span></div>
            <div id="bv-fab-layers" class="bv-fab" onclick="apriStileMappaModal()" title="Stile mappa e livelli">
                <i class="fa-solid fa-layer-group"></i>
            <span class="bv-fab-lbl">Stile mappa</span></div>
            <div id="bv-fab-settings" class="bv-fab" onclick="apriImpostazioniModal()" role="button" title="Impostazioni" aria-label="Impostazioni">
                <i class="fa-solid fa-gear"></i>
            <span class="bv-fab-lbl">Impostazioni</span></div>
            <div id="bv-fab-rewind" class="bv-fab" onclick="apriRewind()" title="Rewind: rivedi i movimenti passati"><i class="fa-solid fa-clock-rotate-left"></i><span class="bv-fab-lbl">Rewind</span></div>
            <div class="bv-fab" onclick="apriBateoLiveSearchModal()" title="Cerca mezzo o fermata"><i class="fa-solid fa-magnifying-glass"></i><span class="bv-fab-lbl">Cerca</span></div>
            <div class="bv-fab" onclick="apriBateoLiveFilterModal()" title="Filtra linee"><i class="fa-solid fa-filter"></i><span class="bv-fab-lbl">Filtra linee</span></div>
        </div>

        <!-- Apre/chiude la colonna dei tasti (chiusa di base) -->
        <div id="bv-fab-menu" class="bv-fab bv-fab-menu" onclick="toggleBvMenu()" role="button" aria-expanded="false" aria-label="Mostra i tasti" title="Mostra i tasti">
            <i class="fa-solid fa-chevron-up"></i>
        </div>

        <!-- Zoom mappa: passo fine, tarato per viste da ~250 a ~1000 m davanti -->
        <div class="bv-zoom">
            <div id="bv-zoom-in" class="bv-fab" onclick="zoomBvMappa(1)" role="button" aria-label="Avvicina la mappa" title="Zoom +"><i class="fa-solid fa-plus"></i></div>
            <div id="bv-zoom-out" class="bv-fab" onclick="zoomBvMappa(-1)" role="button" aria-label="Allontana la mappa" title="Zoom -"><i class="fa-solid fa-minus"></i></div>
        </div>

        <div id="bv-drawer">
            <div id="bv-drawer-header">
                <div id="bv-drawer-badge"></div>
                <div class="bv-dh-text">
                    <h3 id="bv-drawer-title">Dettagli</h3>
                    <div id="bv-drawer-sub" hidden></div>
                </div>
                <button id="bv-close-btn" type="button" onclick="closeBateoLiveDrawer()" aria-label="Chiudi"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div id="bv-drawer-pinned"></div>
            <div id="bv-drawer-content"></div>
        </div>

        <!-- Rewind: barra data, controlli di riproduzione, calendario -->
        <button id="bv-rw-datebar" class="bv-rw-datebar" type="button" aria-label="Scegli la data">
            <i class="fa-regular fa-calendar"></i><span id="bv-rw-datetxt">--</span><i class="fa-solid fa-chevron-down"></i>
        </button>

        <div id="bv-rw-panel" class="bv-rw-panel">
            <div id="bv-rw-slider-wrap" class="bv-rw-slider-wrap">
                <div id="bv-rw-bubble" class="bv-rw-bubble">
                    <input id="bv-rw-time" type="text" inputmode="numeric" maxlength="8" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="Orario">
                </div>
                <input id="bv-rw-range" class="bv-rw-range" type="range" min="0" max="1" step="1" value="0" aria-label="Scorri nel tempo">
            </div>
            <div class="bv-rw-ends"><span id="bv-rw-min">--:--</span><span id="bv-rw-max">--:--</span></div>
            <div class="bv-rw-controls">
                <button id="bv-rw-slower" type="button" aria-label="Più lento"><i class="fa-solid fa-backward"></i></button>
                <button id="bv-rw-play" type="button" aria-label="Play / Pausa"><i class="fa-solid fa-play"></i></button>
                <button id="bv-rw-faster" type="button" aria-label="Più veloce"><i class="fa-solid fa-forward"></i></button>
            </div>
            <div id="bv-rw-speed" class="bv-rw-speed"></div>
        </div>

        <div id="bv-rw-cal-modal" class="bv-modal-overlay">
            <div class="bv-modal bv-rw-cal">
                <div class="bv-rw-cal-head">
                    <button id="bv-rw-cal-prev" type="button" aria-label="Mese precedente"><i class="fa-solid fa-chevron-left"></i></button>
                    <span id="bv-rw-cal-title" class="bv-rw-cal-title"></span>
                    <button id="bv-rw-cal-next" type="button" aria-label="Mese successivo"><i class="fa-solid fa-chevron-right"></i></button>
                </div>
                <div class="bv-rw-cal-dow"><span>L</span><span>M</span><span>M</span><span>G</span><span>V</span><span>S</span><span>D</span></div>
                <div id="bv-rw-cal-grid" class="bv-rw-cal-grid"></div>
            </div>
        </div>

        <!-- Impostazioni: interruttori e comandi che prima erano tasti sulla mappa -->
        <div id="bv-imp-modal" class="bv-modal-overlay" onclick="chiudiBateoLiveModals(event)">
            <div class="bv-modal" onclick="event.stopPropagation()">
                <h3>Impostazioni</h3>
                <div class="bv-imp-lista">
                    <div id="bv-fab-sim" class="bv-imp-riga" onclick="toggleBvSimulate()" role="button" aria-pressed="false">
                        <i class="fa-regular fa-clock"></i><span class="bv-imp-lbl">Simulati</span><span class="bv-sw"><i></i></span>
                    </div>
                    <div id="bv-fab-tema" class="bv-imp-riga bv-fab-tema" onclick="toggleBvTema()" role="button" aria-pressed="false">
                        <i class="fa-solid fa-moon"></i><span class="bv-imp-lbl">Tema scuro</span><span class="bv-sw"><i></i></span>
                    </div>
                    <div id="bv-fab-center" class="bv-imp-riga" style="display:none" onclick="toggleBvCenterMap()" role="button" aria-pressed="false">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M12 2L4 20L12 17L20 20L12 2Z"/></svg><span class="bv-imp-lbl">Centra sulla posizione</span><span class="bv-sw"><i></i></span>
                    </div>
                    <div id="bv-fab-rotate" class="bv-imp-riga" style="display:none" onclick="toggleBvMapRotation()" role="button" aria-pressed="false">
                        <i class="fa-regular fa-compass"></i><span class="bv-imp-lbl">Ruota mappa</span><span class="bv-sw"><i></i></span>
                    </div>
                    <div id="bv-fab-unit" class="bv-imp-riga bv-imp-azione" style="display:none" onclick="chiudiImpostazioniModal(); apriBateoLiveUnitModal()" role="button" title="Nome della tua barca">
                        <i class="fa-solid fa-ship"></i><span class="bv-imp-lbl">Nome barca</span><i class="fa-solid fa-chevron-right bv-imp-freccia"></i>
                    </div>
                </div>
                <button type="button" class="bv-modal-btn secondario" onclick="chiudiImpostazioniModal()">Chiudi</button>
            </div>
        </div>

        <!-- Stile mappa: base cartografica e opzioni dei livelli -->
        <div id="bv-stile-modal" class="bv-modal-overlay" onclick="chiudiBateoLiveModals(event)">
            <div class="bv-modal" onclick="event.stopPropagation()">
                <h3>Stile mappa</h3>
                <div class="bv-stile-scelte">
                    <button type="button" id="bv-stile-0" class="bv-stile-opz" onclick="impostaStileMappa(0)"><i class="fa-solid fa-map"></i><span>OpenStreetMap</span></button>
                    <button type="button" id="bv-stile-1" class="bv-stile-opz" onclick="impostaStileMappa(1)"><i class="fa-solid fa-satellite"></i><span>Satellitare</span></button>
                </div>
                <details class="bv-opz" id="bv-opz-det">
                    <summary>Opzioni</summary>
                    <label class="bv-opz-riga"><span>Layer nautico</span><span class="bv-sw"><input type="checkbox" id="bv-opz-nautico" onchange="cambiaOpzioneMappa('nautico', this.checked)"><i></i></span></label>
                    <label class="bv-opz-riga"><span>Videocamere</span><span class="bv-sw"><input type="checkbox" id="bv-opz-cam" onchange="cambiaOpzioneMappa('cam', this.checked)"><i></i></span></label>
                    <label class="bv-opz-riga"><span>Nomi canali</span><span class="bv-sw"><input type="checkbox" id="bv-opz-canali" onchange="cambiaOpzioneMappa('canali', this.checked)"><i></i></span></label>
                    <div class="bv-opz-riga" id="bv-opz-briccole-riga">
                        <span>Info briccole</span>
                        <span class="bv-opz-dx">
                            <button type="button" id="bv-opz-pdf" class="bv-opz-pdf" onclick="bvSegnaliPdf()" title="Scarica il PDF riepilogativo dei segnali" aria-label="Scarica il PDF riepilogativo dei segnali"><i class="fa-solid fa-file-pdf"></i></button>
                            <label class="bv-sw"><input type="checkbox" id="bv-opz-briccole" onchange="cambiaOpzioneMappa('briccole', this.checked)"><i></i></label>
                        </span>
                    </div>
                </details>
                <button type="button" class="bv-modal-btn secondario" onclick="chiudiStileMappaModal()">Chiudi</button>
            </div>
        </div>

        <!-- Sottomodale Nome barca -->
        <div id="bv-unit-modal" class="bv-modal-overlay" onclick="chiudiBateoLiveModals(event)">
            <div class="bv-modal" onclick="event.stopPropagation()">
                <h3>La tua barca</h3>
                <div style="margin-bottom: 12px;">
                    <label class="bv-label" for="bv-unit-name-input">Nome della barca</label>
                    <input type="text" id="bv-unit-name-input" placeholder="Es. Aurora, Gabbiano" autocomplete="off" maxlength="40">
                    <div style="margin-top: 6px; font-size: 12px; color: var(--bv-muted);">Gli altri utenti vedranno questo nome sulla mappa. Resta salvato su questo dispositivo.</div>
                </div>
                <button class="bv-modal-btn" onclick="salvaConfigurazioneUnita()">Salva</button>
            </div>
        </div>

        <!-- Sottomodale Ricerca -->
        <div id="bv-search-modal" class="bv-modal-overlay" onclick="chiudiBateoLiveModals(event)">
            <div class="bv-modal" onclick="event.stopPropagation()">
                <h3>Cerca mezzo o fermata</h3>
                <div class="bv-search-container">
                    <input type="text" id="bv-search-input" placeholder="Es. Rialto, 4.2..." autocomplete="off">
                    <div id="bv-search-suggestions" class="bv-suggestions-dropdown"></div>
                </div>
                <button id="bv-search-btn" class="bv-modal-btn" onclick="eseguiBateoLiveSearch()">Cerca</button>
            </div>
        </div>

        <!-- Sottomodale Filtri -->
        <div id="bv-filter-modal" class="bv-modal-overlay" onclick="chiudiBateoLiveModals(event)">
            <div class="bv-modal" onclick="event.stopPropagation()">
                <h3>Filtra linee</h3>
                <div id="bv-filter-list" class="bv-filter-list"></div>
                <button class="bv-modal-btn" onclick="applicaBateoLiveFilter()">Applica filtro</button>
            </div>
        </div>
    </div>
    `;
    document.body.insertAdjacentHTML('beforeend', uiHTML);

    // Inizializzazione Tape Bussola
    const tape = document.getElementById('bv-compass-tape');
    let tapeHTML = '';
    const directions = {0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO'};
    for (let cycle = -1; cycle <= 1; cycle++) {
        for (let deg = 0; deg < 360; deg += 10) {
            let isMajor = (deg % 90 === 0);
            let tickClass = 'bv-tick' + (isMajor ? ' major' : '');
            let labelClass = 'bv-compass-label' + (isMajor ? ' major' : '');
            let labelText = directions[deg] !== undefined ? directions[deg] : deg;
            tapeHTML += `<div class="bv-compass-mark"><div class="${tickClass}"></div><div class="${labelClass}">${labelText}</div></div>`;
        }
    }
    tape.innerHTML = tapeHTML;

    window.chiudiBateoLive = chiudiBateoLive;
    window.chiudiBateoLiveModals = chiudiBateoLiveModals;
    window.closeBateoLiveDrawer = closeBateoLiveDrawer;
    window.apriBateoLiveSearchModal = apriBateoLiveSearchModal;
    window.apriBateoLiveFilterModal = apriBateoLiveFilterModal;
    window.apriBateoLiveUnitModal = apriBateoLiveUnitModal;
    window.salvaConfigurazioneUnita = salvaConfigurazioneUnita;
    window.eseguiBateoLiveSearch = eseguiBateoLiveSearch;
    window.applicaBateoLiveFilter = applicaBateoLiveFilter;
    window.selezionaBateoLiveSuggestion = selezionaBateoLiveSuggestion;
    window.locateBateoLiveBoat = locateBateoLiveBoat;
    window.toggleBvGPS = toggleBvGPS;
    window.toggleBvCenterMap = toggleBvCenterMap;
    window.toggleBvMapRotation = toggleBvMapRotation;
    window.apriStileMappaModal = apriStileMappaModal;
    window.apriImpostazioniModal = apriImpostazioniModal;
    window.chiudiImpostazioniModal = chiudiImpostazioniModal;
    window.chiudiStileMappaModal = chiudiStileMappaModal;
    window.impostaStileMappa = impostaStileMappa;
    window.cambiaOpzioneMappa = cambiaOpzioneMappa;
    window.bvSegnaliPdf = bvSegnaliPdf;
    window.toggleBvMenu = toggleBvMenu;
    avviaFabLayout();
    window.toggleBvSimulate = toggleBvSimulate;
    aggiornaFabSimulate();
    window.zoomBvMappa = zoomBvMappa;
    window.toggleBvTema = toggleBvTema;
    window.apriRewind = apriRewind;
    window.chiudiRewind = chiudiRewind;

    avviaOrologioHud();
    initRewindUI();

    document.getElementById('bv-search-input').addEventListener('input', async function(e) {
        const q = e.target.value.toLowerCase().trim();
        const suggBox = document.getElementById('bv-search-suggestions');

        if (q.length < 2) {
            suggBox.classList.remove('active');
            return;
        }

        const mStops = globalStops.filter(s => s.name.toLowerCase().includes(q));
        const mBoats = globalBoats.filter(b => b.line.toLowerCase() === q || (!b.simulated && b.label.toLowerCase().includes(q)));

        let html = '';

        mBoats.slice(0, 4).forEach(b => {
            html += `<div class="bv-suggestion-item" onclick="selezionaBateoLiveSuggestion('boat', '${b.id}')">
                        ${bvDotLinea(b.line, b)} <span>${bvEsc(b.label)}</span>
                     </div>`;
        });

        mStops.slice(0, 5).forEach(s => {
            html += `<div class="bv-suggestion-item" onclick="selezionaBateoLiveSuggestion('stop', '${s.id}')">
                        <i class="fa-solid fa-anchor bv-sugg-ico"></i> <span>${bvEsc(s.name)}</span>
                     </div>`;
        });

        if (!html) html = `<div class="bv-suggestion-item vuoto">Nessun risultato trovato</div>`;

        suggBox.innerHTML = html;
        suggBox.classList.add('active');
    });
}

// ==========================================
// LOGICA DI CONTROLLO MOTORE & GPS
// ==========================================

// ---- Tema chiaro/scuro: segue il sistema; il tasto sole/luna lo forza ----
// Il tema forzato vale solo finché la pagina resta aperta, non viene salvato (null = segue il sistema).
let bvTemaForzato = null;
let bvTemaAvviato = false;

function bvAggiornaIconaTema(scuro, anima) {
    const btn = document.getElementById('bv-fab-tema');
    const ico = btn && btn.querySelector('i');
    if (!ico) return;
    ico.className = scuro ? 'fa-solid fa-moon' : 'fa-regular fa-sun';   // icona fissa sull'interruttore: acceso = tema scuro
    const testo = scuro ? 'Passa al tema chiaro' : 'Passa al tema scuro';
    btn.title = testo;
    btn.setAttribute('aria-label', testo);
    btn.classList.toggle('active', scuro);
    btn.setAttribute('aria-pressed', scuro ? 'true' : 'false');
    if (anima) { void ico.offsetWidth; ico.classList.add('swap'); }
}

function bvAggiornaTema(anima) {
    const root = document.getElementById('modal-bateolive-main');
    if (!root) return;
    const sistemaScuro = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const scuro = bvTemaForzato ? bvTemaForzato === 'dark' : sistemaScuro;
    root.classList.toggle('bv-dark', scuro);
    bvAggiornaIconaTema(scuro, anima === true);
    if (bvTemaScuroAttivo !== scuro) {
        bvTemaScuroAttivo = scuro;
        if (map && currentMapMode === 0) bvApplicaStile();   // stesso stile, variante chiara/scura
    }
    // barra di stato del telefono in tinta con la mappa
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', scuro ? '#1c2430' : '#ffffff');
}

function toggleBvTema() {
    const root = document.getElementById('modal-bateolive-main');
    if (!root) return;
    bvTemaForzato = root.classList.contains('bv-dark') ? 'light' : 'dark';
    bvAggiornaTema(true);
}

function avviaOsservatoreTema() {
    bvAggiornaTema();
    if (bvTemaAvviato) return;
    bvTemaAvviato = true;
    try {
        if (window.matchMedia) {
            const mq = window.matchMedia('(prefers-color-scheme: dark)');
            if (mq.addEventListener) mq.addEventListener('change', () => bvAggiornaTema());
        }
    } catch (e) { /* il tema non deve mai rompere la mappa */ }
}

export async function avviaMotoreBateoLive() {
    tracciaApertura('/bateolive_standalone', 'BateoLive Standalone');
    caricaIdentitaLocale();

    initUIBateoLive();
    document.getElementById('modal-bateolive-main').style.display = 'flex';
    avviaOsservatoreTema();

    await loadMapDependencies();

    if (!map) {
        const rootEl = document.getElementById('modal-bateolive-main');
        bvTemaScuroAttivo = rootEl ? rootEl.classList.contains('bv-dark') : false;

        const stileIniziale = await bvCostruisciStile();
        map = new maplibregl.Map({
            container: 'bv-map',
            style: stileIniziale,
            center: [12.3326, 45.4371],
            zoom: 13 - BV_ZOFF,
            minZoom: 0,
            maxZoom: 19 - BV_ZOFF,
            attributionControl: false,
            dragRotate: false,          // la mappa ruota solo con il GPS (courseUp), mai con le dita
            pitchWithRotate: false,
            touchPitch: false,
            maxPitch: 0,
            bearingSnap: 0,
            renderWorldCopies: false
        });
        map.touchZoomRotate.disableRotation();
        map.on('rotate', () => {
            const m = document.getElementById('bv-map');
            if (m) m.style.setProperty('--bv-bearing', map.getBearing() + 'deg');
        });
        map.on('error', bvErroreMappa);
        map.on('data', bvTileCaricata);

        // se l'archivio PMTiles non risponde sul backend, si passa a OpenFreeMap
        if (bvSorgenteBase === 'pmtiles') {
            fetch(BV_PMTILES_URL, { method: 'HEAD' })
                .then(r => { if (!r.ok) throw new Error(); })
                .catch(() => {
                    if (!map || currentMapMode !== 0 || bvSorgenteBase !== 'pmtiles') return;
                    bvFallback.pmtiles = true;
                    bvSorgenteBase = 'ofm';
                    bvApplicaStile();
                });
        }
        map.on('zoomend', aggiornaBvZoomBtn);
        aggiornaBvZoomBtn();

        oms = bvSpiderfierVuoto;   // spiderfier da rifare per MapLibre

        map.on('dragstart', () => {
            if (followUser && !courseUp) {
                toggleBvCenterMap(false);
            }
        });

        loadStops();
        bvCollegaFermateBus();
        map.on('moveend', pianificaFermateBus);
        pianificaFermateBus();
        map.on('moveend', pianificaOverlayMappa);   // nomi canali e segnali: zoom alto, solo riquadro visibile
        caricaWebcam();
        applicaOpzioniMappa();
        fetchAndUpdateBoats();
        fetchInterval = setInterval(() => {
            fetchAndUpdateBoats();
            sincronizzaPosizioneAltriUtenti();
        }, 1500);
    } else {
        setTimeout(() => map.resize(), 100);
        caricaWebcam();
        if (!fetchInterval) {
            fetchInterval = setInterval(() => {
                fetchAndUpdateBoats();
                sincronizzaPosizioneAltriUtenti();
            }, 1500);
            fetchAndUpdateBoats();
        }
    }
}

function apriBateoLiveUnitModal() {
    document.getElementById('bv-unit-modal').classList.add('active');
    lockBateoLiveMap();
    document.getElementById('bv-unit-name-input').value = customUnitName;
}

function salvaConfigurazioneUnita() {
    customUnitName = document.getElementById('bv-unit-name-input').value.trim();
    lsSet(LS_UNIT_NAME, customUnitName);
    chiudiBateoLiveModals({ target: { classList: { contains: () => true } } });
}

let bvMessaggioHudTimer = null;
function bvMessaggioHud(testo, ms = 2500) {
    const hud = document.getElementById('bv-hud-status');
    if (!hud) return;
    hud.innerText = testo;
    hud.style.background = "rgba(0, 82, 155, 0.9)";
    hud.style.display = 'block';
    clearTimeout(bvMessaggioHudTimer);
    bvMessaggioHudTimer = setTimeout(() => {
        if (watchId && !lastValidHeading && document.getElementById('bv-speed-val').textContent === "0.0") {
            hud.innerText = "Acquisizione GPS...";
            hud.style.background = "rgba(0,0,0,0.6)";
        } else {
            hud.style.display = 'none';
        }
    }, ms);
}

// Finestra "Stile mappa": base (OpenStreetMap / satellitare) e, sotto, le opzioni dei livelli (chiuse di base)
function apriImpostazioniModal() {
    const m = document.getElementById('bv-imp-modal');
    if (!m) return;
    m.classList.add('active');
    lockBateoLiveMap();
}

function chiudiImpostazioniModal() {
    chiudiBateoLiveModals({ target: { classList: { contains: () => true } } });
}

// Zoom automatico all'accensione del GPS: l'utente sta al centro dello schermo, quindi dal centro al bordo alto
// (la prua, con la mappa ruotata) si vedono circa BV_GPS_METRI_AVANTI metri. Si applica al primo fix GPS.
const BV_GPS_METRI_AVANTI = 300;
let bvZoomGpsDaFare = false;
function bvZoomPerMetriAvanti(metri, lat) {
    const wrap = document.getElementById('bv-map-wrapper');
    const h = wrap ? wrap.clientHeight : 0;
    if (!map || !h) return null;
    const mpp = metri / (h / 2);   // metri per pixel necessari
    const z = Math.log2(156543.03392 * Math.cos(lat * Math.PI / 180) / mpp);
    if (!isFinite(z)) return null;
    return Math.min(bvZoomMax(), Math.max(bvZoomMin(), Math.floor(z * 4) / 4));   // passo 0,25 come zoomSnap, per difetto: si vede almeno quella distanza
}

function apriStileMappaModal() {
    if (!map) return;
    sincronizzaFinestraStile();
    document.getElementById('bv-stile-modal').classList.add('active');
    lockBateoLiveMap();
}

function chiudiStileMappaModal() {
    chiudiBateoLiveModals({ target: { classList: { contains: () => true } } });
}

function sincronizzaFinestraStile() {
    for (const m of [0, 1]) {
        const b = document.getElementById('bv-stile-' + m);
        if (b) b.classList.toggle('active', currentMapMode === m);
    }
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.checked = !!v; };
    set('bv-opz-nautico', opzMappa.nautico);
    set('bv-opz-cam', opzMappa.cam);
    set('bv-opz-canali', opzMappa.canali);
    set('bv-opz-briccole', opzMappa.briccole);
}

function impostaStileMappa(modo) {
    if (!map) return;
    currentMapMode = modo === 1 ? 1 : 0;
    bvApplicaStile();
    const root = document.getElementById('modal-bateolive-main');
    if (root) root.classList.toggle('bv-tiles-sat-attivo', currentMapMode === 1);
    sincronizzaFinestraStile();
    bvMessaggioHud(currentMapMode === 0 ? "Mappa base nautica" : "Mappa Satellitare", 2000);
}

function cambiaOpzioneMappa(chiave, valore) {
    if (!(chiave in BV_OPZ_DEFAULT)) return;
    opzMappa[chiave] = !!valore;
    try { localStorage.setItem(BV_OPZ_CHIAVE, JSON.stringify(opzMappa)); } catch (e) { /* senza storage vale solo per questa sessione */ }
    applicaOpzioniMappa();
}

// Applica alla mappa le opzioni scelte (all'apertura e a ogni cambio)
function applicaOpzioniMappa() {
    if (!map) return;
    bvAggiornaNautico();
    if (!opzMappa.cam && activeSelection && activeSelection.type === 'webcam') closeBateoLiveDrawer();
    disegnaWebcam();
    aggiornaNomiCanali();
    aggiornaUiSegnali();
}

// ---------------------------------------------------------------- etichette e disposizione dei tasti
// Se i tasti non entrano in una colonna (di solito con il navigatore aperto in basso) si dispongono sui due lati
// dello schermo, alternati e sfalsati in altezza, così le etichette stanno a destra dei tasti di sinistra e a sinistra
// di quelli di destra. A destra si sale sopra i tasti zoom.
let fabLayoutRaf = 0, fabLayoutObs = null, fabLayoutRootObs = null;
function richiediFabLayout() {
    if (fabLayoutRaf) return;
    fabLayoutRaf = requestAnimationFrame(() => { fabLayoutRaf = 0; aggiornaFabLayout(); });
}

function aggiornaFabLayout() {
    const root = document.getElementById('modal-bateolive-main');
    const cont = root && root.querySelector('.bv-fab-container');
    if (!root || !cont || !root.clientHeight) return;
    // si riparte dalla colonna singola e si misura se i tasti vanno a capo
    cont.classList.remove('due-colonne');
    [...cont.children].forEach(el => { el.classList.remove('bv-fab-sx', 'bv-fab-dx'); el.style.bottom = ''; });
    const tasti = [...cont.children].filter(el => el.style.display !== 'none');
    const aCapo = tasti.length > 1 && cont.getBoundingClientRect().width > 60;
    if (aCapo) {
        cont.classList.add('due-colonne');
        const dalBasso = tasti.slice().reverse();
        const base = cont.getBoundingClientRect().bottom;
        const zoom = root.querySelector('.bv-zoom');
        const zr = zoom ? zoom.getBoundingClientRect() : null;
        const libero = zr && zr.height ? Math.max(0, base - zr.top + 12) : 0; // quanto salire a destra per stare sopra lo zoom
        const back = root.querySelector('.bv-back-btn, .bv-profile-btn');
        const limite = Math.max(back ? back.getBoundingClientRect().bottom + 12 : 0, root.getBoundingClientRect().top + 80);
        const spazio = base - limite;
        const nS = Math.ceil(dalBasso.length / 2), nD = Math.floor(dalBasso.length / 2);
        // inizio dei tasti di destra: sfalsato di mezzo passo rispetto a quelli di sinistra
        const inizioDx = (p) => p / 2 + p * Math.ceil(Math.max(0, libero - p / 2) / p);
        let passo = 60;
        for (; passo >= 52; passo -= 2) {
            const cimaS = 45 + passo * (nS - 1);
            const cimaD = nD ? inizioDx(passo) + 45 + passo * (nD - 1) : 0;
            if (Math.max(cimaS, cimaD) <= spazio) break;
        }
        if (passo < 52) passo = 52;
        const dx0 = inizioDx(passo);
        dalBasso.forEach((el, j) => {
            const sx = j % 2 === 0, k = Math.floor(j / 2);
            el.classList.add(sx ? 'bv-fab-sx' : 'bv-fab-dx');
            el.style.bottom = (sx ? k * passo : dx0 + k * passo) + 'px';
        });
    }
    if (fabLayoutObs) fabLayoutObs.takeRecords(); // le modifiche appena fatte non devono far ripartire il calcolo
}

function avviaFabLayout() {
    const root = document.getElementById('modal-bateolive-main');
    const cont = root && root.querySelector('.bv-fab-container');
    if (!root || !cont) return;
    if (fabLayoutObs) fabLayoutObs.disconnect();
    if (fabLayoutRootObs) fabLayoutRootObs.disconnect();
    if (typeof MutationObserver === 'function') {
        fabLayoutObs = new MutationObserver(richiediFabLayout);
        fabLayoutObs.observe(cont, { attributes: true, attributeFilter: ['style'], subtree: true }); // tasti che compaiono/spariscono
        fabLayoutRootObs = new MutationObserver(richiediFabLayout);
        fabLayoutRootObs.observe(root, { attributes: true, attributeFilter: ['class', 'style'] }); // altezza HUD, apertura del modulo
    }
    window.removeEventListener('resize', richiediFabLayout);
    window.addEventListener('resize', richiediFabLayout);
    richiediFabLayout();
}

let menuFabAperto = false;
let menuFabTimer = null;
function toggleBvMenu(forza = null) {
    const cont = document.querySelector('#modal-bateolive-main .bv-fab-container');
    const btn = document.getElementById('bv-fab-menu');
    if (!cont || !btn) return;
    const apri = forza !== null ? !!forza : !menuFabAperto;
    menuFabAperto = apri;
    const visibili = [...cont.children].filter(el => el.style.display !== 'none');
    visibili.forEach((el, i) => {
        const dalBasso = visibili.length - 1 - i;
        el.style.transitionDelay = ((apri ? dalBasso : i) * 40) + 'ms';
    });
    cont.classList.toggle('chiuso', !apri);
    btn.classList.toggle('active', apri);
    btn.setAttribute('aria-expanded', String(apri));
    const testo = apri ? 'Nascondi i tasti' : 'Mostra i tasti';
    btn.setAttribute('aria-label', testo);
    btn.title = testo;
    clearTimeout(menuFabTimer);
    menuFabTimer = setTimeout(() => visibili.forEach(el => { el.style.transitionDelay = ''; }), 700);
    aggiornaFabLayout();
}

// Zoom a passi di mezzo livello (~x1.41): da 250 a 1000 m davanti sono 4 tocchi, abbastanza fine per rifinire la vista
const ZOOM_PASSO = 0.5;
function zoomBvMappa(verso) {
    if (!map) return;
    const z = bvZoom() + verso * ZOOM_PASSO;
    map.easeTo({ zoom: Math.min(bvZoomMax(), Math.max(bvZoomMin(), z)) - BV_ZOFF, duration: 200, essential: true });
}

function aggiornaBvZoomBtn() {
    if (!map) return;
    const zin = document.getElementById('bv-zoom-in'), zout = document.getElementById('bv-zoom-out');
    if (zin) zin.classList.toggle('disabled', bvZoom() >= bvZoomMax() - 0.01);
    if (zout) zout.classList.toggle('disabled', bvZoom() <= bvZoomMin() + 0.01);
}

function toggleBvCenterMap(forceState = null) {
    followUser = forceState !== null ? forceState : !followUser;
    document.getElementById('bv-fab-center').classList.toggle('active', followUser);
    
    if (followUser && userMarker && map) {
        bvVaiA(userMarker.getLatLng());
    }
    
    if (!followUser && courseUp) {
        toggleBvMapRotation(false);
    }
}

function toggleBvMapRotation(forceState = null) {
    courseUp = forceState !== null ? forceState : !courseUp;
    const fabRot = document.getElementById('bv-fab-rotate');
    fabRot.classList.toggle('active', courseUp);
    
    if (courseUp) {
        if (map) map.dragPan.disable();
        if (!followUser) toggleBvCenterMap(true);
        
        let h = lastValidHeading || 0;
        let normalizedHeading = h % 360;
        if (normalizedHeading < 0) normalizedHeading += 360;
        
        if (map) map.rotateTo(normalizedHeading, { duration: 250, essential: true });
    } else {
        if (map) map.dragPan.enable();
        if (map) map.rotateTo(0, { duration: 250, essential: true });
    }
}

function toggleBvGPS() {
    const fab = document.getElementById('bv-fab-gps');
    const hudCompass = document.getElementById('bv-hud-compass');
    const hudSpeed = document.getElementById('bv-hud-speed');
    const hudStatus = document.getElementById('bv-hud-status');
    const fabCenter = document.getElementById('bv-fab-center');
    const fabRotate = document.getElementById('bv-fab-rotate');

    if (fab.classList.contains('active')) {
        fab.classList.remove('active');
        bvZoomGpsDaFare = false;
        hudCompass.style.display = 'none';
        hudSpeed.style.display = 'none';
        hudStatus.style.display = 'none';
        fabCenter.style.display = 'none';
        fabRotate.style.display = 'none';
        document.getElementById('bv-fab-unit').style.display = 'none';
        toggleBvCenterMap(false);
        toggleBvMapRotation(false);
        
        azzeraLimiteVelocita();
        if (watchId) navigator.geolocation.clearWatch(watchId);
        if (userMarker) {
            userMarker.remove();
            userMarker = null;
        }
    } else {
        fab.classList.add('active');
        hudCompass.style.display = 'flex';
        hudSpeed.style.display = 'block';
        hudStatus.style.display = 'block';
        hudStatus.innerText = "Acquisizione GPS...";
        hudStatus.style.background = "rgba(0,0,0,0.6)";
        fabCenter.style.display = 'flex';
        fabRotate.style.display = 'flex';
        document.getElementById('bv-fab-unit').style.display = 'flex';
        
        toggleBvCenterMap(true);
        toggleBvMapRotation(true);   // col GPS acceso la mappa ruota subito con la rotta
        speedHistory = [];
        bvZoomGpsDaFare = true;   // al primo fix GPS si imposta lo zoom per vedere ~300 m davanti
        
        caricaLimitiVelocita();
        watchId = navigator.geolocation.watchPosition(elaboraBvPosizioneGPS, (err) => {
            hudStatus.innerText = "Errore GPS: " + err.message;
            hudStatus.style.background = "rgba(227, 0, 27, 0.8)";
            hudStatus.style.display = 'block';
        }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
    }
}

function elaboraBvPosizioneGPS(position) {
    const coords = position.coords;
    const now = Date.now();
    
    const hudStatus = document.getElementById('bv-hud-status');
    if (hudStatus.innerText === "Acquisizione GPS...") hudStatus.style.display = 'none'; 
    
    let rawSpeedMs = coords.speed || 0;
    speedHistory.push({ speed: rawSpeedMs, time: now });
    speedHistory = speedHistory.filter(entry => now - entry.time <= SMOOTHING_WINDOW_MS);
    let avgSpeedMs = speedHistory.reduce((sum, entry) => sum + entry.speed, 0) / speedHistory.length;

    let speedKmh = avgSpeedMs * 3.6;
    document.getElementById('bv-speed-val').textContent = speedKmh.toFixed(1);
    aggiornaLimiteVelocita(coords.latitude, coords.longitude, now);

    if (coords.heading !== null && (rawSpeedMs >= 0.5 || lastValidHeading === null)) {
        lastValidHeading = coords.heading;
    }
    
    let validHeading = lastValidHeading || 0;

    const svgArrow = `
    <div style="transform: rotate(${validHeading}deg); width:32px; height:32px; display:flex; align-items:center; justify-content:center; filter: drop-shadow(0px 3px 6px rgba(0,0,0,0.5)); transition: transform 0.2s linear;">
        <svg width="28" height="28" viewBox="0 0 24 24" style="fill:var(--bv-primary)" stroke="white" stroke-width="1.5" stroke-linejoin="round">
            <path d="M12 2L4 20L12 17L20 20L12 2Z"/>
        </svg>
    </div>`;
    
    const userIcon = BvGBvGL.divIcon({ html: svgArrow, className: '', iconSize: [32,32], iconAnchor: [16,16] });

    if (!userMarker) {
        userMarker = BvGBvGL.marker([coords.latitude, coords.longitude], {
            icon: userIcon, zIndexOffset: 2000, mapAligned: true
        });
        if (!rewind.attivo) userMarker.addTo(map);
    } else {
        userMarker.setLatLng([coords.latitude, coords.longitude]);
        userMarker.setIcon(userIcon);
    }
    
    let normalizedHeading = validHeading % 360;
    if (normalizedHeading < 0) normalizedHeading += 360;

    if (followUser) {
        const zGps = bvZoomGpsDaFare ? bvZoomPerMetriAvanti(BV_GPS_METRI_AVANTI, coords.latitude) : null;
        bvZoomGpsDaFare = false;
        bvVaiA([coords.latitude, coords.longitude], zGps !== null ? zGps : undefined, courseUp ? normalizedHeading : undefined);
    } else if (courseUp) {
        map.rotateTo(normalizedHeading, { duration: 250, essential: true });
    }

    const tape = document.getElementById('bv-compass-tape');
    const widthPerMark = 60; 
    const pxPerDegree = widthPerMark / 10; 
    const baseOffset = 36 * widthPerMark; 
    const targetX = - (baseOffset + (normalizedHeading * pxPerDegree)) + 125 - 30; 
    tape.style.transform = `translateX(${targetX}px)`;

    inviaBvPosizionePersonale(coords.latitude, coords.longitude, speedKmh, validHeading);
}

function inviaBvPosizionePersonale(lat, lon, speed, heading) {
    if (!currentUserId) return;

    const body = {
        id: currentUserId,
        lat: lat,
        lon: lon,
        speed: speed,
        heading: heading,
        nome: customUnitName || '', // solo il nome della barca: nessun dato personale
        line: ''
    };

    fetch(`${API_URL}/api/users/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    }).catch(err => console.error("Errore invio posizione:", err));
}

// ---- Finestra unità per i segnali degli altri utenti (corsa condivisa dal loro navigatore) ----
// Mostra linea, prossima fermata, ritardo e fermate; mai il nome dell'utente né il suo turno.
let ultimiUtenti = {};
const corseUtenti = new Map(); // `${uid}|${k}` -> { stato: 'caricamento' | 'ok' | 'errore', fermate, ts }

function bvBadgeRitardo(sec) {
    return Number.isFinite(sec) ? getDelayBadge(sec) : '';
}

function renderUserDrawer(uid) {
    const u = ultimiUtenti[uid];
    if (!u) return;
    activeSelection = { type: 'user', id: uid };
    const c = u.corsa && u.corsa.k ? u.corsa : null;
    const linea = String((c && c.linea) || u.line || '').trim();
    const nome = u.nome ? String(u.nome).trim() : '';
    const titolo = nome || (linea ? `Linea ${linea}` : 'Unità');
    const opts = {
        badge: linea ? bvDotLinea(linea) : '<span class="bv-dh-ico"><i class="fa-solid fa-ship"></i></span>',
        sub: nome ? (linea ? `Linea ${linea}` : '') : 'Segnale utente',
        focusKey: `user-${uid}-${c ? c.k : ''}`
    };
    if (!c) {
        openBateoLiveDrawer(titolo, `<p class="bv-empty">Nessuna corsa condivisa al momento.</p>`, opts);
        return;
    }

    const key = `${uid}|${c.k}`;
    const entry = corseUtenti.get(key);
    if (!entry) {
        // una sola corsa per utente in cache: tolgo le vecchie
        [...corseUtenti.keys()].forEach(k => { if (k.startsWith(uid + '|')) corseUtenti.delete(k); });
        corseUtenti.set(key, { stato: 'caricamento' });
        const fine = (voce) => {
            corseUtenti.set(key, voce);
            if (activeSelection && activeSelection.type === 'user' && activeSelection.id === uid) renderUserDrawer(uid);
        };
        fetch(`${API_URL}/api/users/${encodeURIComponent(uid)}/corsa?k=${encodeURIComponent(c.k)}`)
            .then(r => r.ok ? r.json() : null)
            .then(d => fine(d && Array.isArray(d.fermate) && d.fermate.length ? { stato: 'ok', fermate: d.fermate } : { stato: 'errore', ts: Date.now() }))
            .catch(() => fine({ stato: 'errore', ts: Date.now() }));
        openBateoLiveDrawer(titolo, `<p class="bv-empty">Caricamento…</p>`, opts);
        return;
    }
    if (entry.stato === 'caricamento') {
        openBateoLiveDrawer(titolo, `<p class="bv-empty">Caricamento…</p>`, opts);
        return;
    }
    if (entry.stato === 'errore') {
        if (Date.now() - entry.ts > 5000) corseUtenti.delete(key); // al prossimo aggiornamento riprova
        openBateoLiveDrawer(titolo, `<p class="bv-empty err">Fermate non disponibili.</p>`, opts);
        return;
    }

    const F = entry.fermate;               // [[nome, arrivo, partenza]] in secondi dal giorno del turno (orari programmati)
    const ultimo = F.length - 1;
    const idx = Math.min(Math.max(Math.trunc(c.idx) || 0, 0), ultimo);
    const rit = Number.isFinite(c.ritardo) ? c.ritardo : null;
    const fuoriOrario = rit != null && Math.abs(Math.round(rit / 60)) >= 1;
    const arrivata = c.stato === 'arrivato';
    const inSosta = c.stato === 'in fermata';
    const orarioProg = (i) => (i === ultimo ? F[i][1] : F[i][2]);

    let riepilogo;
    if (arrivata) {
        riepilogo = bvRiepilogo('Arrivata a', F[idx][0], bvBadgeRitardo(rit));
    } else if (inSosta) {
        riepilogo = bvRiepilogo('In sosta a', F[idx][0], bvBadgeRitardo(rit));
    } else {
        const ora = hhmm(orarioProg(idx) + (rit || 0));
        riepilogo = bvRiepilogo('Prossima fermata' + (c.fuori ? ' · fuori percorso' : ''), F[idx][0], `<div class="bv-sum-time">${ora}</div>${bvBadgeRitardo(rit)}`);
    }

    const riga = (etichetta, t) => bvRigaOrario(etichetta, `<b class="bv-st-main">${hhmm(t)}</b>`);
    let html = `<div class="bv-timeline-title">Percorso corsa attuale</div><div class="bv-tl">`;
    F.forEach((f, i) => {
        const passata = i < idx || (arrivata && i === idx);
        const corrente = !passata && inSosta && i === idx;
        const stato = passata ? 'PASSED' : corrente ? 'CURRENT' : 'FUTURE';
        let orari;
        if (stato === 'FUTURE') {
            const t = orarioProg(i);
            orari = fuoriOrario
                ? bvRigaOrario('', `<span class="bv-st-strike">${hhmm(t)}</span><b class="bv-st-main bv-st-big">${hhmm(t + rit)}</b>`)
                : bvRigaOrario('', `<b class="bv-st-main bv-st-big">${hhmm(t)}</b>`);
        } else {
            orari = riga('Arrivo', f[1]);
            if (corrente) orari += bvRigaOrario('Partenza', `<b class="bv-st-main bv-st-here">In sosta…</b>`);
            else if (i !== ultimo) orari += riga('Partenza', f[2]);
        }
        const badge = stato === 'PASSED' ? '' : bvBadgeRitardo(rit);
        html += bvRigaFermata(stato, (inSosta || !arrivata) && i === idx ? ' prossima' : '', f[0], orari, badge);
    });
    html += `</div>`;
    openBateoLiveDrawer(titolo, html, { ...opts, pinned: riepilogo });
}

async function sincronizzaPosizioneAltriUtenti() {
    if (!map || !currentUserId || rewind.attivo) return;
    try {
        const response = await fetch(`${API_URL}/api/users/live`);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const users = await response.json();
        if (rewind.attivo) return;
        const activeIds = Object.keys(users);

        const nextHiddenActvUnitNames = new Set();

        activeIds.forEach(uid => {
            if (uid === currentUserId) return; 

            const u = users[uid];
            const uHeading = u.heading || 0;
            const uLine = u.line ? u.line.trim() : '';

            const normalizedUnitName = normalizzaNomeUnita(u.nome);
            if (normalizedUnitName) nextHiddenActvUnitNames.add(normalizedUnitName);

            let iconHtml = '';
            let iconSize = [32, 32];
            let iconAnchor = [16, 16];

            if (uLine) {
                const c = getLineColors(uLine.toUpperCase());
                iconHtml = `<div class="bv-boat-icon" style="background-color: ${c.bg}; color: ${c.text}; border: 3px solid var(--bv-ok); width: 26px; height: 26px; box-sizing: border-box;">${uLine}</div>`;
                iconSize = [26, 26];
                iconAnchor = [13, 13];
            } else {
                iconHtml = `
                <div style="transform: rotate(${uHeading}deg); width:32px; height:32px; display:flex; align-items:center; justify-content:center; filter: drop-shadow(0px 3px 6px rgba(0,0,0,0.5)); transition: transform 0.2s linear;">
                    <svg width="28" height="28" viewBox="0 0 24 24" style="fill:var(--bv-ok)" stroke="white" stroke-width="1.5" stroke-linejoin="round">
                        <path d="M12 2L4 20L12 17L20 20L12 2Z"/>
                    </svg>
                </div>`;
            }

            const icon = BvGBvGL.divIcon({ html: iconHtml, className: '', iconSize: iconSize, iconAnchor: iconAnchor });

            let popupContent = `<div style="text-align:center;">Velocità: ${parseFloat(u.speed || 0).toFixed(1)} km/h</div>`;
            if (u.nome) {
                popupContent = `<div style="text-align:center;"><b>${bvEsc(u.nome)}</b><br>Velocità: ${parseFloat(u.speed || 0).toFixed(1)} km/h</div>`;
            }

            // con la corsa condivisa il tocco apre la finestra unità; altrimenti resta il popup con la velocità
            ultimiUtenti[uid] = u;
            const conCorsa = !!(u.corsa && u.corsa.k);
            if (otherUsersMarkers[uid]) {
                const m = otherUsersMarkers[uid];
                m.setLatLng([u.lat, u.lon]);
                m.setIcon(icon);
                if (conCorsa) { if (m.getPopup()) m.unbindPopup(); }
                else if (m.getPopup()) m.getPopup().setContent(popupContent);
                else m.bindPopup(popupContent);
            } else {
                const marker = BvGBvGL.marker([u.lat, u.lon], { icon: icon, mapAligned: true }).addTo(map);
                if (!conCorsa) marker.bindPopup(popupContent);
                marker.on('click', () => {
                    const cu = ultimiUtenti[uid];
                    if (cu && cu.corsa && cu.corsa.k) renderUserDrawer(uid);
                });
                otherUsersMarkers[uid] = marker;
            }
            if (activeSelection && activeSelection.type === 'user' && activeSelection.id === uid) renderUserDrawer(uid);
        });

        Object.keys(otherUsersMarkers).forEach(uid => {
            if (!activeIds.includes(uid)) {
                otherUsersMarkers[uid].remove();
                delete otherUsersMarkers[uid];
                delete ultimiUtenti[uid];
                if (activeSelection && activeSelection.type === 'user' && activeSelection.id === uid) closeBateoLiveDrawer();
            }
        });

        hiddenActvUnitNames = nextHiddenActvUnitNames;
        aggiornaVisibilitaBarcheActv();
    } catch (error) { console.error("Errore ricezione altri utenti:", error); }
}

function lockBateoLiveMap() {
    if (!map) return;
    map.dragPan.disable();
    map.scrollZoom.disable();
    map.doubleClickZoom.disable();
    map.touchZoomRotate.disable();
}

function unlockBateoLiveMap() {
    if (!map) return;
    map.dragPan.enable();
    map.scrollZoom.enable();
    map.doubleClickZoom.enable();
    map.touchZoomRotate.enable();
    map.touchZoomRotate.disableRotation();
    if (courseUp) map.dragPan.disable();   // con la mappa ruotata col GPS il trascinamento resta bloccato
}

function chiudiBateoLive() {
    if (rewind.attivo) chiudiRewind();
    document.getElementById('modal-bateolive-main').style.display = 'none';
    closeBateoLiveDrawer();
    segnaliCaricati = false;   // alla prossima apertura si rilegge l'elenco dei segnali
    if (watchId) navigator.geolocation.clearWatch(watchId);
    document.getElementById('bv-hud-compass').style.display = 'none';
    document.getElementById('bv-hud-speed').style.display = 'none';
    fermaOrologioHud();
    document.getElementById('bv-fab-center').style.display = 'none';
    document.getElementById('bv-fab-rotate').style.display = 'none';
    document.getElementById('bv-fab-unit').style.display = 'none';
    toggleBvMenu(false);
    document.getElementById('bv-fab-gps').classList.remove('active');
    
    courseUp = false;
    followUser = false;
    if (map) { map.jumpTo({ bearing: 0 }); map.dragPan.enable(); }

    if (fetchInterval) {
        clearInterval(fetchInterval);
        fetchInterval = null;
    }
}

let drawerFocusKey = null;

function closeBateoLiveDrawer() {
    const eraWebcam = activeSelection && activeSelection.type === 'webcam';
    activeSelection = null;
    if (eraWebcam) { // togliere l'iframe ferma il video (altrimenti l'audio continua a finestra chiusa)
        const c = document.getElementById('bv-drawer-content');
        if (c) c.innerHTML = '';
    }
    drawerFocusKey = null;
    const drawer = document.getElementById('bv-drawer');
    if (drawer) drawer.classList.remove('open');
}

// opts: { badge: html a sinistra del titolo, sub: riga sotto il titolo, pinned: html fisso sotto l'intestazione (non scorre),
//         focusKey: quando cambia, la lista scorre alla fermata corrente/prossima (gli aggiornamenti live non toccano lo scroll) }
function openBateoLiveDrawer(title, htmlContent, opts = {}) {
    const content = document.getElementById('bv-drawer-content');
    document.getElementById('bv-drawer-title').textContent = title;
    const sub = document.getElementById('bv-drawer-sub');
    sub.textContent = opts.sub || '';
    sub.hidden = !opts.sub;
    document.getElementById('bv-drawer-badge').innerHTML = opts.badge || '';
    content.innerHTML = `<div class="bv-drawer-section">${htmlContent}</div>`;
    const pinned = document.getElementById('bv-drawer-pinned');
    if (pinned) pinned.innerHTML = opts.pinned || '';
    document.getElementById('bv-drawer').classList.add('open');

    if (!opts.focusKey) { drawerFocusKey = null; return; }
    if (opts.focusKey === drawerFocusKey) return;
    const target = content.querySelector('.bv-st.corrente, .bv-st.prossima');
    if (!target) return;
    drawerFocusKey = opts.focusKey;
    const dy = target.getBoundingClientRect().top - content.getBoundingClientRect().top;
    content.scrollTop += dy - content.clientHeight / 3;
}

function chiudiBateoLiveModals(e) {
    if (e && e.target && e.target.classList && !e.target.classList.contains('bv-modal-overlay')) return;
    document.getElementById('bv-search-modal').classList.remove('active');
    document.getElementById('bv-filter-modal').classList.remove('active');
    document.getElementById('bv-unit-modal').classList.remove('active');
    const tmStile = document.getElementById('bv-stile-modal'); if (tmStile) tmStile.classList.remove('active');
    const tmImp = document.getElementById('bv-imp-modal'); if (tmImp) tmImp.classList.remove('active');
    document.getElementById('bv-search-suggestions').classList.remove('active');

    unlockBateoLiveMap();

    const searchBtn = document.getElementById('bv-search-btn');
    if (searchBtn) {
        searchBtn.innerText = "Cerca";
        searchBtn.classList.remove("error");
    }
}

function apriBateoLiveSearchModal() {
    document.getElementById('bv-search-modal').classList.add('active');
    lockBateoLiveMap();
    const input = document.getElementById('bv-search-input');
    input.value = '';
    setTimeout(() => input.focus(), 50);
}

// ---- Filtri: due categorie (Vaporetti e Bus), chiuse di default, ognuna con l'interruttore generale e le sue linee
let bvFiltroBozza = null;                      // copia su cui lavora il modale finche' non si preme "Applica filtro"
let bvFiltroAperte = { nav: false, bus: false };
const BV_CATEGORIE = [{ id: 'nav', titolo: 'Vaporetti' }, { id: 'bus', titolo: 'Bus' }];
const categoriaMezzo = (boat) => (eMezzoSuGomma(boat) ? 'bus' : 'nav');

function mezzoVisibileFiltro(boat) {
    const f = filtroMezzi[categoriaMezzo(boat)];
    return !f.off && !f.nascoste.has(String(boat.line).toUpperCase());
}

function bvLineeCategoria(cat) {
    return [...new Set(globalBoats.filter(b => b.line !== '-' && categoriaMezzo(b) === cat).map(b => String(b.line)))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function bvFiltroHtml() {
    return BV_CATEGORIE.map(cat => {
        const linee = bvLineeCategoria(cat.id), f = bvFiltroBozza[cat.id];
        const accesa = (l) => !f.off && !f.nascoste.has(l.toUpperCase());
        const visibili = linee.filter(accesa).length;
        const aperta = bvFiltroAperte[cat.id];
        const righe = linee.length ? linee.map(l => {
            const esempio = globalBoats.find(b => String(b.line) === l && categoriaMezzo(b) === cat.id);
            return `
            <div class="bv-toggle-row">
                <div class="bv-toggle-info">
                    ${bvDotLinea(l, esempio)}
                    <span>Linea ${bvEsc(l)}</span>
                </div>
                <label class="bv-switch">
                    <input type="checkbox" value="${bvEsc(l)}" class="bv-line-filter-cb" data-cat="${cat.id}" ${accesa(l) ? 'checked' : ''}>
                    <span class="bv-slider"></span>
                </label>
            </div>`;
        }).join('') : '<p class="bv-empty">Nessuna linea attiva trovata.</p>';
        return `
        <div class="bv-fcat${aperta ? ' aperta' : ''}">
            <div class="bv-fcat-head">
                <button type="button" class="bv-fcat-btn" data-cat="${cat.id}" aria-expanded="${aperta}">
                    <i class="fa-solid fa-chevron-right bv-fcat-chev"></i>
                    <span>${cat.titolo}</span>
                    <span class="bv-fcat-n">${visibili}/${linee.length}</span>
                </button>
                <label class="bv-switch" title="${cat.titolo}: tutte le linee">
                    <input type="checkbox" class="bv-cat-cb" data-cat="${cat.id}" ${f.off ? '' : 'checked'}>
                    <span class="bv-slider"></span>
                </label>
            </div>
            <div class="bv-fcat-body">${righe}</div>
        </div>`;
    }).join('');
}

function bvFiltroRender() {
    const el = document.getElementById('bv-filter-list');
    if (!el || !bvFiltroBozza) return;
    const alto = el.scrollTop;
    el.innerHTML = bvFiltroHtml();
    el.scrollTop = alto;
}

function bvFiltroEventi() {
    const el = document.getElementById('bv-filter-list');
    if (!el || el._bvFiltro) return;
    el._bvFiltro = true;
    el.addEventListener('click', (e) => {
        const btn = e.target.closest('.bv-fcat-btn');
        if (!btn) return;
        bvFiltroAperte[btn.dataset.cat] = !bvFiltroAperte[btn.dataset.cat];
        bvFiltroRender();
    });
    el.addEventListener('change', (e) => {
        const t = e.target, cat = t.dataset && t.dataset.cat;
        if (!cat || !bvFiltroBozza) return;
        const f = bvFiltroBozza[cat];
        if (t.classList.contains('bv-cat-cb')) {
            // interruttore generale: acceso = tutte le linee, spento = nessuna
            f.off = !t.checked;
            f.nascoste.clear();
        } else if (t.classList.contains('bv-line-filter-cb')) {
            const linea = t.value.toUpperCase(), tutte = bvLineeCategoria(cat).map(l => l.toUpperCase());
            if (f.off) {
                if (t.checked) { f.off = false; f.nascoste = new Set(tutte.filter(l => l !== linea)); } // categoria spenta: accendendo una linea resta solo quella
            } else if (t.checked) f.nascoste.delete(linea);
            else f.nascoste.add(linea);
            if (!f.off && tutte.length && tutte.every(l => f.nascoste.has(l))) { f.off = true; f.nascoste.clear(); } // tutte le linee spente = categoria spenta
        }
        bvFiltroRender();
    });
}

async function openBateoLiveFilterModalInternal() {
    document.getElementById('bv-filter-modal').classList.add('active');
    lockBateoLiveMap();
    bvFiltroBozza = {
        nav: { off: filtroMezzi.nav.off, nascoste: new Set(filtroMezzi.nav.nascoste) },
        bus: { off: filtroMezzi.bus.off, nascoste: new Set(filtroMezzi.bus.nascoste) }
    };
    bvFiltroAperte = { nav: false, bus: false };
    bvFiltroEventi();
    bvFiltroRender();
}

function apriBateoLiveFilterModal() {
    openBateoLiveFilterModalInternal();
}

function applicaBateoLiveFilter() {
    if (bvFiltroBozza) filtroMezzi = bvFiltroBozza;
    bvFiltroBozza = null;
    pianificaFermateBus();

    chiudiBateoLiveModals({ target: { classList: { contains: () => true } } });

    Object.keys(boatMarkers).forEach(id => {
        oms.removeMarker(boatMarkers[id]);
        boatMarkers[id].remove();
        delete boatMarkers[id];
    });
    fetchAndUpdateBoats();
}

function selezionaBateoLiveSuggestion(type, id) {
    chiudiBateoLiveModals({ target: { classList: { contains: () => true } } });
    if (type === 'stop') {
        const stop = globalStops.find(s => s.id === id);
        if (stop) {
            bvVaiA([stop.lat, stop.lon], 16);
            renderStopDrawer(stop);
        }
    } else if (type === 'boat') {
        const boat = globalBoats.find(b => b.id === id);
        if (boat) {
            bvVaiA([boat.lat, boat.lon], 16);
            renderBoatDrawer(boat);
        }
    }
}

function eseguiBateoLiveSearch() {
    const query = document.getElementById('bv-search-input').value.toLowerCase().trim();
    const btn = document.getElementById('bv-search-btn');

    if (!query) return;

    const suggBox = document.getElementById('bv-search-suggestions');
    const items = suggBox.querySelectorAll('.bv-suggestion-item');

    if (items.length > 0 && items[0].innerText !== 'Nessun risultato trovato') {
        items[0].click();
        return;
    }

    btn.innerText = "Nessun Risultato";
    btn.classList.add("error");
    setTimeout(() => {
        btn.innerText = "Cerca";
        btn.classList.remove("error");
    }, 2000);
}

// true se la corsa è accoppiata a un'unità live che locateBateoLiveBoat() può mostrare
function bvCorsaConUnita(staticTripId, liveBoatId) {
    if (liveBoatId && globalBoats.some(b => !b.simulated && b.id === liveBoatId)) return true;
    return globalBoats.some(b => !b.simulated && b.tripId === staticTripId);
}

// Corse della finestra fermata aperta: servono per aprire il percorso di una corsa non rilevata dal GPS
let bvCorseFermata = {};

function bvUnitaDaOrario(staticTripId) {
    const arr = bvCorseFermata[staticTripId] || {};
    return { id: 'sim-' + staticTripId, label: 'Corsa da orario', line: arr.routeId || '-', tripId: staticTripId, simulated: true, destination: arr.destination || '' };
}

function locateBateoLiveBoat(staticTripId, liveBoatId) {
    let boat = null;
    if (liveBoatId) {
        boat = globalBoats.find(b => !b.simulated && b.id === liveBoatId);
    }
    if (!boat) {
        boat = globalBoats.find(b => !b.simulated && b.tripId === staticTripId);
    }

    if (boat) {
        bvVaiA([boat.lat, boat.lon], 16);
        renderBoatDrawer(boat);
        return;
    }

    // Corsa non rilevata dal GPS: si apre il percorso con tutte le fermate e gli orari programmati
    const sim = globalBoats.find(b => b.simulated && b.tripId === staticTripId);
    if (sim) bvVaiA([sim.lat, sim.lon], 16);
    renderBoatDrawer(sim || bvUnitaDaOrario(staticTripId));
}

function showBateoLiveError(show, message) {
    const banner = document.getElementById('bv-error-banner');
    if (!banner) return;
    if (message) document.getElementById('bv-error-banner-text').innerText = message;
    banner.classList.toggle('active', !!show);
}

function formatTime(unixTimestamp) {
    if (!unixTimestamp || isNaN(unixTimestamp)) return '--:--';
    const d = new Date(unixTimestamp * 1000);
    return d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

function getDelayBadge(delaySec) {
    if (delaySec === null || delaySec === undefined) return ''; // corsa non rilevata: nessun ritardo noto, niente "In orario"
    if (delaySec === 0) return `<span class="bv-pill bv-pill-ok">In orario</span>`;
    const min = Math.round(delaySec / 60);
    if (min >= 1) return `<span class="bv-pill bv-pill-bad" title="In ritardo di ${min} min">+${min}'</span>`;
    if (min <= -1) return `<span class="bv-pill bv-pill-warn" title="In anticipo di ${-min} min">${min}'</span>`;
    return `<span class="bv-pill bv-pill-ok">In orario</span>`;
}

const bvEsc = (v) => (v == null ? '' : String(v)).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Badge della linea con i colori ACTV (gli stessi di mappa e navigatore)
function bvDotLinea(line, mezzo) {
    const c = mezzo && mezzo.line === line ? coloriMezzo(mezzo) : getLineColors(String(line).toUpperCase());
    const gomma = !!mezzo && mezzo.line === line && eMezzoSuGomma(mezzo);
    return `<span class="bv-line-dot${gomma ? ' bv-line-bus' : ''}" style="background-color:${c.bg};color:${c.text};border-color:${c.border};">${bvEsc(line)}</span>`;
}

// Riquadro di riepilogo in cima al pannello
function bvRiepilogo(etichetta, valore, destra = '') {
    return `<div class="bv-sum"><div class="bv-sum-txt"><div class="bv-sum-lbl">${etichetta}</div><div class="bv-sum-val">${bvEsc(valore)}</div></div>${destra ? `<div class="bv-sum-right">${destra}</div>` : ''}</div>`;
}

// Riga del percorso: nodo sulla linea verticale, nome fermata, orari e badge
function bvRigaFermata(stato, extra, nome, orari, badge) {
    const cls = stato === 'PASSED' ? 'passata' : (stato === 'CURRENT' ? 'corrente' : 'futura');
    return `<div class="bv-st ${cls}${extra || ''}"><span class="bv-st-node"></span><span class="bv-st-name">${bvEsc(nome)}</span><div class="bv-st-time">${orari}${badge || ''}</div></div>`;
}

function bvRigaOrario(etichetta, valore, extraClass = '') {
    return `<div class="bv-st-line">${etichetta ? `<span class="bv-st-lbl">${etichetta}</span>` : ''}${valore}</div>`;
}

function buildTimeLine(label, scheduled, estimated, isDelayed) {
    if (estimated) {
        if (isDelayed && scheduled) {
            return bvRigaOrario(label, `<span class="bv-st-strike">${formatTime(scheduled)}</span><b class="bv-st-main">${formatTime(estimated)}</b>`);
        }
        return bvRigaOrario(label, `<b class="bv-st-main">${formatTime(scheduled || estimated)}</b>`);
    }
    return bvRigaOrario(label, `<b class="bv-st-main">--:--</b>`);
}

async function renderBoatDrawer(boat) {
    activeSelection = { type: 'boat', data: boat };
    const opts = {
        badge: bvDotLinea(boat.line, boat),
        sub: [boat.line && boat.line !== '-' ? `Linea ${boat.line}` : '', boat.simulated && boat.lat ? 'posizione stimata' : ''].filter(Boolean).join(' · '),
        focusKey: `boat-${boat.id}`
    };

    if (!boat.tripId) {
        openBateoLiveDrawer(boat.label, `<p class="bv-empty">In attesa di assegnazione corsa…</p>`, opts);
        return;
    }

    try {
        const res = await fetch(`${API_URL}/api/trip/${boat.tripId}/${boat.id}`);
        const stopTimes = await res.json();

        if (!activeSelection || activeSelection.type !== 'boat' || activeSelection.data.id !== boat.id) return;

        if (stopTimes.length === 0) {
            openBateoLiveDrawer(boat.label, `<p class="bv-empty">Nessun orario disponibile per la corsa.</p>`, opts);
            return;
        }

        // riepilogo: dove si trova l'unità adesso (in sosta) o qual è la prossima fermata
        const idxCorr = stopTimes.findIndex(st => st.status === 'CURRENT');
        const idxProx = idxCorr >= 0 ? idxCorr : stopTimes.findIndex(st => st.status === 'FUTURE');
        const prox = stopTimes[idxProx];
        let riepilogo;
        if (!prox) {
            riepilogo = bvRiepilogo('Stato', 'Corsa terminata');
        } else if (idxCorr >= 0) {
            riepilogo = bvRiepilogo('In sosta a', prox.stopName, getDelayBadge(prox.delay));
        } else {
            const ora = formatTime(prox.estimatedDeparture || prox.estimatedArrival || prox.scheduledDeparture || prox.scheduledArrival);
            riepilogo = bvRiepilogo('Prossima fermata', prox.stopName, `<div class="bv-sum-time">${ora}</div>${getDelayBadge(prox.delay)}`);
        }

        // corsa non rilevata dal GPS: l'avviso resta fissato in alto, sopra il riepilogo della prossima fermata
        const simNote = boat.simulated
            ? `<div class="bv-sim-note">${boat.lat ? 'Corsa non rilevata dal GPS: <b>posizione stimata</b> in base all\'orario programmato, il ritardo non è noto.' : 'Corsa non rilevata dal GPS: orari programmati, il ritardo non è noto.'}</div>`
            : '';
        let html = `<div class="bv-timeline-title">${boat.simulated ? 'Percorso corsa · orari programmati' : 'Percorso corsa attuale'}</div><div class="bv-tl">`;
        stopTimes.forEach((st, i) => {
            const isOffSchedule = Math.abs(Math.round(st.delay / 60)) >= 1;

            let orari;
            if (st.status === 'FUTURE') {
                const targetSched = st.scheduledDeparture || st.scheduledArrival;
                const targetEst = st.estimatedDeparture || st.estimatedArrival;
                if (targetEst) {
                    if (isOffSchedule && targetSched) {
                        orari = bvRigaOrario('', `<span class="bv-st-strike">${formatTime(targetSched)}</span><b class="bv-st-main bv-st-big">${formatTime(targetEst)}</b>`);
                    } else {
                        orari = bvRigaOrario('', `<b class="bv-st-main bv-st-big">${formatTime(targetSched || targetEst)}</b>`);
                    }
                } else {
                    orari = bvRigaOrario('', `<b class="bv-st-main bv-st-big">--:--</b>`);
                }
            } else {
                const arrHtml = buildTimeLine('Arrivo', st.scheduledArrival, st.estimatedArrival, isOffSchedule);
                const depHtml = st.status === 'CURRENT'
                    ? bvRigaOrario('Partenza', `<b class="bv-st-main bv-st-here">In sosta…</b>`)
                    : buildTimeLine('Partenza', st.scheduledDeparture, st.estimatedDeparture, isOffSchedule);
                orari = arrHtml + depHtml;
            }

            html += bvRigaFermata(st.status, i === idxProx ? ' prossima' : '', st.stopName, orari, getDelayBadge(st.delay));
        });
        html += `</div>`;
        openBateoLiveDrawer(boat.label, html, { ...opts, pinned: simNote + riepilogo });
    } catch (e) { console.error(e); }
}

async function renderStopDrawer(stop) {
    if (rewind.attivo) return; // in rewind le fermate non mostrano i dati live
    activeSelection = { type: 'stop', data: stop };
    const fermataBus = Array.isArray(stop.modi) && !stop.modi.includes('nav');
    const opts = { badge: `<span class="bv-dh-ico"><i class="fa-solid ${fermataBus ? 'fa-bus' : 'fa-anchor'}"></i></span>`, sub: fermataBus ? 'Fermata bus' : 'Fermata' };
    try {
        const res = await fetch(`${API_URL}/api/stop/${stop.id}`);
        const arrivals = await res.json();

        if (!activeSelection || activeSelection.type !== 'stop' || activeSelection.data.id !== stop.id) return;

        bvCorseFermata = {};
        arrivals.forEach(a => { bvCorseFermata[a.tripId] = a; });
        let html = `<div class="bv-timeline-title">Partenze da un'ora fa alle prossime 3 ore</div>`;
        if (arrivals.length === 0) {
            html += `<p class="bv-empty">Nessuna partenza in programma.</p>`;
        } else {
            arrivals.forEach(arr => {
                const badgeHtml = getDelayBadge(arr.delay);
                const isOffSchedule = Math.abs(Math.round(arr.delay / 60)) >= 1;

                let timeHtml;
                if (arr.estimated) {
                    if (isOffSchedule && arr.scheduled) {
                        timeHtml = bvRigaOrario('', `<span class="bv-st-strike">${formatTime(arr.scheduled)}</span><b class="bv-st-main">${formatTime(arr.estimated)}</b>`);
                    } else {
                        timeHtml = bvRigaOrario('', `<b class="bv-st-main">${formatTime(arr.scheduled || arr.estimated)}</b>`);
                    }
                } else {
                    timeHtml = bvRigaOrario('', `<b class="bv-st-main">--:--</b>`);
                }

                const cls = arr.status === 'PASSED' ? ' passata' : (arr.status === 'CURRENT' ? ' corrente' : '');
                let stato = '';
                if (arr.status === 'PASSED') stato = '<span>Partito</span>';
                else if (arr.status === 'CURRENT') stato = '<span class="here">In sosta</span>';

                const dest = bvEsc(arr.destination || 'Sconosciuta');
                html += `
                <div class="bv-dep${cls}" onclick="locateBateoLiveBoat('${arr.tripId}', '${arr.liveBoatId || ''}')">
                    ${bvDotLinea(arr.routeId, { line: arr.routeId, mode: arr.mode })}
                    <div class="bv-dep-txt">
                        <div class="bv-dep-dest" title="${dest}">${dest}</div>
                        <div class="bv-dep-sub">${stato}<span id="msg-${arr.tripId}" class="bv-dep-msg"></span></div>
                    </div>
                    ${bvCorsaConUnita(arr.tripId, arr.liveBoatId) ? '<span class="bv-dep-live" title="Unità accoppiata: tocca per vederla in mappa"><span class="bv-dep-live-dot"></span>live</span>' : ''}
                    <div class="bv-dep-time">${timeHtml}${badgeHtml}</div>
                </div>`;
            });
        }
        openBateoLiveDrawer(stop.name, html, opts);
    } catch (e) { console.error(e); }
}

// ---- Fermate bus: mostrate solo con zoom alto (sono oltre 2.200); disegnate da un layer vettoriale, senza un elemento DOM per fermata
const BV_ZOOM_FERMATE_BUS = 15;
let fermateBusTutte = null;          // elenco completo, scaricato una volta sola al primo zoom utile
let fermateBusInCaricamento = false;
let fermateBusTimer = null;
let fermateBusMostrate = false;

function pianificaFermateBus() {
    clearTimeout(fermateBusTimer);
    fermateBusTimer = setTimeout(aggiornaFermateBus, 150);
}

function bvFermateBusGeoJson() {
    return {
        type: 'FeatureCollection',
        features: (fermateBusTutte || []).map(stop => ({
            type: 'Feature',
            properties: { id: String(stop.id) },
            geometry: { type: 'Point', coordinates: [stop.lon, stop.lat] }
        }))
    };
}

async function aggiornaFermateBus() {
    if (!map) return;
    const visibili = bvZoom() >= BV_ZOOM_FERMATE_BUS && !filtroMezzi.bus.off;
    if (!visibili) {
        if (fermateBusMostrate) { bvImpostaGeo('fermate', null); fermateBusMostrate = false; }
        return;
    }
    if (!fermateBusTutte) {
        if (fermateBusInCaricamento) return;
        fermateBusInCaricamento = true;
        try {
            const res = await fetch(`${API_URL}/api/stops?modo=bus`);
            if (!res.ok) throw new Error('HTTP ' + res.status);
            fermateBusTutte = (await res.json()).filter(stop => Array.isArray(stop.modi) && !stop.modi.includes('nav')); // un server vecchio senza 'modi' non da' fermate bus
        } catch (e) {
            console.error('Errore caricamento fermate bus:', e);
            return;
        } finally { fermateBusInCaricamento = false; }
    }
    if (!fermateBusMostrate) { bvImpostaGeo('fermate', bvFermateBusGeoJson()); fermateBusMostrate = true; }
}

// tocco su una fermata bus: apre la sua scheda (il layer sta nello stile, il gestore resta valido a ogni cambio di stile)
function bvCollegaFermateBus() {
    map.on('click', 'bv-fermate-bus', (e) => {
        const f = e.features && e.features[0];
        const stop = f && (fermateBusTutte || []).find(x => String(x.id) === f.properties.id);
        if (stop) renderStopDrawer(stop);
    });
    map.on('mouseenter', 'bv-fermate-bus', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'bv-fermate-bus', () => { map.getCanvas().style.cursor = ''; });
}

async function loadStops() {
    try {
        const res = await fetch(`${API_URL}/api/stops`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        globalStops = (await res.json()).filter(stop => !Array.isArray(stop.modi) || stop.modi.includes('nav')); // le fermate bus hanno un loro strato (zoom alto)
        showBateoLiveError(false);
        
        const stopIcon = BvGL.divIcon({ html: '<div class="bv-stop-icon-inner"></div>', className: 'bv-stop-icon-wrap', iconSize: [14, 14], iconAnchor: [7, 7] });

        globalStops.forEach(stop => {
            const marker = BvGL.marker([stop.lat, stop.lon], { icon: stopIcon }).addTo(map);
            marker.on('click', () => renderStopDrawer(stop));
            oms.addMarker(marker);
        });
    } catch (e) {
        console.error("Errore caricamento fermate:", e);
        showBateoLiveError(true, "Impossibile collegarsi al server. Verifica la connessione.");
    }
}

// Normalizza un nome unità per il confronto: maiuscolo, senza prefisso M/S M/B M/N M/Z
// (con o senza slash/spazio, es. "M/S 200", "MS200", "M/S200" -> "200"), e senza spazi/simboli superflui.
function normalizzaNomeUnita(nome) {
    if (!nome) return '';
    return nome
        .toUpperCase()
        .replace(/\bM\s*\/?\s*[SBNZ]\b\.?\s*/g, '')
        .replace(/[^A-Z0-9]+/g, ' ')
        .trim();
}

// ---- Icone dei mezzi: goccia (battelli) e pillola (bus/tram), orientate verso la direzione di marcia
const boatHeadings = {};       // id -> { lat, lon, h }: ultima posizione usata e direzione nota (gradi, 0 = nord, in senso orario)
const BV_MOVIMENTO_MIN_M = 6;  // sotto questo spostamento tra due aggiornamenti la direzione resta quella di prima

function bvDistanzaM(lat1, lon1, lat2, lon2) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
function bvRotta(lat1, lon1, lat2, lon2) {
    const rad = Math.PI / 180;
    const y = Math.sin((lon2 - lon1) * rad) * Math.cos(lat2 * rad);
    const x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos((lon2 - lon1) * rad);
    return (Math.atan2(y, x) / rad + 360) % 360;
}

// Direzione di marcia: quella dal server (corse simulate) se c'e', altrimenti ricavata dallo spostamento tra due aggiornamenti. null = ancora ignota.
function direzioneMezzo(boat) {
    if (Number.isFinite(boat.heading)) { boatHeadings[boat.id] = { lat: boat.lat, lon: boat.lon, h: boat.heading }; return boat.heading; }
    const prev = boatHeadings[boat.id];
    if (!prev) { boatHeadings[boat.id] = { lat: boat.lat, lon: boat.lon, h: null }; return null; }
    if (bvDistanzaM(prev.lat, prev.lon, boat.lat, boat.lon) >= BV_MOVIMENTO_MIN_M) {
        prev.h = Math.round(bvRotta(prev.lat, prev.lon, boat.lat, boat.lon));
        prev.lat = boat.lat; prev.lon = boat.lon;
    }
    return prev.h;
}

const eMezzoSuGomma = (boat) => !!boat.mode && boat.mode !== 'nav'; // bus e tram: pillola; battelli: goccia

// Colori: i battelli hanno quelli ACTV di sempre; bus e tram sono tutti rossi con scritta bianca
function coloriMezzo(boat) {
    if (eMezzoSuGomma(boat)) {
        // tutti i bus con linea: rosso con scritta bianca (le linee bus hanno gli stessi numeri dei battelli ma non ne prendono i colori)
        return !boat.line || String(boat.line) === '-' ? { bg: '#6b7280', text: '#ffffff', border: '#ffffff' } : { bg: '#E31E24', text: '#ffffff', border: '#ffffff' };
    }
    return getLineColors(String(boat.line).toUpperCase());
}

// Goccia: corpo tondo (r 13) con la punta in alto, che indica la direzione. Senza direzione nota resta un cerchio.
// Pillola: capsula lunga nel senso di marcia con un piccolo chevron sul lato anteriore.
function iconaMezzo(boat) {
    const c = coloriMezzo(boat);
    const h = direzioneMezzo(boat);
    const gomma = eMezzoSuGomma(boat);
    const stroke = boat.simulated ? '#2f81f7' : c.border;
    const sw = 2.5;
    let forma;
    if (gomma) {
        forma = `<rect x="9" y="1.5" width="22" height="37" rx="11" fill="${c.bg}" stroke="${stroke}" stroke-width="${sw}"/>`
            + (h === null ? '' : `<path d="M15.5 8.5 L20 4.5 L24.5 8.5" fill="none" stroke="${c.text}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`);
    } else {
        forma = h === null
            ? `<circle cx="20" cy="20" r="13" fill="${c.bg}" stroke="${stroke}" stroke-width="${sw}"/>`
            : `<path d="M20 1 L29.88 11.55 A13 13 0 1 1 10.12 11.55 Z" fill="${c.bg}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    }
    const linea = bvEsc(String(boat.line));
    const piccolo = String(boat.line).length >= 3 ? ' style="font-size:9.5px"' : '';
    const stile = `width:40px;height:40px;color:${c.text};--h:${h === null ? 0 : h}deg;`;
    const html = `<div class="bv-veh${boat.simulated ? ' bv-veh-sim' : ''}" style="${stile}">`
        + `<div class="bv-veh-shape"><svg viewBox="0 0 40 40" aria-hidden="true">${forma}</svg></div>`
        + `<span class="bv-veh-txt"${piccolo}>${linea}</span>`
        + (boat.simulated ? '<span class="bv-sim-badge">S</span>' : '')
        + `</div>`;
    return BvGL.divIcon({ html, className: '', iconSize: [40, 40], iconAnchor: [20, 20] });
}

// Crea/aggiorna/rimuove il marker di una singola unità ACTV, nascondendola se un altro
// utente ha inserito manualmente lo stesso nome unità (i suoi dati GPS sono più precisi).
function renderOrHideBoatMarker(boat) {
    if (!boat.lat || !boat.lon) return;

    if (!mezzoVisibileFiltro(boat)) {
        if (boatMarkers[boat.id]) {
            oms.removeMarker(boatMarkers[boat.id]);
            boatMarkers[boat.id].remove();
            delete boatMarkers[boat.id];
        }
        return;
    }

    const normalizedLabel = normalizzaNomeUnita(boat.label);
    if (normalizedLabel && hiddenActvUnitNames.has(normalizedLabel)) {
        if (boatMarkers[boat.id]) {
            oms.removeMarker(boatMarkers[boat.id]);
            boatMarkers[boat.id].remove();
            delete boatMarkers[boat.id];
        }
        return;
    }

    const customBoatIcon = iconaMezzo(boat);

    if (boatMarkers[boat.id]) {
        boatMarkers[boat.id].setLatLng([boat.lat, boat.lon]);
        boatMarkers[boat.id].setIcon(customBoatIcon);
        boatMarkers[boat.id].off('click').on('click', () => renderBoatDrawer(boat));
    } else {
        const marker = BvGL.marker([boat.lat, boat.lon], { icon: customBoatIcon, zIndexOffset: boat.simulated ? 500 : 1000 }).addTo(map);
        marker.on('click', () => renderBoatDrawer(boat));
        oms.addMarker(marker);
        boatMarkers[boat.id] = marker;
    }

    if (activeSelection && activeSelection.type === 'boat' && activeSelection.data.id === boat.id) {
        renderBoatDrawer(boat);
    }
}

// Riapplica la logica di visibilità (usata quando cambia l'elenco degli altri utenti)
// senza dover rifare la fetch delle unità ACTV.
function aggiornaVisibilitaBarcheActv() {
    if (!map) return;
    globalBoats.forEach(boat => renderOrHideBoatMarker(boat));
}

function aggiornaFabSimulate() {
    const fab = document.getElementById('bv-fab-sim');
    if (!fab) return;
    fab.classList.toggle('active', bvMostraSimulate);
    fab.setAttribute('aria-pressed', bvMostraSimulate ? 'true' : 'false');
    const t = bvMostraSimulate ? 'Nascondi le posizioni simulate' : "Mostra le posizioni simulate dall'orario";
    fab.title = t;
    fab.setAttribute('aria-label', t);
}

function toggleBvSimulate() {
    bvMostraSimulate = !bvMostraSimulate;
    try { localStorage.setItem('bv_mostra_simulate', bvMostraSimulate ? '1' : '0'); } catch (e) {}
    aggiornaFabSimulate();
    if (!bvMostraSimulate) {
        // spegnendo, le unità simulate spariscono subito senza aspettare il prossimo aggiornamento
        globalBoats = globalBoats.filter(b => !b.simulated);
        Object.keys(boatMarkers).forEach(id => {
            if (!id.startsWith('sim-')) return;
            oms.removeMarker(boatMarkers[id]);
            boatMarkers[id].remove();
            delete boatMarkers[id];
        });
    }
    fetchAndUpdateBoats();
}

// ==========================================
// TELECAMERE IN DIRETTA (YouTube) - sola visione
// Segnalini sulla mappa che aprono la diretta. L'elenco sta sul server (data/webcam.json) e si modifica
// solo dalla versione completa di BateoLive.
// ==========================================
const escWc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function iconaWebcam() {
    return BvGL.divIcon({ html: '<div class="bv-cam-icon"><i class="fa-solid fa-video"></i></div>', className: '', iconSize: [21, 21], iconAnchor: [10.5, 10.5] });
}

function urlEmbedWebcam(w) {
    const base = 'https://www.youtube.com/embed/';
    const p = 'autoplay=1&mute=1&playsinline=1&rel=0';
    return w.tipo === 'canale'
        ? `${base}live_stream?channel=${encodeURIComponent(w.ytId)}&${p}`
        : `${base}${encodeURIComponent(w.ytId)}?${p}`;
}

function apriPlayerWebcam(w) {
    activeSelection = { type: 'webcam', id: w.id };
    const html = `<div class="bv-cam-player"><iframe src="${escWc(urlEmbedWebcam(w))}" title="${escWc(w.nome)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>
        <a class="bv-cam-link" href="${escWc(w.url)}" target="_blank" rel="noopener noreferrer">Apri su YouTube</a>`;
    openBateoLiveDrawer(w.nome, html, { badge: '<span class="bv-cam-badge"><i class="fa-solid fa-video"></i></span>', sub: 'Telecamera in diretta' });
}

function disegnaWebcam() {
    if (!map) return;
    const elenco = opzMappa.cam ? webcams : [];   // opzione "Videocamere" spenta: nessun segnalino
    const ids = new Set(elenco.map(w => w.id));
    Object.keys(webcamMarkers).forEach(id => {
        if (ids.has(id)) return;
        webcamMarkers[id].remove();
        delete webcamMarkers[id];
    });
    elenco.forEach(w => {
        const m = webcamMarkers[w.id];
        if (m) { m.setLatLng([w.lat, w.lon]); return; }
        const nuovo = BvGL.marker([w.lat, w.lon], { icon: iconaWebcam(), zIndexOffset: 300, title: w.nome, keyboard: false }).addTo(map);
        nuovo.on('click', () => {
            const c = webcams.find(x => x.id === w.id);
            if (c) apriPlayerWebcam(c);
        });
        webcamMarkers[w.id] = nuovo;
    });
}

async function caricaWebcam() {
    try {
        const r = await fetch(`${API_URL}/api/webcam`);
        if (!r.ok) return;
        const lista = await r.json();
        if (!Array.isArray(lista)) return;
        webcams = lista;
        disegnaWebcam();
    } catch (e) { /* senza rete restano quelle già in mappa */ }
}

// ==========================================
// NOMI DEI CANALI
// Etichette ricavate dai tratti dei limiti di velocità (stessi dati: i nomi sono quelli di limiti_laguna.json).
// Solo con zoom alto e solo nel riquadro visibile, come le fermate bus.
// ==========================================
const BV_ZOOM_NOMI_CANALI = 14;
const BV_MAX_NOMI_CANALI = 150;
let nomiCanaliEtichette = null;      // [{ n, lat, lon }]
let nomiCanaliCaricamento = false;
let nomiCanaliLayer = null;
const nomiCanaliDisegnati = new Map();   // indice -> marker
let overlayMappaTimer = null;

function pianificaOverlayMappa() {
    clearTimeout(overlayMappaTimer);
    overlayMappaTimer = setTimeout(() => { aggiornaNomiCanali(); aggiornaSegnaliMappa(); }, 150);
}

function bvDistM(lat1, lon1, lat2, lon2) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

function bvPuntoInAnello(x, y, a) {
    let dentro = false;
    for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
        const xi = a[i][0], yi = a[i][1], xj = a[j][0], yj = a[j][1];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
    }
    return dentro;
}

// Un'etichetta per ogni tratto con nome (i tratti piccoli vicini a uno già etichettato con lo stesso nome non ne hanno)
function costruisciNomiCanali(dati) {
    const parti = [];
    for (const c of (dati && dati.canali) || []) {
        const nome = String(c.n || '').trim();
        if (!nome) continue;
        for (const poly of c.g || []) {
            const ring = poly && poly[0];
            if (!ring || ring.length < 3) continue;
            let A = 0, cx = 0, cy = 0, mx = 0, my = 0;
            for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
                A += f; cx += (ring[j][0] + ring[i][0]) * f; cy += (ring[j][1] + ring[i][1]) * f;
                mx += ring[i][0]; my += ring[i][1];
            }
            let lon = NaN, lat = NaN;
            if (Math.abs(A) > 1e-14) { lon = cx / (3 * A); lat = cy / (3 * A); }
            if (!Number.isFinite(lon) || !bvPuntoInAnello(lon, lat, ring)) {
                // baricentro fuori dal tratto (canale curvo): si usa il vertice più vicino alla media dei vertici
                const ax = mx / ring.length, ay = my / ring.length;
                let best = ring[0], bd = Infinity;
                for (const p of ring) { const d = (p[0] - ax) ** 2 + (p[1] - ay) ** 2; if (d < bd) { bd = d; best = p; } }
                lon = best[0]; lat = best[1];
            }
            parti.push({ n: nome, lat, lon, a: Math.abs(A) });
        }
    }
    parti.sort((p, q) => q.a - p.a);   // prima i tratti grandi
    const perNome = new Map(), out = [];
    for (const p of parti) {
        const gia = perNome.get(p.n) || perNome.set(p.n, []).get(p.n);
        if (gia.some(e => bvDistM(e.lat, e.lon, p.lat, p.lon) < 300)) continue;
        const e = { n: p.n, lat: p.lat, lon: p.lon };
        gia.push(e); out.push(e);
    }
    return out;
}

async function aggiornaNomiCanali() {
    if (!map) return;
    const visibili = opzMappa.canali && bvZoom() >= BV_ZOOM_NOMI_CANALI;
    if (!visibili) {
        if (nomiCanaliLayer) { nomiCanaliLayer.clearLayers(); nomiCanaliDisegnati.clear(); }
        return;
    }
    if (!nomiCanaliEtichette) {
        if (nomiCanaliCaricamento) return;
        nomiCanaliCaricamento = true;
        try {
            if (!bvLimitiDati) {
                const r = await fetch(`${API_URL}/api/limiti/${LIMITI_PROFILO}`);
                if (!r.ok) throw new Error('HTTP ' + r.status);
                bvLimitiDati = await r.json();
                if (!bvLimiti) bvLimiti = bvLimitiCostruisci(bvLimitiDati);
            }
            nomiCanaliEtichette = costruisciNomiCanali(bvLimitiDati);
        } catch (e) {
            console.warn('Nomi dei canali non disponibili:', e.message);
            return;
        } finally { nomiCanaliCaricamento = false; }
        if (!opzMappa.canali) return;
    }
    if (!nomiCanaliLayer) nomiCanaliLayer = BvGL.layerGroup().addTo(map);
    const area = bvRiquadro(0.25), tieni = bvRiquadro(0.6);
    for (const [k, m] of nomiCanaliDisegnati) {
        if (!tieni.contains(m.getLatLng())) { nomiCanaliLayer.removeLayer(m); nomiCanaliDisegnati.delete(k); }
    }
    for (let i = 0; i < nomiCanaliEtichette.length; i++) {
        if (nomiCanaliDisegnati.size >= BV_MAX_NOMI_CANALI) break;
        const e = nomiCanaliEtichette[i];
        if (nomiCanaliDisegnati.has(i) || !area.contains([e.lat, e.lon])) continue;
        const icona = BvGL.divIcon({ html: `<span class="bv-canale-lbl">${bvEsc(e.n)}</span>`, className: '', iconSize: [0, 0] });
        const m = BvGL.marker([e.lat, e.lon], { icon: icona, interactive: false, keyboard: false, zIndexOffset: -500 }).addTo(nomiCanaliLayer);
        nomiCanaliDisegnati.set(i, m);
    }
}

// ==========================================
// SEGNALI (BRICCOLE) - sola visione
// Segnalini neri sopra quelli cartografici. L'elenco sta sul server (data/segnali.json) e si modifica solo dalla
// versione completa di BateoLive (admin e collab-mappe). Qui compaiono con "Info briccole" attivo (spento di base),
// solo con zoom alto (ce n'è uno ogni ~25 m, i canali vicini ne mettono tanti sullo schermo) e solo nel riquadro visibile.
// ==========================================
// A zoom 17.5 sono circa 0,6 m per pixel (~40 px tra due segnali sullo stesso canale); più bassa e i segnalini si sovrappongono.
const BV_ZOOM_SEGNALI = 15.5;
const BV_MAX_SEGNALI = 800;
let segnaliLayer = null;
const segnaliDisegnati = new Map();   // id -> marker

function briccoleAttive() { return !!opzMappa.briccole; }
function zoomSegnaliOk() { return !!map && bvZoom() >= BV_ZOOM_SEGNALI; }

const TIPI_SEGNALE = { palo: 'Palo singolo', gruppo: 'Gruppo pali', dama: 'Dama' };
const etichettaTipoSegnale = (t) => TIPI_SEGNALE[t] || TIPI_SEGNALE.palo;

async function caricaSegnali() {
    if (segnaliInCaricamento) return;
    segnaliInCaricamento = true;
    try {
        const r = await fetch(`${API_URL}/api/segnali`);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const lista = await r.json();
        if (!Array.isArray(lista)) throw new Error('risposta non valida');
        segnali = lista;
        segnaliCaricati = true;
        aggiornaSegnaliMappa();
    } catch (e) {
        console.warn('Segnali non disponibili:', e.message);
    } finally { segnaliInCaricamento = false; }
}

function aggiornaUiSegnali() {
    if (!briccoleAttive() && activeSelection && activeSelection.type === 'segnale') closeBateoLiveDrawer();
    if (briccoleAttive() && !segnaliCaricati) caricaSegnali();
    aggiornaSegnaliMappa();
}

function iconaSegnale() {
    return BvGL.divIcon({ html: '<div class="bv-seg-dot-wrap"><div class="bv-seg-dot"></div></div>', className: '', iconSize: [26, 26], iconAnchor: [13, 13] });
}

function svuotaSegnaliMappa() {
    if (segnaliLayer) segnaliLayer.clearLayers();
    segnaliDisegnati.clear();
}

function aggiornaSegnaliMappa() {
    if (!map) return;
    if (!segnaliLayer) segnaliLayer = BvGL.layerGroup().addTo(map);
    if (!briccoleAttive() || !zoomSegnaliOk()) {
        if (segnaliDisegnati.size) svuotaSegnaliMappa();
        return;
    }
    const perId = new Map(segnali.map(s => [s.id, s]));
    const area = bvRiquadro(0.25), tieni = bvRiquadro(0.6);
    for (const [id, m] of segnaliDisegnati) {
        const s = perId.get(id);
        if (!s || !tieni.contains([s.lat, s.lon])) { segnaliLayer.removeLayer(m); segnaliDisegnati.delete(id); }
    }
    for (const s of segnali) {
        if (segnaliDisegnati.size >= BV_MAX_SEGNALI) break;
        if (segnaliDisegnati.has(s.id) || !area.contains([s.lat, s.lon])) continue;
        const titolo = `${etichettaTipoSegnale(s.tipo)}${s.numero ? ' n. ' + s.numero : ''}`;
        const m = BvGL.marker([s.lat, s.lon], { icon: iconaSegnale(), zIndexOffset: 250, keyboard: false, title: titolo }).addTo(segnaliLayer);
        m.on('click', () => { const c = segnali.find(x => x.id === s.id); if (c) apriSchedaSegnale(c); });
        segnaliDisegnati.set(s.id, m);
    }
}

// Sì / No, oppure un trattino se il dato non è mai stato inserito (segnali salvati prima di questi campi)
const snx = (v) => (v == null ? '-' : (v ? 'Sì' : 'No'));

function apriSchedaSegnale(s) {
    activeSelection = { type: 'segnale', id: s.id };
    const riga = (k, v) => `<div class="bv-seg-riga"><span>${k}</span><b>${v}</b></div>`;
    const html = riga('Canale', bvEsc(s.canale) || '—')
        + riga('Numero', bvEsc(s.numero) || '—')
        + riga('Tipo', bvEsc(etichettaTipoSegnale(s.tipo)))
        + (s.tipo === 'gruppo' ? riga('Numero di pali', bvEsc(s.pali)) + riga('Pali presenti', bvEsc(s.paliPresenti == null ? s.pali : s.paliPresenti)) : '')
        + riga('Presente', s.presente ? 'Sì' : 'No')
        + '<div class="bv-seg-sez">Luce</div>'
        + riga('Funzionante', snx(s.luceFunzionante))
        + riga('Struttura presente', snx(s.luceStruttura))
        + (s.note ? `<div class="bv-seg-note">${bvEsc(s.note)}</div>` : '');
    openBateoLiveDrawer(`${etichettaTipoSegnale(s.tipo)}${s.numero ? ' n. ' + s.numero : ''}`, html, { badge: '<span class="bv-seg-badge"></span>', sub: s.canale || 'Segnale' });
}

// ---- PDF riepilogativo: Canale / tipo + numero / info ----
async function bvSegnaliPdf() {
    const btn = document.getElementById('bv-opz-pdf');
    if (btn) btn.disabled = true;
    try {
        try { // elenco fresco dal server (si usa quello in memoria se non risponde)
            const r = await fetch(`${API_URL}/api/segnali`);
            if (r.ok) { const l = await r.json(); if (Array.isArray(l)) { segnali = l; segnaliCaricati = true; } }
        } catch (e) { /* resta l'elenco già caricato */ }
        if (!segnali.length) { alert('Non ci sono ancora segnali da esportare.'); return; }
        if (!(window.jspdf && window.jspdf.jsPDF)) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
        const { jsPDF } = window.jspdf;
        const pulisci = (t) => String(t == null ? '' : t).replace(/[^\x20-\x7E\u00A0-\u00FF\n]/g, '').trim();   // i font base del PDF non hanno emoji e simboli esotici
        const confronta = (a, b) => String(a).localeCompare(String(b), 'it', { numeric: true, sensitivity: 'base' });

        const gruppi = new Map();
        for (const s of segnali) {
            const c = pulisci(s.canale) || 'non indicato';
            (gruppi.get(c) || gruppi.set(c, []).get(c)).push(s);
        }
        const canali = [...gruppi.keys()].sort((a, b) => (a === 'non indicato') - (b === 'non indicato') || confronta(a, b));

        // Se il nome comincia già con "Canale" (o è un rio, un bacino...) non si ripete la parola davanti
        const titoloCanale = (c) => (c === 'non indicato' || !/^(canal|rio\b|bacino\b)/i.test(c)) ? `Canale ${c}` : c;
        const doc = new jsPDF({ unit: 'mm', format: 'a4' });
        const W = 210, M = 15, MAXY = 282, LARG = W - 2 * M;
        let y = 20;
        const salto = (h) => { if (y + h > MAXY) { doc.addPage(); y = 20; } };

        doc.setFont('helvetica', 'bold'); doc.setFontSize(17);
        doc.text('Segnali - Info briccole', M, y); y += 7;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(110);
        doc.text(`Aggiornato al ${new Date().toLocaleDateString('it-IT')} - ${segnali.length} segnali`, M, y); y += 9;
        doc.setTextColor(0);

        for (const canale of canali) {
            salto(22);
            doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
            doc.text(titoloCanale(canale), M, y);
            doc.setDrawColor(180); doc.line(M, y + 1.8, W - M, y + 1.8);
            y += 8;
            const lista = gruppi.get(canale).slice().sort((a, b) => confronta(a.numero || '', b.numero || ''));
            for (const s of lista) {
                const sn = (v) => (v == null ? '-' : (v ? 'Sì' : 'No'));
                const righe = [];   // { t: testo, i: rientro in mm }
                righe.push({ t: `Presente: ${sn(s.presente)}`, i: 0 });
                if (s.tipo === 'gruppo') righe.push({ t: `Pali: ${s.pali} - presenti: ${s.paliPresenti == null ? s.pali : s.paliPresenti}`, i: 0 });
                righe.push({ t: 'Luce', i: 0 });   // categoria con le sue due voci, sempre presenti
                righe.push({ t: `Funzionante: ${sn(s.luceFunzionante)}`, i: 5 });
                righe.push({ t: `Struttura presente: ${sn(s.luceStruttura)}`, i: 5 });
                const note = pulisci(s.note);
                if (note) righe.push(...doc.setFont('helvetica', 'normal').setFontSize(9.5).splitTextToSize(`Note: ${note}`, LARG - 4).map(t => ({ t, i: 0 })));
                salto(7 + righe.length * 4.6 + 3);
                doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
                doc.text(`${etichettaTipoSegnale(s.tipo)} numero ${pulisci(s.numero) || '-'}`, M + 2, y); y += 5.2;
                doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
                for (const r of righe) { doc.text(r.t, M + 4 + r.i, y); y += 4.6; }
                y += 3;
            }
            y += 3;
        }

        const n = doc.getNumberOfPages();
        for (let p = 1; p <= n; p++) {
            doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(130);
            doc.text(`Pagina ${p} di ${n}`, W - M, 291, { align: 'right' });
        }
        doc.save(`segnali-briccole-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (e) {
        alert('PDF non creato: ' + e.message);
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function fetchAndUpdateBoats() {
    if (!map || rewind.attivo) return;
    try {
        const q = bvMostraSimulate ? '?sim=1' : '';
        const [response, resBus] = await Promise.all([
            fetch(`${API_URL}/api/vaporetti/live${q}`),
            fetch(`${API_URL}/api/bus/live${q}`).catch(() => null)   // server senza bus: restano i battelli
        ]);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        let boats = await response.json();
        if (resBus && resBus.ok) { try { boats = boats.concat(await resBus.json()); } catch (e) { /* bus non leggibili: solo battelli */ } }
        if (rewind.attivo) return;
        globalBoats = boats;
        showBateoLiveError(false);

        // le unità sparite dal feed (o corse simulate finite) non devono restare ferme in mappa
        const idsAttuali = new Set(boats.map(b => b.id));
        Object.keys(boatMarkers).forEach(id => {
            if (idsAttuali.has(id)) return;
            oms.removeMarker(boatMarkers[id]);
            boatMarkers[id].remove();
            delete boatMarkers[id];
        });
        Object.keys(boatHeadings).forEach(id => { if (!idsAttuali.has(id)) delete boatHeadings[id]; });

        boats.forEach(boat => renderOrHideBoatMarker(boat));

        if (activeSelection && activeSelection.type === 'stop') {
            renderStopDrawer(activeSelection.data);
        }

    } catch (error) {
        console.error("Errore di rete:", error);
        showBateoLiveError(true, "Impossibile collegarsi al server. Verifica la connessione.");
    }
}

// ==========================================
// ORARIO, GEOMETRIA E OROLOGIO HUD
// ==========================================
const pad2 = (n) => String(n).padStart(2, '0');

// secondi dall'inizio di un giorno -> "HH:MM" (oltre le 24 riparte da 00:00)
function hhmm(sec) {
    const min = Math.floor(sec / 60);
    return `${pad2(((Math.floor(min / 60) % 24) + 24) % 24)}:${pad2(((min % 60) + 60) % 60)}`;
}

function interpola(xs, ys, v) {
    // ys in funzione di xs (xs crescente), con estremi bloccati
    if (v <= xs[0]) return ys[0];
    const n = xs.length - 1;
    if (v >= xs[n]) return ys[n];
    let lo = 0, hi = n;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= v) lo = mid; else hi = mid; }
    const span = xs[hi] - xs[lo];
    const t = span > 0 ? (v - xs[lo]) / span : 0;
    return ys[lo] + t * (ys[hi] - ys[lo]);
}


// L'orologio (ore:minuti:secondi, ora del dispositivo) gira solo finché il modulo è aperto.
// L'altezza del riquadro velocità arriva al CSS tramite --bv-hud-box-h, così i tasti zoom restano sopra.
let orologioTimer = null, hudObserver = null;

function aggiornaOrologio() {
    const el = document.getElementById('bv-clock');
    if (!el) return;
    const t = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    if (el.textContent !== t) el.textContent = t;
}

function aggiornaSpazioHud() {
    const hud = document.getElementById('bv-hud-speed'), root = document.getElementById('modal-bateolive-main');
    if (!hud || !root) return;
    const h = hud.offsetHeight;
    root.classList.toggle('hud-box', h > 0);
    root.style.setProperty('--bv-hud-box-h', h > 0 ? h + 'px' : '0px');
}

function avviaOrologioHud() {
    aggiornaOrologio();
    if (!orologioTimer) orologioTimer = setInterval(aggiornaOrologio, 250);
    const hud = document.getElementById('bv-hud-speed');
    if (hud && typeof ResizeObserver === 'function' && !hudObserver) {
        hudObserver = new ResizeObserver(aggiornaSpazioHud);
        hudObserver.observe(hud);
    }
}

function fermaOrologioHud() {
    if (orologioTimer) { clearInterval(orologioTimer); orologioTimer = null; }
    if (hudObserver) { hudObserver.disconnect(); hudObserver = null; }
}

// ==========================================
// REWIND: rivedi come si sono mossi i mezzi in un giorno registrato dal server.
// Il server filtra e riduce i dati (/api/history/...): qui si scaricano solo finestre da 10 minuti,
// si uniscono per battello e si interpola linearmente tra una posizione registrata e la successiva.
// ==========================================
const RW_TZ = 'Europe/Rome';           // i giorni dello storico seguono il fuso del server
const RW_VELOCITA = [1, 2, 5, 10, 30, 60, 120, 300];
const RW_VELOCITA_INIZIALE = 3;        // x10
const RW_CHUNK = 600;                  // secondi di storico per richiesta
const RW_MARGINE = 60;                 // ogni richiesta copre un minuto in più per lato, così a cavallo dei blocchi si interpola senza buchi
const RW_STEP = 10;                    // secondi minimi tra due punti dello stesso battello
const RW_GAP_MAX = 150;                // oltre questo buco tra due punti non si interpola (il battello non era registrato)
const RW_HOLD = 90;                    // dopo l'ultimo punto noto il battello resta fermo ancora per tanto, poi sparisce
const RW_MEMORIA = 5400;               // dati più lontani di così dalla posizione attuale vengono scartati (più del massimo precaricamento)
const RW_FPS_MS = 33;

const rwFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: RW_TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
});

// unix -> data e ora "a muro" in Europe/Rome
function rwParti(unix) {
    const o = {};
    for (const p of rwFmt.formatToParts(new Date(unix * 1000))) o[p.type] = p.value;
    return { date: `${o.year}-${o.month}-${o.day}`, h: +o.hour, m: +o.minute, s: +o.second };
}
function rwOffset(unix) {
    const p = rwParti(unix);
    const [y, mo, d] = p.date.split('-').map(Number);
    return Date.UTC(y, mo - 1, d, p.h, p.m, p.s) / 1000 - unix;
}
// "2026-10-06" + ora a muro -> unix (corretto anche nei giorni del cambio ora)
function romeToUnix(date, h = 0, m = 0, s = 0) {
    const [y, mo, d] = date.split('-').map(Number);
    const asUTC = Date.UTC(y, mo - 1, d, h, m, s) / 1000;
    const prima = asUTC - rwOffset(asUTC);
    return asUTC - rwOffset(prima);
}
function rwOra(unix, conSecondi = false) {
    const p = rwParti(unix);
    return `${pad2(p.h)}:${pad2(p.m)}` + (conSecondi ? ':' + pad2(p.s) : '');
}
// "10:30", "10.30.15", "1030", "930", "103015" -> {h, m, s}; null se non valido
function rwParseOra(txt) {
    const s = String(txt || '').trim();
    let h, m, sec = 0;
    let mt = /^(\d{1,2})[:.,\s](\d{1,2})(?:[:.,\s](\d{1,2}))?$/.exec(s);
    if (mt) { h = +mt[1]; m = +mt[2]; sec = +(mt[3] || 0); }
    else if (/^\d{3,6}$/.test(s)) {
        const d = (s.length === 3 || s.length === 5) ? '0' + s : s;
        h = +d.slice(0, 2); m = +d.slice(2, 4); sec = d.length === 6 ? +d.slice(4, 6) : 0;
    } else return null;
    if (h > 23 || m > 59 || sec > 59) return null;
    return { h, m, s: sec };
}
// unisce due liste di punti [t, lat, lon, ritardo] ordinate per tempo, senza doppioni
function rwUnisci(a, b) {
    const tutti = a.concat(b).sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const p of tutti) if (!out.length || out[out.length - 1][0] !== p[0]) out.push(p);
    return out;
}
// posizione di un battello all'istante t: interpolazione lineare tra due punti registrati
function rwPosizione(pts, t) {
    const n = pts.length;
    if (!n || t < pts[0][0]) return null;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pts[mid][0] <= t) lo = mid; else hi = mid - 1; }
    const a = pts[lo], b = pts[lo + 1];
    if (!b || b[0] - a[0] > RW_GAP_MAX) return (t - a[0] <= RW_HOLD) ? [a[1], a[2]] : null;
    const f = (t - a[0]) / (b[0] - a[0]);
    return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
const rwChunk = (t) => Math.floor(t / RW_CHUNK);

// celle del calendario di un mese (settimana da lunedì): null = vuota, altrimenti {key, d, has, sel}
function rwCalGriglia(y, m, giorni, selezionato) {
    const vuote = (new Date(y, m, 1).getDay() + 6) % 7;
    const n = new Date(y, m + 1, 0).getDate();
    const celle = Array(vuote).fill(null);
    for (let d = 1; d <= n; d++) {
        const key = `${y}-${pad2(m + 1)}-${pad2(d)}`;
        celle.push({ key, d, has: giorni.has(key), sel: key === selezionato });
    }
    return celle;
}

function rwAvviso(msg) {
    showBateoLiveError(true, msg);
    setTimeout(() => showBateoLiveError(false), 3500);
}

// Mezzi live, utente e rotta spariscono dalla mappa mentre si è in rewind (si rimettono all'uscita)
function rwNascondiLive() {
    Object.values(boatMarkers).forEach(m => m.remove());
    Object.values(otherUsersMarkers).forEach(m => m.remove());
    if (userMarker) userMarker.remove();
}
function rwRimettiLive() {
    Object.values(boatMarkers).forEach(m => { if (!m._map) m.addTo(map); });
    Object.values(otherUsersMarkers).forEach(m => { if (!m._map) m.addTo(map); });
    if (userMarker && !userMarker._map) userMarker.addTo(map);
}

async function apriRewind() {
    if (!map || rewind.attivo || rewind.apertura) return;
    rewind.apertura = true;
    let giorni;
    try {
        const res = await fetch(`${API_URL}/api/history/days`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        giorni = (await res.json()).filter(g => g && Array.isArray(g.hours) && g.hours.length);
    } catch (e) {
        console.error('Rewind: storico non raggiungibile', e);
        rewind.apertura = false;
        rwAvviso('Impossibile caricare lo storico. Riprova.');
        return;
    }
    rewind.apertura = false;
    if (!giorni.length) { rwAvviso('Nessuna registrazione disponibile per ora.'); return; }
    giorni.sort((a, b) => b.date.localeCompare(a.date));

    closeBateoLiveDrawer();
    chiudiBateoLiveModals({ target: { classList: { contains: () => true } } });
    if (courseUp) toggleBvMapRotation(false);
    if (followUser) toggleBvCenterMap(false);

    rewind.attivo = true;
    rwNascondiLive();
    rewind.giorni = new Map(giorni.map(g => [g.date, g]));
    rewind.layer = BvGL.layerGroup().addTo(map);
    rewind.speedIdx = RW_VELOCITA_INIZIALE;
    rewind.speed = RW_VELOCITA[rewind.speedIdx];
    rewind.playing = false;

    document.getElementById('modal-bateolive-main').classList.add('rewind-on');

    rwImpostaGiorno(giorni[0].date);
    rwSetPlaying(false);
    rewind.lastTs = 0;
    rewind.raf = requestAnimationFrame(rwTick);
}

function chiudiRewind() {
    if (!rewind.attivo) return;
    rewind.attivo = false;
    rewind.playing = false;
    if (rewind.raf) cancelAnimationFrame(rewind.raf);
    rewind.raf = null;
    rewind.sessione++;                 // scarta i caricamenti ancora in corso
    clearTimeout(rewind.dt);
    rwChiudiCal();
    closeBateoLiveDrawer();
    if (rewind.layer) { rewind.layer.remove(); rewind.layer = null; }
    rewind.markers = {};
    rewind.boats = new Map();
    rewind.loaded.clear();
    rewind.loading.clear();

    document.getElementById('modal-bateolive-main').classList.remove('rewind-on');

    rwRimettiLive();
    fetchAndUpdateBoats();
    sincronizzaPosizioneAltriUtenti();
}

// Cambia giorno (o imposta il primo): azzera i dati, calcola l'intervallo della barra e carica i blocchi attorno a tInit
function rwImpostaGiorno(date, tInit) {
    rewind.sessione++;
    rewind.date = date;
    rewind.boats = new Map();
    rewind.loaded.clear();
    rewind.loading.clear();
    rewind.pending = 0;
    rewind.errore = false;
    if (rewind.layer) rewind.layer.clearLayers();
    rewind.markers = {};

    const ore = rewind.giorni.get(date).hours.map(Number).sort((a, b) => a - b);
    rewind.min = romeToUnix(date, ore[0]);
    rewind.max = romeToUnix(date, ore[ore.length - 1] + 1);
    const ora = Math.floor(Date.now() / 1000);
    if (rewind.min < ora && ora < rewind.max) rewind.max = ora;      // oggi: non oltre adesso

    let t = tInit;
    if (t === undefined) t = (ora > rewind.min && ora <= rewind.max) ? ora - 1800 : rewind.min;
    rewind.t = Math.min(Math.max(t, rewind.min), rewind.max);

    const d = new Date(...date.split('-').map((v, i) => i === 1 ? v - 1 : +v));
    const txt = d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    document.getElementById('bv-rw-datetxt').textContent = txt.charAt(0).toUpperCase() + txt.slice(1);
    document.getElementById('bv-rw-min').textContent = rwOra(rewind.min);
    document.getElementById('bv-rw-max').textContent = rwOra(rewind.max);
    rwSetPlaying(false);
    rwEnsure(rewind.t, 2);
    rewind.dirty = true;
    rwAggiornaUI();
}

// ---------------------------------------------------------------- caricamento dati
function rwEnsure(t, avanti = 1) {
    for (let c = rwChunk(t); c <= rwChunk(t) + avanti; c++) {
        if ((c + 1) * RW_CHUNK < rewind.min || c * RW_CHUNK > rewind.max) continue;
        rwCaricaChunk(c);
    }
}

async function rwCaricaChunk(c) {
    if (rewind.loaded.has(c) || rewind.loading.has(c)) return;
    const sessione = rewind.sessione, date = rewind.date;
    rewind.loading.add(c);
    rewind.pending++;
    rwAggiornaEtichetta();
    try {
        const a = rwParti(c * RW_CHUNK - RW_MARGINE), b = rwParti((c + 1) * RW_CHUNK + RW_MARGINE);
        const from = a.date === date ? `${pad2(a.h)}:${pad2(a.m)}` : '00:00';
        const to = b.date === date ? `${pad2(b.h)}:${pad2(b.m)}` : null;
        let url = `${API_URL}/api/history/${date}/frames?from=${from}&step=${RW_STEP}`;
        if (to && to > from) url += `&to=${to}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const dati = await res.json();
        if (sessione !== rewind.sessione) return;                 // nel frattempo si è cambiato giorno o si è usciti
        for (const [id, bt] of Object.entries(dati.boats || {})) {
            let tb = rewind.boats.get(id);
            if (!tb) { tb = { line: bt.line, label: bt.label || null, mode: bt.mode || (id.startsWith('bus-') ? 'bus' : 'nav'), pts: [] }; rewind.boats.set(id, tb); }
            if (bt.color) { tb.color = bt.color; tb.textColor = bt.textColor; tb.border = bt.border; }
            if (bt.line && bt.line !== '-') tb.line = bt.line;
            if (bt.label) tb.label = bt.label;
            tb.pts = rwUnisci(tb.pts, bt.pts);
        }
        rewind.loaded.add(c);
        rewind.errore = false;
        rewind.dirty = true;
    } catch (e) {
        if (sessione !== rewind.sessione) return;
        console.error('Rewind: errore caricamento', e);
        rewind.errore = true;
        rwSetPlaying(false);
    } finally {
        if (sessione === rewind.sessione) {
            rewind.loading.delete(c);
            rewind.pending = Math.max(0, rewind.pending - 1);
            rwAggiornaEtichetta();
        }
    }
}

// libera memoria: via i dati troppo lontani dall'istante attuale (si riscaricano se servono)
function rwPota() {
    const c0 = rwChunk(rewind.t - RW_MEMORIA), c1 = rwChunk(rewind.t + RW_MEMORIA);
    rewind.boats.forEach((b, id) => {
        b.pts = b.pts.filter(p => { const c = rwChunk(p[0]); return c >= c0 && c <= c1; });
        if (!b.pts.length) rewind.boats.delete(id);
    });
    for (const c of [...rewind.loaded]) if (c < c0 || c > c1) rewind.loaded.delete(c);
}

// ---------------------------------------------------------------- riproduzione e disegno
function rwTick(ts) {
    if (!rewind.attivo) return;
    rewind.raf = requestAnimationFrame(rwTick);
    const dt = rewind.lastTs ? Math.min((ts - rewind.lastTs) / 1000, 0.25) : 0;
    rewind.lastTs = ts;

    if (rewind.playing && !rewind.dragging && !rewind.editing) {
        if (rewind.loaded.has(rwChunk(rewind.t))) {
            rewind.t += dt * rewind.speed;
            if (rewind.t >= rewind.max) { rewind.t = rewind.max; rwSetPlaying(false); }
        }
        // precarica i blocchi davanti, in proporzione alla velocità
        rwEnsure(rewind.t, Math.min(8, Math.ceil(rewind.speed * 8 / RW_CHUNK) + 1));
        rewind.dirty = true;
    }
    if (ts - rewind.lastPota > 10000) { rewind.lastPota = ts; rwPota(); }
    if (rewind.dirty && (!rewind.playing || ts - rewind.lastDraw >= RW_FPS_MS)) {
        rewind.lastDraw = ts;
        rewind.dirty = false;
        rwDisegna();
    }
}

// direzione di marcia all'istante t: dal segmento registrato che contiene t (null se fermo o senza dati)
function rwDirezione(pts, t) {
    const n = pts.length;
    if (n < 2 || t < pts[0][0]) return null;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pts[mid][0] <= t) lo = mid; else hi = mid - 1; }
    const a = pts[lo], b = pts[lo + 1];
    if (!b || b[0] - a[0] > RW_GAP_MAX) return null;
    if (bvDistanzaM(a[1], a[2], b[1], b[2]) < BV_MOVIMENTO_MIN_M) return null;
    return Math.round(bvRotta(a[1], a[2], b[1], b[2]));
}

// stessa goccia (battelli) o pillola (bus) della mappa live; dir = direzione di marcia o null se ancora ignota
function rwIcona(b, id, dir) {
    return iconaMezzo({ id: 'rw:' + id, line: b.line || '-', mode: b.mode, color: b.color, textColor: b.textColor, border: b.border, heading: dir === null ? undefined : dir, lat: 0, lon: 0, simulated: false });
}

function rwDisegna() {
    if (!rewind.layer) return;
    const t = rewind.t, visibili = new Set();
    rewind.boats.forEach((b, id) => {
        const pos = rwPosizione(b.pts, t);
        if (!pos) return;
        visibili.add(id);
        let m = rewind.markers[id];
        const dir = rwDirezione(b.pts, t);
        if (!m) {
            m = BvGL.marker(pos, { icon: rwIcona(b, id, dir), zIndexOffset: 1000, keyboard: false });
            m.on('click', () => rwApriBarca(id));
            m.addTo(rewind.layer);
            m.rwDir = dir;
            m.rwChiave = `${b.line}|${b.mode}|${b.color}|${dir === null ? 'x' : Math.round(dir / 8)}`;
            rewind.markers[id] = m;
        } else {
            if (dir !== null) m.rwDir = dir;                    // fermo o senza dati: resta l'ultima direzione nota
            const chiave = `${b.line}|${b.mode}|${b.color}|${m.rwDir === null ? 'x' : Math.round(m.rwDir / 8)}`;
            if (m.rwChiave !== chiave) { m.setIcon(rwIcona(b, id, m.rwDir)); m.rwChiave = chiave; } // l'icona si rifa solo se cambia linea o la direzione (a passi di 8 gradi)
            m.setLatLng(pos);
        }
    });
    for (const id of Object.keys(rewind.markers)) {
        if (!visibili.has(id)) { rewind.layer.removeLayer(rewind.markers[id]); delete rewind.markers[id]; }
    }
    rewind.nVisibili = visibili.size;
    rwAggiornaUI();
    rwAggiornaBarca();
}

function rwSetPlaying(si) {
    rewind.playing = si;
    const btn = document.getElementById('bv-rw-play');
    if (btn) btn.innerHTML = si ? '<i class="fa-solid fa-pause"></i>' : '<i class="fa-solid fa-play"></i>';
    rewind.dirty = true;
}

function rwAggiornaEtichetta() {
    const el = document.getElementById('bv-rw-speed');
    if (!el) return;
    let txt = `×${rewind.speed}`;
    if (rewind.errore) txt = 'Errore di rete: riprova con Play';
    else if (rewind.pending > 0 && !rewind.loaded.has(rwChunk(rewind.t))) txt = 'Caricamento…';
    else txt += ` · ${rewind.nVisibili || 0} mezzi`;
    el.textContent = txt;
    document.getElementById('bv-rw-slower').disabled = rewind.speedIdx === 0;
    document.getElementById('bv-rw-faster').disabled = rewind.speedIdx === RW_VELOCITA.length - 1;
}

// barra, fumetto con l'ora e etichetta
function rwAggiornaUI() {
    const range = document.getElementById('bv-rw-range');
    const span = Math.max(1, rewind.max - rewind.min);
    range.max = String(span);
    if (!rewind.dragging) range.value = String(Math.round(rewind.t - rewind.min));
    const pct = Math.min(1, Math.max(0, (rewind.t - rewind.min) / span));
    range.style.setProperty('--p', (pct * 100).toFixed(2) + '%');

    const wrap = document.getElementById('bv-rw-slider-wrap');
    const bubble = document.getElementById('bv-rw-bubble');
    const W = wrap.clientWidth, bw = bubble.offsetWidth || 100;
    const thumbX = 11 + pct * Math.max(0, W - 22);
    const x = Math.min(Math.max(thumbX, bw / 2), Math.max(bw / 2, W - bw / 2));
    bubble.style.left = x + 'px';
    bubble.style.setProperty('--arrow', (thumbX - x) + 'px');

    const inp = document.getElementById('bv-rw-time');
    if (!rewind.editing) inp.value = rwOra(rewind.t, true);
    rwAggiornaEtichetta();
}

function rwVaiA(t) {
    rewind.t = Math.min(Math.max(t, rewind.min), rewind.max);
    rewind.dirty = true;
    rwDisegna();
    clearTimeout(rewind.dt);
    rewind.dt = setTimeout(() => rwEnsure(rewind.t, 2), 120);   // niente raffica di richieste mentre si trascina
}

function rwConfermaOra() {
    const inp = document.getElementById('bv-rw-time');
    rewind.editing = false;
    const p = rwParseOra(inp.value);
    if (p) rwVaiA(romeToUnix(rewind.date, p.h, p.m, p.s));
    else rwAggiornaUI();                                         // non valido: torna all'ora attuale
}

// ---------------------------------------------------------------- calendario
function rwApriCal() {
    const [y, m] = rewind.date.split('-').map(Number);
    rewind.cal = { y, m: m - 1 };
    rwDisegnaCal();
    document.getElementById('bv-rw-cal-modal').classList.add('active');
    lockBateoLiveMap();
}
function rwChiudiCal() {
    const el = document.getElementById('bv-rw-cal-modal');
    if (el && el.classList.contains('active')) { el.classList.remove('active'); unlockBateoLiveMap(); }
}
function rwDisegnaCal() {
    const { y, m } = rewind.cal;
    const mesi = [...rewind.giorni.keys()].map(k => k.slice(0, 7)).sort();
    const cur = `${y}-${pad2(m + 1)}`;
    document.getElementById('bv-rw-cal-prev').disabled = !(mesi[0] < cur);
    document.getElementById('bv-rw-cal-next').disabled = !(mesi[mesi.length - 1] > cur);
    const titolo = new Date(y, m, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
    document.getElementById('bv-rw-cal-title').textContent = titolo.charAt(0).toUpperCase() + titolo.slice(1);
    const celle = rwCalGriglia(y, m, new Set(rewind.giorni.keys()), rewind.date);
    document.getElementById('bv-rw-cal-grid').innerHTML = celle.map(c => c
        ? `<button type="button" class="bv-rw-day${c.has ? ' has' : ''}${c.sel ? ' sel' : ''}" data-day="${c.key}"${c.has ? '' : ' disabled'}>${c.d}</button>`
        : '<span></span>').join('');
}

// ---------------------------------------------------------------- dettaglio battello (dallo storico)
// ---- Pannello unità in rewind: segue il tempo che scorre ----
// Tiene i dati della corsa e ridisegna le fermate (passate / in sosta / prossima) a ogni cambio di stato;
// se l'unità passa a una corsa successiva, carica da sola quella nuova.
let rewindBarca = null;

function rwScegliCorsa(corse, t) {
    let corsa = corse.find(c => c.first - 600 <= t && t <= c.last + 600);
    if (!corsa) corsa = [...corse].reverse().find(c => c.first <= t);
    return corsa || null;
}

function rwBarcaAncora(d) {
    return rewindBarca === d && rewind.attivo && activeSelection && activeSelection.type === 'rewind' && activeSelection.id === d.id;
}

function rwBarcaIntestazione(d) {
    const det = d.det;
    const lineaFinale = (det && det.line) || d.linea;
    const nome = d.nomeUnita || (det && det.boatLabel) || null;
    return {
        titolo: nome || `Linea ${lineaFinale}`,
        badge: bvDotLinea(lineaFinale, rewind.boats.get(d.id)),
        sub: `${nome ? `Linea ${lineaFinale} · ` : ''}Rewind alle ${rwOra(rewind.t, true)}`
    };
}

function rwRenderBarca(forza = false) {
    const d = rewindBarca;
    if (!d || !d.det) return;
    const t = rewind.t, det = d.det;

    let primo = true;
    const righe = det.stops.map(s => {
        const dep = s.departure, arr = s.arrival;
        const passata = dep !== null && dep <= t;
        const inSosta = !passata && arr <= t;
        const stato = passata ? 'PASSED' : (inSosta ? 'CURRENT' : 'FUTURE');
        const extra = (!passata && primo && !inSosta) ? ' prossima' : '';
        if (!passata) primo = false;
        return { s, dep, arr, stato, extra };
    });
    const firma = righe.map(r => r.stato[0] + (r.extra ? 'n' : '')).join('');
    const intest = rwBarcaIntestazione(d);

    // stesso stato di prima: si aggiorna solo l'orario del rewind nel sottotitolo
    if (!forza && firma === d.firma) {
        const sub = document.getElementById('bv-drawer-sub');
        if (sub && d.subTxt !== intest.sub) { sub.textContent = intest.sub; d.subTxt = intest.sub; }
        return;
    }

    // se la fermata corrente era in vista, dopo l'aggiornamento la lista la segue; se hai scorso altrove non ti sposta
    const content = document.getElementById('bv-drawer-content');
    let segui = false;
    if (!forza && d.firma && content) {
        const vecchio = content.querySelector('.bv-st.corrente, .bv-st.prossima');
        if (vecchio) {
            const r = vecchio.getBoundingClientRect(), c = content.getBoundingClientRect();
            segui = r.bottom > c.top && r.top < c.bottom;
        }
    }

    let html = `<div class="bv-timeline-title">Passaggi registrati</div><div class="bv-tl">`;
    righe.forEach(({ s, dep, arr, stato, extra }) => {
        const orari = bvRigaOrario('Programmato', `<b class="bv-st-main">${rwOra(s.scheduled)}</b>`)
            + bvRigaOrario('Arrivo', `<b class="bv-st-main">${rwOra(arr)}</b>`)
            + (dep !== null ? bvRigaOrario('Partenza', `<b class="bv-st-main">${rwOra(dep)}</b>`) : '');
        html += bvRigaFermata(stato, extra, s.stopName || s.stopId, orari, getDelayBadge(s.delay));
    });
    html += `</div>`;
    const riepilogo = det.headsign ? bvRiepilogo('Destinazione', det.headsign) : '';

    openBateoLiveDrawer(intest.titolo, html, { badge: intest.badge, sub: intest.sub, pinned: riepilogo, focusKey: `rw-${d.id}-${d.trip}` });
    d.firma = firma;
    d.subTxt = intest.sub;

    if (segui && content) {
        const nuovo = content.querySelector('.bv-st.corrente, .bv-st.prossima');
        if (nuovo) {
            const dy = nuovo.getBoundingClientRect().top - content.getBoundingClientRect().top;
            content.scrollTo({ top: content.scrollTop + dy - content.clientHeight / 3, behavior: 'smooth' });
        }
    }
}

async function rwCaricaCorsaBarca(d, corsa) {
    d.caricando = true;
    try {
        const r = await fetch(`${API_URL}/api/history/${d.date}/trip/${encodeURIComponent(corsa.trip)}`);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const det = await r.json();
        if (!rwBarcaAncora(d)) return;
        d.trip = corsa.trip; d.det = det; d.firma = ''; d.caricando = false;
        rwRenderBarca(true);
    } catch (e) {
        console.error('Rewind: dettaglio battello', e);
        d.caricando = false; d.errore = true;
        if (rwBarcaAncora(d)) {
            const i = rwBarcaIntestazione(d);
            openBateoLiveDrawer(i.titolo, '<p class="bv-empty err">Impossibile caricare il dettaglio.</p>', { badge: i.badge, sub: i.sub });
        }
    }
}

// chiamata a ogni ridisegno del rewind (tempo che scorre, barra trascinata, cambio giorno)
function rwAggiornaBarca() {
    const d = rewindBarca;
    if (!d) return;
    if (!rwBarcaAncora(d) || rewind.date !== d.date) {
        if (rewind.attivo && rewind.date !== d.date && rwBarcaAncora(d)) closeBateoLiveDrawer();
        rewindBarca = null;
        return;
    }
    if (d.caricando || d.errore) return;
    const nuova = rwScegliCorsa(d.corse, rewind.t);
    if (nuova && nuova.trip !== d.trip) { rwCaricaCorsaBarca(d, nuova); return; }
    rwRenderBarca();
}

async function rwApriBarca(id) {
    const b = rewind.boats.get(id);
    activeSelection = { type: 'rewind', id };
    const linea = b ? b.line : '-';
    // Nome dell'unità: dallo storico del server, altrimenti dall'elenco live (la flotta è la stessa)
    const nomeUnita = (b && b.label) || (globalBoats.find(x => x.id === id) || {}).label || null;
    const d = rewindBarca = { id, date: rewind.date, linea, nomeUnita, corse: [], trip: null, det: null, firma: '', subTxt: '', caricando: true, errore: false };
    const i0 = rwBarcaIntestazione(d);
    openBateoLiveDrawer(i0.titolo, '<p class="bv-empty">Caricamento…</p>', { badge: i0.badge, sub: i0.sub });
    try {
        const r1 = await fetch(`${API_URL}/api/history/${d.date}/trips?boat=${encodeURIComponent(id)}`);
        if (!r1.ok) throw new Error('HTTP ' + r1.status);
        d.corse = await r1.json();
        if (!rwBarcaAncora(d)) return;
        const corsa = rwScegliCorsa(d.corse, rewind.t);
        if (!corsa) {
            // nessuna corsa adesso: se il tempo scorre fino a una corsa, il pannello si riempie da solo
            d.caricando = false;
            const i = rwBarcaIntestazione(d);
            openBateoLiveDrawer(i.titolo, '<p class="bv-empty">Nessuna corsa registrata per questa unità in questo momento.</p>', { badge: i.badge, sub: i.sub });
            return;
        }
        await rwCaricaCorsaBarca(d, corsa);
    } catch (e) {
        console.error('Rewind: dettaglio battello', e);
        d.caricando = false; d.errore = true;
        if (rwBarcaAncora(d)) {
            const i = rwBarcaIntestazione(d);
            openBateoLiveDrawer(i.titolo, '<p class="bv-empty err">Impossibile caricare il dettaglio.</p>', { badge: i.badge, sub: i.sub });
        }
    }
}

// ---------------------------------------------------------------- collegamento dei controlli
function initRewindUI() {
    const $ = (id) => document.getElementById(id);
    $('bv-rw-datebar').addEventListener('click', rwApriCal);
    $('bv-rw-cal-modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) rwChiudiCal(); });
    $('bv-rw-cal-prev').addEventListener('click', () => { rewind.cal.m--; if (rewind.cal.m < 0) { rewind.cal.m = 11; rewind.cal.y--; } rwDisegnaCal(); });
    $('bv-rw-cal-next').addEventListener('click', () => { rewind.cal.m++; if (rewind.cal.m > 11) { rewind.cal.m = 0; rewind.cal.y++; } rwDisegnaCal(); });
    $('bv-rw-cal-grid').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-day]');
        if (!b || b.disabled) return;
        rwChiudiCal();
        if (b.dataset.day !== rewind.date) { closeBateoLiveDrawer(); rwImpostaGiorno(b.dataset.day); }
    });

    $('bv-rw-play').addEventListener('click', () => {
        if (!rewind.playing && rewind.t >= rewind.max - 1) rewind.t = rewind.min;   // a fine corsa Play riparte dall'inizio
        rewind.errore = false;
        rwSetPlaying(!rewind.playing);
        if (rewind.playing) rwEnsure(rewind.t, 2);
        rwAggiornaEtichetta();
    });
    const cambiaVelocita = (d) => {
        rewind.speedIdx = Math.min(RW_VELOCITA.length - 1, Math.max(0, rewind.speedIdx + d));
        rewind.speed = RW_VELOCITA[rewind.speedIdx];
        rwAggiornaEtichetta();
    };
    $('bv-rw-slower').addEventListener('click', () => cambiaVelocita(-1));
    $('bv-rw-faster').addEventListener('click', () => cambiaVelocita(1));

    const range = $('bv-rw-range');
    range.addEventListener('pointerdown', () => { rewind.dragging = true; });
    const finePressione = () => { if (rewind.dragging) { rewind.dragging = false; rwEnsure(rewind.t, 2); } };
    window.addEventListener('pointerup', finePressione);
    window.addEventListener('pointercancel', finePressione);
    range.addEventListener('input', () => rwVaiA(rewind.min + Number(range.value)));

    const inp = $('bv-rw-time');
    inp.addEventListener('focus', () => { rewind.editing = true; rwSetPlaying(false); setTimeout(() => inp.select(), 0); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
    inp.addEventListener('blur', rwConfermaOra);
}

export const _test = { hhmm, rwParseOra, rwPosizione, rwUnisci, romeToUnix, rwOra, rwCalGriglia };
