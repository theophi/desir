# 🖥️ Setup Multi-Machine — macOS & Debian

Désir contient des dépendances avec **binaires compilés** (`esbuild`). Quand tu changes
de machine (macOS ↔ Debian), npm peut cacher des binaires pour l'**autre** OS dans
`node_modules/`. Solution rapide :

## 🚀 Solution 1 : Nettoyage complet (5 secondes)

```zsh
# Sur CHAQUE machine, avant de lancer npm run garden/explore
rm -rf node_modules package-lock.json
npm install
```

Cela force Node à **télécharger et compiler** les binaires pour ta plateforme actuelle.

---

## 🤖 Solution 2 : Script automatisé (optionnel)

Crée `~/.zshrc` ou `~/.bashrc` avec un alias magique :

```zsh
alias desir-setup='cd /Volumes/HP_Theo/Projet_Perso/Désir && rm -rf node_modules package-lock.json && npm install && npm run typecheck'
```

Puis, au démarrage sur une machine :
```zsh
desir-setup
```

---

## ✅ Prévention : `.npmrc` platform-aware

Ajoute à la racine du projet (déjà partagé) :

```ini
# .npmrc
save=true
engine-strict=true
```

Cela force npm à **valider** que les binaires installés matchent ta plateforme.

---

## 📋 Checklist avant de commiter

Si tu as modifié `package.json` / `package-lock.json` sur une machine :

1. Sur macOS :
   ```zsh
   npm ci
   npm run typecheck
   npm run probe -- "test"
   git add package.json package-lock.json
   git commit -m "deps: update for darwin-arm64"
   ```

2. Puis sur Debian, **sans copier `node_modules`** :
   ```bash
   git pull
   npm ci    # ← Node rechargera les bonnes versions Linux
   npm run typecheck
   npm run probe -- "test"
   ```

---

## 🆘 Si ça casse quand même

```zsh
# Diagnostic complet
npm list esbuild          # vérifie la version installée
node -v && npm -v        # affiche plateforme
uname -m                  # macOS=arm64, Debian=x86_64

# Dernier recours
npm cache clean --force
rm -rf ~/.npm
rm -rf node_modules package-lock.json
npm install
```

---

## 🌐 Gérer le serveur du jardin

### Lancer en arrière-plan (détaché)

```zsh
# Option 1 : nohup (simple, pas besoin d'alias)
nohup npm run garden > /tmp/garden.log 2>&1 &

# Option 2 : avec output en temps réel
npm run garden > /tmp/garden.log 2>&1 &

# Vérifier qu'il tourne
ps aux | grep garden
curl -s http://localhost:5180 | head -5
```

### Tuer le serveur

```zsh
# Option 1 : par nom (recommandé)
pkill -f "npm run garden"

# Option 2 : trouver le PID et tuer
ps aux | grep garden     # repère le numéro (PID)
kill <PID>
kill -9 <PID>           # force si hung

# Option 3 : par port
lsof -ti:5180 | xargs kill -9
```

### Alias zsh (optionnel mais pratique)

Ajoute à `~/.zshrc` :

```zsh
alias garden-start='nohup npm run garden -C /Volumes/HP_Theo/Projet_Perso/Désir > /tmp/garden.log 2>&1 &'
alias garden-stop='pkill -f "npm run garden"'
alias garden-log='tail -f /tmp/garden.log'
alias garden-check='ps aux | grep npm | grep garden'
```

Puis :
```zsh
garden-start    # démarre en arrière-plan
garden-stop     # arrête proprement
garden-log      # vois les logs en temps réel
garden-check    # vérifie que ça tourne
```

---

## 💡 Recommandation globale

Pour **tous** tes projets multi-plateforme : toujours `rm -rf node_modules && npm install`
quand tu changes de machine. C'est 5s, et ça épargne des heures de debug. 🎯
