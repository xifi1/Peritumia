# Pages légales — préparation de publication

La notice de confidentialité a été revue le **14 décembre 2026**. Mert Ozgur édite le site à titre personnel. Son adresse de contact pour les données personnelles est **admin@peritumia.fr**.

## Périmètre du 14 décembre 2026

La revue concerne les ajouts de la vitrine, les sept captures, les onze exercices, les fiches du catalogue qui leur correspondent, le pilotage, l’annuaire et les notices publiques. La [revue des exemples](revue-exemples.md) détaille les références et les hypothèses. Le périmètre des tests est la compilation locale du site public isolé. Les paramètres des prestataires en production et les traitements propres à un cabinet ne sont pas audités ici.

- Les exercices reposent sur des faits fictifs et des analyses préparées. Ils ne traitent pas de situations réelles soumises par les visiteurs. Cette limite vaut aussi pour les accès directs aux exercices. Voir la [loi du 31 décembre 1971, articles 54 et 66-1](https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000508793).
- L’accueil et la notice distinguent les recherches locales des connexions à des tiers. Ils rappellent les précautions de secret professionnel, la transmission du document complet à l’éditeur bureautique configuré et les limites du mode temporaire. Voir l’[article 66-5](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000023780802) et le [guide du CNB sur la déontologie et l’IA](https://cnb.avocat.fr/actualite/le-cnb-adopte-un-guide-sur-la-deontologie-et-l-intelligence-artificielle).
- Les recherches et choix de démonstration restent en mémoire, sous réserve des fonctions propres au navigateur. Les adresses de page, les requêtes d’hébergement, le choix de mesure d’audience et l’ouverture volontaire d’une source sont distingués des saisies. Les [tests du consentement](../../tests/site/analytics-consent.spec.ts) vérifient que l’outil Analytics est absent du catalogue et de la démo, y compris après accord. Le retrait est possible sur les pages proposant le choix. Voir les [articles 12 et 13 du RGPD](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre3) et les [recommandations de la CNIL sur les traceurs](https://www.cnil.fr/fr/cookies-et-autres-traceurs/regles/cookies/FAQ).
- La notice du site explique des fonctions du logiciel installé. Chaque cabinet détermine en situation réelle ses finalités, bases légales, habilitations, délais de conservation, contrats de sous-traitance et garanties de transfert. Il informe les personnes concernées avant la collecte, notamment par questionnaire ou lors d’une demande de signature. Voir les [flux de données](../privacy.md) et les [articles 28 et 32 du RGPD](https://www.cnil.fr/fr/reglement-europeen-protection-donnees/chapitre4).

Les mentions d’éditeur reposent sur le statut non professionnel et les informations fournies à l’hébergeur déjà déclarés par l’éditeur. Réexaminer ces mentions en cas de changement de statut, d’exploitation commerciale ou d’hébergeur, au regard de l’[article 1-1 de la LCEN](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049568614).

## Informations confirmées

- L’éditeur confirme avoir communiqué son identité complète, son adresse et son téléphone à Vercel. Ces coordonnées personnelles ne sont pas reproduites dans le dépôt.
- Conservation des e-mails reçus : **un an**, confirmée par l’éditeur.
- Mesure d’audience conservée **avec consentement préalable**, conformément au choix de l’éditeur. Refus et acceptation aussi accessibles, retrait dans le footer, choix mémorisé 180 jours. L’absence de cookie tiers ne sert pas de justification d’exemption.
- Les pages de licence distinguent AGPL-3.0-only, notices npm/polices et intégration bureautique AGPL. Voir [la revue open source](open-source-review.md).

## Hébergement et conservation

La revue du 1er octobre 2026 a relevé un abonnement **Pro** sans option Web Analytics Plus. Le 11 décembre 2026, la configuration du projet confirme que Web Analytics est activé et que l’équipe utilise le plan Pro. La documentation publique de Vercel donne les fenêtres de consultation ci-dessous.

| Élément | Durée ou critère documenté | Limite de cette information |
| --- | --- | --- |
| Choix Analytics du navigateur | 180 jours, appliqués par le code | Effacer les données du site efface aussi ce choix. |
| Identifiant de session Analytics | 24 h selon Vercel | Ce n’est pas la durée de conservation de toutes les statistiques. |
| Statistiques accessibles, Pro sans Analytics Plus | Fenêtre de 12 mois | Une fenêtre de consultation ne prouve pas la suppression de toutes les copies internes. |
| Journaux runtime Vercel | Documentation : Pro standard 1 jour, avec Observability Plus 30 jours | Ne pas appliquer ces délais à tous les journaux de sécurité/CDN ou aux sauvegardes internes. Le site n’héberge pas l’API Peritumia. |
| Données techniques internes de l’hébergeur | Vercel indique une conservation nécessaire à ses obligations, à la sécurité, à ses finalités légitimes et aux litiges, suivie de suppression ou anonymisation | Pas de durée maximale universelle publiée. Une garantie spécifique doit être obtenue du fournisseur, pas déduite du tableau de bord. |
| E-mails à l’éditeur | Un an | Politique à appliquer aussi aux copies de messagerie gérées par l’éditeur. |

La revue du 11 décembre 2026 a porté sur les informations à fournir selon la CNIL, les critères de conservation de Vercel, ses garanties de transfert et la documentation de Web Analytics. Les parcours de consentement et les pages mesurées figurent dans [le guide des flux de données](../privacy.md). La notice doit être revue lors d’un changement de plan, d’option, de prestataire ou de traitement.

Sources consultées le 1er octobre 2026 :

- [LCEN, article 1-1](https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000049568614)
- [CNIL — information des personnes](https://www.cnil.fr/fr/conformite-rgpd-information-des-personnes-et-transparence)
- [CNIL — cookies et traceurs](https://www.cnil.fr/fr/cookies-et-autres-traceurs/que-dit-la-loi)
- [CNIL — recommandation consolidée, janvier 2026](https://www.cnil.fr/sites/default/files/2026-01/recommandation_cookies_consolidee.pdf)
- [Vercel — confidentialité Analytics](https://vercel.com/docs/analytics/privacy-policy)
- [Vercel — fenêtres Analytics](https://vercel.com/docs/analytics/limits-and-pricing)
- [Vercel — journaux runtime](https://vercel.com/docs/logs/runtime)
- [Vercel — politique de conservation et coordonnées](https://vercel.com/legal/privacy-notice)
- [Vercel — accord de traitement des données](https://vercel.com/legal/dpa)
- [AGPLv3 — texte de licence](https://www.gnu.org/licenses/agpl-3.0.en.html)

## Mise à jour des sources du 15 décembre 2026

La [revue globale](revue-globale.md) couvre les 75 fiches, les parcours installés et les traitements de la vitrine. Le catalogue distingue les simulations du suivi comptable réel. Le site compilé définit `no-referrer`. Le consentement ne déclenche la mesure que sur les quatre pages prévues. Le texte du 15 décembre complète la notice du site et distingue les informations à remettre par le cabinet. Le statut de l’éditeur et les durées déclarées ci-dessus restent des hypothèses à revalider en cas de changement. Aucun changement de production n’est impliqué par cette revue locale.
