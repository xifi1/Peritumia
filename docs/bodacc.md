# Suivre les annonces BODACC d’une entreprise

Dans la fiche d’une entreprise rattachée à une partie du dossier, **Veille BODACC** affiche les relevés déjà conservés. La veille fonctionne sur demande. Une [programmation facultative](veille-beta4.md) permet au serveur de consulter la première page à intervalles réguliers.

## Interroger les publications

1. Vérifiez le SIREN affiché. Choisissez éventuellement une famille d’annonces et une période de **parution**. Les deux dates sont incluses. Les familles comprennent notamment les procédures collectives, les radiations et les modifications.
2. Cliquez sur **Interroger le BODACC** pour obtenir les 20 premières publications, par date décroissante. Pour consulter la suite, utilisez **Interroger la page 2**, puis les pages suivantes. Chaque clic envoie une demande distincte. Un changement de critères relance la pagination à la première page au prochain clic.
3. Vérifiez le nombre de résultats reçus, retenus et écartés. Le total indiqué par le fournisseur peut comprendre des doublons ou des références incohérentes. Lorsque le résultat est partiel, poursuivez la consultation ou réduisez la période. La pagination s’arrête à la page 499 pour rester sous la limite de 10 000 résultats de [l’API Explore 2.1](https://help.opendatasoft.com/apis/ods-explore-v2/explore_v2.1.html).
4. Utilisez **Ouvrir l’avis sur bodacc.fr** pour lire la publication d’origine. Lorsque la date du jugement est disponible, la fiche la distingue de la date de parution. Examinez aussi les avis rectificatifs et les annulations. La présence ou l’absence d’une annonce dans un relevé ne suffit pas à établir la situation actuelle de l’entreprise.

La [DILA décrit les publications couvertes par le BODACC](https://www.data.gouv.fr/dataservices/api-bulletin-officiel-des-annonces-civiles-et-commerciales-bodacc). Le connecteur utilise le [jeu des annonces commerciales](https://bodacc-datadila.opendatasoft.com/explore/dataset/annonces-commerciales/information/) et les champs décrits dans la [console officielle](https://bodacc-datadila.opendatasoft.com/explore/dataset/annonces-commerciales/api/).

## Comprendre les rapprochements et l’historique

- Peritumia exige une occurrence exacte du SIREN dans le champ `registre`, en neuf chiffres ou en trois groupes de trois. Une simple mention dans du texte, un nom similaire et un SIRET seul ne suffisent pas. Une annonce sans registre exploitable peut donc manquer. Si le registre contient plusieurs références, vérifiez le rôle de l’entreprise dans l’avis.
- **Nouvelle annonce** indique la première détection d’un identifiant dans ce dossier pour cette entreprise. Une ancienne publication découverte aujourd’hui peut donc apparaître comme nouvelle. Les doublons identiques comptent une seule fois. Deux descriptions conservées incompatibles pour le même identifiant sur une page entraînent l’exclusion de cet identifiant.
- **Marquer comme lue** et **Marquer à lire** modifient un état partagé entre les membres autorisés du dossier. Lorsqu’une nouvelle consultation révèle une modification des champs conservés pour le même identifiant, l’annonce repasse à lire. Une modification limitée au texte intégral peut passer inaperçue. Un rectificatif portant son propre identifiant reste une publication distincte.
- **Historique BODACC** permet de revoir chaque page consultée avec sa date de consultation, ses critères et les informations retenues à cette date. Une ancienne version est signalée et sa lecture ne peut plus être modifiée. Une annonce absente d’un relevé ultérieur reste conservée.
- **Toutes les annonces conservées** regroupe les résultats déjà obtenus. Le filtre par famille, le filtre de lecture et les pages de cette liste fonctionnent localement. La synthèse exploite au plus les dix annonces conservées les plus récentes, classées par date de parution. Les compteurs portent sur l’ensemble des annonces conservées. Aucune actualisation externe n’accompagne la synthèse.

## Accès et données transmises

L’ouverture de la fiche, la consultation de l’historique et le marquage de lecture utilisent la base locale. Seuls les membres autorisés à modifier le dossier peuvent interroger le service ou changer l’état de lecture. Les droits et le rattachement sont contrôlés de nouveau à réception de la réponse. Retirer une entreprise du dossier supprime ses relevés et ses états de lecture dans ce dossier. Un nouveau rattachement démarre une veille vide.

À chaque interrogation, le serveur contacte en HTTPS `bodacc-datadila.opendatasoft.com` avec le SIREN, les filtres choisis, le tri, la liste fixe des champs et la pagination. Le fournisseur reçoit aussi l’adresse IP du serveur. Le nom de la partie, son rôle, le numéro du dossier, les documents et les identifiants de connexion restent dans Peritumia. Les liens externes s’ouvrent sur action de l’utilisateur, sans transmission de l’URL de la fiche comme référent.

Les relevés conservent l’identifiant public, la famille, le type d’avis, les dates, le tribunal si disponible, certains libellés de jugement reconnus, l’indication d’un registre multiple et le lien d’origine. Les noms des personnes, les adresses et le texte intégral du jugement ne sont pas repris des champs correspondants. La DILA rappelle les précautions de réutilisation des [données pouvant contenir des informations personnelles](https://www.data.gouv.fr/datasets/bodacc).

En cas de quota atteint, de délai dépassé ou de réponse inexploitable, le relevé précédent reste disponible. Réessayez manuellement plus tard.

## Vérification locale

`node --import tsx --test tests/bodacc.test.ts` utilise une base SQLite temporaire et des réponses fictives. Les scénarios vérifient les filtres, les lectures, la pagination, les corrections, la confidentialité des requêtes, les erreurs, les changements de droits et la suppression du rattachement.
