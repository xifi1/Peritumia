import type { ReactNode } from "react";
import { ArrowLeft } from "@phosphor-icons/react";
import SiteFooter from "./SiteFooter";
import { SiteShortcuts } from "./SiteHeader";
import { useInitialAnchor } from "./useInitialAnchor";
import "./landing.css";
import "./legal.css";
import licenseText from "../LICENSE?raw";

type LegalPage = {
  title: string;
  description: string;
  updated: ReactNode;
  content: ReactNode;
};
export const legalPages: Record<string, LegalPage> = {
  "/mentions-legales": {
    title: "Mentions légales",
    updated: <time dateTime="2026-12-14">14 décembre 2026</time>,
    description:
      "Retrouvez les coordonnées de l’éditeur et de l’hébergeur du site Peritumia, ainsi que les informations sur le projet open source.",
    content: (
      <>
        <section>
          <h2>Éditeur du site</h2>
          <p>
            Ce site est édité à titre personnel par Mert Ozgur, particulier,
            également directeur de la publication.
          </p>
          <p>
            Contact : <a href="mailto:admin@peritumia.fr">admin@peritumia.fr</a>
            .
          </p>
          <p>
            Les coordonnées complètes de l’éditeur ont été communiquées à
            l’hébergeur.
          </p>
        </section>
        <section>
          <h2>Objet du site</h2>
          <p>
            Peritumia présente un projet d’espace de travail assisté par
            intelligence artificielle pour les professionnels du droit français,
            à installer dans leur propre environnement. Le site public ne
            propose ni création de compte ni dépôt de documents juridiques.
          </p>
        </section>
        <section>
          <h2>Hébergement du site public</h2>
          <p>
            Vercel Inc.
            <br />
            440 N Barranca Avenue #4133
            <br />
            Covina, CA 91723, États-Unis.
          </p>
          <p>
            <a href="https://vercel.com/legal/privacy-notice#contact-us">
              Coordonnées publiées par Vercel
            </a>{" "}
            · <a href="https://vercel.com/help">Contacter l’hébergeur</a>.
          </p>
        </section>
        <section>
          <h2>Propriété intellectuelle</h2>
          <p>
            Les conditions de réutilisation du code sont précisées sur la page{" "}
            <a href="/licence">Licence open source</a>. Les composants tiers
            conservent leurs licences et mentions propres. La présentation du
            projet ne transfère aucun droit sur les marques ou contenus
            appartenant à des tiers.
          </p>
        </section>
        <section>
          <h2>Informations juridiques et logiciel</h2>
          <p>
            Les exemples et captures illustrent le pilote à partir de dossiers
            fictifs. Les analyses sont préparées à l’avance et ne constituent
            pas une consultation juridique personnalisée. Vérifiez la version
            applicable des textes, les faits et la portée de chaque décision
            avant toute utilisation professionnelle.
          </p>
          <p>
            Les simulations n’engagent aucune partie. Aucun acte n’est signé,
            aucune facture n’est émise et aucune démarche n’est accomplie auprès
            d’un tiers. Dans le logiciel installé, les productions de l’IA et
            les projets d’actes restent à vérifier par le professionnel.
          </p>
        </section>
      </>
    ),
  },
  "/confidentialite": {
    title: "Confidentialité",
    description:
      "Découvrez quelles données le site public Peritumia traite, comment gérer votre choix de mesure d’audience et comment exercer vos droits.",
    updated: <time dateTime="2026-12-15">15 décembre 2026</time>,
    content: (
      <>
        <section>
          <h2>Qui traite vos données ?</h2>
          <p>
            Mert Ozgur, éditeur de peritumia.fr, est responsable des traitements
            liés à la visite du site et aux messages que vous lui adressez. Vous
            pouvez lui écrire à{" "}
            <a href="mailto:admin@peritumia.fr">admin@peritumia.fr</a>.
          </p>
        </section>
        <section id="demo">
          <h2>Démo et exemples interactifs</h2>
          <p>
            Vous pouvez essayer les parcours sans compte. Utilisez uniquement
            des données fictives, y compris dans les recherches. Le site traite
            les termes saisis et vos choix dans la mémoire du navigateur. Il ne
            les envoie ni à l’éditeur ni à un service externe et ne les
            enregistre pas dans le stockage local du navigateur.
          </p>
          <p>
            « Recommencer » réinitialise le parcours. Votre navigateur peut
            conserver les pages visitées dans son historique ou restaurer une
            page précédente. Les requêtes nécessaires à l’affichage du site
            restent visibles de l’hébergeur. La démo ne consulte aucune boîte de
            messagerie et ne sollicite aucun service d’IA. Si vous ouvrez un
            lien vers une source officielle, le site de destination reçoit la
            requête selon ses propres règles de confidentialité.
          </p>
        </section>
        <section>
          <h2>Lorsque vous consultez le site</h2>
          <p>
            Pour afficher une page, votre navigateur transmet à l’hébergeur
            Vercel l’adresse IP de votre connexion, l’adresse de la page
            demandée et des informations sur votre navigateur. L’éditeur
            s’appuie sur son intérêt légitime à rendre le site accessible et à
            le protéger contre les abus.
          </p>
          <p>
            Pour ses propres journaux techniques, Vercel détermine la durée de
            conservation selon ses besoins de sécurité, ses obligations légales
            et contractuelles et le règlement des litiges.{" "}
            <a href="https://vercel.com/legal/privacy-notice#how-we-retain-your-information">
              Consulter les critères de conservation de Vercel
            </a>
            .
          </p>
          <p>
            Vercel et ses sous-traitants peuvent traiter ces données hors de
            l’Espace économique européen, notamment aux États-Unis. Vercel
            déclare adhérer au cadre de protection des données UE–États-Unis
            pour les transferts qu’il couvre. Son accord prévoit aussi les
            clauses contractuelles types de la Commission européenne pour les
            transferts auxquels elles s’appliquent.{" "}
            <a href="https://vercel.com/legal/privacy-notice#data-privacy-framework">
              Cadre UE–États-Unis
            </a>
            {" · "}
            <a href="https://vercel.com/legal/dpa">
              Accord de traitement de Vercel
            </a>
            .
          </p>
        </section>
        <section>
          <h2>Mesure d’audience</h2>
          <p>
            Avec votre accord, l’éditeur utilise Vercel Web Analytics pour
            savoir quelles pages sont lues et améliorer le site. Seules les
            visites de l’accueil et des trois pages légales sont comptées. La
            démo et le catalogue ne chargent pas cet outil. Vercel reçoit
            l’adresse de la page visitée sans ses paramètres ni son fragment,
            ainsi que des informations sur la provenance de la visite, le
            navigateur et le type d’appareil.
          </p>
          <p>
            Le site charge l’outil uniquement si vous choisissez « Accepter ».
            Vous pouvez choisir « Refuser » et consulter toutes les pages. Votre
            navigateur mémorise votre réponse pendant 180 jours. Pour la
            modifier à tout moment, ouvrez « Choix de mesure d’audience » en bas
            de page. Le retrait arrête la mesure et ne remet pas en cause la
            licéité des traitements antérieurs fondés sur votre accord.
          </p>
          <p>
            Vercel distingue les visites au moyen d’un identifiant calculé à
            partir de la requête, sans cookie tiers, et l’abandonne après 24
            heures. Le forfait Pro de l’éditeur prévoit un historique standard
            de 12 mois dans le tableau de bord. Cette période de consultation
            ne garantit pas la suppression de toutes les copies chez l’hébergeur.{" "}
            <a href="https://vercel.com/docs/analytics/privacy-policy">
              Données utilisées par Web Analytics
            </a>
            {" · "}
            <a href="https://vercel.com/docs/analytics/limits-and-pricing">
              Périodes de consultation
            </a>
            .
          </p>
        </section>
        <section>
          <h2>Lorsque vous écrivez à l’éditeur</h2>
          <p>
            Si vous choisissez d’écrire, l’éditeur et son prestataire de
            messagerie traitent votre adresse électronique et le contenu du
            message. Pour les questions sur le projet, l’éditeur s’appuie sur
            son intérêt légitime à vous répondre. Pour une demande d’exercice de
            vos droits, il répond en vertu d’une obligation légale. Il conserve
            les échanges pendant un an. Merci de réserver les pièces de dossier
            au canal indiqué par votre cabinet.
          </p>
        </section>
        <section>
          <h2>Comment exercer vos droits ?</h2>
          <p>
            Pour accéder à vos données, les faire rectifier ou effacer, ou
            demander la limitation de leur traitement, écrivez à{" "}
            <a href="mailto:admin@peritumia.fr">admin@peritumia.fr</a>. Vous
            pouvez aussi vous opposer, pour des raisons tenant à votre
            situation, aux traitements fondés sur l’intérêt légitime. Le droit à
            la portabilité s’applique aux données que vous avez fournies lorsque
            leur traitement est automatisé et repose sur votre consentement.
          </p>
          <p>
            Vous pouvez retirer votre accord pour la mesure d’audience à tout
            moment. Vous pouvez également{" "}
            <a href="https://www.cnil.fr/fr/plaintes">
              adresser une réclamation à la CNIL
            </a>
            .
          </p>
        </section>
        <section id="cabinet">
          <h2>Si votre demande concerne un dossier de cabinet</h2>
          <p>
            Cette page décrit le site public. Le cabinet qui exploite une
            installation fournit sa propre notice, y compris pour les comptes,
            les questionnaires avant ouverture et les liens de dépôt. Demandez-la
            avant de saisir des informations. La fin d’un accès ne supprime
            pas les données déjà reçues, les téléchargements ou les sauvegardes.
          </p>
          <p>
            Adressez-vous directement au cabinet qui gère le dossier. Il choisit
            où conserver les pièces et les sauvegardes, qui peut y accéder et
            pendant combien de temps. La mesure d’audience du site public est
            absente du logiciel installé.
          </p>
          <p>
            Dans une installation de cabinet, les brouillons de questionnaire
            sont chiffrés dans le navigateur avant sauvegarde sur le serveur. Le
            cabinet peut lire les réponses transmises. Pour une signature
            simple, l’installation conserve notamment le PDF, le nom déclaré, le
            consentement, la signature, la clé publique et la date de réception.
            Le nom déclaré ne garantit pas l’identité du signataire. Demandez au
            cabinet sa notice sur les finalités, les destinataires, les durées
            de conservation et vos droits.
          </p>
          <p>
            La consultation du corpus LEGI et la recherche sémantique dans les
            dossiers se font sur l’installation du cabinet. Une recherche
            effectuée avec le connecteur Openlegi lui transmet les termes de la
            requête. Lorsque vous lancez une recherche, une veille ou un
            contrôle sur Judilibre, la Cour de cassation reçoit via PISTE les
            critères saisis ou la référence demandée. Dans Word, la proposition
            de recherche est préparée localement. Seuls les termes et le filtre
            que vous validez sont envoyés à Judilibre pour cette recherche. Les
            agents programmés contrôlent localement les critères définis. Une
            analyse par un fournisseur d’IA demande un envoi distinct.
          </p>
          <p>
            Lors d’une consultation de publications officielles, le serveur
            transmet l’identifiant du bulletin au BOFiP, le numéro CELEX à
            l’Office des publications de l’Union européenne pour EUR-Lex ou les
            mots-clés saisis au portail choisi de la CNIL ou de l’AMF. Relisez
            la requête avant de l’envoyer et retirez toute information
            confidentielle. Pour rechercher une entreprise, le logiciel transmet
            les termes saisis à l’API Recherche d’entreprises. Les consultations
            du BODACC et du registre national des entreprises transmettent le
            SIREN et, selon l’action choisie, les filtres ou la référence du
            document à la DILA ou à l’INPI. Si vous activez une veille
            périodique, les requêtes correspondantes sont répétées par le
            serveur jusqu’à l’arrêt ou la suspension du suivi.
          </p>
          <p>
            Chaque membre peut consulter sa messagerie en lecture seule sur un
            serveur IMAP autorisé par le cabinet. Pour Outlook, le membre
            choisit les autorisations Microsoft Graph de lecture des messages
            (Mail.Read) ou de lecture et d’écriture du calendrier
            (Calendars.ReadWrite). Le serveur chiffre les identifiants
            personnels de connexion. Lors d’une copie manuelle dans Outlook,
            l’événement contient le jour de l’échéance et un repère technique,
            sans nom de client ni intitulé du dossier. Ces connexions n’envoient
            aucun courriel.
          </p>
          <p>
            Le cabinet choisit les versions, justificatifs et informations
            accessibles au destinataire d’un espace client. Un abonnement à
            l’agenda permet à tout détenteur du lien de lire les dates
            attribuées et leurs repères, sans intitulé de dossier. Si vous
            utilisez l’assistant IA, le service sélectionné peut recevoir la
            demande, l’historique, les extraits inclus et les résultats des
            outils sollicités. Une session temporaire ne limite pas la
            conservation chez ce prestataire. Une adresse locale d’Ollama ou
            d’Open WebUI peut relayer des requêtes vers un service distant.
            Vérifiez la configuration et le modèle effectifs. Même en session
            temporaire, l’installation conserve des compteurs d’utilisation
            par demande pour le mois UTC en cours et le précédent. Les
            administrateurs de l’espace peuvent consulter ces compteurs et
            les estimations de coût. Ils ne contiennent ni le texte des
            échanges ni les clés d’accès.
            Ne transmettez à l’IA aucune information
            couverte par le secret professionnel. L’édition d’un document Word
            transmet le document complet à l’instance Euro-Office configurée.{" "}
            <a href="https://github.com/xifi1/Peritumia/blob/main/docs/privacy.md">
              Consulter le détail des données traitées par le logiciel
            </a>
            .
          </p>
        </section>
      </>
    ),
  },
  "/licence": {
    title: "Licence open source",
    updated: <time dateTime="2026-12-12">12 décembre 2026</time>,
    description:
      "Consultez la licence GNU AGPLv3 de Peritumia, les conditions de réutilisation et de redistribution du logiciel et les notices des composants tiers.",
    content: (
      <>
        <section>
          <h2>GNU AGPL version 3 uniquement</h2>
          <p>
            Le code original de Peritumia est proposé sous licence
            AGPL-3.0-only. Copyright © 2026 Mert Ozgur. Vous pouvez l’utiliser,
            le modifier et le redistribuer, y compris à des fins commerciales,
            sous les conditions de cette licence.
          </p>
          <p>
            Lors d’une redistribution, les obligations de conservation des
            notices, de licence et de fourniture des sources s’appliquent selon
            la forme distribuée. Une version modifiée utilisée par réseau doit
            proposer à ses utilisateurs un accès gratuit à ses sources
            correspondantes, conformément à l’article 13.
          </p>
          <p>
            La licence porte sur le logiciel. Elle n’impose pas la publication
            des dossiers clients, des clés d’accès ou des documents juridiques
            simplement créés ou traités avec Peritumia.
          </p>
          <p>
            Le logiciel est fourni en l’état, selon les exclusions de garantie
            et de responsabilité énoncées dans la licence, dans les limites
            autorisées par le droit applicable. Le texte ci-dessous est celui du
            fichier LICENSE du dépôt.
          </p>
          <details className="lp-license-disclosure">
            <summary>Lire le texte intégral de l’AGPLv3</summary>
            <pre className="lp-license-text">{licenseText}</pre>
          </details>
        </section>
        <section>
          <h2>Dépendances et composants tiers</h2>
          <p>
            Les dépendances et bibliothèques conservent leurs licences
            respectives. Euro-Office est un composant distinct ; les conditions
            de sa distribution et de ses composants doivent être examinées pour
            chaque installation ou redistribution.
          </p>
          <p>
            Le script d’intégration bureautique est fourni sous forme source,
            avec sa notice AGPL et ses mentions additionnelles. Ces composants
            conservent leurs propres mentions ; le choix de licence de Peritumia
            ne les remplace pas. L’inventaire npm et les réserves de
            redistribution sont documentés dans le dépôt.
          </p>
          <p>
            <a href="/third-party-notices.txt">
              Consulter les notices tierces de cette distribution
            </a>
            .
          </p>
        </section>
        <section>
          <h2>Services externes</h2>
          <p>
            La licence du code ne fournit pas d’accès à OpenAI, Anthropic,
            Mistral, Ollama Cloud, Open WebUI, Openlegi, Judilibre via PISTE ou
            aux services de l’INPI. Vous configurez vos propres accès et restez
            soumis aux conditions des services que vous choisissez.
          </p>
        </section>
        <section>
          <h2>Code et documentation</h2>
          {import.meta.env.MODE === "production" && (
            <p>
              <a href="/peritumia-sources.zip" download>
                Télécharger les sources de cette installation (ZIP)
              </a>
              {" · "}
              <a href="/peritumia-sources.zip.sha256" download>
                Empreinte SHA-256
              </a>
            </p>
          )}
          <p>
            Le{" "}
            <a href="https://github.com/xifi1/Peritumia">
              dépôt Peritumia sur GitHub
            </a>{" "}
            donne accès aux sources, à leur historique et aux guides
            d’installation.
          </p>
          <p>
            Pour distribuer ou exploiter une version modifiée, fournissez aux
            utilisateurs concernés les sources correspondant exactement à cette
            version, avec les éléments requis pour la construire et l’installer.
            Un lien vers un dépôt auquel ils n’ont pas accès ne constitue pas
            une mise à disposition des sources.
          </p>
        </section>
      </>
    ),
  },
};

export default function LegalPages({
  page,
  path,
}: {
  page: LegalPage;
  path: string;
}) {
  useInitialAnchor();
  return (
    <div className="lp lp-legal">
      <SiteShortcuts />
      <header className="lp-header">
        <a className="lp-wordmark" href="/" aria-label="Peritumia, accueil">
          Peritumia
        </a>
        <a className="lp-text-link" href="/">
          <ArrowLeft size={16} aria-hidden="true" />
          Retour au site
        </a>
      </header>
      <main className="lp-legal-main" id="contenu" tabIndex={-1}>
        <p className="lp-eyebrow">Informations sur le projet</p>
        <h1>{page.title}</h1>
        <p className="lp-legal-date">Mise à jour le {page.updated}</p>
        <div className="lp-legal-content">{page.content}</div>
      </main>
      <SiteFooter currentPage={path} />
    </div>
  );
}
