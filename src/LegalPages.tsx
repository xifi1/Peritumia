import type { ReactNode } from "react";
import { ArrowLeft } from "@phosphor-icons/react";
import SiteFooter from "./SiteFooter";
import "./landing.css";
import "./legal.css";
import licenseText from "../LICENSE?raw";

type LegalPage = { title: string; description: string; content: ReactNode };
export const legalPages: Record<string, LegalPage> = {
  "/mentions-legales": {
    title: "Mentions légales",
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
            Les présentations et exemples décrivent les fonctionnalités du
            pilote. Ils ne constituent pas une consultation juridique
            personnalisée. Les résultats produits par l’IA doivent être relus et
            leurs sources vérifiées avant toute utilisation professionnelle.
          </p>
        </section>
      </>
    ),
  },
  "/confidentialite": {
    title: "Confidentialité",
    description:
      "Découvrez quelles données le site public Peritumia traite, comment gérer votre choix de mesure d’audience et comment exercer vos droits.",
    content: (
      <>
        <section>
          <h2>Périmètre de cette page</h2>
          <p>
            Mert Ozgur est responsable des traitements décrits sur cette page,
            qui concerne le site public Peritumia hébergé sur Vercel. Pour toute
            question ou demande relative à vos données :{" "}
            <a href="mailto:admin@peritumia.fr">admin@peritumia.fr</a>.
          </p>
          <p>
            Le site ne comporte pas de formulaire de connexion, de newsletter ou
            d’import de documents. Vos dossiers, clés API et accès Openlegi ne
            sont pas demandés sur ce site.
          </p>
        </section>
        <section>
          <h2>Hébergement et navigation</h2>
          <p>
            Pour servir les pages et protéger son infrastructure, Vercel traite
            des informations techniques liées aux requêtes, notamment l’adresse
            IP et les caractéristiques du navigateur. Vercel est établi aux
            États-Unis et utilise une infrastructure internationale.
          </p>
          <p>
            Les conditions de traitement et de transfert sont décrites dans l’
            <a href="https://vercel.com/legal/dpa">
              accord de traitement des données de Vercel
            </a>
            . Le fonctionnement et la sécurité du site répondent à l’intérêt
            légitime de l’éditeur de rendre le projet accessible et de prévenir
            les abus.
          </p>
        </section>
        <section>
          <h2>Mesure d’audience</h2>
          <p>
            Avec votre consentement préalable, le site public utilise Vercel Web
            Analytics pour mesurer sa fréquentation : pages consultées,
            provenance des visites et informations générales sur le navigateur
            et l’appareil. Aucun événement portant sur un dossier juridique
            n’est configuré.
          </p>
          <p>
            Selon Vercel, cet outil identifie les visites à partir d’une
            empreinte de la requête, sans cookie tiers ; l’identifiant de
            session est abandonné après 24 heures. Ce délai ne correspond pas à
            la durée de conservation de toutes les statistiques.
          </p>
          <p>
            <a href="https://vercel.com/docs/analytics/privacy-policy">
              Fonctionnement et confidentialité de Vercel Web Analytics
            </a>
            .
          </p>
          <p>
            La mesure d’audience vise à comprendre l’utilisation du site et à
            améliorer sa présentation. Elle repose sur votre consentement.
            Accepter ou refuser est possible sans empêcher la consultation du
            site. Le choix est conservé 180 jours dans votre navigateur. Vous
            pouvez le modifier ou le retirer via « Choix de mesure d’audience »
            dans le pied de page. Aucun script Analytics n’est chargé avant
            votre accord. Les paramètres de requête et fragments des URL sont
            retirés des pages mesurées.
          </p>
        </section>
        <section>
          <h2>Contact et conservation</h2>
          <p>
            Si vous écrivez à l’éditeur, votre adresse e-mail et le contenu de
            votre message servent à traiter votre demande, sur le fondement de
            l’intérêt légitime à répondre aux sollicitations relatives au
            projet. Ces échanges ne sont pas utilisés pour une prospection
            commerciale.
          </p>
          <p>
            Les échanges reçus par e-mail sont conservés un an. Le plan Vercel
            Pro utilisé, sans option Analytics Plus, donne accès à une fenêtre
            de statistiques de 12 mois, selon la{" "}
            <a href="https://vercel.com/docs/analytics/limits-and-pricing">
              documentation de Vercel
            </a>
            . Cette fenêtre de consultation et les 24 heures de l’identifiant
            Analytics ne constituent pas une garantie de suppression de
            l’ensemble des données chez l’hébergeur.
          </p>
          <p>
            Pour ses traitements techniques internes, Vercel détermine la durée
            nécessaire à l’exécution de ses obligations contractuelles et
            légales, à la sécurité et à la gestion des litiges, puis supprime ou
            anonymise les données selon sa{" "}
            <a href="https://vercel.com/legal/privacy-notice#how-we-retain-your-information">
              politique de conservation
            </a>
            . Une durée maximale unique pour tous ces traitements n’est pas
            publiée par Vercel. Vous pouvez contacter l’éditeur pour toute
            demande concernant leur conservation ou leur suppression.
          </p>
        </section>
        <section>
          <h2>Votre installation de Peritumia</h2>
          <p>
            Les versions locales ne chargent pas Vercel Analytics. La personne
            ou l’organisation qui exploite une installation gère ses comptes,
            ses données et ses sauvegardes. Les demandes IA et les extraits
            utiles sont transmis au fournisseur configuré ; les recherches
            juridiques sont transmises à Openlegi.
          </p>
          <p>
            La politique de cette installation et celles des fournisseurs
            choisis doivent être consultées pour ces traitements, distincts du
            site de présentation.
          </p>
        </section>
        <section>
          <h2>Vos droits</h2>
          <p>
            Selon le traitement et les conditions applicables, vous pouvez
            demander l’accès, la rectification, l’effacement ou la limitation du
            traitement de vos données, ou exercer un droit d’opposition.
            Adressez votre demande à{" "}
            <a href="mailto:admin@peritumia.fr">admin@peritumia.fr</a>.
          </p>
          <p>
            Vous pouvez également adresser une réclamation à la{" "}
            <a href="https://www.cnil.fr/fr/plaintes">CNIL</a>. Ne transmettez
            pas de document juridique confidentiel dans un ticket public GitHub.
          </p>
        </section>
      </>
    ),
  },
  "/licence": {
    title: "Licence open source",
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
            Mistral, Ollama Cloud, Open WebUI ou Openlegi. Vous configurez vos
            propres accès et restez soumis aux conditions des services que vous
            choisissez.
          </p>
        </section>
        <section>
          <h2>Code et documentation</h2>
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
  return (
    <div className="lp lp-legal">
      <a className="lp-skip" href="#contenu">
        Aller au contenu
      </a>
      <header className="lp-header">
        <a className="lp-wordmark" href="/" aria-label="Peritumia, accueil">
          Peritumia
        </a>
        <a className="lp-text-link" href="/">
          <ArrowLeft size={16} aria-hidden="true" />
          Retour au site
        </a>
      </header>
      <main className="lp-legal-main" id="contenu">
        <p className="lp-eyebrow">Informations sur le projet</p>
        <h1>{page.title}</h1>
        <p className="lp-legal-date">
          Mise à jour :{" "}
          {page.title === "Licence open source"
            ? "1er octobre 2026"
            : "30 septembre 2026"}
        </p>
        {page.title === "Confidentialité" && (
          <p className="lp-legal-notice">
            Notice en cours de finalisation : les durées de conservation et le
            régime applicable à la mesure d’audience restent à confirmer.
          </p>
        )}
        <div className="lp-legal-content">{page.content}</div>
      </main>
      <SiteFooter currentPage={path} />
    </div>
  );
}
