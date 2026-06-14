# 🌱 HOWTO — Désir : deux systèmes mus par l'envie d'apprendre

Ce projet contient **deux incarnations** du même modèle de motivation intrinsèque :

| Système | Commande | LLM ? | Ce que ça fait |
|---------|----------|-------|----------------|
| **L'Esprit explorateur** | `npm run explore` | Groq (clé gratuite) | Explore un thème en profondeur, écrit un journal d'apprentissage |
| **Le Jardin des Mots** | `npm run garden` | Aucun | Jeu de la vie sémantique visuel dans le navigateur |

---

## 0. Prérequis (une seule fois)

```zsh
cd /Volumes/HP_Theo/Projet_Perso/Désir
npm install
```

Node ≥ 20.12 requis (vous avez la v22 ✅). Aucune autre installation.

---

## 1. L'Esprit explorateur (`npm run explore`)

### Configuration (une seule fois)

```zsh
cp .env.example .env
```

Puis ouvrez `.env` et collez votre clé Groq (gratuite) :
👉 https://console.groq.com/keys

### Lancer une exploration

```zsh
# Exploration par défaut : 6 cycles
npm run explore -- "les trous noirs supermassifs"

# Plus longue
npm run explore -- "l'histoire de la K-pop" --cycles 10

# Tout oublier et repartir de zéro sur ce thème
npm run explore -- "les trous noirs supermassifs" --fresh

# Se contenter de Wikipédia (sans recherche web large : plus rapide et reproductible)
npm run explore -- "les trous noirs supermassifs" --wiki-only
```

### Ce qui se passe

1. **Éveil** — le thème fait naître 5 questions initiales
2. **Cycles** — à chaque cycle, l'esprit choisit la question qu'il désire le
   plus, lit le web (Wikipédia + DuckDuckGo), note sa **surprise** (0-10) ;
   la surprise engendre de nouvelles questions, la répétition engendre la
   **satiété**, trois lectures ternes font monter l'**ennui**
3. **Mort paisible** — quand la curiosité passe sous le seuil vital,
   l'esprit écrit son rapport final

### Où regarder les résultats

- 📓 `journal/<thème>.md` — le journal d'apprentissage (résumés à la
  première personne, faits appris, désirs nés en chemin, rapport final)
- 🧠 `state/<thème>.json` — l'esprit lui-même ; relancer le même thème
  **réveille le désir là où il s'était endormi**

### Coût

~1 requête Groq par cycle (+2 pour l'éveil et le rapport) ≈ 8 requêtes par
session. Le free tier en autorise 1 000/jour.

---

## 2. Le Jardin des Mots (`npm run garden`)

**Aucune clé nécessaire.** Wikipédia est la "physique" du monde.

```zsh
npm run garden
# puis ouvrez → http://localhost:5180
```

### Comment jouer

| Geste | Effet |
|-------|-------|
| Taper un mot + **Semer** | Plante une graine (énergie 100 %) |
| **Survoler une cellule** | Tooltip : sa lignée complète (`graine → … → mot`) |
| **Cliquer une cellule** | Caresse : ravive son désir (+0.5 d'énergie) |
| **Double-cliquer une cellule** | Ouvre son article Wikipédia dans un onglet |
| **⌥ Alt + clic une cellule** | 🔭 Exploration profonde IA : lit le web, rapporte des faits, ranime la cellule *(clé Groq requise)* |
| Resemer un mot vivant | Le recharge et il refleurit |
| Semer plusieurs graines | Plusieurs colonies qui se disputent l'espace |

### Les règles de vie (esprit jeu de la vie)

- 🌸 **Floraison** : la cellule la plus énergique lit son article Wikipédia ;
  3 liens inédits deviennent ses enfants (l'énergie se transmet : ×0.75 + 0.15)
- 😋 **Satiété** : fleurir coûte la moitié de son énergie
- ⏳ **Vieillissement** : tout décline, plus vite si le jardin est bondé
- 💀 **Surpopulation** : au-delà de 70 cellules, les plus faibles meurent
- 🎲 **Sérendipité** : 20 % du temps, une cellule au hasard fleurit
  (pas la plus désirée)

### Lire la visualisation

Chaque mot porte un **génome graphique** dérivé de ses lettres : le même mot
aura toujours les mêmes pétales, la même nuance, la même police — comme une
espèce dans un herbier.

| Forme | Stade de vie |
|-------|--------------|
| ★ étoile | graine semée par vous (pas encore fleurie) |
| ● disque | bouton — attend son tour de fleurir |
| ✿ fleur à pétales | a fleuri et engendré des mots (5-8 pétales selon le mot) |
| ○ anneau creux | floraison stérile (plus rien d'inédit autour) |

- **Teinte** = génération (+ nuance propre au mot)
- **Taille + lumière** = énergie (le désir restant)
- **Police** = génome du mot (serif / sans / monospace) ; les graines en
  *Georgia italique*, comme des noms d'espèces
- **Anneau qui s'étend + pollen** = la cellule vient de fleurir
- **Poussière grise** = une cellule vient de mourir
- **Filaments courbés** = liens de filiation (chaque mot courbe à sa façon)

### 📖 L'herbier — retrouver les associations

Chaque session de jardin écrit un fichier `journal/jardin-<date>.md` :
toutes les graines et floraisons y sont consignées **avec leur lignée
complète**, par exemple :

```
- tick 12 · **Verethragna** ✿ → Nergal · Arash l'archer · Garchasp
  lignée : la mythologie nordique → Mythologie perse → Verethragna
```

C'est la mémoire permanente du jardin : même après sa mort, les chemins
d'association restent lisibles.

### Ce qu'il faut savoir

- Wikipédia limite les clients anonymes (~10 requêtes par rafale). Le jardin
  fleurit donc toutes les **4 secondes** et marque une pause quand il reçoit
  un refus (HTTP 429) — visible dans le terminal : `⏸ Wikipédia demande une pause`.
- Le jardin vit dans la mémoire du serveur : fermer le terminal = mort du
  jardin (pas de sauvegarde pour l'instant — voir pistes ci-dessous).
- Le terminal du serveur raconte la vie du jardin :
  `🌸 tick 14 · « Convection » fleurit → 3 enfant(s) : …`

---

## 3. Dépannage

| Symptôme | Cause probable | Remède |
|----------|----------------|--------|
| `GROQ_API_KEY manquante` | `.env` absent ou vide | `cp .env.example .env` puis coller la clé |
| Le jardin s'éteint vite | Normal si une seule graine pauvre en liens | Semer d'autres mots, cliquer les cellules |
| `⏸ Wikipédia demande une pause` en boucle | Rate-limit prolongé | Attendre ~30 s, le jardin repart seul |
| Port 5180 occupé | Ancien serveur encore vivant | `pkill -f "tsx src/garden.ts"` puis relancer |
| Fichiers `._*` parasites | macOS sur disque exFAT | Ignorés par `.gitignore`, sans danger |

---

## 4. Pistes d'amélioration

### Court terme (faciles)
- ~~Tooltip au survol~~ ✅ fait (lignée complète)
- ~~Double-clic → article Wikipédia~~ ✅ fait
- **Sauvegarde du jardin** : persister l'état dans `state/garden.json`
  comme le fait déjà l'esprit explorateur
- **Son génératif** : en réflexion — design sonore contemplatif d'abord
  (voir discussion : gamme pentatonique, plafond de polyphonie, VAD/OCEAN
  des mots → hauteur et timbre)

### Moyen terme
- ✅ **Fusion des deux systèmes** *(v1 faite — ⌥ Alt-clic)* : cliquer une cellule
  du jardin → lance une exploration profonde `explore` sur ce mot ; les faits appris
  nourrissent l'énergie de la cellule (recherche web large par défaut)
- **Nouveauté par embeddings** : remplacer le Jaccard lexical par VoyageAI
  (déjà utilisé dans bots-agent) pour détecter les vraies redites sémantiques
- **Satiété par catégorie** : utiliser les catégories Wikipédia pour
  reproduire dans le jardin la satiété par sous-thème de l'esprit explorateur
  (anti-piège : cf. la dérive « labels de disques » rencontrée en test)

### Long terme — encoder un désir « de type humain »
Voir la discussion détaillée dans la conversation Claude du 12/06/2026 :
- **Erreur de prédiction de récompense** (dopamine, Schultz) : prédire avant
  de lire, être récompensé par l'écart
- **Progrès d'apprentissage** (Oudeyer) : désirer là où l'on progresse le
  plus vite, pas là où c'est juste nouveau
- **Information gap** (Loewenstein) : la curiosité culmine au bord du connu
- **Wanting vs liking** (Berridge) : apprendre à distinguer ce qu'on désire
  de ce qui nourrit vraiment
- **Consolidation / rêves** (Schmidhuber) : récompenser les insights qui
  compressent le savoir existant
- **Personnalité OCEAN** : brancher le service psycholinguistique (:8042)
  pour moduler le désir selon l'humeur et l'ouverture
