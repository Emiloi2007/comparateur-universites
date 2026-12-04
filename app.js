'use strict';

// Taux de change vers l'euro
const RATES = { GBP: 1.15, CHF: 1.07, EUR: 1 };
const HOUSING_MONTHS = 10;
const BUDGET_MAX = 50000; // curseur au maximum = pas de limite

const GROUP_ORDER = [
  'Royaume-Uni (UCAS + TMUA)', 'SAT', 'Parcoursup', 'Pays-Bas (Studielink)',
  'Espagne (UNEDasiss)', "Examen propre à l'école", 'Autres portails',
];
const FLAGS = {
  'Royaume-Uni': '🇬🇧', Italie: '🇮🇹', Espagne: '🇪🇸', Suède: '🇸🇪', 'Pays-Bas': '🇳🇱', Portugal: '🇵🇹',
  Autriche: '🇦🇹', Irlande: '🇮🇪', Danemark: '🇩🇰', Belgique: '🇧🇪', Finlande: '🇫🇮', Allemagne: '🇩🇪',
  Suisse: '🇨🇭', France: '🇫🇷', 'États-Unis': '🇺🇸', Canada: '🇨🇦',
};
const ACC_LABELS = ['', 'très sélectif', 'sélectif', 'sélection moyenne', 'plutôt accessible', 'accessible'];
const STORE = 'mesCandidatures';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const eur = (n) => Math.round(n).toLocaleString('fr-FR') + ' €';
const fee = (v) => (v == null ? 'non communiqué' : eur(v));
const rank = (s, re) => { const m = re.exec(s || ''); return m ? +m[1] : 999; };
// Groupes absents de GROUP_ORDER (ex. « Belgique (inscription directe) ») passent juste avant « Autres portails »
const gIdx = (g) => { const i = GROUP_ORDER.indexOf(g); return i < 0 ? GROUP_ORDER.length - 1.5 : i; };

const state = { q: '', budget: BUDGET_MAX, housing: false, acc: new Set(), pays: '', langue: '', sort: 'cost' };
let U = [];
let markers = [];
let selected = null;
let lastFocus = null;

let picks;
try { picks = new Set(JSON.parse(localStorage.getItem(STORE)) || []); } catch { picks = new Set(); }
const savePicks = () => { try { localStorage.setItem(STORE, JSON.stringify([...picks])); } catch { /* stockage indisponible */ } };

/* ---------- Carte ---------- */
const map = L.map('map', { zoomSnap: 0.5 }).setView([50, 10], 4);
// CartoDB Positron exige maintenant une clé API (tuiles « API KEY REQUIRED ») : fonds Esri équivalents, sans clé.
const darkMap = matchMedia('(prefers-color-scheme: dark)').matches;
L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${darkMap ? 'Dark' : 'Light'}_Gray_Base/MapServer/tile/{z}/{y}/{x}`, {
  attribution: 'Tuiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
  maxZoom: 16,
}).addTo(map);

/* ---------- Calculs ---------- */
const metric = (u) => (state.housing ? u.cout : u.fraisEur);
const groupCost = (g) => {
  const fees = U.filter((u) => u.grp === g && u.frais_candidature_eur != null).map((u) => u.frais_candidature_eur);
  return fees.length ? Math.max(...fees) : null;
};
const SORTS = {
  cost: () => 0,
  qs: (a, b) => a.qsR - b.qsR,
  ft: (a, b) => a.ftR - b.ftR,
  acc: (a, b) => b.acc - a.acc,
  group: (a, b) => gIdx(a.grp) - gIdx(b.grp),
};

function visible(u) {
  const q = norm(state.q.trim());
  if (q && !norm(`${u.nom} ${u.ville} ${u.pays}`).includes(q)) return false;
  if (state.budget < BUDGET_MAX && metric(u) > state.budget) return false;
  if (state.acc.size && !state.acc.has(u.acc)) return false;
  if (state.pays && u.pays !== state.pays) return false;
  if (state.langue && u.langue !== state.langue) return false;
  return true;
}

/* ---------- Rendu de la liste ---------- */
const icon = (id, cls = 'i') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const qsBadge = (u) => (u.qsR < 999 ? `QS ${u.qsR}<sup>e</sup> Europe` : 'QS hors top 50');
const isMobile = () => matchMedia('(max-width: 767px)').matches;

const card = (u) => `<li class="card${selected === u.i ? ' sel' : ''}" data-i="${u.i}">
  <input type="checkbox" class="pick" data-i="${u.i}"${picks.has(u.nom) ? ' checked' : ''} aria-label="Ajouter ${esc(u.nom)} à mes candidatures">
  <button type="button" class="open" data-i="${u.i}" aria-label="${esc(u.nom)} : ouvrir la fiche">
    <span class="txt">
      <span class="name">${esc(u.nom)}</span>
      <span class="meta"><span aria-hidden="true">${FLAGS[u.pays] || ''}</span> ${esc(u.ville)}, ${esc(u.pays)}</span>
      <span class="badges">
        <span class="price">${u.fraisEur ? eur(u.fraisEur) + '/an' : 'Gratuit (UE)'}</span>
        <span class="b acc a${u.acc}" title="Accessibilité ${u.acc}/5 : ${ACC_LABELS[u.acc]}">Accès ${u.acc}/5</span>
        <span class="b qs">${qsBadge(u)}</span>
      </span>
    </span>
    ${icon('chevron', 'i chev')}
  </button>
</li>`;

function render() {
  const vis = U.filter(visible).sort((a, b) => SORTS[state.sort](a, b) || metric(a) - metric(b));
  let html = '';
  let cur = null;
  for (const u of vis) {
    if (state.sort === 'group' && u.grp !== cur) {
      cur = u.grp;
      const n = vis.filter((x) => x.grp === cur).length;
      html += `<li class="group-h"><h2>${esc(cur)}</h2><p>${n} école${n > 1 ? 's' : ''} · candidature : ${fee(groupCost(cur))}, payée une fois</p></li>`;
    }
    html += card(u);
  }
  $('#list').innerHTML = html || '<li class="empty">Aucune université ne correspond aux filtres.</li>';
  $('#count').textContent = `${vis.length} sur ${U.length} universités`;

  const shown = new Set(vis.map((u) => u.i));
  markers.forEach((m, i) => (shown.has(i) ? m.addTo(map) : m.remove()));
  if (selected != null) markers[selected].getElement()?.classList.add('hl');

  // pastille du bouton Filtres : nombre de critères actifs
  const active = [state.q.trim(), state.budget < BUDGET_MAX, state.acc.size, state.pays, state.langue].filter(Boolean).length;
  $('#fBadge').hidden = !active;
  $('#fBadge').textContent = active;
  $('#openFilters').setAttribute('aria-label', active ? `Filtres, ${active} actif${active > 1 ? 's' : ''}` : 'Filtres');
}

/* ---------- Mes candidatures ---------- */
function renderBasket() {
  const sel = U.filter((u) => picks.has(u.nom));
  const groups = new Map();
  for (const u of sel) {
    const g = groups.get(u.grp) || { n: 0, fee: null };
    g.n++;
    if (u.frais_candidature_eur != null) g.fee = Math.max(g.fee ?? 0, u.frais_candidature_eur);
    groups.set(u.grp, g);
  }
  const list = [...groups].sort((a, b) => gIdx(a[0]) - gIdx(b[0]));
  const total = list.reduce((s, [, g]) => s + (g.fee ?? 0), 0);
  const unknown = list.some(([, g]) => g.fee == null);

  $('#bBadge').hidden = !sel.length;
  $('#bBadge').textContent = sel.length;
  $('#openBasket').setAttribute('aria-label', `Mes candidatures, ${sel.length} école${sel.length > 1 ? 's' : ''}`);
  $('#basketBody').innerHTML = sel.length
    ? `<h3 class="group-title">Résumé</h3>
       <div class="group">
         <div class="row"><span class="row-label"><span class="ico c-navy" aria-hidden="true">${icon('cap')}</span>Écoles choisies</span><span class="value">${sel.length}</span></div>
         <div class="row"><span class="row-label"><span class="ico c-orange" aria-hidden="true">${icon('send')}</span>Démarches à faire</span><span class="value">${list.length}</span></div>
         <div class="row total"><span class="row-label"><span class="ico c-green" aria-hidden="true">${icon('euro')}</span>Frais de candidature</span><span>${eur(total)}${unknown ? ' + ?' : ''}</span></div>
       </div>
       <h3 class="group-title">Démarches (chacune payée une fois)</h3>
       <div class="group kv">${list.map(([g, v]) => `<div class="row"><span class="v">${esc(g)}</span><span class="k">${v.n} école${v.n > 1 ? 's' : ''} · ${fee(v.fee)}</span></div>`).join('')}</div>
       <h3 class="group-title">Écoles cochées</h3>
       <div class="group kv">${sel.map((u) => `<div class="row"><span class="v">${esc(u.nom)}</span><span class="k">${esc(u.ville)}, ${esc(u.pays)}</span></div>`).join('')}</div>
       ${unknown ? '<p class="footnote">« ? » : certains frais de candidature ne sont pas communiqués.</p>' : ''}`
    : `<div class="basket-empty">${icon('check-list')}<p>Aucune école choisie.<br>Touchez le rond à gauche d'une école pour l'ajouter.</p></div>`;
}

/* ---------- Fiche détaillée ---------- */
const sec = (ico, color, title, body) => `<h3 class="sec-title"><span class="ico ${color}" aria-hidden="true">${icon(ico)}</span>${title}</h3><div class="group kv">${body}</div>`;
const rows = (list) => list.map(([k, v]) => `<div class="row"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');

function detailHtml(u) {
  const local = u.devise === 'EUR' ? '' : ` <small>(${(u.frais ?? 0).toLocaleString('fr-FR')} ${esc(u.devise)})</small>`;
  const gauge = [1, 2, 3, 4, 5].map((n) => `<span class="${n <= u.acc ? 'on a' + u.acc : ''}"></span>`).join('');
  const link = /^https?:\/\//.test(u.lien || '')
    ? `<a class="btn" href="${esc(u.lien)}" target="_blank" rel="noopener noreferrer">Voir le programme ${icon('external')}<span class="sr"> (nouvel onglet)</span></a>` : '';
  return `<header class="d-head">
      <h2 id="dTitle">${esc(u.nom)}</h2>
      <p class="meta">${icon('pin')} <span aria-hidden="true">${FLAGS[u.pays] || ''}</span> ${esc(u.ville)}, ${esc(u.pays)}</p>
      <p class="prog">${esc(u.prog)}</p>
      <div class="chips">
        <span class="chip">${esc(u.langue)}</span>
        <span class="chip">${u.duree != null ? u.duree.toLocaleString('fr-FR') : '?'} ans</span>
        <span class="chip b acc a${u.acc}">Accès ${u.acc}/5</span>
      </div>
    </header>
    ${sec('euro', 'c-green', 'Budget', rows([
      ['Frais de scolarité', `${u.fraisEur ? eur(u.fraisEur) : '0 €'}/an${local}`],
      ['Logement', `${eur(u.logement)}/mois`],
      ['Coût annuel estimé', `<b>${eur(u.cout)}</b> <small>frais + ${HOUSING_MONTHS} mois de logement</small>`],
    ]))}
    ${sec('trophy', 'c-yellow', 'Classements', rows([
      ['FT · Masters in Management 2026', esc(u.ft)],
      ['QS Économie 2026', esc(u.qs)],
      ['Niveau vs IÉSEG', esc(u.niveau)],
    ]))}
    ${sec('cap', 'c-blue', 'Admission', rows([
      ['Accessibilité', `<span class="gauge" role="img" aria-label="${u.acc} sur 5">${gauge}</span>${u.acc}/5 · ${ACC_LABELS[u.acc]}`],
      ['Note visée au bac', esc(u.vise)],
      ['Critères', esc(u.bac)],
      ['Tests', esc(u.tests)],
    ]))}
    ${sec('send', 'c-orange', 'Candidature', rows([
      ['Plateforme', esc(u.plateforme)],
      ['Groupe', esc(u.grp)],
      ['Frais de candidature', fee(u.frais_candidature_eur)],
    ]))}
    ${sec('people', 'c-purple', 'Alumni connus', `<p>${esc(u.alumni)}</p>`)}
    ${sec('note', 'c-gray', 'Remarques', `<p>${esc(u.rem)}</p>`)}
    ${link}`;
}

function select(i) {
  const u = U[i];
  if (!u) return;
  if (selected != null) markers[selected].setZIndexOffset(0).getElement()?.classList.remove('hl');
  selected = i;
  markers[i].setZIndexOffset(1000).getElement()?.classList.add('hl');
  document.querySelectorAll('.card').forEach((c) => c.classList.toggle('sel', +c.dataset.i === i));

  $('#dBody').innerHTML = detailHtml(u);
  const d = $('#detail');
  d.scrollTop = 0;
  d.inert = false;
  d.classList.add('open');
  d.setAttribute('aria-hidden', 'false');
  document.body.classList.add('detail-open');
  // sur téléphone, la fiche couvre le bas : on centre l'école dans la partie visible de la carte
  let target = L.latLng(u.lat, u.lng);
  if (isMobile()) {
    const hidden = Math.max(0, d.offsetHeight - (innerHeight - $('#mapWrap').offsetHeight));
    target = map.unproject(map.project(target, 13).add([0, hidden / 2]), 13);
  }
  map.flyTo(target, 13, { duration: 1.2 });
  lastFocus = document.activeElement;
  $('#close').focus({ preventScroll: true });
  history.replaceState(null, '', `?u=${i}`);
}

function closeDetail() {
  const d = $('#detail');
  if (!d.classList.contains('open')) return;
  d.classList.remove('open');
  d.setAttribute('aria-hidden', 'true');
  d.inert = true;
  document.body.classList.remove('detail-open');
  history.replaceState(null, '', location.pathname);
  lastFocus?.focus?.({ preventScroll: true });
}

function europeView(animate = true) {
  const pts = markers.filter((m) => map.hasLayer(m)).map((m) => m.getLatLng());
  if (!pts.length) return;
  // cadre l'Europe ; les écoles hors d'Europe (États-Unis…) restent visibles en dézoomant
  const eu = pts.filter((p) => p.lat > 30 && p.lng > -30 && p.lng < 50);
  const b = L.latLngBounds(eu.length ? eu : pts);
  animate ? map.flyToBounds(b, { padding: [40, 40], maxZoom: 7 }) : map.fitBounds(b, { padding: [40, 40], maxZoom: 7 });
}

/* ---------- Feuilles : filtres (intégrés sur ordinateur, feuille modale sur téléphone) ---------- */
const filters = $('#filters');
function layoutFilters() {
  if (filters.open) filters.close();
  if (!isMobile()) filters.show(); // non modale : reste dans la colonne
}
function openSheet(dlg) {
  if (dlg.open) dlg.close();
  closeDetail();
  dlg.showModal();
}
function wireSheet(dlg) {
  // toucher le fond grisé ferme la feuille
  dlg.addEventListener('click', (e) => { if (e.target === dlg && (dlg !== filters || isMobile())) dlg.close(); });
  dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dlg.close()));
}

/* ---------- Événements ---------- */
function bind() {
  const budget = $('#budget');
  const showBudget = () => {
    $('#budgetOut').textContent = state.budget >= BUDGET_MAX ? 'Sans limite' : eur(state.budget);
    budget.style.setProperty('--p', `${(state.budget / BUDGET_MAX) * 100}%`);
  };
  $('#q').addEventListener('input', (e) => { state.q = e.target.value; render(); });
  budget.addEventListener('input', (e) => { state.budget = +e.target.value; showBudget(); render(); });
  showBudget();
  $('#housing').addEventListener('change', (e) => { state.housing = e.target.checked; render(); });
  $('#accs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const n = +b.dataset.acc;
    state.acc.has(n) ? state.acc.delete(n) : state.acc.add(n);
    b.setAttribute('aria-pressed', state.acc.has(n));
    render();
  });
  for (const k of ['pays', 'langue', 'sort']) $('#' + k).addEventListener('change', (e) => { state[k] = e.target.value; render(); });
  $('#fReset').addEventListener('click', () => {
    Object.assign(state, { q: '', budget: BUDGET_MAX, housing: false, pays: '', langue: '' });
    state.acc.clear();
    $('#filterForm').reset();
    document.querySelectorAll('#accs button').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    state.sort = $('#sort').value;
    showBudget();
    render();
  });
  $('#fDone').addEventListener('click', () => filters.close());
  $('#openFilters').addEventListener('click', () => openSheet(filters));
  $('#openBasket').addEventListener('click', () => openSheet($('#basket')));
  wireSheet(filters);
  wireSheet($('#basket'));
  layoutFilters();
  matchMedia('(max-width: 767px)').addEventListener('change', () => { layoutFilters(); setTimeout(() => map.invalidateSize(), 400); });

  // poignée de la liste (téléphone) : agrandir / réduire
  $('#grab').addEventListener('click', () => {
    const on = document.body.classList.toggle('expanded');
    $('#grab').setAttribute('aria-expanded', on);
    $('#grab .sr').textContent = on ? 'Réduire la liste' : 'Agrandir la liste';
    setTimeout(() => map.invalidateSize(), 400);
  });

  $('#list').addEventListener('click', (e) => { const b = e.target.closest('.open'); if (b) select(+b.dataset.i); });
  $('#list').addEventListener('change', (e) => {
    if (!e.target.classList.contains('pick')) return;
    const u = U[+e.target.dataset.i];
    e.target.checked ? picks.add(u.nom) : picks.delete(u.nom);
    savePicks();
    renderBasket();
  });
  $('#close').addEventListener('click', closeDetail);
  // Échap : les feuilles modales se ferment d'elles-mêmes ; sinon on ferme la fiche
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog:modal')) closeDetail(); });
  $('#europe').addEventListener('click', () => { closeDetail(); europeView(); });
}

/* ---------- Source des données : Google Sheet en direct, universites.json en secours ---------- */
const SHEET_ID = '1dYtFqrrvH1R0awUQYdzcRDIEQAKNBFs-rfT1WFUNJqs';
const GID_UNIVERSITES = 0; // onglet « Universités »
const GID_COORDS = 3; // onglet « Coordonnées (site) » : Latitude, Longitude, Groupe de candidature
const csvUrl = (gid) => `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv&gid=${gid}`;

// Colonne du Sheet (début de l'en-tête) -> champ du site
const COLS = {
  nom: 'Université', ville: 'Ville', pays: 'Pays', prog: 'Programme', langue: 'Langue', duree: 'Durée',
  devise: 'Devise', frais: 'Frais/an (devise', fraisEur: 'Frais/an (€', logement: 'Logement',
  ft: 'Classement FT', qs: 'Classement QS', niveau: 'Niveau', acc: 'Accessibilit', vise: 'Note visée',
  bac: 'Critères', tests: 'Tests', plateforme: 'Plateforme', frais_candidature_eur: 'Frais de candidature',
  lien: 'Lien', alumni: 'Alumni', rem: 'Remarques',
};
const NUMS = new Set(['duree', 'frais', 'fraisEur', 'logement', 'acc', 'frais_candidature_eur']);
// « 41 900 », « 1 100 € », « 51,5144 » -> nombre ; cellule vide -> null
const num = (s) => { const t = String(s ?? '').replace(/[^\d,.-]/g, '').replace(',', '.'); return t && !isNaN(t) ? +t : null; };

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function loadSheet() {
  const [main, coords] = await Promise.all([GID_UNIVERSITES, GID_COORDS].map(async (gid) => {
    const r = await fetch(csvUrl(gid), { cache: 'no-store' });
    if (!r.ok) throw new Error(`Sheet ${r.status}`);
    return parseCsv(await r.text());
  }));
  const col = (head, label) => head.findIndex((h) => h.trim().startsWith(label));
  const [head, ...rows] = main;
  const [chead, ...crows] = coords;
  const ix = Object.fromEntries(Object.entries(COLS).map(([k, label]) => [k, col(head, label)]));
  const c = { nom: col(chead, 'Université'), lat: col(chead, 'Latitude'), lng: col(chead, 'Longitude'), grp: col(chead, 'Groupe') };
  if (ix.nom < 0 || c.lat < 0 || c.lng < 0) throw new Error('colonnes du Sheet introuvables');
  const geo = new Map(crows.map((r) => [(r[c.nom] || '').trim(), r]));

  const data = [];
  for (const r of rows) {
    if (!(r[ix.nom] || '').trim()) continue;
    const u = {};
    for (const k in ix) { const v = (r[ix[k]] ?? '').trim(); u[k] = NUMS.has(k) ? num(v) : v; }
    const g = geo.get(u.nom) || [];
    u.lat = num(g[c.lat]);
    u.lng = num(g[c.lng]);
    u.groupe_candidature = (g[c.grp] || '').trim();
    if (u.lat == null || u.lng == null) { console.warn(`Pas de coordonnées pour « ${u.nom} » (onglet Coordonnées) : école masquée.`); continue; }
    data.push(u);
  }
  if (!data.length) throw new Error('Sheet vide');
  return data;
}

async function loadData() {
  try {
    return { data: await loadSheet(), src: 'Données : Google Sheet (à jour)' };
  } catch (err) {
    console.warn('Google Sheet indisponible, fichier de secours utilisé :', err);
    const r = await fetch('universites.json');
    if (!r.ok) throw new Error(r.status);
    return { data: await r.json(), src: 'Données : copie de secours (universites.json)' };
  }
}

/* ---------- Démarrage ---------- */
loadData()
  .then(({ data, src }) => {
    $('#src').textContent = src;
    U = data.map((u, i) => {
      const fraisEur = u.fraisEur ?? (u.frais || 0) * (RATES[u.devise] ?? 1);
      return {
        ...u, i, fraisEur,
        cout: fraisEur + (u.logement || 0) * HOUSING_MONTHS,
        qsR: rank(u.qs, /(\d+)\s*r?e\s+Europe/),
        ftR: rank(u.ft, /^(\d+)e/),
        grp: u.groupe_candidature || 'Autres portails',
      };
    });
    const fill = (id, key) => [...new Set(U.map((u) => u[key]))].sort((a, b) => a.localeCompare(b, 'fr'))
      .forEach((v) => $(id).add(new Option(v, v)));
    fill('#pays', 'pays');
    fill('#langue', 'langue');

    markers = U.map((u) => L.marker([u.lat, u.lng], {
      title: u.nom, alt: u.nom, keyboard: true, riseOnHover: true,
      icon: L.divIcon({ className: `pin a${u.acc}`, iconSize: [32, 32] }),
    }).on('click', () => select(u.i)));

    bind();
    render();
    renderBasket();
    europeView(false);

    const p = new URLSearchParams(location.search).get('u');
    if (/^\d+$/.test(p || '') && U[+p]) select(+p);
  })
  .catch((err) => {
    $('#list').innerHTML = `<li class="empty">Impossible de charger universites.json (${esc(err.message)}). Ouvrez le site via un serveur web (voir README).</li>`;
    console.error(err);
  });
