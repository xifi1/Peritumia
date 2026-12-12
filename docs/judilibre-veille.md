# Contrôler une référence et suivre la jurisprudence d’un dossier

Ouvrez **Références juridiques** dans un dossier. Les contrôles et les veilles utilisent la connexion Judilibre de l’espace. Un administrateur la configure dans les réglages. Le **bac à sable** sert aux essais. Contrôlez les résultats en production avant de les utiliser pour le dossier.

## Vérifier un pourvoi ou un ECLI

1. Choisissez l’écrit et cliquez sur **Contrôler localement**. Cette première lecture n’interroge aucun fournisseur externe.
2. Sur un numéro de pourvoi ou un ECLI judiciaire français reconnu, vérifiez l’identifiant affiché. **Contrôler sur Judilibre** lance une recherche avec cet identifiant. Le serveur normalise les tirets et la ponctuation du pourvoi. Il accepte uniquement le format d’une référence et une confirmation explicite. Le dossier, le nom du client et le texte cité ne sont pas joints à la recherche.
3. Examinez les résultats de la première page, dans la juridiction par défaut du connecteur. La présence d’un numéro cité dans le corps d’une autre décision ne suffit pas. Peritumia compare l’identifiant aux numéros ou à l’ECLI fournis dans les métadonnées. Si la page ne contient aucune concordance, vous pouvez encore ouvrir les résultats proposés ou élargir la recherche dans Judilibre.
4. Cliquez sur **Lire et comparer dans Judilibre** pour demander le texte de la décision choisie avec son seul identifiant Judilibre. L’application vérifie la provenance et rapproche localement le passage entre guillemets du texte intégral. Le titre et le résumé sont exclus de cette comparaison. Un intitulé de section peut aider à distinguer un moyen d’une réponse de la juridiction.

Une concordance textuelle ne garantit ni l’attribution d’une formule à la juridiction, ni sa portée dans votre affaire. Une divergence peut tenir à une coupure, à une erreur de transcription ou à l’association du passage avec la mauvaise référence. Vérifiez le texte et son contexte. Les consultations Openlegi restent indépendantes.

## Créer une veille

Dans **Veille jurisprudentielle du dossier**, cliquez sur **Créer une veille**.

- Choisissez un intitulé interne. Il reste dans le dossier.
- Saisissez des mots-clés juridiques génériques. N’y placez aucun nom, aucune coordonnée ni aucun élément permettant d’identifier une partie. Les mots-clés sont transmis tels qu’ils figurent dans les critères confirmés.
- Sélectionnez la juridiction et, pour la Cour de cassation, la chambre et la solution si nécessaire. Vous pouvez limiter les dates des décisions.
- Cliquez sur **Enregistrer la veille**. Vous pouvez créer plusieurs veilles, les modifier, les archiver puis les réactiver. Ces opérations restent locales.

Les personnes autorisées à rédiger dans le dossier peuvent gérer et interroger ses veilles. En lecture seule, vous pouvez consulter les résultats déjà repérés et leur historique, et demander le texte public d’une décision. Le marquage de lecture est commun au dossier.

## Interroger et relire

**Interroger Judilibre** transmet les critères affichés à l’environnement indiqué. Par défaut, aucune tâche de fond n’est programmée. Une personne habilitée peut [autoriser une veille périodique](veille-beta4.md) avec alertes dans Peritumia. Ouvrir un dossier, relire l’historique, changer de filtre ou marquer une décision comme lue ne déclenche aucune requête auprès du fournisseur.

Chaque interrogation traite une page de 20 décisions au maximum, des plus récentes aux plus anciennes. Si d’autres résultats sont disponibles, cliquez sur **Interroger la page suivante** avec le numéro affiché. Le premier bouton reprend toujours la première page. En présence de nombreux résultats, resserrez la période ou les critères. Les pages peuvent évoluer entre deux appels. La veille ne couvre que les réponses effectivement reçues.

- Une décision est **nouvelle** lors de sa toute première détection dans cette veille et cet environnement. Sa date de publication peut être antérieure. Le premier passage sert aussi à constituer la liste initiale.
- Un résultat qui réapparaît conserve son état de lecture. **Marquer comme lue** et **Marquer à lire** modifient cet état sans demander à nouveau le texte. Le filtre **À lire** facilite le suivi.
- **Historique des interrogations** donne accès aux consultations réussies avec leur date, l’environnement, les critères, la page, les nombres de résultats et de nouveautés. **Afficher ces résultats** retrouve les décisions de la page, avec leurs métadonnées et leur état de lecture actuels. Changer les critères conserve les anciennes détections. Créez une autre veille pour repartir de zéro.
- **Lire la décision via Judilibre** demande le texte intégral. Si l’environnement actif diffère de celui de la détection, la consultation depuis cette veille attend le retour à l’environnement d’origine.

La base locale conserve les critères et les métadonnées des résultats, y compris les courts extraits disponibles, les dates de détection et la marque de lecture. Le texte intégral des décisions ouvertes ne rejoint pas cet historique. Les dates de consultation sont enregistrées en UTC et affichées dans le fuseau du navigateur. Les droits du dossier sont vérifiés de nouveau au retour du fournisseur. Un changement de connexion ou une modification concurrente de la veille empêche l’enregistrement d’un résultat périmé. Actualisez la veille et contrôlez les critères avant de relancer la recherche.

## Poser une question sur la décision

Depuis une vérification ou une veille, ouvrez le texte et cliquez sur **Utiliser comme source IA**. Vous pouvez d’abord sélectionner un extrait. L’assistant s’ouvre sur le dossier concerné. Si la conversation active est liée à un autre dossier, l’application vous avertit avant de quitter une session contenant du travail. Le changement de dossier ne joint aucune pièce. Vérifiez la sélection et relisez votre demande avant de confirmer l’envoi.

## Vérifications sur données fictives

```sh
node --import tsx --test tests/judilibre-watch.test.ts
npx playwright test tests/e2e/judilibre-watch.spec.ts
```

Les tests métier utilisent une base isolée et un connecteur simulé. Le parcours navigateur enregistre puis modifie la veille localement et simule les réponses de recherche et de lecture, sans identifiant fournisseur réel.
