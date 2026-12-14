# Rechercher une décision avec Judilibre

Judilibre est accessible depuis **Sources juridiques → Judilibre**. La consultation passe par la connexion PISTE de l’espace actif. Elle fonctionne indépendamment de la bibliothèque LEGI locale, d’Openlegi et des fournisseurs d’IA.

Pour rechercher une décision à partir d’une sélection Word, relire la requête, qualifier sa portée et insérer un extrait, suivez le [guide de recherche contextuelle](recherche-contextuelle.md).

## Configurer l’accès

1. Dans **Paramètres → Judilibre**, un administrateur choisit l’environnement correspondant à son application PISTE. Utilisez **Bac à sable** pour des essais et **Production** pour vos recherches de travail.
2. Choisissez le mode prévu pour l’application. Saisissez soit la clé d’API **KeyId**, soit l’identifiant et le secret client **OAuth 2.0**. N’utilisez pas les identifiants d’un autre environnement.
3. Cliquez sur **Enregistrer l’accès Judilibre**. Les champs sont vidés après l’opération. L’enregistrement ne vérifie pas les droits auprès de PISTE.
4. Cliquez sur **Tester la connexion enregistrée**. Peritumia interroge le service avec les identifiants enregistrés, sans mots-clés ni données de dossier. Si PISTE refuse l’accès, vérifiez l’environnement choisi, les identifiants et l’abonnement de votre application à Judilibre.

Dans un espace partagé, les membres utilisent la même connexion. Seul un administrateur peut la tester, la remplacer ou la supprimer. La suppression nécessite une confirmation et concerne tout l’espace. Un changement de connexion peut imposer de rouvrir les décisions sélectionnées.

## Rechercher et lire

Les mots-clés, filtres et paramètres de pagination sont transmis à Judilibre lors d’une recherche. Préférez une notion juridique ou une référence publique à des informations confidentielles sur un client.

- Choisissez la juridiction et, pour la Cour de cassation, la chambre et la solution souhaitées.
- Renseignez une période si nécessaire. Triez par pertinence ou par date, puis saisissez une expression, par exemple « clause de mobilité », et cliquez sur **Rechercher**.
- Parcourez les résultats par pages de dix. Au-delà des 10 000 premiers résultats accessibles, précisez la requête ou la période. Modifier un critère efface la liste courante. **Réinitialiser** rétablit les critères de départ.
- Ouvrez **Lire la décision** pour consulter le texte intégral. **Copier la référence** reprend l’intitulé, l’identifiant européen ECLI s’il est disponible et le lien. Si le navigateur empêche la copie, sélectionnez la référence proposée et copiez-la manuellement.
- **Source officielle** ouvre la fiche publique de la Cour de cassation dans un autre onglet. Contrôlez le texte et la portée de la décision avant de la citer. Les données du bac à sable servent aux essais.

## Joindre une décision à une question

Si vous disposez de droits de rédaction, ouvrez la décision et utilisez **Utiliser comme source IA**. Pour limiter le contenu à un passage, sélectionnez-le directement dans le texte, vérifiez le nombre de caractères puis cliquez sur **Utiliser l’extrait comme source IA**. Un extrait est obligatoire si la décision dépasse 40 000 caractères.

Vous pouvez préparer jusqu’à trois décisions. Une nouvelle sélection dans la même décision remplace le passage précédent. Le bouton de retrait permet d’écarter une référence avant l’envoi.

**Continuer avec l’assistant** permet de préparer votre question. Ajouter une décision ne déclenche aucun appel à un fournisseur d’IA. Vérifiez le contenu de la demande et les extraits retenus avant de les envoyer au fournisseur choisi.

Le serveur vérifie que le passage appartient à la décision ouverte dans cette session. Cette vérification repose sur une copie temporaire en mémoire, disponible au plus une heure. En cas d’expiration, de redémarrage ou de changement de connexion, retirez la source, rouvrez la décision et sélectionnez à nouveau le passage.
