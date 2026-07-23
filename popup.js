const DEFAUTS = { actif: true, suggestions: true, correction: true, homophones: true, conjugaison: true, pluriel: true };

chrome.storage.local.get(DEFAUTS, (v) => {
  for (const cle of Object.keys(DEFAUTS)) {
    const c = document.getElementById(cle);
    c.checked = v[cle];
    c.addEventListener('change', () => {
      chrome.storage.local.set({ [cle]: c.checked });
    });
  }
});

// Voyant : le script tourne-t-il vraiment sur la page ouverte ?
const etat = document.getElementById('etat');
chrome.tabs.query({ active: true, currentWindow: true }, ([onglet]) => {
  if (!onglet) return;
  chrome.tabs.sendMessage(onglet.id, { type: 'ping' }, (rep) => {
    if (chrome.runtime.lastError || !rep) {
      etat.className = 'etat ko';
      etat.textContent = 'Inactif sur cette page — recharge-la avec F5. '
        + 'Si ça persiste, le site bloque les extensions.';
      return;
    }
    const v = chrome.runtime.getManifest().version;
    etat.className = 'etat ok';
    etat.textContent = rep.mots
      ? 'Version ' + v + ' active ici · ' + rep.mots.toLocaleString('fr-FR') + ' mots'
      : 'Version ' + v + ' active · dictionnaire chargé à la première frappe';
  });
});
