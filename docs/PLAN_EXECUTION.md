# 🗺️ Plan d'exécution — Désir

> **But de ce document.** Découper le travail en *fiches autonomes* qu'on peut
> confier une par une à un petit modèle (Haiku/Sonnet) sans qu'il ait besoin de
> relire tout le code — pour réserver les gros modèles (Opus 4.8, Fable 5) aux
> seules décisions d'architecture.
>
> **Comment s'en servir.** Ouvrir une session avec le modèle conseillé →
> coller le **§ Préambule** ci-dessous → coller **une seule fiche** → laisser
> faire. Chaque fiche est self-contained : objectif, contexte minimal, fichiers
> exacts, étapes, critères d'acceptation, garde-fous.

---

## 📋 Préambule réutilisable (à coller en tête de CHAQUE session déléguée)

```
Tu travailles sur le projet "Désir", dans /Volumes/HP_Theo/Projet_Perso/Désir.
C'est un système autonome en TypeScript/Node (ESM, Node ≥ 20.12) mû par le
"désir d'apprendre". Deux incarnations :
  - `npm run explore -- "<thème>"`  → explore un thème via LLM (Groq), écrit un journal
  - `npm run garden`                → "jeu de la vie" sémantique visuel (sans clé API), :5180

Conventions NON NÉGOCIABLES :
  - Commentaires de code : ANGLAIS. Tu me parles : FRANÇAIS.
  - Shell : zsh. Privilèges : `run0` (jamais `sudo`).
  - Doc de bibliothèque : passe par context7.
  - Esprit "game design" + explications pour débutant.
  - RÈGLE D'OR DESIGN : le rendu est minimaliste et contemplatif (presque
    hypnotique). On n'ajoute JAMAIS de surcharge visuelle. Tout réglage est
    discret, masqué par défaut, optionnel.

Mise en route :
  cd /Volumes/HP_Theo/Projet_Perso/Désir && npm install
  # explore a besoin d'une clé Groq gratuite dans .env (cp .env.example .env)

Fais UNIQUEMENT la fiche qui suit. Ne déborde pas sur les autres fiches.
Quand tu as fini, liste ce que tu as changé et donne les critères d'acceptation
que tu as vérifiés.
```

---

## 🤖 Quel modèle pour quelle fiche

| Modèle | Pour quoi | Fiches |
|--------|-----------|--------|
| **Haiku 4.5** | Tâches mécaniques, ultra-spécifiées, sans jugement (écrire des tests depuis une spec, lancer une commande et observer, câbler un toggle) | A1, A4 |
| **Sonnet 4.6** | Refactors légers, intégration, regex, design UI/sonore guidé (le gros du travail) | A2, A3, B1, B2, B3 |
| **Opus 4.8 / Fable 5** | À RÉSERVER : décisions d'architecture, refactors couplés (>3 fichiers), arbitrages de design profond | C1 ; escalade depuis A3 / B2 si besoin |

**Règle d'escalade :** commence avec le modèle conseillé. Escalade vers Opus/Fable
seulement si la fiche exige un choix d'architecture non tranché, touche plus de
3 fichiers de façon couplée, ou si le petit modèle tourne en rond après 2 essais.

## 🧭 Ordre conseillé & dépendances

> **Stratégie retenue : « Fusion d'abord ».** On priorise **C1** pour que le menu
> (B1) soit complet dès sa sortie. Conséquences : **A2 précède C1** (il fournit le
> `--wiki-only`), et un gros modèle est mobilisé tôt sur C1.

1. **A1** d'abord (filet de sécurité : des tests avant de refactorer).
2. **A2** (lecture web + `--wiki-only`) — prérequis de C1.
3. **C1** (fusion, Opus/Fable) — la **priorité** : il débloque les réglages du menu.
4. **B1** (menu complet : explication + son + exploration profonde), avec **B2** (son).
5. **B3** (charge émotionnelle VAD, lexique local) — après B2 : enrichit la couleur (B1) et le son (B2).
6. **A3** (embeddings) et **A4** (run réel) en parallèle / ensuite.

```
A1 ─▶ A2 ─▶ C1 (Opus/Fable) ─▶ B1 ◀─ B2 ─▶ B3 (VAD : couleur + son)
                               └─▶ réglages « exploration profonde » actifs
A3 / A4 : en parallèle quand pratique (A4 = humain : clé Groq)
```

---

# Bloc A — Robustesse & qualité (tes 4 points d'attention)

## A1 — Tests unitaires de `desire.ts` (+ mise en place de vitest)

- 🎯 **Objectif** : verrouiller le moteur de désir par des tests, avant tout refactor.
- 🤖 **Modèle** : **Haiku** (spec exhaustive ci-dessous, zéro jugement).
- 🔗 **Dépend de** : rien.
- 📁 **Fichiers** : `src/desire.ts` (lecture seule), `src/types.ts` (lecture seule),
  nouveau `tests/desire.test.ts`, `package.json`, nouveau `vitest.config.ts`.
- 🧠 **Contexte minimal** :
  - Le projet n'a **pas encore** de runner de tests. Ajoute **vitest** en devDep
    (même choix que l'autre projet du dépôt). Ajoute le script `"test": "vitest run"`.
  - `desire.ts` exporte `class DesireEngine` construite avec un `MindState`.
    Méthodes pures à tester : `curiosity()`, `boredom()`, `effectiveScore(q)`,
    `pickQuestion()`, `feed(answered, surprise, newQuestions, cycle)`, `abandon(q)`,
    `novelty(text)`, `isSatiated()`, `openQuestions()`.
  - Constantes (à ne PAS dupliquer en dur dans les tests, vise les comportements) :
    `WILDCARD_CHANCE=0.2`, `SATIETY_PER_VISIT=0.08`, `SATIETY_WHEN_DULL=0.25`,
    `BOREDOM_SURPRISE_FLOOR=4`, `MIN_NOVELTY=0.3`, `VITAL_THRESHOLD=0.15`.
- 🪜 **Étapes** :
  1. `npm i -D vitest` ; créer `vitest.config.ts` minimal (environnement node ;
     `exclude: ['**/node_modules/**', '**/._*']` — le dépôt est sur exFAT/macOS).
  2. Écrire un helper `makeState(partial)` qui fabrique un `MindState` complet.
  3. Couvrir au minimum :
     - `boredom()` = 0 si < 3 surprises ; monte quand la moyenne des 3 dernières < 4.
     - `curiosity()` = 0 sans question ouverte ; diminue quand `boredom()` monte.
     - `effectiveScore(q)` = `score × (1 − satiety[subtopic])`.
     - `feed()` : passe la question à `answered` ; empile la surprise ; la satiété
       monte **plus** quand la lecture est terne (surprise basse) ; n'ajoute QUE
       des questions de nouveauté ≥ 0.3 ; plafonne à 4 ; `id` incrémental.
     - `novelty()` : 1 − Jaccard max ; texte identique à une question existante → faible.
     - `pickQuestion()` : renvoie le meilleur `effectiveScore` quand `Math.random ≥ 0.2` ;
       renvoie un *wildcard* quand `< 0.2` ET > 3 questions ouvertes
       (stub : `vi.spyOn(Math, 'random').mockReturnValue(...)`).
     - `isSatiated()` : vrai quand `curiosity() < 0.15`.
- ✅ **Critères d'acceptation** : `npm test` vert ; ≥ 12 tests ; **aucun appel réseau** ;
  `npx tsc --noEmit` passe toujours.
- 🚫 **Garde-fous** : ne modifie pas `desire.ts` (sauf bug évident, et alors signale-le).
  N'ajoute aucune dépendance autre que vitest.

## A2 — Lecture web robuste + mode « Wikipédia seulement »

- 🎯 **Objectif** : rendre la lecture web tolérante aux pannes de DuckDuckGo, et
  ajouter un mode qui se contente de Wikipédia (réglage demandé pour le menu).
- 🤖 **Modèle** : **Sonnet** (refactor léger + regex).
- 🔗 **Dépend de** : A1 (les tests doivent rester verts).
- 📁 **Fichiers** : `src/web.ts`, `src/index.ts` (fonctions `parseArgs` et `explore`),
  `README.md` + `HOWTO.md` (documenter le flag).
- 🧠 **Contexte minimal** :
  - `web.ts` → `ddgSearch()` scrape le HTML de DuckDuckGo avec une regex
    (`class="result__a"`). C'est le point fragile : si DDG change son markup ou
    bloque, on renvoie `[]` (échec déjà *doux*).
  - `index.ts` → `explore(question, state)` interroge **en parallèle** `wikiSearch`
    et `ddgSearch`, lit 1 article Wikipédia + 1 page web.
  - `parseArgs()` gère déjà `--cycles` et `--fresh`.
- 🪜 **Étapes** :
  1. `parseArgs()` : ajouter `--wiki-only` (booléen). Le propager jusqu'à `explore()`.
  2. `explore()` : si `wikiOnly`, ne PAS appeler `ddgSearch`/`fetchPageText` ;
     se contenter de l'extrait Wikipédia.
  3. Durcir `ddgSearch()` : ajouter un **second sélecteur de repli** (DDG renvoie
     parfois un markup différent) ; conserver la philosophie « échec → `[]` ».
     Si DDG ne donne rien, l'exploration continue en Wikipédia-seul **sans planter**.
  4. Documenter `--wiki-only` dans README + HOWTO (1 ligne chacun).
- ✅ **Critères d'acceptation** :
  - `npm run explore -- "<thème>" --wiki-only` tourne en n'utilisant que Wikipédia.
  - Sans le flag, comportement inchangé.
  - Si DDG renvoie 0 résultat, l'exploration aboutit quand même (Wikipédia seul).
  - `npm test` + `npx tsc --noEmit` toujours verts.
- 🚫 **Garde-fous** : ne réécris pas tout le scraping ; ajoute un repli, point.
  Pas de nouvelle dépendance (pas de cheerio/jsdom).

## A3 — Nouveauté par embeddings (VoyageAI), avec repli lexical

- 🎯 **Objectif** : remplacer le Jaccard lexical de `novelty()` par une vraie
  similarité sémantique (VoyageAI), pour rejeter les questions redondantes même
  formulées autrement. **Optionnel à l'exécution** : si pas de clé, repli lexical.
- 🤖 **Modèle** : **Sonnet** → **escalade Opus 4.8** si le passage en async du
  moteur devient pénible (voir note ripple).
- 🔗 **Dépend de** : A1 (tests).
- 📁 **Fichiers** : nouveau `src/voyage.ts`, `src/desire.ts`, `src/index.ts`,
  `.env.example`, `tests/desire.test.ts` (adapter).
- 🧠 **Contexte minimal** :
  - Un client VoyageAI existe déjà dans l'autre projet, à copier/adapter en minimal :
    `/Volumes/HP_Theo/Projet_Perso/Chromia/bots-agent/src/voyage.ts`
    (modèle `voyage-3-lite`, clé `VOYAGE_API_KEY`, helpers `fetchEmbeddings()` +
    `cosine()`, cache mémoire par version). **Désir est un package autonome** : ne
    l'importe pas en cross-package, copie un `src/voyage.ts` minimal (juste
    `embed(texts): number[][]` + `cosine()`).
  - `novelty()` est aujourd'hui **synchrone** et appelée dans `feed()` (sync). Une
    API d'embeddings est **async** → c'est le « ripple ».
  - ⚠️ **Approche minimal-ripple recommandée** (évite de tout passer en async) :
    calculer la nouveauté **hors** de `feed()`. Dans la boucle de `index.ts`,
    après `digest`, embedder en **un seul batch** les nouvelles questions + la
    frontière, calculer la nouveauté (1 − cosinus max) côté appelant, puis passer
    ces scores pré-calculés à un `feed()` légèrement modifié. Le moteur reste sync.
  - **Repli obligatoire** : sans `VOYAGE_API_KEY`, on garde le `novelty()` lexical
    actuel. L'identité du projet (« marche avec la seule clé Groq gratuite ») doit survivre.
- 🪜 **Étapes** :
  1. Créer `src/voyage.ts` minimal (embed + cosine + cache, clé `VOYAGE_API_KEY`).
  2. Ajouter `VOYAGE_API_KEY=` (commenté « optionnel ») dans `.env.example`.
  3. Implémenter le calcul de nouveauté sémantique batch côté `index.ts`, avec
     bascule automatique vers le lexical si pas de clé / si l'appel échoue.
  4. Adapter les tests : le lexical reste testé sans réseau ; mocker VoyageAI
     pour 1-2 tests sémantiques (pas de vrai appel API en test).
- ✅ **Critères d'acceptation** :
  - Avec clé : deux questions de sens proche mais de mots différents → nouveauté
    basse → la 2ᵉ est rejetée.
  - Sans clé : repli lexical, `npm test` vert, aucun appel réseau en test.
  - `npx tsc --noEmit` vert.
- 🚫 **Garde-fous** : ne casse pas le mode sans-VoyageAI. Pas d'appel API dans les tests.

## A4 — Premier run réel d'`explore` + smoke-check

- 🎯 **Objectif** : valider qu'`explore` fonctionne de bout en bout (jamais lancé :
  aucun dossier `state/` n'existe).
- 🤖 **Modèle** : **Haiku** (lancer + observer). **Humain dans la boucle** : il faut
  une clé Groq.
- 🔗 **Dépend de** : rien (mais profite de A2/A3 si déjà faits).
- 📁 **Fichiers** : `.env` (créé par l'humain), lecture de `journal/`, `state/`.
- 🪜 **Étapes** :
  1. L'**humain** : `cp .env.example .env` puis colle sa clé Groq gratuite
     (https://console.groq.com/keys).
  2. `npm run explore -- "les trous noirs supermassifs" --cycles 4`.
  3. Vérifier la création de `journal/les-trous-noirs-supermassifs.md` et
     `state/les-trous-noirs-supermassifs.json`.
  4. Relancer **sans** `--fresh` : le compteur de cycles doit reprendre où il s'était arrêté.
- ✅ **Critères d'acceptation** : un journal + un state existent ; surprises ∈ [0,10] ;
  résumés non vides ; pas de crash ; la reprise incrémente bien `cycle`.
- 🚫 **Garde-fous** : ne commit jamais `.env`. Signale tout souci de parsing JSON du LLM
  (la sortie est probabiliste) sans « corriger » silencieusement le prompt.

---

# Bloc B — Design : le menu contemplatif

> Cadre commun : on touche `public/garden.html` (fichier unique : HTML + CSS + JS).
> Palette existante : `--bg:#0a0612`, `--pink:#ff5fa2`, `--text:#e8e0f0`. Le rendu
> est volontairement épuré (header + champ « semer » + stats + légende + tooltip +
> canvas). **Tout ajout doit rester discret et réversible.** `localStorage` est
> autorisé ici (vraie page servie en localhost, pas un artifact claude.ai).

## B1 — Menu discret du jardin (coquille + explication + réglages)

- 🎯 **Objectif** : un petit panneau de réglages, **masqué par défaut**, ouvert par
  une icône très discrète ; contient une explication « jeu de la vie » et les réglages.
- 🤖 **Modèle** : **Sonnet** (sensibilité design + HTML/CSS/JS).
- 🔗 **Dépend de** : C1 (livré en premier — stratégie « Fusion d'abord ») pour la
  route d'exploration ; B2 pour câbler le toggle son.
- 📁 **Fichiers** : `public/garden.html`.
- 🪜 **Étapes** :
  1. Ajouter un bouton ⚙ (ou ☰) en haut à droite, **opacité ~0.3 au repos**,
     pleine au survol. Clic → ouvre/ferme un panneau translucide (même grammaire
     visuelle que `#tip` : fond sombre, bord rose léger, coins arrondis).
  2. Contenu du panneau :
     - **« Comment ça vit »** : 3-4 lignes — on sème un mot → il fleurit en ses
       voisins Wikipédia → l'énergie décline → les vieilles cellules et la
       surpopulation meurent (esprit jeu de la vie).
     - **🔊 Son** : interrupteur on/off (relié à B2 ; persiste via `localStorage`).
     - **Exploration profonde** : nombre d'itérations LLM + case « Wikipédia
       seulement » — câblés sur la route de C1 (déjà livré). Si aucune clé Groq
       n'est présente, masquer cette section (jamais de contrôle inerte).
  3. Le panneau est un overlay : il ne doit jamais masquer le centre du canvas.
- ✅ **Critères d'acceptation** : menu fermé par défaut ; ouverture/fermeture fluides ;
  icône discrète ; explication lisible ; toggle son fonctionnel et mémorisé entre
  rechargements ; aucune régression visuelle sur le jardin.
- 🚫 **Garde-fous** : **ne surcharge pas**. Pas de framework, pas de panneau permanent,
  pas de couleurs hors palette. Si un doute « est-ce trop ? » → c'est trop.

## B2 — Son génératif contemplatif + coupure

- 🎯 **Objectif** : une nappe sonore douce, *sparse*, qui accompagne la vie du jardin
  sans le rendre bruyant ; coupable depuis le menu.
- 🤖 **Modèle** : **Sonnet** (design sonore guidé) ; **Opus/Fable** si on veut le
  mapping avancé VAD/OCEAN des mots.
- 🔗 **Dépend de** : rien (le câblage du toggle se fait avec B1).
- 📁 **Fichiers** : `public/garden.html` (Web Audio API, pas de lib externe).
- 🧠 **Contexte minimal** :
  - Le client reçoit déjà des événements SSE : `born`, `bloomed`, `died`, `tick`.
  - Chaque mot a déjà un « génome graphique » (hash de ses lettres) qui fixe ses
    pétales/teinte/police. **Réutilise ce même hash** pour choisir sa note → un mot
    sonne toujours pareil, comme une espèce.
- 🪜 **Étapes** :
  1. `AudioContext` créé/réveillé (`resume()`) **au clic** sur le toggle son
     (politique autoplay des navigateurs). Son **coupé par défaut**.
  2. Gamme **pentatonique**, ondes douces (sine/triangle), enveloppes lentes
     (attaque/relâche longs) → pas de clic/pop.
  3. Mapping minimal : `born` = note brève aiguë douce ; `bloomed` = petit
     arpège ; `died` = note grave en fondu. Hauteur ← génome du mot ;
     volume ← énergie. **Plafond de polyphonie** (ex. 6 voix) + intervalle mini
     entre notes (ex. 150 ms) : si saturé, on laisse tomber la note.
  4. Le toggle (B1) coupe/rétablit proprement (rampe de gain, pas de coupure sèche).
- ✅ **Critères d'acceptation** : silencieux tant qu'on n'a pas activé ; une fois
  activé, sons doux et espacés liés aux événements ; jamais agressif ; polyphonie
  plafonnée ; coupure nette sans artefact. **Test humain** : quelqu'un écoute 2 min
  et confirme que c'est apaisant (contemplatif), pas chargé.
- 🚫 **Garde-fous** : pas de boucle musicale ni de rythme marqué (ça casserait
  l'hypnose). Pas de samples externes. Si ça « fait jeu vidéo », c'est raté.

## B3 — Charge émotionnelle (VAD) → couleur & son  *(décidé : lexique local)*

- 🎯 **Objectif** : colorer ET sonoriser chaque mot selon sa charge émotionnelle
  réelle (Valence/Arousal), au lieu du hash de lettres arbitraire actuel. « amour »,
  « fleur » fleurissent en or chaud ; « mort », « guerre » en bleu sombre / cramoisi.
- 🤖 **Modèle** : **Sonnet** (port de données + mapping pur). Opus seulement si on
  ajoute l'extension OOV par embeddings (différée, voir Garde-fous).
- 🔗 **Dépend de** : **B2** (le son) ; enrichit **B1** (couleur). Indépendant de A2/C1.
- 📁 **Fichiers** : nouveau `public/vad-fr.json` (lexique compacté), `public/garden.html`,
  un script de conversion ponctuel (jetable).
- 🧠 **Contexte minimal** :
  - Source : `/Volumes/HP_Theo/Projet_Perso/Chromia/06_code/psycholinguistic/data/NRC-VAD-Lexicon-French.tsv`
    (14 340 mots ; colonnes `Word / Valence / Arousal / Dominance` en [0,1]).
  - Mapping couleur de référence à porter en JS (quelques lignes) :
    `…/psycholinguistic/color_palette.py` — teinte par **quadrant VA** (joie=or 50°,
    sérénité=turquoise 160°, anxiété=rouge 350°, tristesse=bleu 225°),
    saturation ∝ arousal, clarté ∝ valence.
  - **Choix d'archi retenu (le plus économe, pour un onglet laissé ouvert)** :
    LEXIQUE LOCAL embarqué — **aucun appel** au service Python :8042.
- 🪜 **Étapes** :
  1. Script ponctuel : convertir le TSV en `public/vad-fr.json` **compact** — ne
     garder que valence + arousal, arrondis à 2 décimales, clés normalisées
     (minuscules, sans accent, comme `norm()` du jardin). Cible < ~300 KB.
  2. `garden.html` : charger le JSON **une seule fois** au démarrage dans une `Map`.
     Calculer le VAD de chaque cellule **une seule fois à sa naissance** et le
     mémoriser sur l'objet cellule (jamais recalculer).
  3. Lookup : titre exact → sinon décomposer en mots et **moyenner** les VAD
     trouvés → sinon **repli** sur le hash de teinte actuel (rien ne casse).
  4. Couleur : teinte/sat/clarté dérivées du VAD ; garder la génération comme
     modulation secondaire (nuance/halo).
  5. Son (avec B2) : valence → consonance (degré dans la pentatonique),
     arousal → registre / brillance du timbre.
- ⚡ **Efficacité (onglet en arrière-plan)** :
  - Lookup O(1), calculé une fois par cellule (≤ 3 naissances/tick) → CPU
    négligeable, **aucun réseau ajouté**.
  - Respecter la **Page Visibility API** : le rendu canvas (`rAF`) se met déjà en
    pause quand l'onglet est caché ; **suspendre l'`AudioContext`** sur
    `document.hidden`, le reprendre au retour. Le serveur tient le jardin en vie (SSE).
  - Seul coût récurrent : le polling Wikipédia (inchangé).
- ✅ **Critères d'acceptation** : mots courants colorés par le sens (amour=chaud,
  mort=froid sombre) ; mots hors-lexique → repli silencieux sur le hash ;
  chargement initial < 300 KB ; onglet caché ≈ idle (ni son ni `rAF`) ; aucune
  régression visuelle.
- 🚫 **Garde-fous** : **pas d'appel** au service :8042 (le jardin reste autonome).
  Pas de recalcul VAD par frame. L'extension OOV par embeddings
  (`embedding_vad_extension.py`) est une étape **ULTÉRIEURE**, hors de cette fiche.

---

# Bloc C — Fusion (ce que présupposent les réglages « itérations LLM / Wikipédia seulement »)

## C1 — Hook fusion : clic sur une cellule → exploration profonde

> **État (13/06/2026) — FAIT (v1) ; `tsc` + syntaxe JS vérifiés.** Backend :
> `exploreTheme()` extrait de `index.ts` (CLI préservé via garde-fou d'exécution
> directe) ; `garden.ts` expose `POST /explore { word, cycles, wikiOnly }` avec SSE
> de progression (`explore-start/progress/explored/error`) + rétroaction d'énergie
> (`+0.08 × faits`, puis `explored=false` pour refleurir). Frontend (`garden.html`) :
> menu discret ⚙ (explication « jeu de la vie » + réglages), déclencheur **⌥ Alt-clic**
> sur une cellule, halo bleu « plongée » + ligne d'état SSE ; réglages persistés en
> `localStorage`. **Recherche LLM = web large par défaut** (Wikipédia + DuckDuckGo) ;
> « Wikipédia seulement » est une option *décochée*. Garde-fou keyless respecté.
> **Non testé en bout-de-chaîne ici** (sandbox Linux + clé Groq requise) : à valider
> en navigateur. **Reste pour plus tard** : le toggle son dans le menu (avec B2).

- 🎯 **Objectif** : relier les deux systèmes — explorer en profondeur (LLM) le mot
  d'une cellule du jardin ; les faits appris **rechargent l'énergie** de la cellule.
  C'est ce qui donne un sens aux réglages « itérations LLM » et « Wikipédia seulement ».
- 🤖 **Modèle** : **Opus 4.8 / Fable 5** (architecture : refactor du cœur d'`explore` +
  SSE de progression + boucle de rétroaction d'énergie).
- 🔗 **Dépend de** : A2 (`--wiki-only`), idéalement A3. **Priorisé** (stratégie
  « Fusion d'abord ») : à livrer **avant** B1, qui consommera sa route.
- 📁 **Fichiers** : `src/index.ts` (extraire un cœur réutilisable), éventuel
  `src/explore-core.ts`, `src/garden.ts` (nouvelle route + énergie), `public/garden.html`.
- 🧠 **Contexte minimal** :
  - `index.ts` est aujourd'hui monolithique (`main()`). Il faut en extraire une
    fonction réutilisable `exploreTheme(theme, { cycles, wikiOnly })` qui fait
    éveil → cycles → rapport et **renvoie** les faits / l'état.
  - `garden.ts` est un serveur HTTP avec SSE (`/events`, `/seed`, `/boost`).
  - ⚠️ Le jardin est « **sans clé API** » par essence. La fusion exige une clé Groq →
    elle reste **optionnelle** : route + contrôles présents **uniquement si**
    `GROQ_API_KEY` est définie ; sinon le jardin se comporte exactement comme aujourd'hui.
- 🪜 **Étapes** :
  1. Refactorer `index.ts` : extraire `exploreTheme()` réutilisable (le CLI l'appelle).
  2. `garden.ts` : ajouter `POST /explore { word, cycles, wikiOnly }` qui lance
     `exploreTheme(word, …)` côté serveur, diffuse la progression en SSE, puis
     **augmente l'énergie** de la cellule d'origine (proportionnel aux faits appris) ;
     option : planter quelques sous-thèmes forts comme enfants.
  3. `garden.html` : un geste sur une cellule (ex. bouton dans le tooltip
     « explorer en profondeur ») appelle la route ; les réglages du menu (B1)
     fournissent `cycles` + `wikiOnly`.
- ✅ **Critères d'acceptation** :
  - Avec clé Groq : déclencher l'exploration d'une cellule écrit un journal,
    l'énergie de la cellule **augmente visiblement**, et (option) des sous-thèmes
    appris apparaissent comme cellules.
  - Sans clé : le contrôle est **absent**, jardin identique à aujourd'hui.
  - `npm test` + `npx tsc --noEmit` verts.
- 🚫 **Garde-fous** : ne casse pas l'expérience keyless. Garde le rythme doux
  (l'exploration ne doit pas saturer le rendu contemplatif).

## C2 — Carnet de plongée (page de résultats)  *(décidé : carnet complet)*

> **État (13/06/2026) — FAIT (v1) ; `tsc` + syntaxe JS vérifiés.** Une plongée
> persiste désormais ses **sources structurées** (titre + URL + type) et son
> **rapport final** dans `state/<mot>.json` (`MindState.sources` / `lastReport`,
> champs optionnels rétro-compatibles). `garden.ts` sert `GET /explored?word=…` :
> une page sombre « carnet » (même palette) avec le rapport, les faits, les
> **sources cliquables** (badge Wikipédia / Web) et les désirs restants. Dans le
> jardin, la fin d'une plongée affiche un lien **« voir le carnet 🌸 »** dans la
> ligne d'état (écho du double-clic → article). HTML échappé côté serveur.
> **À valider en navigateur** (clé Groq requise).

- 🎯 **Objectif** : rendre lisibles et atteignables les résultats d'une plongée —
  surtout les **liens** vers tout ce que l'esprit a lu (Wikipédia + web large).
- 📁 **Fichiers** : `src/types.ts`, `src/index.ts` (`explore()` + `exploreTheme()`),
  `src/garden.ts` (route + rendu), `public/garden.html` (lien dans la ligne d'état).
- 🪜 **Évolutions possibles** : rouvrir le carnet d'une cellule déjà explorée (geste
  ou entrée de menu) ; rendu markdown plus riche ; pagination si beaucoup de sources.

---

# Bloc D — Approfondir l'explorateur (issu des tests du 13/06)

> Constat des tests : en pratique l'explorateur ne ramène que des liens Wikipédia
> (scraping DuckDuckGo + extraction de page échouent souvent, **en silence**). Et le
> volet « ce que je désire encore savoir » mérite de devenir central.

## D1 — Sens fiables : registre de sources (Wiki + savant + patrimoine)  ✅ v2 faite

> **État (13/06/2026) — FAIT (v2 : registre d'adaptateurs) ; `tsc` vert.**
> Nouveau `src/sources.ts` : un **registre uniforme** `Source.search(query) → SourceHit[]`,
> toutes keyless et soft-fail. **10 sources** : Wikipédia, Web (DDG), OpenAlex, **HAL**,
> **arXiv**, **Crossref**, **Europe PMC**, **Wikidata**, **OpenLibrary**, **Gallica/BnF**.
> `explore()` interroge les sources actives en parallèle (`Promise.allSettled`), collecte
> les **liens de toutes** (carnet riche : badges Wikipédia / Science / Livre / Patrimoine /
> Données / Web) et ne **lit le texte** que des premières jusqu'à un budget (token-safe).
> `--wiki-only` = Wikipédia seule ; les références externes de l'article (`wikiExtLinks`)
> restent ajoutées en liens fiables. **Harnais `npm run probe -- "…"`** pour voir en live
> quelles sources répondent. **À valider en live** : sandbox sans egress, donc les formats
> de réponse des API restent à confirmer (dégradation gracieuse si l'un diffère).

- 🎯 **Objectif** : sortir du tout-Wikipédia avec des sources **fiables et keyless**.
- 🤖 **Modèle** : Sonnet. 📁 `src/sources.ts`, `src/index.ts`, `src/web.ts`, `src/garden.ts`, `src/probe-sources.ts`.
- 🪜 **Fait depuis (probe live 13/06)** : 9/10 sources OK ; **DDG retiré** (mort/
  redondant) ; **filtre de pertinence lexical** (stems 4 car., Wikipédia exempté) qui
  écarte le hors-sujet évident (vérifié : « …République du Congo » et « Bristow »
  écartés, « trou noir » gardé).
- 🪜 **Reste / évolutions** : pertinence **sémantique** (embeddings A3 — corrige les
  titres en langue étrangère écartés à tort, ex. « A Brief History of Time ») ; cases
  « Science / FR » dans le menu ; readability sur `fetchPageText`.

## D2 — Désirs cliquables : le carnet devient un arbre navigable  ✅ faite

> **État (13/06/2026) — FAIT ; `tsc` + syntaxe JS vérifiés.** Dans le carnet, chaque
> désir restant a un bouton « 🔭 explorer » → `POST /explore { word: <question> }`.
> Le statut se met à jour **en direct** via SSE (cycle · surprise), puis affiche un
> lien **« voir le carnet 🌸 »** vers `/explored?word=<question>`. Le désir devient
> un arbre navigable. Garde-fou : message clair si aucune clé Groq.

- 🎯 **Objectif** : dans le carnet, chaque « désir restant » devient cliquable et
  lance une nouvelle plongée sur cette question ; on navigue de désir en désir.
- 🤖 **Modèle** : Sonnet. 📁 `src/garden.ts` (page carnet + petit script inline),
  réutilise `POST /explore`.
- 🪜 **Étapes** : rendre chaque désir avec un bouton « 🔭 explorer » →
  `fetch('/explore', { word: <question> })` ; retour « plongée lancée » ; lien vers
  `/explored?word=<question>` (rechargeable). Évolution : connecter le carnet au flux
  SSE pour suivre la plongée en direct.
- ✅ **Critères** : cliquer un désir lance bien une plongée ; le carnet de cette
  question se remplit ; rien ne casse sans clé Groq.

## D3 — Progrès d'apprentissage : prédire puis lire

- 🎯 **Objectif** : avant de lire, l'esprit **prédit** ce qu'il croit apprendre ; la
  surprise = l'écart prédiction/réalité (erreur de prédiction de récompense — Schultz ;
  *learning progress* — Oudeyer). Le désir se porte là où il progresse le plus, pas là
  où c'est juste nouveau.
- 🤖 **Modèle** : Sonnet → Opus si l'on retouche la dynamique du moteur.
  📁 `src/index.ts` (étape `predict()` avant `digest()`), `src/desire.ts` (score),
  `src/types.ts` (stocker prédiction + écart).
- 🪜 **Étapes** : appel LLM `predict(question, faits connus)` → courte hypothèse ;
  après lecture, noter l'écart (0–10) ; alimenter le désir avec cet écart plutôt que
  la seule surprise ; journaliser « je pensais… / en réalité… ».
- ✅ **Critères** : le journal montre prédiction vs réalité ; le désir privilégie les
  zones à fort écart ; coût LLM maîtrisé (~+1 requête/cycle).

## D4 — Rêves : consolidation hors-ligne

- 🎯 **Objectif** : un mode **sans lecture** où l'esprit relit ses faits, en tire des
  hypothèses / connexions inattendues, et engendre de **nouveaux désirs** à vérifier
  au prochain réveil (consolidation — Schmidhuber).
- 🤖 **Modèle** : Sonnet. 📁 `src/index.ts` (flag `--dream` / fonction `dream()`),
  `src/journal.ts` (section « Rêves »).
- 🪜 **Étapes** : `npm run explore -- "<thème>" --dream` → aucun accès web ; un appel
  LLM prend les faits de l'état, produit 3–5 hypothèses + questions ; on les pousse
  dans la frontière (désirs) et on les consigne au journal. Réutilise l'état persistant.
- ✅ **Critères** : `--dream` n'ouvre **aucune** connexion web ; ajoute des désirs
  cohérents ; visibles ensuite dans « ce que je désire encore savoir ».

---

## 🎨 Annexe — proposition de design pour le menu (à valider)

**Où vit le menu.** Dans le jardin (`garden.html`), car c'est l'artefact visuel et
contemplatif — l'esprit explorateur, lui, reste en ligne de commande. Une icône ⚙
très discrète (opacité ~0.3 au repos) ouvre un panneau overlay translucide, fermé
par défaut. Rien n'est ajouté à l'écran tant qu'on n'ouvre pas le menu : l'aspect
hypnotique est préservé.

**Ce que contient le menu.** (1) une explication « jeu de la vie » en 3-4 lignes ;
(2) la coupure du son ; (3) les réglages d'exploration profonde — nombre
d'itérations LLM et « Wikipédia seulement ».

**Décision retenue : « Fusion d'abord ».** On livre **C1 en priorité** (gros modèle),
pour que le menu (B1) intègre d'emblée l'explication, le son **et** les réglages
d'exploration profonde (itérations LLM + Wikipédia seulement) déjà fonctionnels.
Seul garde-fou : si aucune clé Groq n'est présente, la section « exploration
profonde » du menu reste masquée — le jardin garde son expérience sans-clé intacte.
