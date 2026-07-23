// Rôle unique : fournir les fichiers de données au script de page si
// celui-ci n'arrive pas à les charger tout seul (sites très verrouillés).

const cache = {};

chrome.runtime.onMessage.addListener((msg, sender, repondre) => {
  if (msg?.type !== 'fichier') return;
  const nom = msg.nom;
  if (!['dico.txt', 'conj.txt'].includes(nom)) return;

  if (cache[nom]) {
    repondre(cache[nom]);
    return true;
  }

  fetch(chrome.runtime.getURL(nom))
    .then((r) => r.text())
    .then((t) => {
      cache[nom] = t;
      repondre(t);
    })
    .catch(() => repondre(''));

  return true; // indispensable : la réponse arrivera plus tard
});
