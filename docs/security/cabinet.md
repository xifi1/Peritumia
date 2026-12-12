# Dossier de sécurité du cabinet

Ce dossier complète les contrôles du [centre de sécurité](centre.md). Les mesures du [guide d’hygiène de l’ANSSI](https://messervices.cyber.gouv.fr/documents-guides/guide_hygiene_informatique_anssi.pdf#page=62) concernent aussi les personnes, les postes et les locaux. Un opérateur habilité vérifie chaque mesure sur l’installation et conserve le justificatif dans un espace protégé. Ne placez aucune donnée de cabinet dans ce dépôt.

## Préparer le registre des risques

Nommez un responsable, un suppléant et le décideur autorisé à suspendre le service. Conservez leurs coordonnées et les contacts de l’hébergeur et de la messagerie sur un support disponible durant une panne. Sur une fiche par risque, consignez le scénario, les dossiers exposés, le préjudice, la vraisemblance, les moyens de prévention et de détection, le responsable, le délai de correction et la décision sur le risque restant.

Faites fixer par la direction la perte de travail maximale acceptable et le délai maximal pour retrouver un dossier avant une audience. Réglez le seuil d’alerte sur les sauvegardes en conséquence. Une alerte sur l’hôte unique ne suffit pas en cas de panne complète. Prévoyez une surveillance indépendante.

## Contrôles sur site

Les numéros permettent de retrouver les actions et preuves dans le centre. La fréquence ci-dessous est une proposition à adapter.

| Mesures ANSSI | Qui et quand | Intervention et preuve |
| --- | --- | --- |
| 01–03 | Référent et direction, à l’arrivée ou au changement de prestataire | Faire répéter un signalement, la remise d’un document et la récupération sur données fictives. Inventorier services IA, messagerie, hébergement, éditeur et maintenance avec les données accessibles, sous-traitants, révocation, réversibilité et contacts. Conserver l’émargement et les décisions. |
| 04–07 | Exploitant, à chaque changement et trimestriellement | Maintenir le schéma des flux, les appareils autorisés et les administrateurs de l’hébergement, du code, des secrets et de l’application. Tester un départ fictif avec un dossier ouvert et vérifier toutes les délégations. |
| 08–13 | Administrateur du cabinet, à chaque arrivée, mobilité ou départ | Utiliser un compte nominatif de travail et un compte distinct pour les opérations privilégiées. Vérifier les clés de secours sur un second support, les droits sur les dossiers restreints, les personnes habilitées à exporter, les invitations et les abonnements. Documenter les droits nécessaires et leur révision. |
| 14–18 | Gestionnaire du parc, au provisionnement et mensuellement | Vérifier les versions prises en charge, le chiffrement des disques, le verrouillage, la protection des postes et le pare-feu sur tous les profils. Centraliser l’application des réglages. Inventorier les supports autorisés, exiger un support chiffré et vérifier le canal de transfert du fichier et celui du code. |
| 19–26 | Exploitant, après une modification réseau et au moins trimestriellement | Séparer postes, invités, administration et services publiés. Autoriser les flux indispensables sur la passerelle, interdire les sorties directes des traitements et vérifier les certificats. Examiner TLS, SPF, DKIM, DMARC, les délégations mail et les interconnexions partenaires. Contrôler les entrées dans les locaux techniques et le site de secours. Conserver les configurations expurgées et la revue d’accès. |
| 27–29 | Responsable des infrastructures, mensuellement | Réserver un poste et un réseau d’administration aux opérations privilégiées. Retirer les privilèges permanents sur les postes métier. Contrôler séparément l’accès à Docker, au stockage des clés et aux sauvegardes. Vérifier le [cloisonnement](exploitation.md) et les droits locaux effectifs. |
| 30–33 | Responsable mobilité, à l’enrôlement et en déplacement | Limiter les données téléchargeables et les applications de partage. Vérifier le chiffrement, la mise en veille, le canal distant, la confidentialité visuelle, le verrouillage et l’effacement ciblé du profil professionnel sur un appareil d’exercice. |
| 34–35 | Maintenance, à chaque avis et publication | Comparer les composants, les images, le moteur SQLCipher et les dépendances natives aux avis de maintenance. Classer l’urgence, programmer la correction, vérifier les empreintes des fichiers réellement déployés et conserver un retour arrière compatible avec les clés et sauvegardes. |
| 36–38 | Exploitant, surveillance continue et exercice trimestriel | Acheminer les événements hors de l’hôte, vérifier les alertes et leur destinataire, restaurer une archive courante et une génération antérieure avec leurs kits. Consigner les durées, les pièces retrouvées et les actions correctives. |
| 39–42 | Direction et référent, après incident ou changement important | Mettre à jour les contacts, jouer les scénarios ci-dessous et réviser les risques avec les équipes. Évaluer les offres qualifiées sur le périmètre réellement fourni et documenter les exceptions. L’installation de Peritumia ne confère aucune qualification. |

## Quatre exercices à réaliser avec des données fictives

**Poste perdu avant une audience.** Le référent horodate le signalement. L’utilisateur ferme la session depuis un appareil sûr avec sa seconde clé. En cas de doute, l’administrateur retire l’accès au cabinet, révoque les liens concernés et prévient l’exploitant. Recensez les copies locales et exportations. Examinez les connexions, les droits et les partages. Sur un poste sûr, faites retrouver à un autre collaborateur autorisé la dernière version de l’acte, les pièces et l’échéance. Mesurez le délai.

**Lien remis au mauvais destinataire.** Révoquez le lien du dossier. Vérifiez le retrait de l’accès et consultez les événements du portail. Si la portée est incertaine, le centre permet de révoquer tous les liens clients, agendas et invitations du seul espace courant. Contrôlez séparément la messagerie, les jetons d’autres services, les fichiers déjà téléchargés et les autres espaces. Vérifiez de nouveau l’identité du destinataire avant de publier un autre lien.

**Accès IA ou kit exposé.** Suspendez les transmissions IA de l’espace, protégez les preuves et révoquez les identifiants concernés auprès du service. Reconstituez le périmètre des transmissions avec le fournisseur et le registre pseudonymisé. Pour un kit compromis, isolez la machine concernée, confiez la reprise à un opérateur habilité sur un hôte de confiance, renouvelez les secrets exposés, la clé de la base et le kit selon le [guide de chiffrement](chiffrement.md). Contrôlez la nouvelle sauvegarde. Les copies antérieures restent exposées à l’ancien kit.

**Panne ou sauvegarde indisponible.** Sur l’environnement d’exercice, déclenchez une alerte de retard, faites-la recevoir par le suppléant et vérifiez les reçus de sauvegarde hors hôte. Restaurez sur une destination neuve, contrôlez les habilitations, les révocations, le contenu et l’état de l’éditeur avant réouverture. Si le scanner est indisponible, gardez les originaux séparément et reprenez les imports après son rétablissement.

Dans chaque cas, préserver les éléments utiles avec un accès restreint, faire examiner les éventuelles notifications par le responsable compétent et communiquer par un canal de confiance. Inscrire la chronologie, les décisions, la preuve de rétablissement et la date du prochain exercice. Cette organisation reprend les fonctions du [NIST CSF 2.0](https://www.nist.gov/publications/nist-cybersecurity-framework-csf-20) et les recommandations de la [SP 800-61 révision 3](https://csrc.nist.gov/pubs/sp/800/61/r3/final).

## Passage à la première version stable de production

Les protections GitHub actuelles sont conservées. Pour préparer la publication stable, prévoir une vérification indépendante des comptes, du cloisonnement entre cabinets, des partages, des documents, de la conception cryptographique et de la restauration de plusieurs générations. Remettre à l’évaluateur une installation isolée et des dossiers fictifs, le schéma des flux, la nomenclature, les preuves d’origine et la liste des exceptions.

Utiliser [OWASP ASVS](https://asvs.owasp.org/) niveau 2 comme cible de vérification, avec des contrôles renforcés sur les privilèges et les clés. Compléter le [Top 10 web](https://top10.owasp.org/2025/) par les [risques liés à l’IA générative](https://genai.owasp.org/llm-top-10/). Pour chaque observation, désigner un responsable, une échéance, une mesure compensatoire et un essai de correction. La décision d’ouvrir les dossiers sensibles appartient au cabinet après examen des résultats.
