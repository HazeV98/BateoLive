const BACKEND_BASE = window.URL_BACKEND || "https://utilitybe.homeserver.foo";
// Data locale in formato AAAA-MM-GG
const dateToLocalISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const COORD_VENEZIA_DEFAULT = { lat: 45.4371, lon: 12.3326, label: "Venezia (Punta della Salute)" };

const OPENFREEMAP_STYLE_LIGHT = "https://tiles.openfreemap.org/styles/liberty";
const OPENFREEMAP_STYLE_DARK = "https://tiles.openfreemap.org/styles/dark";
const OPENSEAMAP_TILES_URL = "https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png";

const DOUGLAS_STATO_MARE = {
    0: "Calmo",
    1: "Quasi calmo",
    2: "Poco mosso",
    3: "Mosso",
    4: "Molto mosso",
    5: "Agitato",
    6: "Molto agitato",
    7: "Grosso",
    8: "Molto grosso",
    9: "Tempestoso",
};

// ==========================================
// 1. INIEZIONE UI MODULO METEO & MAREE
// ==========================================
export function initUIMeteo() {
    if (document.getElementById("modal-meteo-main")) return;

    const uiHTML = `
        <style>
        #modal-meteo-main, .meteo-submodal {
            --primary: #00529b; --surface: #ffffff; --surface-hover: #f1f5f9; --background: #f8fafc;
            --text-main: #1e293b; --text-muted: #64748b; --border-color: #e2e8f0; --danger: #dc3545; --success: #16a34a;
            --radius-sm: 8px; --radius-md: 12px; --shadow-sm: 0 1px 4px rgba(0,0,0,0.1); --shadow-lg: 0 10px 30px rgba(0,0,0,0.3);
            color: var(--text-main);
        }
        #modal-meteo-main.meteo-dark, .meteo-submodal.meteo-dark {
            color-scheme: dark; --primary: #3b82f6; --surface: #1c2430; --surface-hover: #273244; --background: #121821;
            --text-main: #e8edf3; --text-muted: #9aa7b8; --border-color: #334155; --danger: #ef4444; --success: #22c55e;
        }
        #modal-meteo-main { position: fixed; inset: 0; z-index: 10050; display: flex; background: rgba(0,0,0,0.55); }
        #modal-meteo-main .meteo-modal-content { position: relative; background: var(--surface); }
        #modal-meteo-main {
            padding: calc(env(safe-area-inset-top, 0px) + 12px) 14px calc(env(safe-area-inset-bottom, 0px) + 12px);
            box-sizing: border-box;
            align-items: center;
            justify-content: center;
        }
        .meteo-modal-content {
            width: min(1080px, calc(100vw - 28px));
            max-width: 1080px !important;
            height: min(90dvh, 920px) !important;
            max-height: calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 24px);
            border-radius: 22px !important;
            overflow: hidden;
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            padding: 20px;
            position: relative;
        }
        .meteo-modal-close {
            position: absolute;
            top: 14px;
            right: 14px;
            z-index: 5;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 42px;
            height: 42px;
            padding: 0;
            border: 1px solid var(--border-color);
            border-radius: 50%;
            background: var(--surface);
            color: var(--text-main);
            font-size: 19px;
            cursor: pointer;
            box-shadow: var(--shadow-sm);
        }
        .meteo-modal-close:active { transform: scale(.94); }
        .meteo-modal-close:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; }

        .meteo-title-bar {
            margin-top: 0;
            color: var(--primary);
            font-weight: 800;
            margin-bottom: 12px;
            border-bottom: 1px solid var(--border-color);
            padding-bottom: 12px;
            padding-right: 48px;
            display: flex;
            align-items: center;
            gap: 10px;
        }

        .meteo-scroll-body {
            flex: 1;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 14px;
            padding: 2px 2px 14px;
        }

        .meteo-card {
            background: var(--surface);
            padding: 18px;
            border-radius: var(--radius-md);
            box-shadow: var(--shadow-sm);
            border: 1px solid var(--border-color);
            text-align: left;
        }

        .meteo-section-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            margin-bottom: 10px;
        }
        .meteo-section-title {
            font-size: 13px;
            color: var(--text-muted);
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: .04em;
            display: flex;
            align-items: center;
            gap: 7px;
        }

        /* Navigazione data meteo */
        .meteo-date-nav {
            display: flex;
            align-items: center;
            justify-content: space-between;
            background: var(--surface-hover);
            border: 1px solid var(--border-color);
            border-radius: 12px;
            padding: 6px 10px;
            margin-bottom: 12px;
        }
        .meteo-nav-btn {
            background: var(--surface);
            border: 1px solid var(--border-color);
            color: var(--text-main);
            width: 34px;
            height: 34px;
            border-radius: 10px;
            font-size: 15px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .meteo-nav-btn:active { transform: scale(.95); }
        .meteo-date-center { text-align: center; flex: 1; }
        .meteo-date-dayname { font-weight: 800; color: var(--primary); font-size: 15px; text-transform: uppercase; }
        .meteo-date-fulldate { font-size: 12px; color: var(--text-muted); }
        .meteo-today-pill {
            font-size: 11px;
            font-weight: 800;
            padding: 4px 9px;
            border-radius: 999px;
            border: 1px solid var(--primary);
            background: transparent;
            color: var(--primary);
            cursor: pointer;
            margin-left: 6px;
        }

        .meteo-alert-rain {
            display: none;
            padding: 12px 14px;
            border-radius: var(--radius-sm);
            margin-bottom: 12px;
            align-items: center;
            gap: 12px;
            font-weight: 700;
            font-size: 13px;
            line-height: 1.4;
            background: rgba(220, 53, 69, 0.1);
            border-left: 5px solid var(--danger);
            color: var(--danger);
        }

        .meteo-daily-weather {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 6px 0 14px;
            border-bottom: 1px solid var(--border-color);
            margin-bottom: 12px;
        }
        .meteo-daily-main { display: flex; align-items: center; gap: 14px; }
        .meteo-daily-icon { font-size: 40px; line-height: 1; }
        .meteo-daily-desc { font-weight: 800; font-size: 17px; color: var(--text-main); }
        .meteo-daily-extra { font-size: 12px; color: var(--text-muted); margin-top: 2px; }
        .meteo-daily-temps { text-align: right; }
        .meteo-daily-temp-max { font-size: 26px; font-weight: 900; color: var(--text-main); }
        .meteo-daily-temp-min { font-size: 16px; color: var(--text-muted); font-weight: 700; }

        .meteo-hourly-strip {
            display: flex;
            overflow-x: auto;
            gap: 12px;
            padding-bottom: 4px;
        }
        .meteo-hour-card {
            min-width: 62px;
            text-align: center;
            font-size: 13px;
            background: var(--surface-hover);
            border: 1px solid var(--border-color);
            border-radius: 12px;
            padding: 8px 6px;
            flex-shrink: 0;
        }
        .meteo-hour-time { font-weight: 700; color: var(--text-main); font-size: 12px; }
        .meteo-hour-icon { font-size: 24px; margin: 6px 0; line-height: 1; }
        .meteo-hour-temp { color: var(--primary); font-weight: 800; font-size: 15px; }
        .meteo-hour-rain { font-size: 11px; color: var(--text-muted); font-weight: 700; margin-top: 2px; }

        /* Barra posizione e stato sensori */
        .meteo-loc-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            flex-wrap: wrap;
            background: var(--surface-hover);
            border: 1px solid var(--border-color);
            border-radius: 12px;
            padding: 9px 12px;
            margin-bottom: 12px;
            font-size: 12px;
        }
        .meteo-loc-info {
            display: flex;
            align-items: center;
            gap: 7px;
            color: var(--text-main);
            font-weight: 700;
        }
        .meteo-loc-btn {
            border: 1px solid var(--border-color);
            background: var(--surface);
            color: var(--primary);
            border-radius: 8px;
            padding: 5px 10px;
            font-size: 12px;
            font-weight: 800;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }
        .meteo-loc-btn:active { transform: scale(.96); }

        .meteo-actions-row {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
            margin: 0 0 14px;
        }
        .meteo-tide-forecast-btn,
        .meteo-map-open-btn {
            width: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            border: 0;
            border-radius: var(--radius-md);
            padding: 12px 14px;
            font-weight: 800;
            font-size: 14px;
            cursor: pointer;
            box-shadow: var(--shadow-sm);
            transition: transform .12s ease, opacity .15s ease;
        }
        .meteo-tide-forecast-btn {
            background: var(--primary);
            color: #fff;
        }
        .meteo-map-open-btn {
            background: #0ea5e9;
            color: #fff;
        }
        .meteo-tide-forecast-btn:active,
        .meteo-map-open-btn:active { transform: scale(.985); }

        /* Card cliccabili sensori */
        .meteo-hero-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
            margin-bottom: 12px;
        }
        .meteo-sensors-grid {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 10px;
        }
        .meteo-clickable-card {
            background: var(--surface);
            border: 1px solid var(--border-color);
            border-radius: var(--radius-md);
            padding: 13px;
            min-width: 0;
            cursor: pointer;
            text-align: left;
            transition: transform .15s ease, border-color .15s ease, box-shadow .15s ease;
            position: relative;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
        }
        .meteo-clickable-card:hover {
            border-color: var(--primary);
            box-shadow: var(--shadow-sm);
        }
        .meteo-clickable-card:active { transform: scale(.985); }
        .meteo-clickable-card.hero { padding: 15px; }
        .meteo-clickable-card.alert-fog {
            border-color: #f59e0b;
            background: rgba(245, 158, 11, 0.08);
        }

        .meteo-card-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
        }
        .meteo-card-label {
            font-size: 11px;
            font-weight: 800;
            color: var(--text-muted);
            text-transform: uppercase;
            letter-spacing: .04em;
            display: flex;
            align-items: center;
            gap: 5px;
        }
        .meteo-card-expand {
            font-size: 11px;
            color: var(--primary);
            opacity: .85;
            flex-shrink: 0;
        }

        .meteo-hero-val {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            margin: 10px 0 6px;
            font-size: clamp(24px, 4vw, 34px);
            line-height: 1.1;
            font-weight: 900;
            color: var(--text-main);
            font-variant-numeric: tabular-nums;
        }
        .meteo-sensor-val {
            font-size: clamp(18px, 2.5vw, 23px);
            font-weight: 900;
            color: var(--text-main);
            margin: 8px 0 4px;
            overflow-wrap: anywhere;
            font-variant-numeric: tabular-nums;
            display: flex;
            align-items: baseline;
            gap: 5px;
            flex-wrap: wrap;
        }
        .meteo-unit {
            font-size: 12px;
            font-weight: 700;
            color: var(--text-muted);
        }
        .meteo-arrow {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 24px;
            line-height: 1;
        }
        .meteo-arrow.up { color: #16a34a; }
        .meteo-arrow.down { color: #2563eb; }

        .meteo-card-sub {
            font-size: 12px;
            color: var(--text-main);
            font-weight: 600;
            margin-bottom: 6px;
            overflow-wrap: anywhere;
        }
        .meteo-card-footer {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            flex-wrap: wrap;
            font-size: 11px;
            color: var(--text-muted);
            border-top: 1px dashed var(--border-color);
            padding-top: 6px;
            margin-top: auto;
        }
        .meteo-station-name {
            font-weight: 700;
            color: var(--text-main);
            overflow-wrap: anywhere;
        }
        .meteo-badges-row {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            flex-shrink: 0;
        }
        .meteo-dist-badge {
            background: var(--surface-hover);
            border: 1px solid var(--border-color);
            color: var(--text-main);
            font-weight: 800;
            padding: 1px 6px;
            border-radius: 6px;
            font-size: 10px;
        }
        .meteo-src-badge {
            font-weight: 800;
            padding: 1px 6px;
            border-radius: 6px;
            font-size: 10px;
            text-transform: uppercase;
        }
        .meteo-src-badge.cpsm { background: rgba(99, 102, 241, 0.14); color: #4f46e5; }

        .meteo-hint-tap {
            font-size: 11px;
            color: var(--text-muted);
            margin-bottom: 10px;
            display: flex;
            align-items: center;
            gap: 6px;
        }

        /* Modali secondarie (Tutte le stazioni + Previsioni marea + Mappa) */
        .meteo-submodal {
            position: fixed;
            inset: 0;
            z-index: 10060;
            display: none;
            align-items: center;
            justify-content: center;
            padding: calc(env(safe-area-inset-top, 0px) + 12px) 14px calc(env(safe-area-inset-bottom, 0px) + 12px);
            background: rgba(0, 0, 0, .62);
            box-sizing: border-box;
        }
        .meteo-submodal.open { display: flex; }
        .meteo-submodal.compare-top { z-index: 10070; }
        .meteo-submodal.detail-top { z-index: 10075; }

        .meteo-subpanel {
            width: min(860px, 100%);
            max-height: min(88dvh, 860px);
            display: flex;
            flex-direction: column;
            overflow: hidden;
            background: var(--background, var(--surface));
            color: var(--text-main);
            border: 1px solid var(--border-color);
            border-radius: 18px;
            padding: 18px;
            box-shadow: var(--shadow-lg, 0 20px 60px rgba(0, 0, 0, .28));
        }
        .meteo-map-panel {
            width: min(1040px, 100%);
            height: min(88dvh, 860px);
            max-height: calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 24px);
            padding: 16px;
        }
        .meteo-subhead {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 12px;
            padding-bottom: 12px;
            border-bottom: 1px solid var(--border-color);
            margin-bottom: 12px;
        }
        .meteo-subclose {
            border: 1px solid var(--border-color);
            background: var(--surface);
            color: var(--text-main);
            width: 36px;
            height: 36px;
            border-radius: 50%;
            font-size: 18px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .meteo-stations-toolbar {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
            margin-bottom: 12px;
        }
        .meteo-stations-search {
            flex: 1;
            min-width: 170px;
            padding: 9px 12px;
            border-radius: 10px;
            border: 1px solid var(--border-color);
            background: var(--surface);
            color: var(--text-main);
            font-size: 13px;
        }
        .meteo-sort-group {
            display: inline-flex;
            gap: 5px;
        }
        .meteo-sort-btn {
            padding: 8px 11px;
            border-radius: 10px;
            border: 1px solid var(--border-color);
            background: var(--surface);
            color: var(--text-main);
            font-size: 12px;
            font-weight: 700;
            cursor: pointer;
        }
        .meteo-sort-btn.active {
            background: var(--primary);
            color: #fff;
            border-color: var(--primary);
        }
        .meteo-stations-list {
            flex: 1;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 8px;
            padding-right: 2px;
        }
        .meteo-station-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            background: var(--surface);
            border: 1px solid var(--border-color);
            border-radius: 12px;
            padding: 12px 14px;
        }
        .meteo-station-row.nearest {
            border-color: var(--primary);
            box-shadow: 0 0 0 1px var(--primary);
        }
        .meteo-station-row-left { min-width: 0; flex: 1; }
        .meteo-station-row-title {
            font-weight: 800;
            font-size: 14px;
            color: var(--text-main);
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
        }
        .meteo-nearest-pill {
            background: var(--primary);
            color: #fff;
            font-size: 10px;
            font-weight: 800;
            padding: 2px 7px;
            border-radius: 999px;
            text-transform: uppercase;
        }
        .meteo-station-row-meta {
            font-size: 11px;
            color: var(--text-muted);
            margin-top: 4px;
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
        }
        .meteo-station-row-right {
            text-align: right;
            flex-shrink: 0;
        }
        .meteo-station-row-val {
            font-size: 18px;
            font-weight: 900;
            color: var(--text-main);
            font-variant-numeric: tabular-nums;
        }
        .meteo-station-row-sub {
            font-size: 11px;
            color: var(--text-muted);
            margin-top: 2px;
        }

        /* Mappa OpenFreeMap + Marker stazioni */
        .meteo-map-filters {
            display: flex;
            gap: 6px;
            overflow-x: auto;
            padding-bottom: 8px;
            margin-bottom: 8px;
            flex-shrink: 0;
        }
        .meteo-map-chip {
            border: 1px solid var(--border-color);
            background: var(--surface);
            color: var(--text-main);
            border-radius: 999px;
            padding: 6px 11px;
            font-size: 12px;
            font-weight: 700;
            cursor: pointer;
            white-space: nowrap;
            display: inline-flex;
            align-items: center;
            gap: 5px;
        }
        .meteo-map-chip.active {
            background: var(--primary);
            color: #fff;
            border-color: var(--primary);
        }
        .meteo-map-stage {
            flex: 1;
            min-height: 280px;
            position: relative;
            border-radius: 14px;
            overflow: hidden;
            border: 1px solid var(--border-color);
            background: var(--surface-hover);
        }
        #meteo-openfreemap-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
        }
        .meteo-map-overlay-msg {
            position: absolute;
            inset: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            background: var(--surface-hover);
            color: var(--text-muted);
            font-size: 13px;
            font-weight: 700;
            z-index: 3;
            gap: 8px;
            padding: 16px;
            text-align: center;
        }
        .meteo-map-legend {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex-wrap: wrap;
            font-size: 11px;
            color: var(--text-muted);
            padding-top: 8px;
            flex-shrink: 0;
        }
        .meteo-map-legend-items {
            display: flex;
            align-items: center;
            gap: 12px;
            flex-wrap: wrap;
        }
        .meteo-legend-dot {
            display: inline-block;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            margin-right: 4px;
        }

        /* Pin personalizzato sulla mappa: nessuna transition sull'elemento radice di MapLibre */
        .meteo-pin-btn {
            display: inline-flex;
            align-items: center;
            padding: 0;
            margin: 0;
            border: 0;
            background: transparent;
            cursor: pointer;
            white-space: nowrap;
            font-family: inherit;
            transition: none !important;
        }
        .meteo-pin-inner {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: transform .12s ease;
            transform-origin: 7px center;
        }
        .meteo-pin-btn:hover { z-index: 10; }
        .meteo-pin-btn:hover .meteo-pin-inner { transform: scale(1.06); }
        .meteo-pin-btn:active .meteo-pin-inner { transform: scale(.96); }
        .meteo-pin-dot {
            width: 14px;
            height: 14px;
            border-radius: 50%;
            border: 2.5px solid #fff;
            box-shadow: 0 2px 6px rgba(0, 0, 0, .42);
            flex-shrink: 0;
            box-sizing: border-box;
        }
        .meteo-pin-btn.cpsm .meteo-pin-dot { background: #4f46e5; }
        .meteo-pin-label {
            background: var(--surface);
            color: var(--text-main);
            border: 1px solid var(--border-color);
            border-radius: 999px;
            padding: 2px 8px;
            font-size: 11px;
            font-weight: 800;
            line-height: 1.25;
            box-shadow: 0 2px 8px rgba(0, 0, 0, .24);
        }
        .meteo-pin-btn:hover .meteo-pin-label {
            border-color: var(--primary);
        }
        .meteo-user-dot {
            width: 16px;
            height: 16px;
            border-radius: 50%;
            background: #16a34a;
            border: 3px solid #fff;
            box-shadow: 0 0 0 5px rgba(22, 163, 74, .28);
            transition: none !important;
        }

        /* Griglia rilevazioni nella finestra dettaglio stazione */
        .meteo-station-readings-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px;
            overflow-y: auto;
            padding-right: 2px;
        }
        .meteo-reading-box {
            background: var(--surface);
            border: 1px solid var(--border-color);
            border-radius: 12px;
            padding: 12px;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            gap: 6px;
        }
        .meteo-reading-box-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
        }
        .meteo-reading-box-val {
            font-size: 21px;
            font-weight: 900;
            color: var(--text-main);
            font-variant-numeric: tabular-nums;
        }
        .meteo-reading-compare-btn {
            align-self: flex-start;
            border: 1px solid var(--border-color);
            background: var(--surface-hover);
            color: var(--primary);
            border-radius: 8px;
            padding: 4px 8px;
            font-size: 11px;
            font-weight: 700;
            cursor: pointer;
            margin-top: 2px;
        }

        /* Grafico previsioni marea */
        .meteo-tide-chart { width: 100%; min-height: 190px; display: block; overflow: visible; }
        .meteo-tide-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; margin-top: 14px; }
        .meteo-tide-event { border: 1px solid var(--border-color); background: var(--surface); border-radius: 10px; padding: 11px; min-width: 0; }
        .meteo-tide-event strong { display: block; font-size: 19px; margin-top: 4px; }
        .meteo-stale { color: var(--text-muted); font-size: 11px; }

        @media (min-width: 1100px) {
            .meteo-sensors-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
        }
        @media (max-width: 700px) {
            .meteo-modal-content { padding: 15px; }
            .meteo-modal-close { top: 10px; right: 10px; width: 38px; height: 38px; }
            .meteo-card { padding: 14px; }
            .meteo-hero-grid { gap: 9px; }
            .meteo-sensors-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
            .meteo-clickable-card { padding: 11px; }
            .meteo-clickable-card.hero { padding: 12px 10px; }
            .meteo-subpanel { padding: 14px; }
            .meteo-map-panel { padding: 12px; }
            .meteo-station-readings-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 420px) {
            .meteo-actions-row { grid-template-columns: 1fr; }
        }
        @media (max-width: 380px) {
            .meteo-tide-list { grid-template-columns: 1fr; }
        }
        </style>

        <div id="modal-meteo-main" class="modal-overlay" style="display:none;" onclick="if(event.target===this) this.style.display='none'">
            <div class="modal-content meteo-modal-content">
                <button type="button" class="meteo-modal-close" aria-label="Chiudi Meteo e Maree" title="Chiudi" onclick="document.getElementById('modal-meteo-main').style.display='none'">
                    <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                </button>

                <h3 class="meteo-title-bar">
                    <i class="fa-solid fa-cloud-sun-rain"></i> Meteo e Maree
                </h3>

                <div class="meteo-scroll-body">
                    <!-- SEZIONE 1: METEO VENEZIA -->
                    <div class="meteo-card">
                        <div class="meteo-section-head">
                            <div class="meteo-section-title">
                                <i class="fa-solid fa-sun" style="color:#f59e0b;"></i> Previsioni Meteo · Venezia
                            </div>
                        </div>

                        <div class="meteo-date-nav">
                            <button type="button" class="meteo-nav-btn" aria-label="Giorno precedente" onclick="window.cambiaDataMeteo(-1)">
                                <i class="fa-solid fa-chevron-left"></i>
                            </button>
                            <div class="meteo-date-center">
                                <div class="meteo-date-dayname">
                                    <span id="meteo-dayname">--</span>
                                    <button type="button" id="meteo-btn-oggi" class="meteo-today-pill" style="display:none;" onclick="window.resetDataMeteoOggi()">Oggi</button>
                                </div>
                                <div id="meteo-fulldate" class="meteo-date-fulldate">--</div>
                            </div>
                            <button type="button" class="meteo-nav-btn" aria-label="Giorno successivo" onclick="window.cambiaDataMeteo(1)">
                                <i class="fa-solid fa-chevron-right"></i>
                            </button>
                        </div>

                        <div id="meteo-alert-pioggia" class="meteo-alert-rain">
                            <i class="fa-solid fa-cloud-showers-heavy" style="font-size:22px;"></i>
                            <span>Prepara la cerata, oggi è prevista pioggia!</span>
                        </div>

                        <div id="meteo-daily-container"></div>
                        <div id="meteo-hourly-container" class="meteo-hourly-strip">
                            <div style="text-align:center; width:100%; padding:14px;">
                                <i class="fa-solid fa-spinner fa-spin" style="color:var(--primary);"></i>
                            </div>
                        </div>
                    </div>

                    <!-- SEZIONE 2: MAREE E SENSORI LAGUNA (CPSM) -->
                    <div class="meteo-card">
                        <div class="meteo-section-head">
                            <div class="meteo-section-title">
                                <i class="fa-solid fa-water" style="color:#0ea5e9;"></i> Maree e Sensori · Laguna di Venezia
                            </div>
                            <div id="meteo-marine-status" class="meteo-stale">Caricamento dati…</div>
                        </div>

                        <div class="meteo-loc-bar">
                            <div class="meteo-loc-info" id="meteo-loc-label">
                                <i class="fa-solid fa-location-dot" style="color:var(--primary);"></i>
                                <span>Riferimento: Venezia (Punta della Salute)</span>
                            </div>
                            <div style="display:flex; gap:6px;">
                                <button type="button" class="meteo-loc-btn" onclick="window.aggiornaPosizioneMeteo(true)" title="Usa posizione GPS attuale">
                                    <i class="fa-solid fa-location-crosshairs"></i> GPS
                                </button>
                                <button type="button" class="meteo-loc-btn" onclick="window.aggiornaDatiSensoriMeteo(true)" title="Aggiorna sensori ora">
                                    <i class="fa-solid fa-rotate"></i>
                                </button>
                            </div>
                        </div>

                        <div class="meteo-actions-row">
                            <button type="button" class="meteo-tide-forecast-btn" onclick="window.apriPrevisioniMareaModulo()">
                                <i class="fa-solid fa-chart-line"></i> Previsioni marea
                            </button>
                            <button type="button" class="meteo-map-open-btn" onclick="window.apriMappaStazioniMeteo()">
                                <i class="fa-solid fa-map-location-dot"></i> Vedi mappa
                            </button>
                        </div>

                        <div class="meteo-hint-tap">
                            <i class="fa-regular fa-hand-pointer" style="color:var(--primary);"></i>
                            <span>Valori dalla stazione più vicina · Tocca una scheda per tutte le stazioni</span>
                        </div>

                        <div id="meteo-marine-hero" class="meteo-hero-grid"></div>
                        <div id="meteo-marine-grid" class="meteo-sensors-grid"></div>
                    </div>
                </div>
            </div>
        </div>

        <!-- MODALE TUTTE LE STAZIONI PER UN SINGOLO TIPO DI SENSORE -->
        <div id="meteo-all-stations-modal" class="meteo-submodal compare-top" onclick="if(event.target===this) window.chiudiTutteStazioniMeteo()">
            <div class="meteo-subpanel" role="dialog" aria-modal="true" aria-labelledby="meteo-all-stations-title">
                <div class="meteo-subhead">
                    <div>
                        <div id="meteo-all-stations-title" style="font-size:18px; font-weight:900; color:var(--primary); display:flex; align-items:center; gap:8px;"></div>
                        <div id="meteo-all-stations-subtitle" style="font-size:12px; color:var(--text-muted); margin-top:3px;"></div>
                    </div>
                    <button type="button" class="meteo-subclose" aria-label="Chiudi elenco stazioni" onclick="window.chiudiTutteStazioniMeteo()">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <div class="meteo-stations-toolbar">
                    <input type="text" id="meteo-stations-search" class="meteo-stations-search" placeholder="Filtra stazione (es. Lido, Chioggia, Spignon…)" oninput="window.renderTutteStazioniMeteo()">
                    <div class="meteo-sort-group">
                        <button type="button" class="meteo-sort-btn active" data-sort="distanza" onclick="window.impostaOrdineStazioniMeteo('distanza')">Più vicine</button>
                        <button type="button" class="meteo-sort-btn" data-sort="valore" onclick="window.impostaOrdineStazioniMeteo('valore')">Valore</button>
                        <button type="button" class="meteo-sort-btn" data-sort="nome" onclick="window.impostaOrdineStazioniMeteo('nome')">A–Z</button>
                    </div>
                </div>

                <div id="meteo-all-stations-list" class="meteo-stations-list"></div>
            </div>
        </div>

        <!-- MODALE PREVISIONI MAREA CPSM -->
        <div id="meteo-tide-modal" class="meteo-submodal" onclick="if(event.target===this) window.chiudiPrevisioniMareaModulo()">
            <div class="meteo-subpanel" role="dialog" aria-modal="true" aria-labelledby="meteo-tide-modal-title" style="overflow-y:auto;">
                <div class="meteo-subhead">
                    <div>
                        <div id="meteo-tide-modal-title" style="font-size:19px; font-weight:900; color:var(--primary);">
                            <i class="fa-solid fa-chart-line"></i> Previsioni marea
                        </div>
                        <div style="font-size:12px; color:var(--text-muted); margin-top:3px;">CPSM · Punta della Salute</div>
                    </div>
                    <button type="button" class="meteo-subclose" aria-label="Chiudi previsioni marea" onclick="window.chiudiPrevisioniMareaModulo()">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div id="meteo-tide-chart-wrap"><div class="meteo-stale">Caricamento previsioni…</div></div>
                <div id="meteo-tide-list" class="meteo-tide-list"></div>
                <div id="meteo-tide-updated" class="meteo-stale" style="margin-top:10px;"></div>
            </div>
        </div>

        <!-- MODALE MAPPA INTERATTIVA OPENFREEMAP + OPENSEAMAP -->
        <div id="meteo-map-modal" class="meteo-submodal" onclick="if(event.target===this) window.chiudiMappaStazioniMeteo()">
            <div class="meteo-subpanel meteo-map-panel" role="dialog" aria-modal="true" aria-labelledby="meteo-map-title">
                <div class="meteo-subhead" style="margin-bottom:8px; padding-bottom:10px;">
                    <div>
                        <div id="meteo-map-title" style="font-size:18px; font-weight:900; color:var(--primary); display:flex; align-items:center; gap:8px;">
                            <i class="fa-solid fa-map-location-dot"></i> Mappa Stazioni Meteo e Maree
                        </div>
                        <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">
                            Tocca una stazione sulla mappa per vedere tutte le sue rilevazioni
                        </div>
                    </div>
                    <div style="display:flex; gap:6px; align-items:center;">
                        <button type="button" id="meteo-openseamap-toggle" class="meteo-map-chip active" title="Mostra/nascondi carte nautiche OpenSeaMap" onclick="window.toggleOpenSeaMapMeteo()">
                            <i class="fa-solid fa-compass"></i> OpenSeaMap
                        </button>
                        <button type="button" class="meteo-subclose" title="Centra sulla laguna / GPS" aria-label="Centra mappa" onclick="window.centraMappaStazioniMeteo()">
                            <i class="fa-solid fa-location-crosshairs" style="font-size:15px;"></i>
                        </button>
                        <button type="button" class="meteo-subclose" aria-label="Chiudi mappa" onclick="window.chiudiMappaStazioniMeteo()">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </div>

                <div class="meteo-map-filters" id="meteo-map-filters">
                    <button type="button" class="meteo-map-chip active" data-mapfilter="tutte" onclick="window.impostaFiltroMappaMeteo('tutte')">Tutte</button>
                    <button type="button" class="meteo-map-chip" data-mapfilter="marea" onclick="window.impostaFiltroMappaMeteo('marea')"><i class="fa-solid fa-water"></i> Marea</button>
                    <button type="button" class="meteo-map-chip" data-mapfilter="vento" onclick="window.impostaFiltroMappaMeteo('vento')"><i class="fa-solid fa-wind"></i> Vento</button>
                    <button type="button" class="meteo-map-chip" data-mapfilter="visibilita" onclick="window.impostaFiltroMappaMeteo('visibilita')"><i class="fa-solid fa-eye-low-vision"></i> Visibilità</button>
                    <button type="button" class="meteo-map-chip" data-mapfilter="corrente" onclick="window.impostaFiltroMappaMeteo('corrente')"><i class="fa-solid fa-arrows-left-right"></i> Corrente</button>
                    <button type="button" class="meteo-map-chip" data-mapfilter="ondeLaguna" onclick="window.impostaFiltroMappaMeteo('ondeLaguna')"><i class="fa-solid fa-ship"></i> Onde</button>
                    <button type="button" class="meteo-map-chip" data-mapfilter="temperaturaAria" onclick="window.impostaFiltroMappaMeteo('temperaturaAria')"><i class="fa-solid fa-temperature-half"></i> Meteo / Temp</button>
                </div>

                <div class="meteo-map-stage">
                    <div id="meteo-map-loading" class="meteo-map-overlay-msg">
                        <i class="fa-solid fa-spinner fa-spin" style="color:var(--primary);"></i>
                        <span>Caricamento mappa OpenFreeMap…</span>
                    </div>
                    <div id="meteo-openfreemap-canvas"></div>
                </div>

                <div class="meteo-map-legend">
                    <div class="meteo-map-legend-items">
                        <span><i class="meteo-legend-dot" style="background:#4f46e5;"></i>CPSM</span>
                        <span><i class="meteo-legend-dot" style="background:#16a34a;"></i>La tua posizione</span>
                    </div>
                    <div id="meteo-map-counter"></div>
                </div>
            </div>
        </div>

        <!-- FINESTRA DETTAGLIO SINGOLA STAZIONE (TUTTE LE SUE RILEVAZIONI) -->
        <div id="meteo-station-detail-modal" class="meteo-submodal detail-top" onclick="if(event.target===this) window.chiudiDettaglioStazioneMappa()">
            <div class="meteo-subpanel" role="dialog" aria-modal="true" aria-labelledby="meteo-station-detail-title">
                <div class="meteo-subhead">
                    <div>
                        <div id="meteo-station-detail-title" style="font-size:18px; font-weight:900; color:var(--primary); display:flex; align-items:center; gap:8px; flex-wrap:wrap;"></div>
                        <div id="meteo-station-detail-meta" style="font-size:12px; color:var(--text-muted); margin-top:4px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;"></div>
                    </div>
                    <button type="button" class="meteo-subclose" aria-label="Chiudi dettaglio stazione" onclick="window.chiudiDettaglioStazioneMappa()">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div id="meteo-station-detail-body" class="meteo-station-readings-grid"></div>
            </div>
        </div>
    `;

    document.body.insertAdjacentHTML("beforeend", uiHTML);
}

// ==========================================
// 2. MOTORE LOGICO METEO, MAREE & SENSORI
// ==========================================
let motoreAvviato = false;
let statoModulo = {
    dataMeteo: new Date(),
    refCoords: { ...COORD_VENEZIA_DEFAULT, isGps: false },
    payloadSensori: null,
    sensoriNormalizzati: {},
    stazioniMappa: [],
    ultimoFetchSensori: 0,
    fetchInCorso: false,
    categoriaModaleAperta: null,
    ordineStazioni: "distanza",
    filtroMappa: "tutte",
    openSeaMapAttivo: true,
    stazioneDettaglioApertaId: null,
};

let mapLibrePromise = null;
let mappaIstanza = null;
let mappaMarkers = [];
let mappaUserMarker = null;
let mappaStileAttivo = null;

function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    }[c]));
}

function num(value, decimali = 1, mostraSegno = false) {
    if (value === null || value === undefined || value === "" || !Number.isFinite(Number(value))) return "—";
    const n = Number(value);
    const formatted = n.toLocaleString("it-IT", {
        maximumFractionDigits: decimali,
        minimumFractionDigits: 0,
    });
    if (mostraSegno && n > 0) return `+${formatted}`;
    return formatted;
}

function direzioneCardinale(gradi) {
    if (!Number.isFinite(Number(gradi))) return null;
    const g = Number(gradi);
    const direzioni = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return direzioni[Math.round((((g % 360) + 360) % 360) / 22.5) % 16];
}

function haversineKm(lat1, lon1, lat2, lon2) {
    if (![lat1, lon1, lat2, lon2].every((x) => x !== null && x !== undefined && Number.isFinite(Number(x)))) {
        return Infinity;
    }
    const rad = (x) => (Number(x) * Math.PI) / 180;
    const dLat = rad(lat2 - lat1);
    const dLon = rad(lon2 - lon1);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
}

function formattaDistanza(km) {
    if (!Number.isFinite(km)) return "dist. n/d";
    if (km < 1) return `${Math.round(km * 1000)} m`;
    return `${km.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
}

function formattaDataOra(value) {
    if (!value) return "";
    const d = new Date(String(value).replace(" ", "T"));
    if (Number.isNaN(d.getTime())) return String(value);
    return d.toLocaleString("it-IT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function formattaVisibilita(metri) {
    if (!Number.isFinite(Number(metri))) return { principale: "—", unita: "", stato: "Dato non disponibile", allerta: false };
    const m = Number(metri);
    if (m < 500) {
        return { principale: `${Math.round(m)}`, unita: "m", stato: "Nebbia fitta", allerta: true };
    }
    if (m < 1000) {
        return { principale: `${Math.round(m)}`, unita: "m", stato: "Nebbia", allerta: true };
    }
    if (m < 10000) {
        return {
            principale: (m / 1000).toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
            unita: "km",
            stato: `${Math.round(m).toLocaleString("it-IT")} m · Foschia leggera`,
            allerta: false,
        };
    }
    return {
        principale: `${Math.round(m / 1000)}`,
        unita: "km",
        stato: m >= 35000 ? "Visibilità ottima" : `${Math.round(m).toLocaleString("it-IT")} m · Buona`,
        allerta: false,
    };
}

// ==========================================
// 3. NORMALIZZAZIONE UNIFICATA CPSM
// ==========================================
const CATALOGO_SENSORI = [
    { key: "marea", titolo: "Livello Marea", icona: "fa-solid fa-water", hero: true },
    { key: "vento", titolo: "Vento", icona: "fa-solid fa-wind", hero: true },
    { key: "visibilita", titolo: "Visibilità", icona: "fa-solid fa-eye-low-vision", hero: false },
    { key: "corrente", titolo: "Corrente", icona: "fa-solid fa-arrows-left-right", hero: false },
    { key: "ondeLaguna", titolo: "Onde Laguna / Bocche", icona: "fa-solid fa-water", hero: false },
    { key: "ondeMare", titolo: "Onde in Mare", icona: "fa-solid fa-ship", hero: false },
    { key: "temperaturaAria", titolo: "Temperatura Aria", icona: "fa-solid fa-temperature-half", hero: false },
    { key: "temperaturaAcqua", titolo: "Temperatura Acqua", icona: "fa-solid fa-temperature-low", hero: false },
    { key: "pressione", titolo: "Pressione", icona: "fa-solid fa-gauge-high", hero: false },
    { key: "umidita", titolo: "Umidità", icona: "fa-solid fa-droplet", hero: false },
    { key: "radiazione", titolo: "Radiazione Solare", icona: "fa-solid fa-sun", hero: false },
];

function costruisciIndiceSensori(payload) {
    const out = Object.fromEntries(CATALOGO_SENSORI.map((c) => [c.key, []]));
    if (!payload) return out;

    const ref = statoModulo.refCoords;
    const dist = (lat, lon) => haversineKm(ref.lat, ref.lon, lat, lon);

    // 1) Stazioni CPSM
    const stazioniCpsm = Array.isArray(payload.stazioni) ? payload.stazioni : [];
    for (const st of stazioniCpsm) {
        const d = st.dati || {};
        const base = {
            fonte: "CPSM",
            stazione: st.nome || st.nomeAbbreviato || `Stazione ${st.id}`,
            lat: st.latitudine,
            lon: st.longitudine,
            distanzaKm: dist(st.latitudine, st.longitudine),
        };

        if (d.livello && d.livello.valoreCm !== null && d.livello.valoreCm !== undefined) {
            out.marea.push({
                ...base,
                id: `cpsm-livello-${st.id}`,
                data: d.livello.data,
                valoreNumerico: Number(d.livello.valoreCm),
                valoreCm: Number(d.livello.valoreCm),
                andamento: st.andamentoMarea || null,
            });
        }

        if (d.vento && (d.vento.velocitaMs !== null || d.vento.direzioneGradi !== null)) {
            const ms = d.vento.velocitaMs !== null ? Number(d.vento.velocitaMs) : null;
            const maxMs = d.vento.velocitaMassimaMs !== null ? Number(d.vento.velocitaMassimaMs) : null;
            const kn = ms !== null ? ms * 1.943844 : null;
            const kmh = ms !== null ? ms * 3.6 : null;
            const dir = d.vento.direzioneGradi !== null ? Number(d.vento.direzioneGradi) : null;
            out.vento.push({
                ...base,
                id: `cpsm-vento-${st.id}`,
                data: d.vento.data,
                valoreNumerico: kn !== null ? kn : -1,
                velocitaKn: kn,
                velocitaKmh: kmh,
                rafficaKn: maxMs !== null ? maxMs * 1.943844 : null,
                rafficaKmh: maxMs !== null ? maxMs * 3.6 : null,
                direzioneGradi: dir,
                direzioneCardinale: d.vento.direzioneCardinale || direzioneCardinale(dir),
            });
        }

        if (d.ondeLaguna && (d.ondeLaguna.ondaSignificativaM !== null || d.ondeLaguna.ondaMassimaM !== null)) {
            const sig = d.ondeLaguna.ondaSignificativaM !== null ? Number(d.ondeLaguna.ondaSignificativaM) : null;
            out.ondeLaguna.push({
                ...base,
                id: `cpsm-ondelag-${st.id}`,
                data: d.ondeLaguna.data,
                valoreNumerico: sig !== null ? sig : -1,
                altezzaM: sig,
                massimaM: d.ondeLaguna.ondaMassimaM !== null ? Number(d.ondeLaguna.ondaMassimaM) : null,
                periodoS: null,
                direzioneGradi: null,
                statoMare: null,
            });
        }

        if (d.ondeMare && (d.ondeMare.ondaSignificativaM !== null || d.ondeMare.ondaMassimaM !== null)) {
            const sig = d.ondeMare.ondaSignificativaM !== null ? Number(d.ondeMare.ondaSignificativaM) : null;
            out.ondeMare.push({
                ...base,
                id: `cpsm-ondemare-${st.id}`,
                data: d.ondeMare.data,
                valoreNumerico: sig !== null ? sig : -1,
                altezzaM: sig,
                massimaM: d.ondeMare.ondaMassimaM !== null ? Number(d.ondeMare.ondaMassimaM) : null,
            });
        }

        if (d.temperaturaAria && d.temperaturaAria.valore !== null && d.temperaturaAria.valore !== undefined) {
            out.temperaturaAria.push({
                ...base,
                id: `cpsm-temparia-${st.id}`,
                data: d.temperaturaAria.data,
                valoreNumerico: Number(d.temperaturaAria.valore),
                valore: Number(d.temperaturaAria.valore),
            });
        }

        if (d.temperaturaAcqua && d.temperaturaAcqua.valore !== null && d.temperaturaAcqua.valore !== undefined) {
            out.temperaturaAcqua.push({
                ...base,
                id: `cpsm-tempacqua-${st.id}`,
                data: d.temperaturaAcqua.data,
                valoreNumerico: Number(d.temperaturaAcqua.valore),
                valore: Number(d.temperaturaAcqua.valore),
            });
        }

        if (d.pressione && d.pressione.valore !== null && d.pressione.valore !== undefined) {
            out.pressione.push({
                ...base,
                id: `cpsm-press-${st.id}`,
                data: d.pressione.data,
                valoreNumerico: Number(d.pressione.valore),
                valore: Number(d.pressione.valore),
            });
        }

        if (d.umidita && d.umidita.valore !== null && d.umidita.valore !== undefined) {
            out.umidita.push({
                ...base,
                id: `cpsm-umid-${st.id}`,
                data: d.umidita.data,
                valoreNumerico: Number(d.umidita.valore),
                valore: Number(d.umidita.valore),
            });
        }

        if (d.radiazione && d.radiazione.valore !== null && d.radiazione.valore !== undefined) {
            out.radiazione.push({
                ...base,
                id: `cpsm-rad-${st.id}`,
                data: d.radiazione.data,
                valoreNumerico: Number(d.radiazione.valore),
                valore: Number(d.radiazione.valore),
            });
        }
    }


    return out;
}

// Aggrega in un unico punto sulla mappa le stazioni che distano meno di 70 metri
function costruisciStazioniMappa(indiceSensori) {
    const SOGLIA_UNIONE_KM = 0.07; // 70 metri
    const clusters = [];
    const ref = statoModulo.refCoords;

    for (const cat of CATALOGO_SENSORI) {
        const records = indiceSensori[cat.key] || [];
        for (const rec of records) {
            if (!Number.isFinite(Number(rec.lat)) || !Number.isFinite(Number(rec.lon))) continue;
            const latNum = Number(rec.lat);
            const lonNum = Number(rec.lon);

            let target = null;
            let bestDist = SOGLIA_UNIONE_KM;
            for (const cl of clusters) {
                const d = haversineKm(cl.lat, cl.lon, latNum, lonNum);
                if (d < bestDist) {
                    bestDist = d;
                    target = cl;
                }
            }

            if (!target) {
                target = {
                    id: `st-mappa-${latNum.toFixed(4)}-${lonNum.toFixed(4)}`,
                    nome: String(rec.stazione || "").trim() || "Stazione",
                    fonti: rec.fonte ? [rec.fonte] : [],
                    fonte: rec.fonte || "CPSM",
                    lat: latNum,
                    lon: lonNum,
                    distanzaKm: haversineKm(ref.lat, ref.lon, latNum, lonNum),
                    ultimoDato: rec.data || null,
                    rilevazioni: [],
                };
                clusters.push(target);
            } else {
                if (rec.fonte && !target.fonti.includes(rec.fonte)) {
                    target.fonti.push(rec.fonte);
                }
                if (rec.data && (!target.ultimoDato || String(rec.data) > String(target.ultimoDato))) {
                    target.ultimoDato = rec.data;
                }
            }

            target.rilevazioni.push({
                categoriaKey: cat.key,
                titolo: cat.titolo,
                icona: cat.icona,
                record: rec,
            });
        }
    }

    return clusters.sort((a, b) => a.distanzaKm - b.distanzaKm);
}

// ==========================================
// 4. RENDER CARD SENSORI PIÙ VICINI
// ==========================================
function formattaDettaglioRecord(tipo, rec) {
    if (!rec) return { principale: "—", unita: "", sub: "Nessuna stazione attiva", allerta: false };

    switch (tipo) {
        case "marea": {
            const trend = rec.andamento;
            const hasDelta = trend && Number.isFinite(Number(trend.deltaCm)) && trend.direzione !== "non disponibile";
            let trendTxt = "";
            if (hasDelta) {
                const arrow = trend.deltaCm > 0.05 ? "↑" : trend.deltaCm < -0.05 ? "↓" : "→";
                trendTxt = `${arrow} ${trend.direzione} (${num(trend.deltaCm, 1, true)} cm)`;
            } else {
                trendTxt = "Andamento in rilevamento";
            }
            return {
                principale: num(rec.valoreCm, 1, true),
                unita: "cm",
                sub: trendTxt,
                allerta: Number(rec.valoreCm) >= 80,
            };
        }
        case "vento": {
            const dirTxt = rec.direzioneGradi !== null
                ? `${rec.direzioneCardinale || ""} (${Math.round(rec.direzioneGradi)}°)`
                : "Dir. n/d";
            const kmhTxt = rec.velocitaKmh !== null ? `${num(rec.velocitaKmh, 1)} km/h` : "";
            const rafficaTxt = rec.rafficaKn !== null ? ` · raffica ${num(rec.rafficaKn, 1)} kn` : "";
            return {
                principale: num(rec.velocitaKn, 1),
                unita: "kn",
                sub: `${dirTxt}${kmhTxt ? ` · ${kmhTxt}` : ""}${rafficaTxt}`,
                allerta: Number(rec.velocitaKn) >= 20,
            };
        }
        case "visibilita": {
            const vis = formattaVisibilita(rec.visibilitaM);
            return {
                principale: vis.principale,
                unita: vis.unita,
                sub: vis.stato,
                allerta: vis.allerta,
            };
        }
        case "corrente": {
            const v = rec.velocitaKn;
            if (v === null || v === undefined || !Number.isFinite(Number(v))) {
                return { principale: "—", unita: "", sub: "Dato non disponibile", allerta: false };
            }
            const absV = Math.abs(Number(v));
            const verso = absV < 0.05 ? "Stanca" : Number(v) < 0 ? "Uscente" : "Entrante";
            const dirTxt = rec.direzioneGradi !== null ? ` · ${Math.round(rec.direzioneGradi)}° ${rec.direzioneCardinale || ""}` : "";
            return {
                principale: num(absV, 2),
                unita: "kn",
                sub: `${verso}${dirTxt}`,
                allerta: false,
            };
        }
        case "ondeLaguna": {
            const parts = [];
            if (rec.periodoS !== null && rec.periodoS !== undefined) parts.push(`T ${num(rec.periodoS, 1)} s`);
            if (rec.direzioneGradi !== null && rec.direzioneGradi !== undefined) parts.push(`${Math.round(rec.direzioneGradi)}° ${rec.direzioneCardinale || ""}`);
            if (rec.statoMare !== null && rec.statoMare !== undefined) {
                const desc = DOUGLAS_STATO_MARE[rec.statoMare] || `Grado ${rec.statoMare}`;
                parts.push(`${desc} (${rec.statoMare})`);
            }
            if (!parts.length && rec.massimaM !== null && rec.massimaM !== undefined) {
                parts.push(`Onda max ${num(rec.massimaM, 2)} m`);
            }
            return {
                principale: num(rec.altezzaM, 2),
                unita: "m",
                sub: parts.length ? parts.join(" · ") : "Altezza significativa",
                allerta: Number(rec.altezzaM) >= 0.8,
            };
        }
        case "ondeMare": {
            return {
                principale: num(rec.altezzaM, 2),
                unita: "m",
                sub: rec.massimaM !== null && rec.massimaM !== undefined
                    ? `Significativa · max ${num(rec.massimaM, 2)} m`
                    : "Altezza significativa",
                allerta: Number(rec.altezzaM) >= 1.5,
            };
        }
        case "temperaturaAria":
            return { principale: num(rec.valore, 1), unita: "°C", sub: "Temperatura esterna", allerta: false };
        case "temperaturaAcqua":
            return { principale: num(rec.valore, 1), unita: "°C", sub: "Temperatura superficiale", allerta: false };
        case "pressione":
            return { principale: num(rec.valore, 1), unita: "hPa", sub: "Pressione atmosferica", allerta: false };
        case "umidita":
            return { principale: num(rec.valore, 0), unita: "%", sub: "Umidità relativa", allerta: false };
        case "radiazione":
            return { principale: num(rec.valore, 0), unita: "W/m²", sub: "Irraggiamento solare", allerta: false };
        default:
            return { principale: "—", unita: "", sub: "", allerta: false };
    }
}

// La marea mostrata è sempre quella di Punta Salute Canal Grande, anche con il GPS attivo
function trovaMareaRiferimento(records) {
    return records.find((r) => /salute.*(canal\s*grande|c\.?\s*grande|\bcg\b)/i.test(r.stazione)) || null;
}

function renderSensoriPrincipali() {
    const statusEl = document.getElementById("meteo-marine-status");
    const heroEl = document.getElementById("meteo-marine-hero");
    const gridEl = document.getElementById("meteo-marine-grid");
    if (!statusEl || !heroEl || !gridEl) return;

    const payload = statoModulo.payloadSensori;
    if (!payload) {
        statusEl.textContent = "Dati sensori non disponibili.";
        heroEl.innerHTML = "";
        gridEl.innerHTML = "";
        return;
    }

    const idx = statoModulo.sensoriNormalizzati;

    // Hero 1: Marea più vicina
    const recMarea = trovaMareaRiferimento(idx.marea || []);
    const detMarea = formattaDettaglioRecord("marea", recMarea);
    let arrowMareaHtml = "";
    if (recMarea?.andamento && Number.isFinite(Number(recMarea.andamento.deltaCm)) && recMarea.andamento.direzione !== "non disponibile") {
        const up = recMarea.andamento.deltaCm > 0.05;
        const down = recMarea.andamento.deltaCm < -0.05;
        arrowMareaHtml = `<span class="meteo-arrow ${up ? "up" : down ? "down" : ""}">${up ? "↑" : down ? "↓" : "→"}</span>`;
    }

    // Hero 2: Vento più vicino
    const recVento = (idx.vento || [])[0] || null;
    const detVento = formattaDettaglioRecord("vento", recVento);
    const dirVento = recVento?.direzioneGradi;
    const arrowVentoHtml = Number.isFinite(Number(dirVento))
        ? `<span class="meteo-arrow" style="transform:rotate(${Number(dirVento)}deg); color:#0ea5e9;" title="Direzione ${esc(recVento.direzioneCardinale || "")}">↑</span>`
        : "";

    const renderFooter = (rec) => {
        if (!rec) return `<div class="meteo-card-footer"><span>Nessuna stazione</span></div>`;
        const srcClass = "cpsm";
        const ora = formattaDataOra(rec.data);
        return `
            <div class="meteo-card-footer">
                <div>
                    <div class="meteo-station-name">${esc(rec.stazione)}</div>
                    ${ora ? `<div>${esc(ora)}</div>` : ""}
                </div>
                <div class="meteo-badges-row">
                    <span class="meteo-dist-badge">${esc(formattaDistanza(rec.distanzaKm))}</span>
                    <span class="meteo-src-badge ${srcClass}">${esc(rec.fonte)}</span>
                </div>
            </div>
        `;
    };

    heroEl.innerHTML = `
        <button type="button" class="meteo-clickable-card hero" onclick="window.apriTutteStazioniMeteo('marea')">
            <div class="meteo-card-top">
                <span class="meteo-card-label"><i class="fa-solid fa-water" style="color:#0ea5e9;"></i> Livello Marea</span>
                <span class="meteo-card-expand">${(idx.marea || []).length} staz. <i class="fa-solid fa-chevron-right"></i></span>
            </div>
            <div class="meteo-hero-val">
                ${arrowMareaHtml}
                <span>${detMarea.principale} <small style="font-size:15px; font-weight:700; color:var(--text-muted);">${detMarea.unita}</small></span>
            </div>
            <div class="meteo-card-sub" style="text-align:center;">${esc(detMarea.sub)}</div>
        </button>

        <button type="button" class="meteo-clickable-card hero" onclick="window.apriTutteStazioniMeteo('vento')">
            <div class="meteo-card-top">
                <span class="meteo-card-label"><i class="fa-solid fa-wind" style="color:#0ea5e9;"></i> Vento</span>
                <span class="meteo-card-expand">${(idx.vento || []).length} staz. <i class="fa-solid fa-chevron-right"></i></span>
            </div>
            <div class="meteo-hero-val">
                ${arrowVentoHtml}
                <span>${detVento.principale} <small style="font-size:15px; font-weight:700; color:var(--text-muted);">${detVento.unita}</small></span>
            </div>
            <div class="meteo-card-sub" style="text-align:center;">${esc(detVento.sub)}</div>
            ${renderFooter(recVento)}
        </button>
    `;

    // Tutti gli altri sensori
    const altriSensori = CATALOGO_SENSORI.filter((c) => !c.hero);
    gridEl.innerHTML = altriSensori.map((cat) => {
        const lista = idx[cat.key] || [];
        const rec = lista[0] || null;
        const det = formattaDettaglioRecord(cat.key, rec);
        const fogClass = det.allerta ? " alert-fog" : "";
        return `
            <button type="button" class="meteo-clickable-card${fogClass}" onclick="window.apriTutteStazioniMeteo('${cat.key}')">
                <div class="meteo-card-top">
                    <span class="meteo-card-label"><i class="${cat.icona}"></i> ${esc(cat.titolo)}</span>
                    <span class="meteo-card-expand">${lista.length} <i class="fa-solid fa-chevron-right"></i></span>
                </div>
                <div class="meteo-sensor-val">
                    <span>${det.principale}</span>
                    ${det.unita ? `<span class="meteo-unit">${esc(det.unita)}</span>` : ""}
                </div>
                <div class="meteo-card-sub">${esc(det.sub)}</div>
                ${renderFooter(rec)}
            </button>
        `;
    }).join("");

    // Riepilogo compatto nel menu principale: usa gli stessi record e le stesse distanze del modulo Meteo.
    const homeMeteo = document.getElementById("home-dashboard-meteo");
    if (homeMeteo) {
        const recVisibilita = (idx.visibilita || [])[0] || null;
        const detVisibilita = formattaDettaglioRecord("visibilita", recVisibilita);
        homeMeteo.innerHTML = `
            <div class="home-dashboard-meteo-grid">
                <button type="button" class="home-dashboard-meteo-card" onclick="window.apriTutteStazioniMeteo('visibilita')">
                    <div class="home-dashboard-meteo-label"><i class="fa-solid fa-eye-low-vision"></i> Visibilità <span style="float:right;color:var(--primary);">${(idx.visibilita || []).length} staz. <i class="fa-solid fa-chevron-right"></i></span></div>
                    <div class="home-dashboard-meteo-value">${esc(detVisibilita.principale)} <small style="font-size:14px;color:var(--text-muted);">${esc(detVisibilita.unita)}</small></div>
                    <div class="home-dashboard-meteo-meta">${esc(detVisibilita.sub)}</div>
                    ${renderFooter(recVisibilita)}
                </button>
                <button type="button" class="home-dashboard-meteo-card" onclick="window.apriTutteStazioniMeteo('marea')">
                    <div class="home-dashboard-meteo-label"><i class="fa-solid fa-water"></i> Marea <span style="float:right;color:var(--primary);">${(idx.marea || []).length} staz. <i class="fa-solid fa-chevron-right"></i></span></div>
                    <div class="home-dashboard-meteo-value">${esc(detMarea.principale)} <small style="font-size:14px;color:var(--text-muted);">${esc(detMarea.unita)}</small></div>
                    <div class="home-dashboard-meteo-meta">${esc(detMarea.sub)}</div>
                    ${renderFooter(recMarea)}
                </button>
            </div>`;
    }

    const updCpsm = payload.stato?.ultimoAggiornamento
        ? new Date(payload.stato.ultimoAggiornamento).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })
        : null;
    const orarioStr = updCpsm || "—";
    const totCpsm = Array.isArray(payload.stazioni) ? payload.stazioni.length : 0;
    statusEl.textContent = `CPSM (${totCpsm}) · agg. ${orarioStr}`;
}

// ==========================================
// 5. FINESTRA TUTTE LE STAZIONI PER TIPO
// ==========================================
window.apriTutteStazioniMeteo = function (categoriaKey) {
    statoModulo.categoriaModaleAperta = categoriaKey;
    statoModulo.ordineStazioni = "distanza";

    const searchInput = document.getElementById("meteo-stations-search");
    if (searchInput) searchInput.value = "";

    document.querySelectorAll("#meteo-all-stations-modal .meteo-sort-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.sort === "distanza");
    });

    window.renderTutteStazioniMeteo();
    const modal = document.getElementById("meteo-all-stations-modal");
    if (modal) modal.classList.add("open");
};

window.chiudiTutteStazioniMeteo = function () {
    const modal = document.getElementById("meteo-all-stations-modal");
    if (modal) modal.classList.remove("open");
    statoModulo.categoriaModaleAperta = null;
};

window.impostaOrdineStazioniMeteo = function (ordine) {
    statoModulo.ordineStazioni = ordine;
    document.querySelectorAll("#meteo-all-stations-modal .meteo-sort-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.sort === ordine);
    });
    window.renderTutteStazioniMeteo();
};

window.renderTutteStazioniMeteo = function () {
    const key = statoModulo.categoriaModaleAperta;
    if (!key) return;

    const cat = CATALOGO_SENSORI.find((c) => c.key === key);
    const titleEl = document.getElementById("meteo-all-stations-title");
    const subEl = document.getElementById("meteo-all-stations-subtitle");
    const listEl = document.getElementById("meteo-all-stations-list");
    const searchEl = document.getElementById("meteo-stations-search");
    if (!titleEl || !subEl || !listEl) return;

    const tutte = [...(statoModulo.sensoriNormalizzati[key] || [])];
    const nearestId = tutte.length ? tutte[0].id : null;

    titleEl.innerHTML = `<i class="${cat ? cat.icona : "fa-solid fa-satellite-dish"}"></i> ${esc(cat ? cat.titolo : key)} (${tutte.length})`;
    subEl.textContent = statoModulo.refCoords.isGps
        ? "Distanze calcolate dalla tua posizione GPS attuale"
        : `Distanze calcolate da ${statoModulo.refCoords.label}`;

    const filtro = (searchEl?.value || "").trim().toUpperCase();
    let filtrate = filtro
        ? tutte.filter((r) => `${r.stazione} ${r.fonte}`.toUpperCase().includes(filtro))
        : tutte;

    if (statoModulo.ordineStazioni === "valore") {
        const asc = key === "visibilita";
        filtrate.sort((a, b) => asc ? a.valoreNumerico - b.valoreNumerico : b.valoreNumerico - a.valoreNumerico);
    } else if (statoModulo.ordineStazioni === "nome") {
        filtrate.sort((a, b) => (a.stazione || "").localeCompare(b.stazione || "", "it"));
    } else {
        filtrate.sort((a, b) => a.distanzaKm - b.distanzaKm);
    }

    if (!filtrate.length) {
        listEl.innerHTML = `<div class="meteo-stale" style="text-align:center; padding:24px;">Nessuna stazione disponibile per questo filtro.</div>`;
        return;
    }

    listEl.innerHTML = filtrate.map((rec) => {
        const det = formattaDettaglioRecord(key, rec);
        const isNearest = rec.id === nearestId;
        const srcClass = "cpsm";
        const ora = formattaDataOra(rec.data);
        const dirArrow = (key === "vento" || key === "corrente" || key === "ondeLaguna") && Number.isFinite(Number(rec.direzioneGradi))
            ? `<span style="display:inline-block; transform:rotate(${Number(rec.direzioneGradi)}deg); color:#0ea5e9; margin-right:4px;">↑</span>`
            : "";

        return `
            <div class="meteo-station-row${isNearest ? " nearest" : ""}">
                <div class="meteo-station-row-left">
                    <div class="meteo-station-row-title">
                        <span>${esc(rec.stazione)}</span>
                        ${isNearest ? `<span class="meteo-nearest-pill">Più vicina</span>` : ""}
                    </div>
                    <div class="meteo-station-row-meta">
                        <span class="meteo-src-badge ${srcClass}">${esc(rec.fonte)}</span>
                        <span class="meteo-dist-badge">${esc(formattaDistanza(rec.distanzaKm))}</span>
                        ${ora ? `<span>· ${esc(ora)}</span>` : ""}
                    </div>
                </div>
                <div class="meteo-station-row-right">
                    <div class="meteo-station-row-val">
                        ${dirArrow}${esc(det.principale)} ${det.unita ? `<span class="meteo-unit">${esc(det.unita)}</span>` : ""}
                    </div>
                    <div class="meteo-station-row-sub">${esc(det.sub)}</div>
                </div>
            </div>
        `;
    }).join("");
};

// ==========================================
// 6. PREVISIONI MAREA CPSM (GRAFICO + LISTA)
// ==========================================
function formattaDataPrevisione(ts, completa = false, dataOra = null) {
    const d = dataOra ? new Date(String(dataOra).replace(" ", "T")) : (ts ? new Date(ts) : null);
    if (!d || Number.isNaN(d.getTime())) return "Data non disponibile";
    return d.toLocaleString(
        "it-IT",
        completa
            ? { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }
            : { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }
    );
}

function renderPrevisioniMareaModulo() {
    const wrap = document.getElementById("meteo-tide-chart-wrap");
    const list = document.getElementById("meteo-tide-list");
    const updated = document.getElementById("meteo-tide-updated");
    if (!wrap || !list || !updated || !statoModulo.payloadSensori) return;

    const previsioni = (statoModulo.payloadSensori.previsioni || [])
        .filter((p) => Number.isFinite(Number(p.valoreCm)) && Number.isFinite(Number(p.timestamp)))
        .sort((a, b) => a.timestamp - b.timestamp);

    if (!previsioni.length) {
        wrap.innerHTML = `<div class="meteo-stale">Previsioni non disponibili al momento.</div>`;
        list.innerHTML = "";
        return;
    }

    const W = 820, H = 240, L = 48, R = 18, T = 18, B = 38;
    const vals = previsioni.map((p) => Number(p.valoreCm));
    const min = Math.min(0, ...vals) - 5;
    const max = Math.max(...vals) + 5;
    const span = Math.max(1, max - min);
    const x = (i) => L + (previsioni.length === 1 ? 0 : (i * (W - L - R)) / (previsioni.length - 1));
    const y = (v) => T + ((max - v) * (H - T - B)) / span;
    const points = previsioni.map((p, i) => `${x(i).toFixed(1)},${y(Number(p.valoreCm)).toFixed(1)}`).join(" ");

    const ticks = [min, (min + max) / 2, max]
        .map((v) => `<g><line x1="${L}" y1="${y(v)}" x2="${W - R}" y2="${y(v)}" stroke="var(--border-color)" stroke-dasharray="4 5"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" fill="var(--text-muted)" font-size="11">${Math.round(v)}</text></g>`)
        .join("");

    const circles = previsioni
        .map((p, i) => `<circle cx="${x(i)}" cy="${y(Number(p.valoreCm))}" r="5" fill="${String(p.tipoEstremale).toLowerCase().includes("min") ? "#0ea5e9" : "#f59e0b"}"><title>${formattaDataPrevisione(p.timestamp, true, p.dataOra)} · ${num(p.valoreCm, 0)} cm</title></circle>`)
        .join("");

    const labels = previsioni
        .map((p, i) => (i === 0 || i === previsioni.length - 1 || i % Math.ceil(previsioni.length / 6) === 0
            ? `<text x="${x(i)}" y="${H - 9}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${new Date(String(p.dataOra || "").replace(" ", "T") || p.timestamp).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" })}</text>`
            : ""))
        .join("");

    wrap.innerHTML = `
        <div style="font-size:12px; color:var(--text-muted); margin-bottom:5px;">Altezza prevista in centimetri</div>
        <svg class="meteo-tide-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafico delle previsioni di marea">
            ${ticks}
            <polyline points="${points}" fill="none" stroke="var(--primary)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
            ${circles}
            ${labels}
        </svg>
        <div style="display:flex; gap:15px; flex-wrap:wrap; font-size:11px; color:var(--text-muted);">
            <span>🟠 Alta marea</span>
            <span>🔵 Bassa marea</span>
        </div>
    `;

    list.innerHTML = previsioni
        .map((p) => `
            <div class="meteo-tide-event">
                <div style="font-size:11px; font-weight:800; color:var(--text-muted); text-transform:uppercase;">${esc(p.tipoEstremale || "Previsione")}</div>
                <strong>${num(p.valoreCm, 0, true)} cm</strong>
                <div style="font-size:12px; color:var(--text-muted); margin-top:3px;">${esc(formattaDataPrevisione(p.timestamp, true, p.dataOra))}</div>
            </div>
        `)
        .join("");

    updated.textContent = `Previsioni pubblicate: ${previsioni[0].dataPrevisione || "—"} · Fonte: CPSM Comune di Venezia`;
}

window.apriPrevisioniMareaModulo = function () {
    const modal = document.getElementById("meteo-tide-modal");
    if (modal) modal.classList.add("open");
    window.aggiornaDatiSensoriMeteo(false);
    renderPrevisioniMareaModulo();
};

window.chiudiPrevisioniMareaModulo = function () {
    const modal = document.getElementById("meteo-tide-modal");
    if (modal) modal.classList.remove("open");
};

// ==========================================
// 7. MAPPA INTERATTIVA OPENFREEMAP + DETTAGLIO STAZIONE
// ==========================================
function isDarkModeAttiva() {
    const modale = document.getElementById("modal-meteo-main");
    if (modale) return modale.classList.contains("meteo-dark");
    if (window.LayoutEngine && typeof window.LayoutEngine.isDarkMode === "function") {
        return window.LayoutEngine.isDarkMode();
    }
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "dark") return true;
    if (attr === "light") return false;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function caricaLibreriaMapLibre() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (mapLibrePromise) return mapLibrePromise;

    mapLibrePromise = new Promise((resolve, reject) => {
        if (!document.getElementById("maplibre-gl-css")) {
            const link = document.createElement("link");
            link.id = "maplibre-gl-css";
            link.rel = "stylesheet";
            link.href = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css";
            link.onerror = () => {
                link.href = "https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.css";
            };
            document.head.appendChild(link);
        }

        const script = document.createElement("script");
        script.src = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js";
        script.async = true;
        script.onload = () => resolve(window.maplibregl);
        script.onerror = () => {
            const fallbackScript = document.createElement("script");
            fallbackScript.src = "https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.js";
            fallbackScript.async = true;
            fallbackScript.onload = () => resolve(window.maplibregl);
            fallbackScript.onerror = () => {
                mapLibrePromise = null;
                reject(new Error("Impossibile caricare MapLibre GL."));
            };
            document.head.appendChild(fallbackScript);
        };
        document.head.appendChild(script);
    });

    return mapLibrePromise;
}

function applicaLayerOpenSeaMap() {
    if (!mappaIstanza) return;

    if (!mappaIstanza.getSource("openseamap-source")) {
        mappaIstanza.addSource("openseamap-source", {
            type: "raster",
            tiles: [OPENSEAMAP_TILES_URL],
            tileSize: 256,
            maxzoom: 18,
            attribution: '© <a href="https://www.openseamap.org" target="_blank" rel="noopener">OpenSeaMap</a> contributors',
        });
    }

    if (!mappaIstanza.getLayer("openseamap-layer")) {
        mappaIstanza.addLayer({
            id: "openseamap-layer",
            type: "raster",
            source: "openseamap-source",
            layout: {
                visibility: statoModulo.openSeaMapAttivo ? "visible" : "none",
            },
            paint: {
                "raster-opacity": 0.92,
            },
        });
    } else {
        mappaIstanza.setLayoutProperty(
            "openseamap-layer",
            "visibility",
            statoModulo.openSeaMapAttivo ? "visible" : "none"
        );
    }
}

window.toggleOpenSeaMapMeteo = function () {
    statoModulo.openSeaMapAttivo = !statoModulo.openSeaMapAttivo;
    const btn = document.getElementById("meteo-openseamap-toggle");
    if (btn) btn.classList.toggle("active", statoModulo.openSeaMapAttivo);
    if (mappaIstanza && mappaIstanza.isStyleLoaded()) {
        applicaLayerOpenSeaMap();
    }
};

function renderMarkersMappa() {
    if (!mappaIstanza || !window.maplibregl) return;

    mappaMarkers.forEach((m) => m.remove());
    mappaMarkers = [];
    if (mappaUserMarker) {
        mappaUserMarker.remove();
        mappaUserMarker = null;
    }

    const filtro = statoModulo.filtroMappa;
    const stazioni = (statoModulo.stazioniMappa || []).filter((st) => {
        if (filtro === "tutte") return true;
        if (filtro === "temperaturaAria") {
            return st.rilevazioni.some((r) => ["temperaturaAria", "temperaturaAcqua", "pressione", "umidita", "radiazione"].includes(r.categoriaKey));
        }
        return st.rilevazioni.some((r) => r.categoriaKey === filtro);
    });

    for (const st of stazioni) {
        const el = document.createElement("button");
        el.type = "button";
        const srcClass = "cpsm";
        el.className = `meteo-pin-btn ${srcClass}`;
        el.title = `${st.nome} (${(st.fonti || [st.fonte]).join(" + ")})`;
        el.innerHTML = `<span class="meteo-pin-inner"><span class="meteo-pin-dot"></span><span class="meteo-pin-label">${esc(st.nome)}</span></span>`;

        el.addEventListener("click", (e) => {
            e.stopPropagation();
            window.apriDettaglioStazioneMappa(st.id);
        });

        const marker = new window.maplibregl.Marker({ element: el, anchor: "left", offset: [-7, 0] })
            .setLngLat([st.lon, st.lat])
            .addTo(mappaIstanza);

        mappaMarkers.push(marker);
    }

    if (statoModulo.refCoords.isGps) {
        const userEl = document.createElement("div");
        userEl.className = "meteo-user-dot";
        userEl.title = "La tua posizione GPS";
        mappaUserMarker = new window.maplibregl.Marker({ element: userEl, anchor: "center" })
            .setLngLat([statoModulo.refCoords.lon, statoModulo.refCoords.lat])
            .addTo(mappaIstanza);
    }

    const counterEl = document.getElementById("meteo-map-counter");
    if (counterEl) {
        counterEl.textContent = `${stazioni.length} stazioni visualizzate`;
    }
}

window.apriMappaStazioniMeteo = async function () {
    const modal = document.getElementById("meteo-map-modal");
    const loadingEl = document.getElementById("meteo-map-loading");
    if (modal) modal.classList.add("open");

    if (!statoModulo.payloadSensori) {
        await window.aggiornaDatiSensoriMeteo(false);
    }

    try {
        const maplibregl = await caricaLibreriaMapLibre();
        const stileDesiderato = isDarkModeAttiva() ? OPENFREEMAP_STYLE_DARK : OPENFREEMAP_STYLE_LIGHT;

        if (!mappaIstanza) {
            mappaStileAttivo = stileDesiderato;
            mappaIstanza = new maplibregl.Map({
                container: "meteo-openfreemap-canvas",
                style: stileDesiderato,
                center: [12.345, 45.385],
                zoom: 10.2,
                attributionControl: true,
            });
            mappaIstanza.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

            mappaIstanza.on("style.load", () => {
                applicaLayerOpenSeaMap();
            });

            mappaIstanza.on("load", () => {
                applicaLayerOpenSeaMap();
                if (loadingEl) loadingEl.style.display = "none";
                renderMarkersMappa();
            });

            mappaIstanza.on("error", () => {
                if (mappaStileAttivo !== OPENFREEMAP_STYLE_LIGHT && mappaIstanza) {
                    mappaStileAttivo = OPENFREEMAP_STYLE_LIGHT;
                    mappaIstanza.setStyle(OPENFREEMAP_STYLE_LIGHT);
                }
            });
        } else {
            if (mappaStileAttivo !== stileDesiderato) {
                mappaStileAttivo = stileDesiderato;
                mappaIstanza.setStyle(stileDesiderato);
            } else if (mappaIstanza.isStyleLoaded()) {
                applicaLayerOpenSeaMap();
            }
            if (loadingEl) loadingEl.style.display = "none";
            setTimeout(() => {
                if (mappaIstanza) {
                    mappaIstanza.resize();
                    renderMarkersMappa();
                }
            }, 60);
        }
    } catch (err) {
        if (loadingEl) {
            loadingEl.innerHTML = `<i class="fa-solid fa-triangle-exclamation" style="color:var(--danger);"></i><span>Impossibile caricare la mappa: ${esc(err.message)}</span>`;
        }
    }
};

window.chiudiMappaStazioniMeteo = function () {
    const modal = document.getElementById("meteo-map-modal");
    if (modal) modal.classList.remove("open");
};

window.centraMappaStazioniMeteo = function () {
    if (!mappaIstanza) return;
    if (statoModulo.refCoords.isGps) {
        mappaIstanza.flyTo({ center: [statoModulo.refCoords.lon, statoModulo.refCoords.lat], zoom: 12 });
    } else {
        mappaIstanza.flyTo({ center: [12.345, 45.385], zoom: 10.2 });
    }
};

window.impostaFiltroMappaMeteo = function (filtro) {
    statoModulo.filtroMappa = filtro;
    document.querySelectorAll("#meteo-map-filters .meteo-map-chip").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.mapfilter === filtro);
    });
    renderMarkersMappa();
};

// Finestra con tutte le rilevazioni della singola stazione selezionata sulla mappa
window.apriDettaglioStazioneMappa = function (stazioneId) {
    const st = (statoModulo.stazioniMappa || []).find((x) => x.id === stazioneId);
    if (!st) return;

    statoModulo.stazioneDettaglioApertaId = stazioneId;

    const titleEl = document.getElementById("meteo-station-detail-title");
    const metaEl = document.getElementById("meteo-station-detail-meta");
    const bodyEl = document.getElementById("meteo-station-detail-body");
    if (!titleEl || !metaEl || !bodyEl) return;

    const fontiList = st.fonti && st.fonti.length ? st.fonti : [st.fonte];
    const fontiBadges = fontiList.map((f) => {
        const srcClass = "cpsm";
        return `<span class="meteo-src-badge ${srcClass}">${esc(f)}</span>`;
    }).join("");

    titleEl.innerHTML = `
        <span>${esc(st.nome)}</span>
        ${fontiBadges}
    `;

    const ora = formattaDataOra(st.ultimoDato);
    metaEl.innerHTML = `
        <span class="meteo-dist-badge">${esc(formattaDistanza(st.distanzaKm))}</span>
        <span>Lat ${st.lat.toFixed(4)}, Lon ${st.lon.toFixed(4)}</span>
        ${ora ? `<span>· Agg. ${esc(ora)}</span>` : ""}
    `;

    const showSourcePerItem = fontiList.length > 1;
    bodyEl.innerHTML = st.rilevazioni.map((item) => {
        const det = formattaDettaglioRecord(item.categoriaKey, item.record);
        const recOra = formattaDataOra(item.record?.data);
        const recFonte = item.record?.fonte;
        const srcClass = "cpsm";
        const dirArrow = (item.categoriaKey === "vento" || item.categoriaKey === "corrente" || item.categoriaKey === "ondeLaguna") && Number.isFinite(Number(item.record?.direzioneGradi))
            ? `<span style="display:inline-block; transform:rotate(${Number(item.record.direzioneGradi)}deg); color:#0ea5e9; margin-right:5px;">↑</span>`
            : "";

        return `
            <div class="meteo-reading-box">
                <div class="meteo-reading-box-top">
                    <span class="meteo-card-label"><i class="${item.icona}"></i> ${esc(item.titolo)}</span>
                    <span style="display:inline-flex; align-items:center; gap:5px;">
                        ${showSourcePerItem && recFonte ? `<span class="meteo-src-badge ${srcClass}">${esc(recFonte)}</span>` : ""}
                        ${recOra ? `<span style="font-size:10px; color:var(--text-muted);">${esc(recOra)}</span>` : ""}
                    </span>
                </div>
                <div class="meteo-reading-box-val">
                    ${dirArrow}${esc(det.principale)} ${det.unita ? `<span class="meteo-unit">${esc(det.unita)}</span>` : ""}
                </div>
                <div class="meteo-card-sub" style="margin-bottom:2px;">${esc(det.sub)}</div>
                <button type="button" class="meteo-reading-compare-btn" onclick="window.chiudiDettaglioStazioneMappa(); window.apriTutteStazioniMeteo('${item.categoriaKey}')">
                    Confronta tutte le stazioni <i class="fa-solid fa-chevron-right"></i>
                </button>
            </div>
        `;
    }).join("");

    const modal = document.getElementById("meteo-station-detail-modal");
    if (modal) modal.classList.add("open");
};

window.chiudiDettaglioStazioneMappa = function () {
    const modal = document.getElementById("meteo-station-detail-modal");
    if (modal) modal.classList.remove("open");
    statoModulo.stazioneDettaglioApertaId = null;
};

// ==========================================
// 8. POSIZIONE GPS & FETCH DATI BACKEND
// ==========================================
function aggiornaEtichettaPosizione(testoExtra = null) {
    const labelEl = document.getElementById("meteo-loc-label");
    if (!labelEl) return;
    if (testoExtra) {
        labelEl.innerHTML = `<i class="fa-solid fa-spinner fa-spin" style="color:var(--primary);"></i><span>${esc(testoExtra)}</span>`;
        return;
    }
    if (statoModulo.refCoords.isGps) {
        labelEl.innerHTML = `<i class="fa-solid fa-location-dot" style="color:var(--success);"></i><span>Posizione GPS attuale</span>`;
    } else {
        labelEl.innerHTML = `<i class="fa-solid fa-location-dot" style="color:var(--primary);"></i><span>Riferimento: ${esc(statoModulo.refCoords.label)}</span>`;
    }
}

window.aggiornaPosizioneMeteo = function (mostraStato = false) {
    if (!("geolocation" in navigator)) {
        statoModulo.refCoords = { ...COORD_VENEZIA_DEFAULT, isGps: false };
        aggiornaEtichettaPosizione();
        return;
    }
    if (mostraStato) aggiornaEtichettaPosizione("Rilevamento posizione GPS…");

    navigator.geolocation.getCurrentPosition(
        (pos) => {
            statoModulo.refCoords = {
                lat: pos.coords.latitude,
                lon: pos.coords.longitude,
                label: "Posizione GPS",
                isGps: true,
            };
            aggiornaEtichettaPosizione();
            if (statoModulo.payloadSensori) {
                statoModulo.sensoriNormalizzati = costruisciIndiceSensori(statoModulo.payloadSensori);
                statoModulo.stazioniMappa = costruisciStazioniMappa(statoModulo.sensoriNormalizzati);
                renderSensoriPrincipali();
                if (statoModulo.categoriaModaleAperta) window.renderTutteStazioniMeteo();
                if (mappaIstanza) renderMarkersMappa();
            }
        },
        () => {
            statoModulo.refCoords = { ...COORD_VENEZIA_DEFAULT, isGps: false };
            aggiornaEtichettaPosizione();
        },
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 60000 }
    );
};

window.aggiornaDatiSensoriMeteo = async function (forza = false) {
    if (statoModulo.fetchInCorso) return;
    if (!forza && statoModulo.payloadSensori && Date.now() - statoModulo.ultimoFetchSensori < 3 * 60 * 1000) {
        return;
    }

    statoModulo.fetchInCorso = true;
    const statusEl = document.getElementById("meteo-marine-status");
    if (statusEl && !statoModulo.payloadSensori) statusEl.textContent = "Caricamento CPSM…";

    try {
        const res = await fetch(`${BACKEND_BASE}/api/meteomarino`, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        statoModulo.payloadSensori = data;
        statoModulo.ultimoFetchSensori = Date.now();
        statoModulo.sensoriNormalizzati = costruisciIndiceSensori(data);
        statoModulo.stazioniMappa = costruisciStazioniMappa(statoModulo.sensoriNormalizzati);
        renderSensoriPrincipali();
        renderPrevisioniMareaModulo();
        if (statoModulo.categoriaModaleAperta) window.renderTutteStazioniMeteo();
        if (mappaIstanza) renderMarkersMappa();
        if (statoModulo.stazioneDettaglioApertaId) window.apriDettaglioStazioneMappa(statoModulo.stazioneDettaglioApertaId);
    } catch (err) {
        console.warn("Modulo Meteo: errore caricamento dati sensori:", err.message);
        if (statusEl && !statoModulo.payloadSensori) {
            statusEl.textContent = "Impossibile caricare i dati dai sensori.";
        }
    } finally {
        statoModulo.fetchInCorso = false;
    }
};

// ==========================================
// 9. METEO PREVISIONI VENEZIA (OPEN-METEO)
// ==========================================
window.cambiaDataMeteo = function (giorni) {
    statoModulo.dataMeteo.setDate(statoModulo.dataMeteo.getDate() + giorni);
    aggiornaVistaMeteo();
};

window.resetDataMeteoOggi = function () {
    statoModulo.dataMeteo = new Date();
    aggiornaVistaMeteo();
};

function iconaEDescrizioneWmo(code, isNotte = false) {
    if (code >= 1 && code <= 3) return { icona: isNotte ? "☁️" : "⛅", desc: "Nuvoloso" };
    if (code >= 45 && code <= 48) return { icona: "🌫️", desc: "Nebbia" };
    if (code >= 51 && code <= 67) return { icona: "🌧️", desc: "Pioggia" };
    if (code >= 71 && code <= 77) return { icona: "❄️", desc: "Neve" };
    if (code >= 80 && code <= 82) return { icona: isNotte ? "🌧️" : "🌦️", desc: "Rovescio" };
    if (code >= 95) return { icona: "⛈️", desc: "Temporale" };
    return { icona: isNotte ? "🌙" : "☀️", desc: "Sereno" };
}

async function aggiornaVistaMeteo() {
    const dStr = dateToLocalISO(statoModulo.dataMeteo);
    const oggiStr = dateToLocalISO(new Date());

    const dayEl = document.getElementById("meteo-dayname");
    const fullEl = document.getElementById("meteo-fulldate");
    const btnOggi = document.getElementById("meteo-btn-oggi");
    if (dayEl) dayEl.textContent = statoModulo.dataMeteo.toLocaleDateString("it-IT", { weekday: "long" });
    if (fullEl) fullEl.textContent = statoModulo.dataMeteo.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
    if (btnOggi) btnOggi.style.display = dStr === oggiStr ? "none" : "inline-block";

    const alertDiv = document.getElementById("meteo-alert-pioggia");
    const dailyContainer = document.getElementById("meteo-daily-container");
    const hourlyContainer = document.getElementById("meteo-hourly-container");
    if (!alertDiv || !dailyContainer || !hourlyContainer) return;

    alertDiv.style.display = "none";
    dailyContainer.innerHTML = "";
    hourlyContainer.innerHTML = `<div style="text-align:center; width:100%; padding:14px;"><i class="fa-solid fa-spinner fa-spin" style="color:var(--primary);"></i></div>`;

    try {
        const lat = statoModulo.refCoords.lat || COORD_VENEZIA_DEFAULT.lat;
        const lon = statoModulo.refCoords.lon || COORD_VENEZIA_DEFAULT.lon;
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation_probability,weathercode&daily=weathercode,temperature_2m_max,temperature_2m_min,windspeed_10m_max,sunrise,sunset&timezone=Europe%2FRome&start_date=${dStr}&end_date=${dStr}`;
        const res = await fetch(url);
        const data = await res.json();

        const sunriseIso = data.daily?.sunrise?.[0] || "";
        const sunsetIso = data.daily?.sunset?.[0] || "";
        const albaStr = sunriseIso.includes("T") ? sunriseIso.split("T")[1].slice(0, 5) : "";
        const tramontoStr = sunsetIso.includes("T") ? sunsetIso.split("T")[1].slice(0, 5) : "";

        const isToday = dStr === oggiStr;
        const now = new Date();
        const nowIsoLocal = `${oggiStr}T${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        const isNotteAdesso = isToday && Boolean((sunriseIso && nowIsoLocal < sunriseIso) || (sunsetIso && nowIsoLocal > sunsetIso));

        if (data.daily) {
            const wCode = data.daily.weathercode[0];
            const maxT = Math.round(data.daily.temperature_2m_max[0]);
            const minT = Math.round(data.daily.temperature_2m_min[0]);
            const maxWind = data.daily.windspeed_10m_max ? Math.round(data.daily.windspeed_10m_max[0]) : null;
            const { icona, desc } = iconaEDescrizioneWmo(wCode, isNotteAdesso);

            dailyContainer.innerHTML = `
                <div class="meteo-daily-weather">
                    <div class="meteo-daily-main">
                        <div class="meteo-daily-icon">${icona}</div>
                        <div>
                            <div class="meteo-daily-desc">${desc}</div>
                            ${maxWind !== null ? `<div class="meteo-daily-extra"><i class="fa-solid fa-wind"></i> Raffica max prevista ${maxWind} km/h</div>` : ""}
                            ${(albaStr || tramontoStr) ? `<div class="meteo-daily-extra"><i class="fa-solid fa-sun" style="color:#f59e0b;"></i> Alba ${albaStr || "--:--"} · <i class="fa-solid fa-moon" style="color:#6366f1;"></i> Tramonto ${tramontoStr || "--:--"}</div>` : ""}
                        </div>
                    </div>
                    <div class="meteo-daily-temps">
                        <span class="meteo-daily-temp-max">${maxT}°</span>
                        <span class="meteo-daily-temp-min">/ ${minT}°</span>
                    </div>
                </div>
            `;
        }

        const currentHour = now.getHours();
        let ciSaraPioggia = false;
        let maxFutureProb = 0;

        for (let i = 0; i <= 23; i++) {
            if (!isToday || i >= currentHour) {
                const wCode = data.hourly.weathercode[i];
                const precProb = data.hourly.precipitation_probability[i];
                if ((wCode >= 51 && wCode <= 67) || (wCode >= 80 && wCode <= 82) || wCode >= 95) {
                    ciSaraPioggia = true;
                }
                if (precProb > maxFutureProb) maxFutureProb = precProb;
            }
        }

        let htmlOrario = "";
        for (let i = 5; i <= 23; i += 2) {
            const temp = Math.round(data.hourly.temperature_2m[i]);
            const precProb = data.hourly.precipitation_probability[i];
            const wCode = data.hourly.weathercode[i];
            const timeStr = `${String(i).padStart(2, "0")}:00`;
            const hourIso = data.hourly?.time?.[i] || `${dStr}T${timeStr}`;
            const isNotteOra = Boolean((sunriseIso && hourIso < sunriseIso) || (sunsetIso && hourIso > sunsetIso));
            const { icona } = iconaEDescrizioneWmo(wCode, isNotteOra);

            htmlOrario += `
                <div class="meteo-hour-card">
                    <div class="meteo-hour-time">${timeStr}</div>
                    <div class="meteo-hour-icon">${icona}</div>
                    <div class="meteo-hour-temp">${temp}°</div>
                    <div class="meteo-hour-rain">${precProb}% <i class="fa-solid fa-droplet" style="color:#3498db;"></i></div>
                </div>
            `;
        }

        hourlyContainer.innerHTML = htmlOrario;
        if (ciSaraPioggia || maxFutureProb > 40) alertDiv.style.display = "flex";
    } catch (e) {
        hourlyContainer.innerHTML = `<div style="color:var(--danger); font-size:13px; text-align:center; width:100%; padding:10px;">Errore caricamento previsioni meteo.</div>`;
    }
}

// ==========================================
// 10. ENTRYPOINT MOTORE MODULO
// ==========================================

export function avviaMotoreMeteo() {
    initUIMeteo();

    // Usa Venezia come riferimento iniziale.
    // Il GPS viene richiesto solo su esplicita pressione del pulsante.
    aggiornaVistaMeteo();
    window.aggiornaDatiSensoriMeteo(false);

    if (!motoreAvviato) {
        motoreAvviato = true;
        setInterval(() => {
            const modale = document.getElementById("modal-meteo-main");
            if (modale && getComputedStyle(modale).display !== "none") {
                window.aggiornaDatiSensoriMeteo(false);
            }
        }, 5 * 60 * 1000);
    }
}

// Apre il modulo seguendo il tema indicato (usato da BateoLive)
export function apriMeteo(scuro = false) {
    initUIMeteo();
    document.querySelectorAll("#modal-meteo-main, .meteo-submodal").forEach((el) => el.classList.toggle("meteo-dark", scuro));
    document.getElementById("modal-meteo-main").style.display = "flex";
    avviaMotoreMeteo();
}
