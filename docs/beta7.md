# Bêta 7 · Sécurité du cabinet

Cette préversion est destinée aux essais sur données fictives. [Télécharger la bêta 7 et vérifier son empreinte](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.7) · [Installer en local](installation.md) · [Installer sur un serveur](serveur-cabinet.md)

## Avant de changer de version

1. **Conservez une copie restaurable.** Fermez les documents et utilisez le lanceur de la version actuelle. Vérifiez le kit associé, la sauvegarde, la configuration privée et la restauration dans un projet séparé. Pour une base en clair, suivez d’abord le [parcours de migration](installation.md#migrer-depuis-la-bêta-5).
2. **Préparez les utilisateurs.** Conservez le domaine HTTPS du cabinet. Vérifiez le relais de messagerie, les navigateurs et la disponibilité de deux moyens WebAuthn indépendants. Prévenez les utilisateurs que les sessions seront interrompues. Lisez le [parcours de première connexion](security/comptes.md).
3. **Vérifiez les volumes et les flux.** Réservez les ressources pour ClamAV et ses mises à jour. Contrôlez les disques de l’éditeur, les fichiers temporaires et les instantanés. Vérifiez la séparation du serveur, de la maintenance et du service documentaire dans le [guide d’exploitation](security/exploitation.md).
4. **Répétez la bascule avec des comptes fictifs.** Utilisez un réseau isolé et une résolution de noms privée si vous devez reproduire un domaine WebAuthn. Évitez les messages sortants et les connexions aux services réels. Vérifiez le refus des importations en cas de panne du scanner, la reprise des pièces et les cycles d’enregistrement, fermeture et réouverture dans Word.
5. **Validez la reprise.** Essayez la clé d’accès de secours, révoquez une session de test et vérifiez que le document ouvert ne peut plus être utilisé à travers cette session. Essayez la restauration sur une destination vide. Comparez les pièces et versions, la durée de reprise et l’âge du dernier document rétabli avec les objectifs du cabinet.

Les identifiants historiques sont mis à niveau à la connexion. Un retour à la bêta 6 exige de restaurer la copie compatible dans un projet séparé. Conservez les nouveaux travaux à part avant cette opération. Réévaluez les habilitations, clés, invitations et liens à chaque restauration. Ne démarrez jamais en parallèle deux instances sur la même base.

## Ce qui change

| Domaine | Comportement de la bêta 7 |
| --- | --- |
| Accès | Tous les membres du serveur utilisent un mot de passe puis une clé WebAuthn avec vérification locale de l’utilisateur. Le profil de développement local permet l’inscription facultative sur localhost. |
| Mots de passe et sessions | Les nouveaux mots de passe exigent 15 caractères au minimum et passent une liste de refus locale. Les empreintes scrypt sont versionnées. L’inactivité admise est de 30 minutes en serveur, 4 heures en local et la durée absolue de 12 heures dans les deux profils. |
| Documents | Le [contrôle des pièces](security/pieces.md) intervient en amont du traitement. Le serveur isole le traitement des documents et exige le scanner. Le profil local sans scanner reste réservé aux essais. |
| Partage et IA | Le mode confidentiel interdit les fournisseurs IA externes et les liens de dépôt simples. Une analyse locale aide à masquer les données sensibles. Le cabinet peut limiter les fournisseurs et suspendre les transmissions. |
| Exploitation | Le [centre de sécurité](security/centre.md) rassemble le suivi WebAuthn, le journal, les alertes, l’état de la sauvegarde, les actions d’urgence et le suivi déclaratif des 42 mesures de l’ANSSI avec leurs correspondances NIST. |
| Livraison | Les tâches automatisées couvrent les dépendances, les images, la nomenclature logicielle et la provenance des archives de version. Les protections GitHub actuelles sont conservées. |

## Conditions de passage en production

Conservez le [plan du cabinet](security/cabinet.md) avec les justificatifs hors du dépôt. La vérification indépendante des protections, de la cryptographie et des parcours métier est prévue pour le passage en version stable de production. Les contrôles automatisés et les déclarations du centre ne valent ni qualification ANSSI ni certification de conformité.
