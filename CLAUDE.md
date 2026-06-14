# CLAUDE.md — 🌱 Désir

> Ce dossier est le projet **Désir**, autonome (indépendant du projet BlackPink du
> dossier parent). Un petit système mû par le **désir d'apprendre** : on lui donne
> un thème, il explore le web guidé par sa curiosité (motivation intrinsèque —
> Oudeyer & Kaplan, *learning progress*).

## 📝 Instructions
- Commentaires dans le code : **anglais** — communique avec moi en : **français**
- Shell : **zsh** · privilèges : **`sudo`** sous macOS (cette machine) · **`run0`** sous Debian (laptop)
- Docs de bibliothèque : passe par **context7**
- Raisonne en **game designer** ; explications **pour débutant**
- 🎨 **Règle d'or design** : le rendu est **minimaliste et contemplatif** (presque
  hypnotique). On **ne surcharge jamais** l'UI ; tout réglage reste discret et optionnel.

## 🌱 Deux incarnations

| Système | Commande | LLM ? | Rôle |
|---------|----------|-------|------|
| **L'esprit explorateur** | `npm run explore -- "<thème>"` | Groq (clé gratuite) | Explore un thème, écrit un journal + un état persistant |
| **Le Jardin des Mots** | `npm run garden` | Aucun (sauf plongées) | « Jeu de la vie » sémantique visuel dans le navigateur |

Les deux sont **fusionnés** : dans le jardin, **⌥ Alt-clic** sur une cellule lance une
exploration LLM profonde sur ce mot (route `POST /explore`), et un **carnet de plongée**
(`GET /explored?word=…`) montre le résultat.

## 🚀 Lancer

```zsh
cd /Volumes/HP_Theo/Projet_Perso/Désir
npm install
cp .env.example .env        # coller la clé Groq gratuite : https://console.groq.com/keys

npm run explore -- "les trous noirs supermassifs" [--cycles 6] [--fresh] [--wiki-only]
npm run garden              # → http://localhost:5180
npm run probe  -- "trou noir"   # diagnostic : que renvoie chaque source ?
npm run typecheck           # tsc --noEmit
```

## 🧪 Tests & vérification — **À LIRE avant de livrer**

- ⚠️ **Pas encore de runner de tests unitaires.** Le mettre en place est la fiche **A1**
  du plan (vitest sur `desire.ts`, qui est pur et facile à tester). À faire en priorité
  pour une session orientée tests.
- **Vérification obligatoire** après toute modif (ce qui marche sans réseau) :
  1. `npx tsc --noEmit` → doit être **vert**.
  2. Script du jardin : extraire le `<script>` de `public/garden.html` et `node --check`
     dessus (ou idem pour le script du carnet généré dans `garden.ts`).
  3. Sources : `npm run probe -- "<requête>"` → chaque source doit ressortir ✅
     (⚪ = 0 résultat, ❌ = erreur). Au dernier test : **9/10 OK**, seul *Web/DDG* échoue
     (volontairement retiré du registre).
- ⚠️ **Contrainte d'environnement (sandbox Linux)** : `npm run explore` / `npm run garden`
  **ne tournent pas** dans un sandbox — `tsx` dépend d'un binaire `esbuild` compilé pour
  macOS, et le réseau sortant est bloqué. ⟹ En session, **valide par `tsc` + `node --check`
  + revue de code** ; les serveurs et les vrais appels réseau se lancent sur **le Mac de
  l'utilisateur**. Demande-lui de lancer et de te rapporter le résultat.
- 🛟 **Toujours soft-fail sur le réseau** : une source/API en panne renvoie `[]` ou `null`,
  elle ne doit **jamais** casser une boucle d'exploration ni un tick du jardin.

## 🏗️ Architecture — fichiers clés

```
src/
  index.ts    → boucle de vie + exploreTheme() réutilisable (CLI + jardin) ; filtre de pertinence
  desire.ts   → ❤️ moteur de désir (désir, satiété, surprise, ennui, nouveauté) — pur, testable
  sources.ts  → 📡 REGISTRE de sources (adaptateurs uniformes, keyless, soft-fail)
  web.ts      → fetchers bas niveau (Wikipédia API, DDG, OpenAlex, extlinks, fetchPageText)
  llm.ts      → client Groq (llama-3.3-70b) : chat + chatJSON
  journal.ts  → persistance : journal markdown + état JSON (state/<slug>.json)
  garden.ts   → 🌸 serveur du jardin (SSE) + route /explore + carnet /explored
  types.ts    → types partagés (MindState, Question, Digestion, SourceHit…)
  probe-sources.ts → harnais de diagnostic des sources (npm run probe)
public/
  garden.html → visualisation canvas + menu discret ⚙ + halo de plongée + désirs cliquables
docs/
  PLAN_EXECUTION.md → 📋 plan détaillé en fiches déléguables (voir ci-dessous)
HOWTO.md · README.md → utilisation + modèle du désir
```

## 📡 Le registre de sources (`sources.ts`)

Chaque source est un adaptateur uniforme `search(query) → SourceHit[]`, **sans clé** et
**soft-fail**. Ajouter une source = ~20 lignes, sans toucher à `explore()`.
Actives : **Wikipédia, OpenAlex, HAL, arXiv, Crossref, Europe PMC, Wikidata, OpenLibrary,
Gallica/BnF** (DDG désactivé). `explore()` interroge tout en parallèle, **collecte les liens
de toutes** mais ne **lit le texte** que des premières (budget tokens), puis applique un
**filtre de pertinence lexical** (stems 4 car., Wikipédia exempté). Limite connue : il écarte
les titres pertinents en langue étrangère → correctif = pertinence sémantique (fiche A3).

## 🗺️ État & feuille de route

**Fait** : A2 (`--wiki-only` + DDG robuste) · C1 (fusion ⌥-clic → plongée) ·
C2 (carnet de plongée) · D1 (registre de sources + filtre pertinence) · D2 (désirs cliquables).

**À faire** (fiches autonomes dans `docs/PLAN_EXECUTION.md`, avec modèle conseillé) :
- **A1** tests unitaires `desire.ts` (vitest) — *priorité pour une session tests*
- **A3** nouveauté/pertinence par embeddings (VoyageAI)
- **B1** menu du jardin (partiel — son à brancher) · **B2** son génératif · **B3** couleurs VAD
- **D3** prédire puis lire (progrès d'apprentissage) · **D4** rêves (consolidation hors-ligne)

👉 **`docs/PLAN_EXECUTION.md`** contient un **préambule réutilisable** à coller en tête de
session + une **fiche par tâche** (objectif, fichiers, étapes, critères d'acceptation). Pour
déléguer : ouvrir ce dossier, lire ce fichier, coller le préambule + une fiche, exécuter.
