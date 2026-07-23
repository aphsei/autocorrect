const liste = document.getElementById('liste');
const vide = document.getElementById('vide');
const form = document.getElementById('ajout');
const cle = document.getElementById('cle');
const val = document.getElementById('val');

let regles = {};

function lire() {
  chrome.storage.local.get({ regles: {} }, (v) => {
    regles = v.regles || {};
    dessiner();
  });
}

function ecrire() {
  chrome.storage.local.set({ regles }, dessiner);
}

function dessiner() {
  const cles = Object.keys(regles).sort();
  liste.textContent = '';
  vide.style.display = cles.length ? 'none' : 'block';

  for (const k of cles) {
    const tr = document.createElement('tr');

    const tdC = document.createElement('td');
    tdC.className = 'cle';
    tdC.textContent = k;

    const tdF = document.createElement('td');
    tdF.className = 'fleche';
    tdF.textContent = '→';

    const tdV = document.createElement('td');
    tdV.textContent = regles[k];

    const tdS = document.createElement('td');
    tdS.className = 'sup';
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = '×';
    b.title = 'Supprimer';
    b.addEventListener('click', () => { delete regles[k]; ecrire(); });
    tdS.appendChild(b);

    tr.append(tdC, tdF, tdV, tdS);
    liste.appendChild(tr);
  }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  // On normalise : minuscules, espaces resserrés. C'est la forme que
  // le correcteur compare à ce que tu tapes.
  const k = cle.value.trim().toLowerCase().replace(/\s+/g, ' ');
  const v = val.value.trim();
  if (!k || !v) return;
  regles[k] = v;
  ecrire();
  cle.value = '';
  val.value = '';
  cle.focus();
});

lire();


/* ---- Mots à ne jamais corriger ---- */

const puces = document.getElementById('puces');
const videMots = document.getElementById('videMots');
const formMot = document.getElementById('ajoutMot');
const champMot = document.getElementById('mot');

let perso = [];

function lireMots() {
  chrome.storage.local.get({ perso: [] }, (v) => {
    perso = v.perso || [];
    dessinerMots();
  });
}

function ecrireMots() {
  chrome.storage.local.set({ perso }, dessinerMots);
}

function dessinerMots() {
  puces.textContent = '';
  videMots.style.display = perso.length ? 'none' : 'block';

  for (const m of [...perso].sort()) {
    const d = document.createElement('span');
    d.className = 'puce';
    d.textContent = m;
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = '×';
    b.title = 'Retirer';
    b.addEventListener('click', () => {
      perso = perso.filter((x) => x !== m);
      ecrireMots();
    });
    d.appendChild(b);
    puces.appendChild(d);
  }
}

formMot.addEventListener('submit', (e) => {
  e.preventDefault();
  const m = champMot.value.trim().toLowerCase().split(/\s+/)[0];
  if (!m || perso.includes(m)) { champMot.value = ''; return; }
  perso.push(m);
  ecrireMots();
  champMot.value = '';
  champMot.focus();
});

lireMots();
