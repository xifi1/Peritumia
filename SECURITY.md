# Signaler une vulnérabilité

Contact privé : **admin@peritumia.fr**, objet « Peritumia — sécurité ».

N’ouvrez pas d’issue publique pour une faille, un contournement d’accès ou un secret exposé. Ne transmettez jamais de clé, de kit de secours, de phrase secrète, de base de données, de sauvegarde ou de pièce client. Votre message peut inclure les éléments suivants.

- le commit ou la version concernée et le mode d’installation ;
- les étapes de reproduction avec des données fictives ;
- les rôles et espaces impliqués, le résultat attendu et le résultat observé ;
- l’impact estimé et, si disponible, une piste de correction ;
- un moyen de vous recontacter.

Le projet est maintenu à titre individuel : aucun délai de réponse ni niveau de service n’est garanti. La coordination de la correction et de sa divulgation se fait par échange privé. Ne publiez pas de preuve exploitante ni d’information permettant d’accéder à un tiers pendant cet échange.

## Versions et périmètre

La branche `main` est actuellement la seule branche suivie. Peritumia reste un pilote ; les anciennes révisions ne font pas l’objet d’un maintien de sécurité garanti. Installez les correctifs après sauvegarde, selon [le guide d’exploitation](docs/installation.md).

Les essais doivent viser votre propre installation isolée et des données fictives. L’autorisation ne s’étend pas aux services Openlegi, aux fournisseurs IA, à Vercel, à GitHub ni aux installations de tiers. Les problèmes propres aux dépendances peuvent être coordonnés avec leurs mainteneurs.

## Secret accidentellement publié

1. Révoquez ou renouvelez le credential auprès du service concerné. Supprimer une ligne Git ne suffit pas.
2. Recherchez son utilisation et les accès associés sans copier sa valeur dans un ticket ou un journal.
3. Coordonnez en privé le nettoyage de l’historique, des branches, artefacts et éventuels caches/forks. Une réécriture ne rend pas un credential à nouveau sûr.
4. Relancez les contrôles de secrets et documentez uniquement les références non sensibles de l’incident.

Si un kit de secours a été exposé, traitez toutes les sauvegardes associées comme potentiellement compromises. Dans la bêta 6, la rotation de la clé de la base (`rotate-key`) conserve le même destinataire de secours. Suivez le [guide de chiffrement](docs/security/chiffrement.md) pour remplacer le kit (`rotate-recovery`) depuis un hôte de confiance, puis créez et vérifiez une nouvelle sauvegarde. Les anciennes archives restent accessibles avec l’ancien kit. Renouvelez aussi les identifiants des services externes qui ont pu être exposés.

## Contrôle des images Docker

La [procédure de contrôle](docs/security/images.md) couvre Peritumia, ClamAV, Caddy et Euro-Office. Dès la RC5, un contrôle incomplet ou une seule détection Grype bloque la préparation des fichiers de publication. Toutes les gravités comptent, y compris les alertes ignorées et celles sans correctif. Les analyses [OpenVEX](docs/security/vex/README.md) documentent les conclusions applicables à une image précise et ne retirent aucune alerte du contrôle.

## Limites de l’installation actuelle

Le Compose local reste lié à la boucle locale. Le [profil serveur de cabinet](docs/serveur-cabinet.md) ajoute un proxy HTTPS, des cookies Secure, des inscriptions sur invitation, une vérification d’adresse et une [double authentification obligatoire](docs/security/comptes.md) par mot de passe et clé WebAuthn. La récupération par e-mail réinitialise uniquement le mot de passe. Inscrivez une seconde clé sur un autre appareil. Seul Caddy doit exposer le service et remplacer les en-têtes proxy. Ne publiez pas directement le port Express. Le SSO, la supervision de l’infrastructure et un audit externe restent à organiser selon l’exploitation. SQLite n’a pas de RLS native ici. Le serveur applique les [contrôles d’accès](docs/security/access-control.md).

La [bêta 5](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.5) chiffre les identifiants des services externes avec une clé présente sur l’hôte. Le contenu des dossiers et les sauvegardes restent en clair. Avant toute migration, protégez ces copies et conservez la clé historique avec la base.

Depuis la **bêta 6**, ces protections concernent les installations initialisées ou migrées au nouveau format.

- SQLCipher chiffre la base au repos. Les identifiants des services externes restent chiffrés en AES-256-GCM avec une clé stockée dans la base.
- Le déverrouillage automatique utilise une clé distincte hors du répertoire des données. Docker utilise par défaut le volume `unlock` et accepte aussi un [fichier privé externe](docs/installation.md#clé-de-démarrage-externe). Une copie des deux volumes peut suffire à ouvrir la base. En mode manuel, le serveur dérive la clé de déverrouillage d’une phrase secrète avec scrypt.
- Une enveloppe hybride ML-KEM-1024 et P-384 permet de récupérer la clé de la base. Conservez le kit privé hors du serveur, à l’écart des archives.
- Les sauvegardes chiffrées et authentifiées contiennent la base et son enveloppe de récupération. Protégez séparément les paramètres de l’installation et les secrets SMTP. Vérifiez la provenance et la date avant restauration. Une ancienne archive valide peut être présentée comme récente.

La compromission d’un hôte actif peut exposer les données et les clés. Chiffrez aussi les disques hébergeant les caches et journaux d’Euro-Office. Protégez les exports et les instantanés. L’index public LEGI reste en clair. Le mode temporaire ne supprime pas les obligations de conservation des fournisseurs externes.

Les sources de la bêta 9 incluent un [centre de sécurité](docs/security/centre.md), une [vérification des pièces](docs/security/pieces.md) et un [guide de réponse aux incidents](docs/security/cabinet.md). L’activation des sauvegardes hors site et du collecteur incombe à l’exploitant. Les règles GitHub en exemple sont désactivées. L’évaluation indépendante est prévue pour le passage en version stable de production.

Les scans de dépendances et de secrets complètent les tests ; leur réussite ne certifie pas l’absence de vulnérabilité. Les logs et rapports de scan susceptibles de révéler des identifiants doivent rester privés et expurgés.
