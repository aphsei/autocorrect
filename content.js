/* =====================================================================
   AutoCorrect — script de page
   Injecté dans chaque page. C'est ici que tout se passe :
     1. réglages          5. suggestions
     2. dictionnaire      6. correction automatique
     3. bigrammes         7. barre flottante
     4. champs de texte   8. branchement des événements
   ===================================================================== */

(() => {
  'use strict';

  // Évite un double chargement si le script est injecté deux fois.
  if (window.__autoCorrect) return;
  window.__autoCorrect = true;

  /* =========================================================
     1. RÉGLAGES (modifiables depuis la fenêtre de l'extension)
     ========================================================= */

  const DEFAUTS = { actif: true, suggestions: true, correction: true, homophones: true, conjugaison: true, pluriel: true };
  let cfg = { ...DEFAUTS };

  // Règles définies par l'utilisateur : { slt: 'salut', cv: 'ça va ?' }
  let REGLES = {};

  // Mots exclus de la correction par l'utilisateur.
  let PERSO = new Set();

  // Noms propres du numérique et des jeux. Ils ne sont dans aucun
  // dictionnaire français, donc sans cette liste ils se font « corriger » :
  // discord → discours, twitch → triche, steam → stream…
  const NOMS = new Set(`
    discord twitch youtube spotify snapchat snap tiktok whatsapp telegram signal
    instagram insta facebook messenger twitter reddit pinterest linkedin
    google gmail chrome firefox safari edge windows linux ubuntu android ios
    apple iphone ipad macbook samsung xiaomi huawei sony nintendo
    netflix disney prime deezer twitch crunchyroll wakanim
    steam epic origin uplay battlenet minecraft fortnite roblox valorant
    league fifa gta wow overwatch counter csgo apex rocket
    github gitlab notion figma canva photoshop
    paypal amazon ebay leboncoin vinted shein temu aliexpress
    uber deliveroo airbnb doctolib ameli
    wifi bluetooth usb pdf gif jpeg png mp3 mp4 url html css
    tiktokeur streameur gameur
    skin skins stream streams streamer streamers gamer gamers noob noobs
    lag lags ping spam mute afk pvp pve xp lvl buff nerfs
    loot craft crafts mod mods bots emote emotes
    spawn respawn kill kills farm farms wipe patch patchs
    squad lobbys matchmaking teamspeak vocal vocaux
    tryhard giveaway giveaways smurf rerol reroll
    hardcore gameplay speedrun fanart cosplay meme memes
    troll trolls trolling bug bugs bugé bugué glitch
    admin admins modo modos ban bans banni bannir
    mp mps dm dms pseudo pseudos tag tags
    valorant fortnite roblox terraria stardew genshin honkai warframe
    destiny skyrim fallout witcher cyberpunk sekiro bloodborne eldenring
    zelda mario pokemon pokémon splatoon metroid kirby sims
    brawlhalla osu phasmophobia palworld helldivers baldur diablo
    hearthstone starcraft dota teamfight rainbow warzone tarkov dayz
    subnautica valheim satisfactory factorio rimworld noita
    fnaf granny outlast dredge repo lethal
    pubg dbd tft cod botw totk ssbu gmod
  `.trim().split(/\s+/));

  // Diminutifs : ce que tout le monde tape, et ce que ça veut dire.
  // Un mot présent dans la liste d'exclusion n'est jamais déplié : c'est
  // la porte de sortie quand un diminutif gêne.
  const DIMINUTIFS = {
    valo: 'Valorant',
    fn: 'Fortnite',
    mc: 'Minecraft',
    csgo: 'CS:GO',
    cs2: 'CS2',
    r6: 'Rainbow Six',
    tft: 'Teamfight Tactics',
    cod: 'Call of Duty',
    gta: 'GTA',
    ow2: 'Overwatch 2',
    botw: 'Breath of the Wild',
    totk: 'Tears of the Kingdom',
    ssbu: 'Super Smash Bros Ultimate',
    tf2: 'Team Fortress 2',
    l4d2: 'Left 4 Dead 2',
    ff14: 'Final Fantasy XIV',
    gw2: 'Guild Wars 2',
    yt: 'YouTube',
    insta: 'Instagram',
  };

  chrome.storage.local.get(DEFAUTS, (v) => Object.assign(cfg, v));
  chrome.storage.local.get({ regles: {}, perso: [] }, (v) => {
    REGLES = v.regles || {};
    PERSO = new Set((v.perso || []).map((m) => m.toLowerCase()));
  });
  chrome.storage.onChanged.addListener((chg) => {
    if (chg.regles) REGLES = chg.regles.newValue || {};
    if (chg.perso) PERSO = new Set((chg.perso.newValue || []).map((m) => m.toLowerCase()));
    for (const k in chg) if (k in DEFAUTS) cfg[k] = chg[k].newValue;
    if (!cfg.actif) masquer();
  });

  /* =========================================================
     2. DICTIONNAIRE
     dico.txt = 32 000 mots français triés du plus fréquent
     au plus rare. On le charge une seule fois, à la première
     fois où tu cliques dans un champ de texte.
     ========================================================= */

  let MOTS = null;      // ['de', 'je', 'est', ...] triés par fréquence
  let SA = null;        // même chose, sans accents : ['de', 'je', 'est', ...]
  let RANG = null;      // Map : mot -> position (sert à savoir si un mot existe)
  let PREFIXES = null;  // Map : 'ma' -> [indices des mots commençant par 'ma']
  let ACCENTS = null;   // Map : 'eleve' -> index de 'élève'
  let VERBES = null;     // [verbe][temps][personne] = forme
  let PARTICIPES = null; // [verbe] = participe passé
  let FORMES = null;     // Map : forme -> [codes verbe/temps/personne]
  let INFINITIFS = null; // Map : infinitif -> numéro de verbe
  let promesse = null;

  const NB_CANDIDATS = 12000; // mots examinés pour la correction (les plus fréquents)

  function sansAccent(m) {
    return m.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/œ/g, 'oe')
      .replace(/æ/g, 'ae');
  }

  // Forme « nue » : sans accent, sans apostrophe ni trait d'union.
  // C'est elle qui permet à « aujourdhui » de retrouver « aujourd'hui »
  // et à « peutetre » de retrouver « peut-être ».
  function nu(m) {
    return sansAccent(m).replace(/['’-]/g, '');
  }

  // Récupère un fichier de données de l'extension.
  async function fichier(nom) {
    try {
      const r = await fetch(chrome.runtime.getURL(nom));
      return await r.text();
    } catch (e) {
      // Secours : on demande le fichier au service worker.
      try { return await chrome.runtime.sendMessage({ type: 'fichier', nom }); } catch (_) {}
    }
    return '';
  }

  function chargerDico() {
    if (promesse) return promesse;

    promesse = (async () => {
      const [texte, conjTexte] = await Promise.all([fichier('dico.txt'), fichier('conj.txt')]);
      if (!texte) return;

      MOTS = texte.split('\n');
      SA = new Array(MOTS.length);
      RANG = new Map();
      PREFIXES = new Map();
      ACCENTS = new Map();

      for (let i = 0; i < MOTS.length; i++) {
        const mot = MOTS[i];
        const sa = nu(mot);
        SA[i] = sa;
        RANG.set(mot, i);
        if (!ACCENTS.has(sa)) ACCENTS.set(sa, i);

        const cle = sa.slice(0, 2);
        let seau = PREFIXES.get(cle);
        if (!seau) PREFIXES.set(cle, (seau = []));
        seau.push(i);
      }

      // conj.txt : une ligne par verbe, dans l'ordre de fréquence.
      //   infinitif <tab> participe passé <tab> présent <tab> imparfait
      //   <tab> futur <tab> conditionnel <tab> subjonctif
      // chaque temps = 6 formes séparées par des virgules (je, tu, il, nous, vous, ils).
      // Une case peut contenir deux orthographes valables : « paye|paie ».
      if (!conjTexte) return;
      VERBES = [];
      PARTICIPES = [];
      FORMES = new Map();
      INFINITIFS = new Map();

      const lignes = conjTexte.split('\n');
      for (let v = 0; v < lignes.length; v++) {
        const cols = lignes[v].split('\t');
        if (cols.length < 3) continue;
        INFINITIFS.set(cols[0], v);
        PARTICIPES[v] = cols[1];

        const temps = [];
        for (let t = 2; t < cols.length; t++) {
          const personnes = cols[t].split(',');
          temps.push(personnes);
          for (let p = 0; p < personnes.length; p++) {
            for (const forme of personnes[p].split('|')) {
              if (!forme) continue;
              // code compact : verbe, temps et personne dans un seul nombre
              const code = v * 100 + (t - 2) * 10 + p;
              let l = FORMES.get(forme);
              if (!l) FORMES.set(forme, (l = []));
              l.push(code);
            }
          }
        }
        VERBES.push(temps);
      }
    })();

    return promesse;
  }

  /* =========================================================
     3. BIGRAMMES — quel mot vient souvent après quel mot.
     Sert aux propositions juste après un espace.
     Ajoute librement tes propres lignes ici.
     ========================================================= */

  const DEBUTS = ['de', 'pour', 'je']; // propositions par défaut

  const BIGRAMMES = {
    je: ['suis', 'vais', 'ai'],
    "j'": ['ai', 'aime', 'espère'],
    tu: ['as', 'es', 'peux'],
    il: ['y', 'est', 'faut'],
    elle: ['est', 'a', 'va'],
    on: ['va', 'est', 'peut'],
    nous: ['avons', 'sommes', 'allons'],
    vous: ['avez', 'êtes', 'pouvez'],
    ils: ['sont', 'ont', 'vont'],
    elles: ['sont', 'ont', 'vont'],
    ce: ['que', 'qui', 'soir'],
    cette: ['semaine', 'fois', 'année'],
    au: ['moins', 'revoir', 'magasin'],
    aux: ['gens', 'enfants', 'autres'],
    du: ['coup', 'monde', 'temps'],
    des: ['gens', 'choses', 'trucs'],
    le: ['plus', 'temps', 'même'],
    la: ['prochaine', 'semaine', 'même'],
    les: ['gens', 'autres', 'enfants'],
    un: ['peu', 'petit', 'jour'],
    une: ['fois', 'petite', 'idée'],
    très: ['bien', 'bon', 'content'],
    trop: ['bien', 'tard', 'de'],
    plus: ['tard', 'de', 'tôt'],
    pas: ['de', 'encore', 'du'],
    bien: ['sûr', 'que', 'joué'],
    merci: ['beaucoup', 'à', 'pour'],
    bonjour: ['à', 'et', 'je'],
    salut: ['ça', 'comment', 'je'],
    ça: ['va', 'marche', 'me'],
    comment: ['ça', 'tu', 'vas'],
    à: ['la', 'demain', 'bientôt'],
    est: ['ce', 'que', 'un'],
    "c'est": ['pas', 'bon', 'super'],
    dans: ['le', 'la', 'les'],
    pour: ['le', 'la', 'moi'],
    avec: ['moi', 'toi', 'le'],
    sur: ['le', 'la', 'les'],
    en: ['train', 'plus', 'fait'],
    par: ['contre', 'la', 'le'],
    demain: ['matin', 'soir', 'midi'],
    ce_soir: ['on', 'je', 'tu'],
    rendez: ['vous'],
    tout: ['le', 'à', 'de'],
    quand: ['tu', 'même', 'je'],
    parce: ['que'],
    peut: ['être', 'pas', 'que'],
    faut: ['que', 'pas', 'y'],
    avoir: ['un', 'le', 'des'],
    être: ['là', 'un', 'en'],
    aller: ['au', 'à', 'chez'],
    chez: ['moi', 'toi', 'nous'],
  };

  /* =========================================================
     4. CHAMPS DE TEXTE : les lire et les modifier
     ========================================================= */

  const TYPES_EXCLUS = new Set(['password', 'email', 'url', 'number', 'tel', 'date', 'time']);
  const EDITEURS_CODE = '.CodeMirror, .cm-editor, .monaco-editor, .ace_editor, [data-slate-editor]';

  function estEditable(el) {
    if (!el || el.disabled || el.readOnly) return false;
    if (el.closest && el.closest(EDITEURS_CODE)) return false; // ne pas casser les éditeurs de code
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') return !TYPES_EXCLUS.has((el.type || 'text').toLowerCase());
    return el.isContentEditable === true;
  }

  // Renvoie le texte autour du curseur, ou null si on ne sait pas lire le champ.
  function contexte(el) {
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      const pos = el.selectionStart;
      if (pos == null || pos !== el.selectionEnd) return null; // sélection en cours
      return { type: 'input', el, texte: el.value, pos };
    }
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || !sel.focusNode) return null;
    if (sel.focusNode.nodeType !== Node.TEXT_NODE) {
      return { type: 'ce', el, texte: '', pos: 0, node: sel.focusNode };
    }
    return { type: 'ce', el, texte: sel.focusNode.data, pos: sel.focusOffset, node: sel.focusNode };
  }

  const MOT_FIN = /[\p{L}\p{M}\d'’-]+$/u;   // le mot juste avant le curseur
  const MOT_AVANT = /([\p{L}\p{M}\d'’-]+)[^\p{L}\d]+$/u; // le mot d'encore avant

  function motCourant(ctx) {
    const gauche = ctx.texte.slice(0, ctx.pos);
    const m = gauche.match(MOT_FIN);
    if (!m) return { mot: '', debut: ctx.pos };
    return { mot: m[0], debut: ctx.pos - m[0].length };
  }

  function motPrecedent(ctx, debutMot) {
    const m = ctx.texte.slice(0, debutMot).match(MOT_AVANT);
    return m ? m[1].toLowerCase() : '';
  }

  // Renvoie les `n` derniers mots avant le curseur, avec leur position.
  // Sert aux règles de plusieurs mots : « sa va » → « ça va ».
  const TOUS_MOTS = /[\p{L}\p{M}\d'’-]+/gu;
  function derniersMots(ctx, n) {
    const gauche = ctx.texte.slice(0, ctx.pos);
    const out = [];
    let m;
    TOUS_MOTS.lastIndex = 0;
    while ((m = TOUS_MOTS.exec(gauche))) {
      out.push({ mot: m[0], debut: m.index });
      if (out.length > n) out.shift();
    }
    return out;
  }

  // Le mot est-il en tête de phrase ?
  function enDebutDePhrase(texteAvant) {
    return /(^|[.!?…\n])\s*["'«(]?\s*$/.test(texteAvant);
  }

  // Remplace le texte entre `debut` et `fin` par `nouveau`.
  // execCommand est déprécié mais reste le seul moyen fiable de modifier
  // un champ sans casser React, Gmail, WhatsApp Web, etc. (et l'annulation
  // avec Ctrl+Z continue de fonctionner).
  function remplacer(ctx, debut, fin, nouveau) {
    const el = ctx.el;

    if (ctx.type === 'input') {
      el.focus();
      el.setSelectionRange(debut, fin);
      let ok = false;
      try { ok = document.execCommand('insertText', false, nouveau); } catch (_) {}
      if (!ok) {
        const proto = el.tagName === 'TEXTAREA'
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, el.value.slice(0, debut) + nouveau + el.value.slice(fin));
        el.dispatchEvent(new Event('input', { bubbles: true }));
        const p = debut + nouveau.length;
        el.setSelectionRange(p, p);
      }
      return true;
    }

    // Zone contenteditable
    try {
      const sel = window.getSelection();
      const r = document.createRange();
      r.setStart(ctx.node, debut);
      r.setEnd(ctx.node, Math.min(fin, ctx.node.length));
      sel.removeAllRanges();
      sel.addRange(r);
      return document.execCommand('insertText', false, nouveau);
    } catch (_) {
      return false;
    }
  }

  /* =========================================================
     5. SUGGESTIONS
     ========================================================= */

  function suggestions(prefixe, precedent) {
    if (!MOTS) return [];

    // Rien de commencé : on propose la suite probable du mot précédent.
    if (!prefixe) {
      return (BIGRAMMES[precedent] || DEBUTS).slice(0, 3);
    }
    if (prefixe.length < 2) return [];

    const p = nu(prefixe.toLowerCase());
    const res = [];

    // Tes raccourcis d'abord : taper « cv » propose « ça va ? »
    for (const cle in REGLES) {
      if (cle.includes(' ')) continue;
      if (nu(cle).startsWith(p) && REGLES[cle]) {
        res.push(REGLES[cle]);
        if (res.length === 2) break;
      }
    }

    const seau = PREFIXES.get(p.slice(0, 2));
    if (!seau) return res;

    for (let k = 0; k < seau.length; k++) {
      const i = seau[k];
      if (!SA[i].startsWith(p)) continue;
      if (MOTS[i] === prefixe.toLowerCase()) continue; // déjà écrit tel quel
      res.push(MOTS[i]);
      if (res.length === 3) break;
    }
    return res;
  }

  /* =========================================================
     6. CORRECTION AUTOMATIQUE
     ========================================================= */

  // Distance de Damerau-Levenshtein : nombre de fautes de frappe
  // (lettre en trop, manquante, fausse, ou deux lettres inversées).
  // On abandonne dès qu'on dépasse `max` : c'est ce qui la rend rapide.
  function distance(a, b, max) {
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;

    let avant2 = null;
    let avant = new Array(lb + 1);
    for (let j = 0; j <= lb; j++) avant[j] = j;

    for (let i = 1; i <= la; i++) {
      const cur = new Array(lb + 1);
      cur[0] = i;
      let meilleur = i;
      for (let j = 1; j <= lb; j++) {
        const c = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(avant[j] + 1, cur[j - 1] + 1, avant[j - 1] + c);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          v = Math.min(v, avant2[j - 2] + 1); // lettres inversées
        }
        cur[j] = v;
        if (v < meilleur) meilleur = v;
      }
      if (meilleur > max) return max + 1;
      avant2 = avant;
      avant = cur;
    }
    return avant[lb];
  }

  // Fautes fréquentes que le calcul de distance ne rattrape pas seul.
  // Table ouverte : une ligne par cas à traiter.
  const FAUTES = {
    quelqun: "quelqu'un",
    parceque: 'parce que',
    esque: 'est-ce que',
    esceque: 'est-ce que',
    malgres: 'malgré',
    language: 'langage',
  };

  // Poids du classement. Un mot simplement tronqué (« commen » pour
  // « comment ») est bien plus probable qu'une lettre mal tapée : c'est
  // ce que traduit le bonus `tronque`.
  const POIDS = { tronque: 0.35, enTrop: 0.25, faute: 3, freq: 1 };

  function corriger(mot) {
    if (!MOTS) return null;

    const bas = mot.toLowerCase();
    if (bas.length < 2) return null;
    if (/[\d@_/\\]/.test(bas)) return null;      // pseudo, adresse, code...
    if (NOMS.has(bas) || PERSO.has(bas)) return null; // nom propre : intouchable
    if (RANG.has(bas)) return null;              // mot déjà correct
    // Le dictionnaire de 32 000 mots ne contient pas toutes les formes
    // conjuguées (« nous suivrions », « vous faillez »). La table de
    // conjugaison fait donc autorité elle aussi, sinon on « corrigerait »
    // des formes parfaitement justes.
    if (FORMES && FORMES.has(bas)) return null;
    if (INFINITIFS && INFINITIFS.has(bas)) return null;
    // Le dictionnaire ne contient pas tous les pluriels (« sympas » manque).
    // Un mot en -s dont le singulier est connu est valable tel quel.
    // Contre-exemple bloqué : « sympas » → « sympa ».
    if (bas.length > 3 && bas.endsWith('s') && RANG.has(bas.slice(0, -1))) return null;
    if (FAUTES[bas]) return FAUTES[bas];

    // Accent, apostrophe ou trait d'union oublié : réponse immédiate.
    // C'est de loin la faute n°1 en français.
    const i = ACCENTS.get(nu(bas));
    if (i !== undefined) return MOTS[i];

    if (bas.length < 3) return null;

    // Sinon : on note tous les mots proches et on garde le meilleur.
    const max = bas.length <= 5 ? 1 : 2;
    let meilleur = null, best = Infinity;
    const n = Math.min(NB_CANDIDATS, MOTS.length);

    for (let k = 0; k < n; k++) {
      const cand = MOTS[k];
      if (Math.abs(cand.length - bas.length) > max) continue;

      const prolonge = cand.startsWith(bas);
      // Sur un mot très court, on n'accepte que le prolongement (« sui » →
      // « suis »). Contre-exemple bloqué : « slt » → « set ».
      if (bas.length <= 3 && !prolonge) continue;

      const d = distance(bas, cand, max);
      if (d > max) continue;
      // La première lettre ne peut changer que par inversion ou
      // substitution, jamais par suppression.
      // Contre-exemples bloqués : « ufais » → « fais », « jlavait » → « avait ».
      if (cand[0] !== bas[0] && (d > 1 || cand.length !== bas.length)) continue;

      let cout = d;
      if (prolonge) cout -= POIDS.tronque;
      else if (bas.startsWith(cand)) cout += POIDS.enTrop;

      // Note finale : fautes de frappe + rareté du mot. Plus c'est bas, mieux c'est.
      const note = cout * POIDS.faute + Math.log2(k + 2) * POIDS.freq;
      if (note < best) { best = note; meilleur = cand; }
    }
    return meilleur;
  }

  /* =========================================================
     6 bis. PETITS MOTS : ou/où, la/là, a/à…

     Ces mots existent tous les deux, donc le correcteur de fautes de
     frappe ne peut rien pour eux : il faut regarder le CONTEXTE.

     Au moment où tu tapes l'espace, on connaît seulement ce qui est
     À GAUCHE du mot — pas ce qui suit. Les règles s'appuient donc sur
     le mot précédent, sur le début de phrase, et sur le fait que le
     mot termine ou non la phrase (`fin`, vrai sur Entrée et sur . ! ? ,).

     Chaque règle est volontairement étroite : mieux vaut ne rien
     corriger que d'abîmer une phrase juste.
     ========================================================= */

  const HOMOPHONES = {
    'a|à': [
      // « a » = verbe avoir : il faut un sujet juste avant.
      { met: 'a', gauche: ['il', 'elle', 'on', 'qui', 'ça', 'y', "n'", "qu'", 'chacun',
                           'personne', 'tout', "quelqu'un", 'celui', 'celle', 'ce'] },
      // « à » = préposition : après un verbe de mouvement ou de destination.
      { met: 'à', gauche: ['vais', 'vas', 'va', 'allons', 'allez', 'vont', 'aller', 'allé',
                           'allée', 'jusque', 'pense', 'penser', 'penses', 'parle', 'parler',
                           'parles', 'parlé', 'arrive', 'arriver', 'commence', 'commencer',
                           'aide', 'aider', 'réussi', 'réussir', 'prêt', 'prête', 'prêts',
                           'face', 'grâce', 'quant', 'sert', 'servir', 'continue', 'continuer',
                           'hésite', 'hésiter', 'joue', 'jouer', 'invite', 'inviter',
                           'demande', 'demander', 'dis', 'dit', 'dire', 'écris', 'écrire',
                           'réponds', 'répondre', 'ressemble', 'appartient', 'retour',
                           'donne', 'donner', 'montre', 'montrer', 'apprends', 'apprendre'] },
      // Le verbe « a » ne peut pas ouvrir une phrase : « A demain » → « À demain ».
      { met: 'à', debut: true },
    ],

    'ou|où': [
      { met: 'où', gauche: ['es', 'est', 'êtes', 'sommes', 'suis', 'sont', 'était', 'étais',
                            'étaient', 'vas', 'va', 'vais', 'allez', 'allons', 'vont',
                            'habite', 'habites', 'habitez', 'viens', 'vient', 'venez',
                            'sais', 'sait', 'demande', 'moment', 'endroit', 'jour',
                            'ville', 'pays', 'là', 'partout'] },
      { met: 'où', debut: true },
    ],

    'la|là': [
      // « la » est un article : il annonce un nom, donc il ne termine
      // jamais une phrase. « Je suis la. » → « Je suis là. »
      { met: 'là', fin: true,
        gauche: ['suis', 'es', 'est', 'sommes', 'êtes', 'sont', 'était', 'étais', 'étaient',
                 'reste', 'restes', 'restez', 'restons', 'viens', 'vient', 'venez',
                 'va', 'vas', 'par', 'celui', 'celle', 'ceux', 'celles', 'oh', 'ah',
                 'eh', 'hé', 'ici', 'jusque'] },
    ],

    'ce|se': [
      { met: 'ce', gauche: ['dans', 'sur', 'avec', 'pour', 'tout', 'depuis', 'après', 'avant'] },
    ],

    'on|ont': [
      { met: 'ont', gauche: ['ils', 'elles', "qu'ils", "qu'elles"] },
      { met: 'on', gauche: ['que', 'si', 'quand', 'comme', 'où', 'lorsque'] },
    ],

    'son|sont': [
      { met: 'sont', gauche: ['ils', 'elles', 'ce', 'qui', 'y', "qu'ils", "qu'elles"] },
      { met: 'son', gauche: ['dans', 'sur', 'avec', 'pour', 'chez', 'vers', 'sous'] },
    ],

    'et|est': [
      { met: 'est', gauche: ['il', 'elle', 'on', 'ce', "c'", 'qui', 'ça', "n'", 'tout',
                             'personne', "quelqu'un", 'celui', 'celle'] },
    ],

    'peu|peut': [
      { met: 'peut', gauche: ['il', 'elle', 'on', 'ça', 'qui', "n'", 'ne'] },
      { met: 'peu', gauche: ['un', 'très', 'trop', 'si', 'assez'] },
    ],

    'mes|mais': [
      { met: 'mes', gauche: ['tous', 'toutes', 'avec', 'dans', 'pour', 'chez', 'sur'] },
    ],
  };

  // Table construite au démarrage : 'ou' -> règles du groupe 'ou|où'
  const HOMO = new Map();
  for (const [groupe, regles] of Object.entries(HOMOPHONES)) {
    for (const forme of groupe.split('|')) HOMO.set(forme, regles);
  }

  function homophone(mot, gauche, debut, fin) {
    const bas = mot.toLowerCase();
    const regles = HOMO.get(bas);
    if (!regles) return null;

    for (const r of regles) {
      if (r.fin && !fin) continue;
      if (r.debut && !debut) continue;
      if (r.gauche && !r.gauche.includes(gauche)) continue;
      if (!r.gauche && !r.debut) continue;
      return r.met === bas ? null : r.met;   // première règle qui s'applique
    }
    return null;
  }

  // Paires fautives très courantes en français écrit rapide.
  // Le mot seul est correct : seule la paire trahit l'erreur.
  const PAIRES = {
    'sa va': 'ça va', 'sa marche': 'ça marche', 'sa fait': 'ça fait',
    'sa me': 'ça me', 'sa te': 'ça te', 'sa sert': 'ça sert',
    'sa suffit': 'ça suffit', 'sa dépend': 'ça dépend', 'sa arrive': 'ça arrive',
    'ces bon': "c'est bon", 'ces pas': "c'est pas", 'ces bien': "c'est bien",
    'ces vrai': "c'est vrai", 'ces moi': "c'est moi", 'ces cool': "c'est cool",
    'ses pas': "c'est pas", 'ses bon': "c'est bon",
    'ma dit': "m'a dit", 'ta dit': "t'a dit", 'la dit': "l'a dit",
    'ta fait': "t'a fait", 'ma fait': "m'a fait",
    'je sais pas': 'je ne sais pas',
    'quand meme': 'quand même', 'tout a fait': 'tout à fait',
    'peut etre': 'peut-être', 'a demain': 'à demain', 'a bientot': 'à bientôt',
    'a plus': 'à plus', 'a toute': 'à toute',
    'ca va': 'ça va', 'ca marche': 'ça marche', 'ca fait': 'ça fait',
  };

  /* =========================================================
     6 ter. CONJUGAISON

     Principe : si le mot d'avant est un pronom sujet, on sait à quelle
     personne le verbe doit être. On vérifie alors que la forme tapée est
     bien valable pour cette personne, et sinon on cherche la forme la
     plus proche qui l'est.

     « je peu » → le mot d'avant est « je », donc 1ʳᵉ personne.
     « peu » n'est pas une forme valable → la plus proche est « peux ».
     ========================================================= */

  const SUJETS = {
    je: 0, tu: 1,
    il: 2, elle: 2, on: 2, ça: 2, ca: 2,
    nous: 3, vous: 4,
    ils: 5, elles: 5,
    // « ce » est volontairement absent : « ce sont » est correct au pluriel,
    // on ne saurait pas trancher.
  };

  // Mots qui peuvent se glisser entre le sujet et le verbe.
  // S'ils suivent le pronom, ce n'est pas encore le verbe : on ne touche à rien.
  const CLITIQUES = new Set(['me', 'te', 'se', 'le', 'la', 'les', 'lui', 'leur',
    'y', 'en', 'ne', 'nous', 'vous', 'moi', 'toi', 'lui', 'même', 'aussi', 'peut']);

  // Auxiliaires : servent à repérer « il a manger » → « il a mangé ».
  // « être » est inclus (« tu t'es dis » → « dit »), ce qui est possible
  // parce qu'un garde-fou de ressemblance protège désormais les adjectifs :
  // « il est content » ne peut pas devenir « il est conté ».
  const AUXILIAIRES = new Set(['ai', 'as', 'a', 'avons', 'avez', 'ont',
    'avais', 'avait', 'avions', 'aviez', 'avaient',
    'aurai', 'auras', 'aura', 'aurons', 'aurez', 'auront',
    'aurais', 'aurait', 'aurions', 'auriez', 'auraient',
    'suis', 'es', 'est', 'sommes', 'êtes', 'sont',
    'étais', 'était', 'étions', 'étiez', 'étaient',
    'serai', 'seras', 'sera', 'serons', 'serez', 'seront',
    'serais', 'serait', 'serions', 'seriez', 'seraient']);

  // « j'ai » et « qu'il » comptent pour un seul mot : on garde ce qui suit
  // l'apostrophe, ce qui fait apparaître le vrai sujet ou le vrai auxiliaire.
  // Préfixes d'élision : « j'ai », « l'ordinateur », « qu'il »…
  const ELISIONS = new Set(['j', 'l', 'd', 'n', 'c', 'm', 't', 's', 'qu',
                            'jusqu', 'lorsqu', 'puisqu', 'quoiqu']);

  function apresApostrophe(mot) {
    const i = Math.max(mot.lastIndexOf("'"), mot.lastIndexOf('’'));
    return i === -1 ? mot : mot.slice(i + 1);
  }

  /* ---------- Apostrophes manquantes ----------
     « mas » pour « m'as », « cest » pour « c'est ». Aucun dictionnaire ne
     contient ces formes (2 sur 32 037 chez nous), donc rien ne peut les
     retrouver sans une table dédiée.

     Deux groupes, selon le danger :
     - COLLES : la forme collée n'est pas un mot français → on corrige toujours.
     - COLLES_APRES_SUJET : la forme collée EST un vrai mot (« ma voiture »,
       « un tas de sable ») → on ne corrige que si un pronom sujet précède,
       car « il ma » ne peut alors être qu'un « il m'a ». */

  const COLLES = {
    cest: "c'est", cetait: "c'était", cetais: "c'étais",
    jai: "j'ai", javais: "j'avais", jen: "j'en",
    sest: "s'est", nest: "n'est", nont: "n'ont", nai: "n'ai", nas: "n'as",
    quil: "qu'il", quon: "qu'on", dun: "d'un", daccord: "d'accord",
    ten: "t'en", mas: "m'as",
  };

  const COLLES_APRES_SUJET = {
    ma: "m'a", ta: "t'a", tas: "t'as", las: "l'as",
    na: "n'a", lai: "l'ai", men: "m'en", sen: "s'en",
  };

  // Déterminants qui imposent le pluriel au mot suivant.
  const DET_PLURIEL = new Set(['les', 'des', 'ces', 'mes', 'tes', 'ses',
    'nos', 'vos', 'leurs', 'aux', 'plusieurs', 'quelques',
    'certains', 'certaines', 'différents', 'différentes',
    'nombreux', 'nombreuses']);

  function elisionManquante(mot, gauche) {
    const bas = mot.toLowerCase();
    if (COLLES[bas]) return COLLES[bas];
    if (COLLES_APRES_SUJET[bas] && SUJETS[apresApostrophe(gauche)] !== undefined) {
      return COLLES_APRES_SUJET[bas];
    }
    return null;
  }

  /* ---------- Conjugaison ---------- */

  // Découpe « t'est » en préfixe « t' » et corps « est ».
  function decouperElision(mot) {
    const m = mot.match(/^([\p{L}]{1,6})['’](.+)$/u);
    if (!m || !ELISIONS.has(m[1].toLowerCase())) return null;
    return { prefixe: m[1], corps: m[2] };
  }

  // À quelle personne le verbe doit-il être ? Deux sources possibles :
  // un pronom sujet, ou un groupe nominal pluriel (« les enfants mange »).
  function personneDuSujet(jetons, mot) {
    const d = decouperElision(mot);
    if (d && d.prefixe.toLowerCase() === 'j') return 0; // « j'ai » : sujet = je

    const g1 = jetons.length >= 2 ? jetons[jetons.length - 2].mot.toLowerCase() : '';
    if (!g1) return undefined;

    const p = SUJETS[apresApostrophe(g1)];
    if (p !== undefined) return p;

    // « les enfants mange » → sujet pluriel, donc 3e personne du pluriel.
    if (DET_PLURIEL.has(g1)) return undefined;       // « les » n'est pas un nom
    if (!/[sx]$/.test(g1)) return undefined;
    const g2 = jetons.length >= 3 ? jetons[jetons.length - 3].mot.toLowerCase() : '';
    return DET_PLURIEL.has(g2) ? 5 : undefined;
  }

  function conjuguer(mot, personne) {
    if (!VERBES || personne === undefined) return null;

    // « tu t'est » : le verbe est caché derrière l'apostrophe. On l'en sort,
    // on le corrige, puis on recolle le préfixe.
    const d = decouperElision(mot);
    const bas = (d ? d.corps : mot).toLowerCase();
    // derrière une apostrophe le verbe peut tenir en une lettre : « m'a »
    if (bas.length < (d ? 1 : 2) || /['’-]/.test(bas)) return null;
    if (!d && CLITIQUES.has(bas)) return null;   // pas encore le verbe

    const recoller = (f) => (d ? d.prefixe + "'" + f : f);
    const codes = FORMES.get(bas);

    // Cas 1 — le mot est une forme connue. On sait de quel verbe et de quel
    // temps il s'agit : la bonne forme se lit directement dans la table,
    // même si elle ne ressemble pas du tout (« nous mange » → « mangeons »).
    if (codes) {
      for (const c of codes) if (c % 10 === personne) return null; // déjà correct
      let meilleur = null, meilleurVerbe = Infinity;
      for (const c of codes) {
        const v = Math.floor(c / 100), t = Math.floor(c / 10) % 10;
        const cible = (VERBES[v]?.[t]?.[personne] || '').split('|')[0];
        if (cible && v < meilleurVerbe) { meilleurVerbe = v; meilleur = cible; }
      }
      return meilleur ? recoller(meilleur) : null;
    }

    // Sur un mot élidé, on s'arrête ici : « l'ordinateur » n'est pas un verbe,
    // et une recherche par ressemblance le détruirait.
    if (d) return null;

    // Cas 2 — le mot n'est une forme de rien du tout (« peu », « pouver ») :
    // on cherche la plus proche parmi celles qui vont avec ce sujet.
    const max = bas.length <= 4 ? 1 : 2;
    // Un mot qui existe en français (« celle », « morte », « plaisir ») ne
    // peut être que COMPLÉTÉ : « peu » → « peux ».
    // Contre-exemple bloqué : « vous celle » → « vous collez ».
    const vraiMot = RANG && RANG.has(bas);
    let meilleur = null, best = Infinity;
    for (let v = 0; v < VERBES.length; v++) {
      for (let t = 0; t < VERBES[v].length; t++) {
        const brut = VERBES[v][t][personne];
        if (!brut) continue;
        for (const c of brut.split('|')) {
          if (!c || c[0] !== bas[0]) continue;            // même initiale : garde-fou
          if (vraiMot && !c.startsWith(bas)) continue;
          if (Math.abs(c.length - bas.length) > max) continue;
          const d2 = distance(bas, c, max);
          if (d2 > max) continue;
          let cout = d2;
          if (c.startsWith(bas)) cout -= POIDS.tronque;
          const note = cout * POIDS.faute + Math.log2(v + 2) * POIDS.freq;
          if (note < best) { best = note; meilleur = c; }
        }
      }
    }
    return meilleur;
  }

  // Après un auxiliaire, le verbe se met au participe passé :
  // « il a manger » → « il a mangé », « tu t'es dis » → « tu t'es dit ».
  function participePasse(mot, jetons) {
    if (!VERBES || !PARTICIPES) return null;
    const g1 = jetons.length >= 2 ? jetons[jetons.length - 2].mot.toLowerCase() : '';
    if (!AUXILIAIRES.has(apresApostrophe(g1))) return null;
    if (decouperElision(mot)) return null;      // « il a l'air » : on ne touche pas

    const bas = mot.toLowerCase();

    // Infinitif écrit à la place du participe : « il a manger ».
    const vInf = INFINITIFS.get(bas);
    if (vInf !== undefined) {
      const p = PARTICIPES[vInf];
      return p && p !== bas ? p : null;
    }

    // Verbe conjugué à la place du participe : « il a dis » → « dit ».
    const codes = FORMES.get(bas);
    if (!codes) return null;
    let meilleur = null, meilleurVerbe = Infinity;
    for (const c of codes) {
      const v = Math.floor(c / 100);
      const p = PARTICIPES[v];
      if (!p) continue;
      if (p === bas) return null;                       // c'est déjà le participe
      // Garde-fou : le participe doit ressembler au mot tapé.
      // Contre-exemple bloqué : « il est content » → « il est conté ».
      if (distance(bas, p, 2) > 2) continue;
      if (v < meilleurVerbe) { meilleurVerbe = v; meilleur = p; }
    }
    return meilleur;
  }

  /* ---------- Accord en nombre ---------- */

  // « les voiture » → « les voitures ».
  function pluriel(mot, jetons) {
    if (!RANG) return null;
    const g1 = jetons.length >= 2 ? jetons[jetons.length - 2].mot.toLowerCase() : '';
    if (!DET_PLURIEL.has(g1)) return null;

    const bas = mot.toLowerCase();
    if (mot[0] !== mot[0].toLowerCase()) return null;   // nom propre
    if (/[sxz]$/.test(bas)) return null;                // déjà au pluriel
    if (INFINITIFS && INFINITIFS.has(bas)) return null; // « je vais les voir »

    // « les » est aussi un pronom complément : « je les mange » est correct.
    // On refuse donc si un sujet précède, ou si le mot est un verbe conjugué.
    if (g1 === 'les') {
      const g2 = jetons.length >= 3 ? jetons[jetons.length - 3].mot.toLowerCase() : '';
      if (SUJETS[apresApostrophe(g2)] !== undefined) return null;
      if (['qui', 'que', 'ne', "n'", 'y', 'on'].includes(g2)) return null;
      if (FORMES && FORMES.has(bas)) return null;
    }

    if (!RANG.has(bas)) return null;   // mot inconnu : au correcteur d'agir d'abord
    const pl = bas + 's';
    return RANG.has(pl) ? pl : null;
  }

  /* =========================================================
     6 quater. ÉCRITURE SMS : « jlai » → « je l'ai »

     Décomposition plutôt qu'énumération : un « j » collé, éventuellement
     un pronom, puis une forme verbale de la 1ʳᵉ personne. Couvre toute la
     famille — jsuis, jvais, jpeux, jtaime, jmappelle, jnai, jlavais…
     ========================================================= */

  // Ce qui peut se glisser entre « je » et le verbe.
  const CLITIQUES_SMS = {
    l: "l'", m: "m'", t: "t'", n: "n'", s: "s'",
    le: 'le', la: 'la', les: 'les', lui: 'lui', leur: 'leur',
    me: 'me', te: 'te', se: 'se', y: 'y', en: 'en',
    nous: 'nous', vous: 'vous', ne: 'ne',
  };

  const VOYELLE = /^[aeiouyéèêëàâîïôûù]/;

  // Assemblage avec gestion des apostrophes : « je » → « j' » devant une
  // voyelle, pronom élidé collé au mot suivant.
  function assembler(morceaux) {
    if (morceaux.length > 1 && VOYELLE.test(morceaux[1])) morceaux[0] = "j'";
    let s = '';
    for (const m of morceaux) {
      if (!s) s = m;
      else if (s.endsWith("'")) s += m;
      else s += ' ' + m;
    }
    return s;
  }

  function estFormeJe(f) {
    const codes = FORMES && FORMES.get(f);
    if (!codes) return false;
    for (const c of codes) if (c % 10 === 0) return true; // personne 0 = « je »
    return false;
  }

  // Rend la forme « je » du même verbe et du même temps.
  function versJe(f) {
    const codes = FORMES && FORMES.get(f);
    if (!codes) return null;
    let meilleur = null, minV = Infinity;
    for (const c of codes) {
      const v = Math.floor(c / 100), t = Math.floor(c / 10) % 10;
      if (v >= minV) continue;
      const cible = ((VERBES[v] && VERBES[v][t] && VERBES[v][t][0]) || '').split('|')[0];
      if (cible) { minV = v; meilleur = cible; }
    }
    return meilleur;
  }

  function sms(mot) {
    if (!FORMES || !RANG) return null;

    const bas = mot.toLowerCase();
    if (bas.length < 2 || bas[0] !== 'j') return null;
    if (/['’-]/.test(bas)) return null;
    if (RANG.has(bas)) return null;                   // vrai mot : on n'y touche pas
    // Toute forme conjuguée connue est intouchable, sinon « joignais » se
    // découpe en « j » + « oignais » (verbe oindre) → « j'oignais ».
    if (FORMES.has(bas)) return null;
    if (INFINITIFS && INFINITIFS.has(bas)) return null;
    if (NOMS.has(bas) || PERSO.has(bas)) return null;

    const reste = bas.slice(1);

    // « jsuis », « jai », « jpeux » : directement une forme de « je »
    if (estFormeJe(reste)) return assembler(['je', reste]);

    // « javait » : forme d'un autre sujet collée au j.
    // On sait de quel verbe et de quel temps il s'agit, donc on remet
    // simplement la 1ʳᵉ personne : « j'avais ».
    const rectifie = versJe(reste);
    if (rectifie) return assembler(['je', rectifie]);

    // « jte », « jlui », « jme » : juste un pronom
    if (CLITIQUES_SMS[reste]) return assembler(['je', CLITIQUES_SMS[reste]]);

    // « jlai », « jtaime », « jnai » : pronom + verbe
    for (let n = 1; n <= 4 && n < reste.length; n++) {
      const c = CLITIQUES_SMS[reste.slice(0, n)];
      if (!c) continue;
      if (estFormeJe(reste.slice(n))) return assembler(['je', c, reste.slice(n)]);
    }
    return null;
  }

  /* =========================================================
     6 quinquies. ESPACE MAL PLACÉE

     « salut comme nça va » : la barre d'espace est partie une lettre
     trop tôt. Le mot « nça » n'existe pas — on essaie donc de déplacer
     la frontière entre les deux mots, et on ne garde le résultat que si
     les DEUX morceaux deviennent de vrais mots.
     ========================================================= */

  // Le mot est-il connu tel quel ?
  function motConnu(m) {
    const b = m.toLowerCase();
    return (RANG && RANG.has(b)) || (FORMES && FORMES.has(b))
        || (INFINITIFS && INFINITIFS.has(b)) || NOMS.has(b) || PERSO.has(b);
  }

  // Rend la version correcte d'un morceau de mot, ou null si on n'y arrive pas.
  // Réparations autorisées, et rien d'autre :
  //   - le mot est déjà bon
  //   - il lui manque un accent ou une cédille : « ca » → « ça » (droite seulement)
  //   - il lui manque une lettre À LA FIN : « commen » → « comment »
  //   - c'est un verbe mal accordé et on connaît le sujet : « fai » → « fais »
  function reparerMorceau(m, personne, accents) {
    if (!m) return null;

    // Si le morceau de gauche est un pronom sujet, le morceau de droite est
    // un verbe : on l'accorde directement, c'est bien plus sûr qu'une
    // ressemblance de lettres.
    if (personne !== undefined) {
      const c = conjuguer(m, personne);
      if (c) return c;
    }

    if (motConnu(m)) return m;

    // Réservé au morceau de droite. À gauche, une lettre vient d'être
    // ajoutée depuis le mot suivant : enchaîner sur un changement d'accent
    // fabrique des mots. Contre-exemple bloqué : « ne » + « s » → « nés ».
    if (accents) {
      const i = ACCENTS.get(nu(m));
      if (i !== undefined) return MOTS[i];
    }

    // Une lettre manquante à la fin, et une seule : « commen » → « comment ».
    // La longueur minimale évite qu'un fragment ne devienne un mot :
    // « cel » → « cela », « ivr » → « ivre ».
    if (m.length >= 4) {
      const f = corriger(m);
      if (f && f.startsWith(m) && f.length - m.length <= 1) return f;
    }
    return null;
  }

  function espaceMalPlacee(jetons) {
    if (!MOTS || jetons.length < 2) return null;

    const courant = jetons[jetons.length - 1].mot.toLowerCase();
    const avant = jetons[jetons.length - 2].mot.toLowerCase();

    // Si le mot courant existe, on ne touche à rien — y compris pour les
    // mots rares : « il » finissant par « l », « il lira » se relit
    // « il ira », ce qui coûte plus que le gain espéré.
    if (motConnu(courant)) return null;

    if (courant.length < 2 || avant.length < 1) return null;
    if (/[\d@_/\\'’-]/.test(courant + avant)) return null;

    // 1. L'espace est partie trop tôt : « comme nça » → « comment ça »,
    //    « t ufai » → « tu fais »
    for (let k = 1; k <= 2 && k < courant.length; k++) {
      const bout = courant.slice(0, k);
      const suite = courant.slice(k);

      // On essaie les découpages du plus sûr au plus spéculatif, et plus la
      // gauche est spéculative, plus on exige de la droite.
      let gauche = null, exigeant = false;

      if (motConnu(avant) && avant.endsWith(bout)) {
        // Lettre déjà présente : le mot de gauche a été corrigé au coup
        // précédent. « chat » + « t » se relit « chat ».
        gauche = avant;
      } else if (motConnu(avant + bout)) {
        gauche = avant + bout;                       // « enfant » + « s »
      } else {
        const complete = reparerMorceau(avant + bout);
        if (complete) {
          gauche = complete;                         // « commen » → « comment »
        } else if (avant.length > k) {
          // Dernier recours : la correction précédente a ajouté une lettre
          // à remplacer — « voi » corrigé en « voir », puis « voir » + « t »
          // à relire « voit ». Spéculatif : la droite doit tomber juste
          // sans aucune retouche.
          const essai = avant.slice(0, -1) + bout;
          if (essai.length >= 3 && motConnu(essai)) { gauche = essai; exigeant = true; }
        }
      }
      if (!gauche) continue;

      const droite = exigeant
        ? (motConnu(suite) ? suite : null)
        : reparerMorceau(suite, SUJETS[gauche], true);
      if (droite) return gauche + ' ' + droite;
    }

    // 2. L'espace est partie trop tard : « commentç a » → « comment ça »
    for (let k = 1; k <= 2 && k < avant.length; k++) {
      const gauche = avant.slice(0, -k);
      if (!motConnu(gauche)) continue;
      const droite = reparerMorceau(avant.slice(-k) + courant, SUJETS[gauche], true);
      if (droite) return gauche + ' ' + droite;
    }

    // 3. Espace en trop au milieu d'un mot : « comme nt » → « comment »
    const colle = avant + courant;
    if (colle.length <= 20 && motConnu(colle)) return colle;

    return null;
  }

  // Un mot qui commence par une majuscule au milieu d'une phrase est
  // probablement un nom propre : on n'y touche pas.
  function estNomPropre(mot, texteAvant) {
    const p = mot[0];
    if (p !== p.toUpperCase() || p === p.toLowerCase()) return false;
    return !/(^|[.!?…]["'»)\s]*)\s*$/.test(texteAvant);
  }

  function memeCasse(original, nouveau) {
    const p = original[0];
    if (p === p.toUpperCase() && p !== p.toLowerCase()) {
      return nouveau[0].toUpperCase() + nouveau.slice(1);
    }
    return nouveau;
  }

  /* =========================================================
     7. BARRE FLOTTANTE
     Construite dans un « shadow DOM » : le CSS de la page
     visitée ne peut pas la déformer, et le nôtre ne déborde pas.
     ========================================================= */

  let hote = null, ombre = null, barre = null;
  let propositionsAffichees = [];
  let derniereCorrection = null; // pour le « annuler »

  const CSS = `
    :host { all: initial; }
    .barre {
      display: flex; align-items: stretch;
      font: 500 13.5px/1 -apple-system, "Segoe UI", Roboto, system-ui, sans-serif;
      background: rgba(255,255,255,.86);
      -webkit-backdrop-filter: saturate(180%) blur(14px);
      backdrop-filter: saturate(180%) blur(14px);
      border: .5px solid rgba(0,0,0,.14);
      border-radius: 11px;
      box-shadow: 0 6px 22px rgba(0,0,0,.16), 0 1px 2px rgba(0,0,0,.08);
      overflow: hidden;
      user-select: none;
      max-width: 92vw;
    }
    .case {
      appearance: none; border: 0; background: transparent; cursor: pointer;
      font: inherit; color: #101014;
      padding: 9px 15px; white-space: nowrap;
      max-width: 30vw; overflow: hidden; text-overflow: ellipsis;
    }
    .case + .case { border-left: .5px solid rgba(0,0,0,.12); }
    .case:hover, .case.vise { background: rgba(0,0,0,.06); }
    .case:focus-visible { outline: 2px solid #0a7cff; outline-offset: -2px; }
    .case .tab {
      font-size: 10px; opacity: .45; margin-left: 7px; letter-spacing: .04em;
    }
    .annule { color: #0a7cff; }
    .annule b { font-weight: 600; }
    .toujours { opacity: .6; font-size: 12.5px; }
    .toujours:hover { opacity: 1; }
    @media (prefers-color-scheme: dark) {
      .barre { background: rgba(38,38,42,.9); border-color: rgba(255,255,255,.14);
               box-shadow: 0 6px 22px rgba(0,0,0,.5); }
      .case { color: #f2f2f7; }
      .case + .case { border-left-color: rgba(255,255,255,.14); }
      .case:hover, .case.vise { background: rgba(255,255,255,.1); }
      .annule { color: #4da3ff; }
    }
    @media (prefers-reduced-motion: no-preference) {
      .barre { animation: pop .12s ease-out; }
      @keyframes pop { from { opacity: 0; transform: translateY(3px); } }
    }
  `;

  function creerBarre() {
    if (hote) return;
    hote = document.createElement('div');
    hote.setAttribute('data-autocorrect', '');
    hote.style.cssText =
      'all:initial;position:fixed;top:0;left:0;z-index:2147483647;display:none;';
    ombre = hote.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    barre = document.createElement('div');
    barre.className = 'barre';
    ombre.append(style, barre);
    (document.body || document.documentElement).appendChild(hote);
  }

  function masquer() {
    if (hote) hote.style.display = 'none';
    propositionsAffichees = [];
  }

  // Place la barre juste au-dessus du curseur (ou du champ).
  function placer(ctx) {
    let r = null;
    if (ctx.type === 'ce') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const rects = sel.getRangeAt(0).getClientRects();
        r = rects.length ? rects[0] : sel.getRangeAt(0).getBoundingClientRect();
      }
    }
    if (!r || (!r.width && !r.height)) r = ctx.el.getBoundingClientRect();
    if (!r.height && !r.width) return false;

    hote.style.display = 'block';
    const h = barre.offsetHeight || 34;
    const l = barre.offsetWidth || 180;

    let x = Math.max(6, Math.min(r.left, window.innerWidth - l - 6));
    let y = r.top - h - 7;
    if (y < 6) y = Math.min(r.bottom + 7, window.innerHeight - h - 6); // sinon en dessous

    hote.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    return true;
  }

  function afficher(ctx, mots) {
    if (!mots.length) return masquer();
    creerBarre();
    propositionsAffichees = mots;
    derniereCorrection = null;
    barre.textContent = '';
    mots.forEach((m, i) => {
      const b = document.createElement('button');
      b.className = 'case' + (i === 0 ? ' vise' : '');
      b.textContent = m;
      if (i === 0) {
        const t = document.createElement('span');
        t.className = 'tab';
        t.textContent = '⇥';
        b.appendChild(t);
      }
      b.addEventListener('mousedown', (e) => {
        e.preventDefault(); // ne pas perdre le focus du champ
        accepter(m);
      });
      barre.appendChild(b);
    });
    placer(ctx);
  }

  function afficherAnnulation(ctx, original) {
    creerBarre();
    propositionsAffichees = [];
    barre.textContent = '';

    // Annuler une fois
    const b = document.createElement('button');
    b.className = 'case annule';
    b.innerHTML = '↩\u00A0 garder «\u00A0<b></b>\u00A0»';
    b.querySelector('b').textContent = original;
    b.addEventListener('mousedown', (e) => { e.preventDefault(); annuler(); });
    barre.appendChild(b);

    // Annuler et ne plus jamais corriger ce mot.
    // Évite d'avoir à ouvrir les réglages pour chaque pseudo ou mot de jeu.
    if (/^[\p{L}\p{M}-]{2,}$/u.test(original)) {
      const t = document.createElement('button');
      t.className = 'case toujours';
      t.textContent = 'toujours';
      t.title = 'Ne plus jamais corriger « ' + original + ' »';
      t.addEventListener('mousedown', (e) => {
        e.preventDefault();
        protegerMot(original);
        annuler();
      });
      barre.appendChild(t);
    }

    placer(ctx);
    setTimeout(() => { if (derniereCorrection) masquer(); }, 5000);
  }

  // Ajoute le mot à la liste d'exclusion.
  function protegerMot(mot) {
    const bas = mot.toLowerCase();
    if (PERSO.has(bas)) return;
    PERSO.add(bas);
    chrome.storage.local.get({ perso: [] }, (v) => {
      const liste = v.perso || [];
      if (!liste.includes(bas)) chrome.storage.local.set({ perso: [...liste, bas] });
    });
  }

  /* =========================================================
     8. ACTIONS ET ÉVÉNEMENTS
     ========================================================= */

  // Retrouve le champ réellement focalisé.
  // Attention : quand un site utilise un « shadow DOM » (très courant dans les
  // applis modernes), document.activeElement renvoie le composant englobant et
  // non le champ à l'intérieur. Il faut donc descendre couche par couche.
  function champActif() {
    let el = document.activeElement;
    let garde = 0;
    while (el && el.shadowRoot && el.shadowRoot.activeElement && garde++ < 10) {
      el = el.shadowRoot.activeElement;
    }
    return el && estEditable(el) ? el : null;
  }

  // Insère une proposition à la place du mot en cours (touche Tab ou clic).
  function accepter(mot) {
    const el = champActif();
    if (!el) return;
    const ctx = contexte(el);
    if (!ctx) return;
    const { mot: courant, debut } = motCourant(ctx);
    remplacer(ctx, debut, ctx.pos, memeCasse(courant || mot, mot) + ' ');
    masquer();
  }

  function annuler() {
    const c = derniereCorrection;
    if (!c) return;
    const el = champActif();
    if (!el) return;
    const ctx = contexte(el);
    if (!ctx) return;
    const fin = ctx.pos;
    const debut = fin - c.corrige.length - 1; // le mot + l'espace
    if (debut < 0) return;
    if (ctx.texte.slice(debut, fin) !== c.corrige + ' ') return;
    remplacer(ctx, debut, fin, c.original + ' ');
    derniereCorrection = null;
    masquer();
  }

  // Mise à jour des propositions après chaque frappe.
  let minuteur = null;
  function rafraichir() {
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      if (!cfg.actif || !cfg.suggestions) return masquer();
      const el = champActif();
      if (!el) return masquer();
      const ctx = contexte(el);
      if (!ctx) return masquer();
      const { mot, debut } = motCourant(ctx);
      if (mot && mot.length < 2) return masquer();
      const mots = suggestions(mot, motPrecedent(ctx, debut));
      afficher(ctx, mots);
    }, 30);
  }

  const DECLENCHEURS = new Set([' ', '.', ',', '!', '?', ';', ':']);

  function surTouche(e) {
    if (!cfg.actif || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = champActif();
    if (!el) return;
    // Cas d'un champ déjà focalisé à l'ouverture de la page (jeux, messageries) :
    // aucun événement `focusin` n'a eu lieu, on charge le dictionnaire ici.
    if (!MOTS) { chargerDico().then(rafraichir); return; }

    // Tab : accepter la première proposition
    if (e.key === 'Tab' && propositionsAffichees.length && hote?.style.display !== 'none') {
      e.preventDefault();
      e.stopPropagation();
      accepter(propositionsAffichees[0]);
      return;
    }

    if (e.key === 'Escape') return masquer();

    // Retour arrière juste après une correction : on revient au mot d'origine
    if (e.key === 'Backspace' && derniereCorrection) {
      e.preventDefault();
      annuler();
      return;
    }

    // Espace, ponctuation ou Entrée : c'est le moment de corriger.
    // Entrée compte, car dans un chat on envoie souvent sans espace final.
    const envoi = e.key === 'Enter';
    if (cfg.correction && (envoi || DECLENCHEURS.has(e.key))) {
      const ctx = contexte(el);
      if (!ctx) return;
      const { mot, debut } = motCourant(ctx);
      if (!mot) return;

      // Le mot ferme-t-il la phrase ? (Entrée ou ponctuation forte)
      const fin = envoi || e.key !== ' ';
      const avant = ctx.texte.slice(0, debut);

      let source = mot, depart = debut, cible = null;
      const jetons = derniersMots(ctx, 4);
      const gauche = motPrecedent(ctx, debut);

      // -- 1. Règles de l'utilisateur et paires fautives : priorité absolue.
      //    On teste les 3 derniers mots, puis 2, puis 1.
      for (let n = Math.min(3, jetons.length); n >= 1 && !cible; n--) {
        const bloc = jetons.slice(-n);
        const cle = bloc.map((t) => t.mot.toLowerCase()).join(' ');
        let val = REGLES[cle] !== undefined ? REGLES[cle] : PAIRES[cle];
        // Diminutifs de jeux : « valo » → « Valorant ». Sur un seul mot,
        // et jamais sur un mot de la liste d'exclusion.
        if (val === undefined && n === 1 && !PERSO.has(cle)) val = DIMINUTIFS[cle];
        if (val) {
          cible = val;
          depart = bloc[0].debut;
          source = ctx.texte.slice(depart, ctx.pos);
        }
      }

      // -- 2. Apostrophe manquante : « mas » → « m'as », « cest » → « c'est ».
      //    Le résultat repasse ensuite par la conjugaison, ce qui permet à
      //    « tu ma dit » de devenir « tu m'as dit » en une seule fois.
      if (!cible) {
        const restaure = elisionManquante(mot, gauche);
        if (restaure) {
          cible = restaure;
          if (cfg.conjugaison) {
            const mieux = conjuguer(restaure, personneDuSujet(jetons, restaure));
            if (mieux) cible = mieux;
          }
        }
      }

      // -- 3. Petits mots à contexte : ou/où, la/là, a/à…
      if (!cible && cfg.homophones) {
        cible = homophone(mot, gauche, enDebutDePhrase(avant), fin);
      }

      // -- 4. Écriture SMS : « jlai » → « je l'ai »
      if (!cible) cible = sms(mot);

      // -- 5. Espace mal placée : « comme nça » → « comment ça »
      //    Placée AVANT la conjugaison : deux vrais mots obtenus en
      //    déplaçant la frontière valent mieux qu'une ressemblance de
      //    lettres. Dans l'autre ordre : « vou spouvez » → « vous sauvez ».
      if (!cible) {
        const recolle = espaceMalPlacee(jetons);
        if (recolle) {
          cible = recolle;
          depart = jetons[jetons.length - 2].debut;
          source = ctx.texte.slice(depart, ctx.pos);
        }
      }

      // -- 6. Conjugaison, puis participe passé après un auxiliaire.
      if (!cible && cfg.conjugaison) {
        cible = conjuguer(mot, personneDuSujet(jetons, mot))
             || participePasse(mot, jetons);
      }

      // -- 7. Accord en nombre : « les voiture » → « les voitures ».
      if (!cible && cfg.pluriel) cible = pluriel(mot, jetons);

      // -- 8. Fautes de frappe et accents.
      if (!cible) {
        // « j'essaie » ne figure dans aucun dictionnaire : sans découpage, le
        // correcteur le remplace par « essaie ». Seule la partie qui suit
        // l'apostrophe est examinée.
        let corps = mot, depCorps = debut;
        const el2 = mot.match(/^([\p{L}]{1,6})['’](.+)$/u);
        if (el2 && ELISIONS.has(el2[1].toLowerCase())) {
          corps = el2[2];
          depCorps = debut + el2[1].length + 1;
        } else if (el2) {
          return; // apostrophe inhabituelle : on ne touche à rien
        }

        // 2 lettres suffisent : « ca » → « ça ». C'est `corriger()` qui
        // décide ensuite ce qu'il s'autorise selon la longueur.
        if (corps.length < 2) return;
        if (estNomPropre(corps, avant)) return;
        const trouve = corriger(corps);
        if (trouve) {
          // « les voitue » → « voiture » → puis l'accord : « voitures »
          const pl = cfg.pluriel ? pluriel(trouve, jetons) : null;
          cible = pl || trouve;
          source = corps;
          depart = depCorps;
        }
      }

      if (!cible) return;
      const remplacement = memeCasse(source, cible);
      if (remplacement === source) return;

      // Sur Entrée on ne bloque rien : on corrige, puis le message part
      // normalement avec le mot corrigé.
      if (!envoi) {
        e.preventDefault();
        e.stopPropagation();
      }
      remplacer(ctx, depart, ctx.pos, remplacement + (envoi ? '' : e.key));

      if (envoi) { masquer(); return; }

      derniereCorrection = { original: source, corrige: remplacement };
      const ctx2 = contexte(el);
      if (ctx2) afficherAnnulation(ctx2, source);
      return;
    }

    derniereCorrection = null;
  }

  document.addEventListener('focusin', (e) => {
    if (!cfg.actif) return;
    if (!estEditable(e.target)) return masquer();
    chargerDico().then(rafraichir);
  }, true);

  document.addEventListener('focusout', () => setTimeout(() => {
    if (!champActif()) masquer();
  }, 60), true);

  document.addEventListener('input', rafraichir, true);
  document.addEventListener('click', rafraichir, true);
  document.addEventListener('keydown', surTouche, true);
  document.addEventListener('keyup', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) rafraichir();
  }, true);

  window.addEventListener('scroll', masquer, true);
  window.addEventListener('resize', masquer);

  // Diagnostic : la fenêtre de l'extension interroge la page.
  chrome.runtime.onMessage.addListener((msg, exp, repondre) => {
    if (msg?.type !== 'ping') return;
    repondre({
      vivant: true,
      mots: MOTS ? MOTS.length : 0,
      champ: !!champActif(),
      cadre: window.top !== window ? 'iframe' : 'page',
    });
    return true;
  });
})();
