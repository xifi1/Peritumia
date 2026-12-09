# Contribuer à Peritumia

Peritumia est un pilote auto-hébergé pour le travail juridique en droit français. Le code original est sous [licence AGPL-3.0-only](LICENSE) ; les composants tiers conservent leurs licences, décrites dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Avant de commencer

- Pour un bug, utilisez le formulaire GitHub et un exemple entièrement fictif.
- Pour une évolution importante, décrivez d’abord le besoin et le périmètre dans une issue.
- Pour une vulnérabilité ou un secret exposé, suivez [SECURITY.md](SECURITY.md), sans ouvrir d’issue publique.

Ne joignez jamais de dossier client, contrat réel, clé API, token, cookie, fichier `.env`, base SQLite ou sauvegarde. Masquez aussi les noms, e-mails, URL contenant des identifiants et contenus des captures. Les pièces de `tests/fixtures/qualification/` peuvent servir de reproductions.

## Environnement de développement

Utilisez Node.js 24 LTS, npm et OpenSSL (certificats temporaires des tests SMTP). La CI utilise Linux ; Chrome est utilisé par défaut sur macOS, Chromium de Playwright sur Linux.

```sh
git clone --filter=blob:none --sparse https://github.com/xifi1/Peritumia.git
cd Peritumia
git sparse-checkout set --no-cone '/*' '!/legi/global/'
npm ci
npm run dev
```

Ouvrez `http://127.0.0.1:5173/app`. La base et les secrets de développement sont dans `.data/`, hors Git. Le [guide d’installation](docs/installation.md) décrit Docker Compose et Euro-Office ; le [guide des premiers pas](docs/premiers-pas.md) décrit les comptes et les connexions.

Les tests techniques fonctionnent sans clé IA réelle. Ne mettez pas de credentials de production dans la CI. Sur Linux, installez le navigateur avec `npx playwright install --with-deps chromium`. Pour l’édition et les exports réels, démarrez Euro-Office selon le guide d’installation.

## Proposer un changement

1. Créez une branche à partir de `main`.
2. Limitez la modification au problème traité. Conservez les conventions TypeScript/React et l’interface française.
3. Ajoutez les tests utiles : isolation des espaces et rôles pour une route, cas de régression pour un correctif, parcours navigateur pour un changement fonctionnel.
4. Mettez à jour la documentation et les notices lorsque le comportement, les flux de données ou les dépendances changent.
5. Ouvrez une pull request décrivant le problème, le comportement obtenu, les validations et les limites. Utilisez uniquement des captures fictives.

Avant la pull request :

```sh
npm run licenses:check
npm run build
npm test
npm run test:e2e:ci
npm run test:site
git diff --check
```

La CI exécute les contrôles à chaque pull request et poussée sur `main`. Les tests complets Docker/Euro-Office/sauvegarde-restauration et HTTPS/SMTP (`npm run test:server`) s’exécutent chaque semaine et sur lancement manuel. Les tests avec services simulés ne valident pas la qualité juridique d’une réponse IA. Voir le [protocole métier](docs/qualification-metier.md).

## Dépendances, licences et sécurité

Utilisez `npm ci` pour reproduire le verrou ; ne modifiez pas une version sans mettre à jour `package-lock.json`. Après une mise à jour, lancez `npm run licenses:generate`, relisez l’inventaire et les exceptions, puis joignez les notices nécessaires. Toute licence inconnue ou modification d’un composant copyleft doit être examinée avant fusion. N’effacez pas une alerte de secret en ajoutant une exclusion générale.

N’ajoutez pas de télémétrie, service distant ou envoi de documents sans documenter les données transmises et le choix de l’utilisateur. Les clés et le périmètre d’espace doivent être résolus côté serveur. Un compte de cabinet ne doit jamais utiliser une clé personnelle de repli.

En proposant une contribution, vous confirmez disposer des droits nécessaires pour la proposer sous la licence applicable aux fichiers concernés. Le texte AGPLv3 ne remplace pas les droits et obligations des composants tiers. Aucun accord de cession de droits supplémentaire n’est demandé ici.
