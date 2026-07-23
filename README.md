# AutoCorrect

Des propositions de mots et une correction automatique à l'espace, dans n'importe
quel champ de texte du navigateur — comme sur un téléphone.

---

## 1. Installation (2 minutes)

1. Ouvrir Chrome à l'adresse **`chrome://extensions`**
2. En haut à droite, active **Mode développeur**
3. Cliquer sur **Charger l'extension non empaquetée**
4. Sélectionner le dossier **`autocorrect`** (celui qui contient `manifest.json`)
5. L'icône de l'extension apparaît dans la barre d'outils

Pour un essai immédiat : icône de l'extension, puis **Ouvrir la page d'essai**.

> Après toute modification d'un fichier : retour sur `chrome://extensions`, clic
> sur la flèche ↻ de l'extension, **puis rechargement de la page ouverte** (F5).
> Les deux étapes sont nécessaires : le ↻ recharge l'extension, le F5 réinjecte
> le script dans la page.

### Vérifier quelle version tourne vraiment

La bande en haut de la fenêtre de l'extension affiche :

> **Version 2.0 active ici · 32 037 mots**

Si le numéro ne correspond pas à celui du `manifest.json`, c'est l'ancienne version
qui tourne : refaire ↻ puis F5. Une bande orange (« Inactif sur cette page »)
signale que le script n'a pas été injecté ; recharger la page.

---

## 2. Utilisation

| Action | Résultat |
|---|---|
| Saisie de 2 lettres ou plus | Une barre propose 3 mots au-dessus du curseur |
| <kbd>Tab</kbd> | Insère la première proposition |
| Clic sur une proposition | L'insère aussi |
| <kbd>Espace</kbd> ou `. , ! ? ; :` | Corrige le mot qui vient d'être tapé |
| <kbd>Retour arrière</kbd> juste après | Rétablit le mot d'origine |
| <kbd>Échap</kbd> | Masque la barre |

Trois interrupteurs dans la fenêtre de l'extension : tout activer/désactiver,
les propositions seules, la correction seule.

---

## 3. Ce que contient chaque fichier

| Fichier | Rôle |
|---|---|
| `manifest.json` | La carte d'identité de l'extension : nom, permissions, fichiers à charger. Chrome commence toujours par lire celui-là. |
| `content.js` | **Le cœur.** Injecté dans chaque page web. Lit le champ de texte, calcule les propositions, corrige, dessine la barre. |
| `dico.txt` | 32 000 mots français, un par ligne, **triés du plus fréquent au plus rare**. C'est cet ordre qui fait que « bonjour » est proposé avant « bonjonnière ». |
| `conj.txt` | La conjugaison des 1 200 verbes les plus courants : une ligne par verbe, cinq temps, six personnes. |
| `background.js` | Petit filet de sécurité : renvoie le dictionnaire si `content.js` n'arrive pas à le lire seul. |
| `popup.html` / `popup.js` | La fenêtre qui s'ouvre au clic sur l'icône. |
| `options.html` / `options.js` | La page **Mes mots** : raccourcis et exclusions. |
| `essai.html` | Page de test intégrée. |
| `icones/` | Les icônes. |

---

## 4. Comment ça corrige, en trois étapes

Dans `content.js`, fonction `corriger()` :

1. **Le mot existe déjà ?** → on ne touche à rien.
2. **Les accents manquent ?** On compare sans accents. `tres` trouve `très`,
   `eleve` trouve `élève`. C'est la faute n°1 en français, donc elle passe en premier.
3. **Sinon, faute de frappe.** On mesure la « distance » entre le mot saisi et les
   12 000 mots les plus courants : une lettre en trop, manquante, fausse, ou deux
   lettres inversées. Puis chaque candidat reçoit une **note** qui combine le nombre
   de fautes et la rareté du mot — avec un bonus important si le candidat *prolonge*
   le mot saisi. À la frappe rapide, un mot est bien plus souvent tronqué que
   rallongé : `commen` donne donc `comment` et non `comme`, pourtant plus fréquent.
   `porbleme` → `problème`, `beacoup` → `beaucoup`, `maintenan` → `maintenant`.

Trois garde-fous :
- un mot commençant par une majuscule au milieu d'une phrase est traité comme un nom
  propre (**Kevyn** ne devient pas « Kevin ») ;
- sur un mot de 3 lettres, seul le prolongement est accepté (`sui` → `suis`, mais
  `slt` reste `slt`) ;
- l'argot de chat (`mdr`, `tkt`, `wesh`, `bcp`, `jsp`, `ptdr`…) est dans le
  dictionnaire, donc jamais corrigé.

---

## 5. Mes mots : les raccourcis

Icône de l'extension puis **Mes mots**. À gauche la saisie, à droite le résultat
attendu :

| Saisie | Résultat |
|---|---|
| `slt` | `salut` |
| `cv` | `ça va ?` |
| `bnj tlm` | `bonjour tout le monde` |

Le raccourci se déclenche à l'espace, à la ponctuation ou à l'envoi. Il peut faire
plusieurs mots. La majuscule est respectée (`Cv` → `Ça va ?`). Les règles sont
sauvegardées dans le navigateur et **passent avant tout le reste** : même un mot
présent au dictionnaire est remplacé si une règle le vise.

Les raccourcis apparaissent aussi dans la barre de propositions : `cv` fait
proposer `ça va ?`.

### Ne jamais corriger

Deuxième section de la même page. Les pseudos, noms de jeux et marques n'existent
dans aucun dictionnaire français, donc sans protection ils se font massacrer :
`discord` devient `discours`, `twitch` devient `triche`.

Une liste est intégrée : les services (Discord, Twitch, YouTube, Spotify,
Snapchat, Steam, Vinted, GitHub, Netflix…), une soixantaine de jeux
(Valorant, Fortnite, Minecraft, Roblox, Genshin, Skyrim, Zelda, Diablo, Terraria,
Palworld, Tarkov, Valheim, FNAF, GMod…) et le vocabulaire de jeu et de chat
(`skin`, `stream`, `noob`, `lag`, `afk`, `loot`, `spawn`, `emote`, `modo`,
`tryhard`, `gameplay`…).

### Les diminutifs se déplient

| Saisie | Résultat | | Saisie | Résultat |
|---|---|---|---|---|
| `valo` | Valorant | | `r6` | Rainbow Six |
| `fn` | Fortnite | | `cod` | Call of Duty |
| `mc` | Minecraft | | `tft` | Teamfight Tactics |
| `botw` | Breath of the Wild | | `tf2` | Team Fortress 2 |
| `yt` | YouTube | | `insta` | Instagram |

Les sigles qui *sont* déjà le nom courant (`fnaf`, `gmod`, `pubg`, `dbd`) sont
seulement protégés, pas dépliés — personne n'écrit « Five Nights at Freddy's ».

Un diminutif placé dans **Ne jamais corriger** n'est plus déplié. Le bouton
**toujours** fait la même chose en un clic.

**Le plus simple : le bouton « toujours ».** Quand un mot est corrigé à tort,
la barre propose deux actions :

> ↩ garder « skins »  ·  **toujours**

`garder` annule cette fois-ci. **`toujours`** annule *et* ajoute le mot à la liste
d'exclusion, définitivement, sans passer par les réglages. La liste reste modifiable
depuis **Mes mots**.

---

## 6. Les petits mots : ou/où, la/là, a/à

Ces mots-là existent tous les deux. Aucun correcteur de fautes de frappe ne peut
les départager : il faut **regarder autour**.

À l'appui sur espace, seul ce qui précède le mot est connu — la suite n'est pas
encore saisie. Les règles s'appuient donc sur trois signaux : le mot précédent, la
position en début de phrase, et la fin de phrase (Entrée ou `.` `!` `?`).

| Saisie | Résultat | Pourquoi |
|---|---|---|
| `je vais a` | `je vais à` | après un verbe de mouvement |
| `il a` | *inchangé* | « il » est un sujet, donc « a » est le verbe |
| `a demain` | `à demain` | le verbe « a » ne peut pas ouvrir une phrase |
| `tu es ou ?` | `tu es où ?` | après « es », c'est une question de lieu |
| `toi ou moi` | *inchangé* | « ou » de choix, aucune règle ne s'applique |
| `il est la.` | `il est là.` | `la` est un article : il annonce un nom, donc il ne finit jamais une phrase |
| `c'est la vie` | *inchangé* | ici `la` est suivi d'un nom |
| `sa va` | `ça va` | paire fautive connue |

Le principe : **chaque règle est volontairement étroite**. Mieux vaut laisser passer
une faute que d'abîmer une phrase correcte. C'est pour ça que beaucoup de cas
restent inchangés — c'est voulu, pas un oubli.

L'interrupteur **Petits mots** désactive l'ensemble. Les tables `HOMOPHONES` et
`PAIRES` de `content.js` sont extensibles :

```js
'ou|où': [
  { met: 'où', gauche: ['es', 'est', 'vas', 'habites'] },  // si le mot d'avant est dans la liste
  { met: 'où', debut: true },                              // si c'est le début de la phrase
],
```
```js
const PAIRES = {
  'sa va': 'ça va',
  'jeu vais': 'je vais',   // ligne à ajouter
};
```

---

## 7. L'écriture SMS : `jlai` → `je l'ai`

Plutôt qu'une liste figée, l'extension **découpe** le mot : un `j` collé, puis
éventuellement un pronom, puis une forme verbale de la 1ʳᵉ personne. Une seule
règle couvre donc toute la famille, sans rien énumérer :

| Saisie | Résultat | | Saisie | Résultat |
|---|---|---|---|---|
| `jai` | `j'ai` | | `jtaime` | `je t'aime` |
| `jsuis` | `je suis` | | `jmappelle` | `je m'appelle` |
| `jvais` | `je vais` | | `jnai` | `je n'ai` |
| `jpeux` | `je peux` | | `jlai` | `je l'ai` |
| `jveux` | `je veux` | | `jtai` | `je t'ai` |
| `jcrois` | `je crois` | | `jlui` | `je lui` |

Et si la personne ne colle pas, elle est remise d'aplomb : `javait` → `j'avais`.

Ça marche avec les 1 200 verbes de la table, à tous les temps : `jvoulais`,
`jpensais`, `jaurai`, `jsavais` fonctionnent sans avoir été prévus un par un.

**Ce qui est protégé.** Un vrai mot français n'est jamais découpé : `jamais`,
`jeune`, `jardin`, `jouons`, `joignais`, `jetais` restent intacts. La règle ne
s'applique qu'aux suites absentes du dictionnaire et de la table de conjugaison.

**Un cas ambigu assumé.** `jlavais` peut se lire `je lavais` (le verbe laver) ou
`je l'avais`. Les deux sont du français correct et rien dans le contexte à gauche
ne permet de trancher, donc l'extension choisit la lecture la plus simple :
`je lavais`. L'autre lecture s'obtient par une règle dans **Mes mots**.

---

## 8. La conjugaison

Si le mot juste avant est un pronom sujet, on sait à quelle personne le verbe
doit être. Deux chemins, dans cet ordre :

**1. La forme tapée est un verbe connu.** On sait alors de quel verbe et de quel
temps il s'agit, donc la bonne forme se lit directement dans la table — même si
elle ne ressemble pas du tout à ce qui a été tapé :

| Saisie | Résultat |
|---|---|
| `tu mange` | `tu manges` |
| `ils mange` | `ils mangent` |
| `nous mange` | `nous mangeons` |
| `il fais` | `il fait` |

**2. La forme tapée n'existe pas.** On cherche alors, parmi toutes les formes qui
vont avec ce sujet, la plus proche : `je peu` → `je peux`, `vous pouver` → `vous pouvez`.

En prime, `il a manger` → `il a mangé` : après une forme d'*avoir*, un infinitif
en `-er` devient un participe passé.

### Le participe passé

Après un auxiliaire (*avoir* ou *être*), le verbe passe au participe :
`il a manger` → `il a mangé`, `il a dis` → `il a dit`, `tu t'es dis` → `tu t'es dit`.

Un garde-fou de ressemblance empêche les dégâts : le participe doit ressembler
à ce qui a été tapé. Sans lui, `il est content` deviendrait `il est conté`
(« content » est aussi une forme du verbe *conter*).

### Ce à quoi on ne touche pas

- après le pronom, les mots comme `me te se le la lui y en ne` ne sont pas encore
  le verbe (`je te vois`, `il y a`) ;
- `ce` n'est pas traité comme sujet, parce que `ce sont` est correct au pluriel ;
- les mots avec apostrophe (`n'ai`, `peux-tu`) sont laissés de côté ;
- quand deux formes sont valables (`je serai` futur / `je serais` conditionnel),
  aucune n'est touchée ;
- les deux orthographes des verbes en *-ayer* sont acceptées (`je paie` et `je paye`).

Une forme déjà correcte pour son sujet n'est jamais touchée : la table de
conjugaison est consultée avant toute tentative de rapprochement.

Interrupteur **Conjugaison** dans la fenêtre de l'extension pour tout couper.

### Les apostrophes

Aucun dictionnaire français ne contient les formes élidées : chez nous, **2 mots
sur 32 037** ont une apostrophe. `m'as`, `t'en`, `d'accord` sont donc invisibles,
et le correcteur les prenait pour des mots inconnus à réparer.

Deux mécanismes réglent ça :

1. **Découpage** — sur `j'essaie`, seul `essaie` est examiné ; le préfixe est
   laissé tranquille. Le verbe caché derrière l'apostrophe est même conjugué :
   `tu t'est` → `tu t'es`.
2. **Restauration** — une table rattrape les apostrophes oubliées. Elle est en
   deux parties, selon le danger :

```js
const COLLES = { cest: "c'est", mas: "m'as", jai: "j'ai" };
// la forme collée n'est pas un mot français → on corrige toujours

const COLLES_APRES_SUJET = { ma: "m'a", tas: "t'as", na: "n'a" };
// « ma » et « tas » SONT de vrais mots (« ma voiture », « un tas de sable »).
// On ne corrige que si un pronom sujet précède : « il ma » ne peut être
// qu'un « il m'a », alors que « ma voiture » reste intact.
```

Les deux se combinent : `tu ma dit` devient `tu m'as dit` — l'apostrophe est
restaurée, puis la conjugaison accorde le verbe avec « tu ».

---

## 9. L'accord en nombre

Après `les des ces mes tes ses nos vos leurs aux plusieurs quelques`, un mot au
singulier prend un `s` si son pluriel existe : `les voiture` → `les voitures`,
`des ami` → `des amis`.

Le sujet pluriel accorde aussi le verbe : `les enfant mange` → `les enfants mangent`.

### Le piège de « les »

`les` est aussi un pronom complément : `je les mange` est parfaitement correct et
ne doit surtout pas devenir `je les manges`. Trois filtres :

- si un pronom sujet précède le `les`, c'est un complément → on ne touche à rien ;
- les infinitifs sont exclus (`je vais les voir`) ;
- les formes verbales connues sont exclues (`qui les mange`).

Ce dernier filtre a un coût : les noms qui sont aussi des verbes courants ne sont
pas accordés. `les marche` reste `les marche`, parce que *marcher* est un verbe
fréquent. C'est le prix de la sécurité.

### Ce qui n'est pas géré

- l'accord des adjectifs détachés du déterminant (`les grandes voiture rouge`) :
  il faudrait suivre le pluriel dans tout le groupe ;
- les pluriels irréguliers (`cheval` → `chevaux`) ne sont ajoutés que s'ils sont
  déjà au dictionnaire ;
- une exception volontaire : `ces pas` devient `c'est pas`, parce qu'en
  conversation la seconde forme est bien plus fréquente que des empreintes.

---

## 10. L'espace au mauvais endroit

`salut comme nça va ?` — la barre d'espace est partie une lettre trop tôt. Le mot
`nça` n'existe pas, alors l'extension essaie de **déplacer la frontière** entre les
deux mots, et ne garde le résultat que si les *deux* morceaux deviennent de vrais
mots :

| Saisie | Résultat | Ce qui s'est passé |
|---|---|---|
| `comme nça` | `comment ça` | frontière décalée d'une lettre |
| `comme nca` | `comment ça` | idem, plus une cédille oubliée |
| `t ufai` | `tu fais` | frontière décalée **et** verbe tronqué |
| `le cha tdort` | `le chat dort` | la lettre déplacée était déjà rattrapée |
| `comme nt` | `comment` | espace en trop au milieu d'un mot |

Chaque morceau n'a droit qu'à des réparations **minimales** : être déjà correct,
retrouver un accent, gagner **une** lettre à la fin, ou s'accorder si le morceau
de gauche est un pronom sujet (`tu` + `fai` → `tu fais`). Tout le reste est refusé.

Ces limites sont structurantes : sans la contrainte « une seule lettre ajoutée à
la fin », un fragment comme `cel` devient `cela` et `ivr` devient `ivre`, ce qui
transforme `ce livr eest bien` en `cela ivre est bien`.

La règle est évaluée **avant** la conjugaison : deux vrais mots obtenus en
déplaçant la frontière constituent un signal plus solide qu'une ressemblance de
lettres. Dans l'ordre inverse, `vou spouvez` donne `vous sauvez`.

La règle ne se déclenche que si le mot courant est absent du dictionnaire *et*
que le découpage produit deux mots valides. À défaut, elle ne fait rien.

---

## 11. Personnaliser

Tout se règle dans `content.js`.

**Ajouter des mots** (prénoms, jargon, ville) — une ligne par mot à la fin de
`dico.txt`. Ils deviennent reconnus comme corrects ; placés en début de fichier,
ils sont aussi proposés en priorité.

**Corriger plus ou moins fort** — dans `corriger()` :
```js
const max = bas.length <= 5 ? 1 : 2;   // nombre de fautes tolérées
```
`1` partout donne une correction plus prudente, `2` partout une correction plus agressive.

**Régler le comportement du classement** — la constante `POIDS` :
```js
const POIDS = { tronque: 0.35, enTrop: 0.25, faute: 3, freq: 1 };
```
`tronque` complète davantage les mots coupés ; `freq` privilégie les mots courants.

**Forcer une correction précise** — le tableau `FAUTES`, pour les cas que le calcul
ne rattrape pas :
```js
const FAUTES = {
  quelqun: "quelqu'un",
  parceque: 'parce que',
  jvb: 'je vais bien',     // ligne à ajouter
};
```

**Améliorer les propositions après un espace** — enrichis le tableau `BIGRAMMES` :
```js
const BIGRAMMES = {
  je: ['suis', 'vais', 'ai'],
  boulangerie: ['pour', 'ce', 'demain'],   // ligne à ajouter
};
```

**Changer les touches** — la liste des caractères qui déclenchent la correction :
```js
const DECLENCHEURS = new Set([' ', '.', ',', '!', '?', ';', ':']);
```

**Ne pas s'activer sur un site** — dans `manifest.json`, remplacer
`"matches": ["<all_urls>"]` par la liste des sites voulus, par exemple
`["https://mail.google.com/*", "https://web.whatsapp.com/*"]`.

**Changer l'allure de la barre** — la constante `CSS` dans `content.js`.

---

## 12. Limites connues

- La barre se place au-dessus du **champ**, pas exactement sous le curseur, dans les
  `<textarea>` et les `<input>` (calculer la position exacte du curseur y demande
  beaucoup de code). Dans les zones riches (Gmail, WhatsApp Web), elle suit le curseur.
- Quelques sites très verrouillés (banques, certaines applis d'entreprise) bloquent
  les extensions : rien ne s'affichera.
- L'extension s'injecte aussi dans les **iframes** (`"all_frames": true` dans le
  manifeste), ce qui est indispensable pour les jeux et applications dont
  l'interface entière tourne dans une iframe.
- Les éditeurs de code en ligne (CodeMirror, Monaco, VS Code web) sont volontairement
  ignorés — corriger du code serait une catastrophe.
- Pas de conjugaison intelligente : l'extension propose des mots, elle ne comprend
  pas la grammaire. Les règles de contexte sont des astuces, pas une analyse
  grammaticale : elles couvrent les cas fréquents, pas tous les cas.
- Pas de majuscule automatique en début de phrase.
- Une erreur d'espace n'est rattrapable que si le morceau tronqué n'est pas
  lui-même un mot valide. `vou savez` reste tel quel, parce que `savez` existe
  et que rien ne signale l'erreur. De même, si le morceau de gauche est corrigeable
  seul (`maiso` → `mais`), la correction part avant qu'on puisse voir le mot
  suivant : la faute est figée trop tôt.
- La conjugaison ne regarde que le pronom sujet juste avant le verbe. « Paul et
  moi mange » n'est pas corrigé : il faudrait analyser le groupe sujet.

---

## 13. D'où viennent les données

- Liste des mots valides : `an-array-of-french-words` (npm)
- Ordre de fréquence : listes OpenSubtitles 2018 du projet `hermitdave/FrequencyWords`
- Conjugaison : `french-verbs-lefff` (npm), dérivé du lexique LEFFF

Les deux sont libres. Aucune donnée ne quitte le navigateur : tout est calculé en
local, l'extension ne fait aucune requête réseau.
