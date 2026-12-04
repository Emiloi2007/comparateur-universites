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

Les données viennent **directement du Google Sheet** « Eloi Etude » : il suffit de le modifier, et le site affiche les changements au prochain chargement de la page. Il n'y a rien à pousser sur GitHub.

- Onglet **Universités** : une ligne par école. Le site repère les colonnes par le début de leur titre (« Université », « Ville », « Frais/an (€) », « Accessibilité »…). On peut donc ajouter des colonnes ou en changer l'ordre, mais il ne faut pas renommer ces titres.
- Onglet **Coordonnées (site)** : pour chaque école, Latitude, Longitude et **Groupe de candidature**. Le nom de l'école doit être écrit exactement comme dans l'onglet Universités. Une école sans coordonnées n'apparaît pas sur le site.
- Le Sheet doit rester partagé en « Tous les utilisateurs disposant du lien : Lecteur ».

Si Google ne répond pas, le site utilise la copie de secours `universites.json` et l'indique sous la liste (« copie de secours »). Pour rafraîchir cette copie, remplacer le fichier puis :

```
git add universites.json
git commit -m "Mise à jour des données"
git push
```

Le lien vers le Sheet (son identifiant et les numéros d'onglets `gid`) est en haut de la section « Source des données » dans `app.js`.

Champs de `universites.json` : `nom, ville, pays, prog, langue, duree, devise, frais, logement, ft, qs, niveau, acc, vise, bac, tests, plateforme, frais_candidature_eur, groupe_candidature, lien, alumni, lat, lng, rem`. `frais_candidature_eur` peut valoir `null` (affiché « non communiqué »).

Les frais en € viennent de la colonne « Frais/an (€) » du Sheet (donc des taux de l'onglet Hypothèses). Les taux en haut de `app.js` (GBP 1.15, CHF 1.07) ne servent que si cette colonne est vide ou pour la copie de secours. L'ordre des groupes de candidature est aussi en haut de `app.js`. Les choix « Mes candidatures » sont gardés dans le navigateur (localStorage), donc propres à chaque appareil.
