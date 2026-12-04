# Comparateur de bachelors en économie en Europe

Site statique (HTML + CSS + JavaScript, sans framework ni build) pour comparer des universités européennes : coûts, classements, admission, démarches de candidature, avec une carte interactive (Leaflet).

Fichiers : `index.html`, `style.css`, `app.js`, `universites.json` (les données), `.nojekyll`.

## Tester en local

Le site charge `universites.json` avec `fetch()`, il faut donc un petit serveur web (ouvrir `index.html` en double-clic ne marche pas) :

```
python -m http.server 8000
```

Puis ouvrir http://localhost:8000 dans le navigateur.

## Publier sur GitHub Pages

1. Pousser le dossier sur un dépôt GitHub (branche `main`).
2. Sur GitHub : **Settings > Pages**, « Source : Deploy from a branch », branche **main**, dossier **/ (root)**, puis **Save**.
3. Après une minute, le site est en ligne à l'adresse `https://<utilisateur>.github.io/<depot>/`.

Astuce : `?u=<numéro>` à la fin de l'adresse ouvre directement la fiche d'une université (le numéro est sa position dans `universites.json`, en partant de 0).

## Mettre à jour les données

Remplacer `universites.json` par la nouvelle version (même structure de champs), puis :

```
git add universites.json
git commit -m "Mise à jour des données"
git push
```

Le site se met à jour tout seul en une à deux minutes.

Champs utilisés : `nom, ville, pays, prog, langue, duree, devise, frais, logement, ft, qs, niveau, acc, vise, bac, tests, plateforme, frais_candidature_eur, groupe_candidature, lien, alumni, lat, lng, rem`. `frais_candidature_eur` peut valoir `null` (affiché « non communiqué »).

Les taux de change (GBP 1.15, CHF 1.07) et l'ordre des groupes de candidature sont en haut de `app.js`. Les choix « Mes candidatures » sont gardés dans le navigateur (localStorage), donc propres à chaque appareil.
