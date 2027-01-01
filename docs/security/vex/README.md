# Avis d’inapplicabilité des vulnérabilités Docker

Chaque déclaration [OpenVEX 0.2.0](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md) précise pourquoi une alerte ne s’applique pas à **une image identifiée par son empreinte**. Le scanner conserve toutes les alertes, y compris celles documentées ici. Ces déclarations ne changent aucun seuil de publication.

## Projets de la CI

Dans la RC5, les images minimales de l’application et de ClamAV ne contiennent plus Perl. La vérification refuse tout retour des modules ou du paquet. Elle conserve les règles antérieures pour relire les preuves des anciennes images.

La nouvelle image Caddy part de `scratch`. L’audit vérifie la liste des fichiers, leurs empreintes et le binaire Go. L’absence de BusyBox dans cette construction ne justifie aucune déclaration concernant les images antérieures.

À partir de la RC4, l’[audit des images](../images.md#lire-le-rapport) peut produire des fichiers `*.openvex.json` à relire. Le contrôle compare les chemins exportés du conteneur et les fichiers SPDX, vérifie les empreintes des binaires et rapproche les paquets des correspondances Grype. Les preuves figurent dans `audit.json`, sous `images.<nom>.components` pour la CI et sous `components` pour l’analyse locale d’une image Docker Hub.

| Image et composant | Périmètre du constat d’absence |
| --- | --- |
| Anciennes images de l’application et de ClamAV avec `perl-base` | Les modules [Module::Load](https://security-tracker.debian.org/tracker/CVE-2026-151128) et ses [chemins de chargement](https://security-tracker.debian.org/tracker/CVE-2026-151129), [CPAN::Meta::YAML](https://security-tracker.debian.org/tracker/CVE-2026-148636), [Pod::Text](https://security-tracker.debian.org/tracker/CVE-2026-82560) et [Archive::Tar](https://security-tracker.debian.org/tracker/CVE-2026-9538) sont recherchés séparément. Le contrôle exige que les listes de modules Perl concordent. |
| ClamAV, `libcurl4t64` | Seuls les avis visant le client en ligne de commande [111951](https://curl.se/docs/CVE-2026-111951.html), [86410](https://curl.se/docs/CVE-2026-86410.html), [92390](https://curl.se/docs/CVE-2026-92390.html) et [12064](https://curl.se/docs/CVE-2026-12064.html) sont concernés. La bibliothèque reste présente. |
| ClamAV, `libxml2` | Le contrôle recherche les liaisons Python concernées par [CVE-2026-74860](https://security-tracker.debian.org/tracker/CVE-2026-74860). La présence des [correctifs XML](../images.md#correctifs-xml-de-lantivirus) est contrôlée séparément. |
| Anciennes images Caddy sur Alpine, `busybox` | Pour [CVE-2026-157324](https://nvd.nist.gov/vuln/detail/CVE-2026-157324), le contrôle vérifie aussi que le binaire BusyBox ne propose pas la commande `httpd`. La déclaration reste limitée au paquet `busybox`. |

Chaque projet vise exclusivement le produit de l’inventaire SPDX local et son architecture. Avant toute publication, rapprochez l’empreinte du manifeste de celle du registre pour la plateforme concernée, relisez l’avis et les preuves, puis suivez la procédure du registre ci-dessous. Une reconstruction ou une autre architecture exige une nouvelle analyse. Le contrôle hors ligne vérifie la cohérence des fichiers conservés. Une nouvelle exécution dans Docker est nécessaire pour répéter les mesures. Les projets ne sont ni appliqués à Grype ni ajoutés automatiquement aux déclarations validées.

## CVE-2026-140241

**Conclusion du 12 décembre 2026** · [Déclaration OpenVEX](peritumia-0.1.0-beta.7-linux-amd64.openvex.json) · [Analyse de la bêta 7](https://github.com/xifi1/Peritumia/actions/runs/49024389403/job/150793363611)

L’[avis GHSA-72fp-85cc-g945](https://github.com/advisories/GHSA-72fp-85cc-g945) décrit un arrêt du processus lors de la lecture d’une archive sur un moteur Node.js dépourvu de décompression Zstandard native. Il exclut explicitement Node.js 24 de ce scénario. La [documentation du moteur livré](https://github.com/nodejs/node/blob/v24.24.0/doc/api/zlib.md#class-zlibzstddecompress) confirme la présence de `zlib.ZstdDecompress`.

Le [bilan de construction](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-beta.7/build.json) indique que la CI a exécuté Node.js **v24.24.0** dans l’image Linux AMD64. L’[inventaire SPDX](https://github.com/xifi1/Peritumia/releases/download/v0.1.0-beta.7/runtime.spdx.json) y situe `pkg:npm/tar@7.5.22` dans les dépendances de npm. Cette version de tar reste signalée. La branche d’erreur liée à l’absence de Zstandard est inaccessible avec le moteur de cette image.

Le produit OpenVEX reprend le PURL de l’image racine qui contient son empreinte SHA-256.

`pkg:oci/peritumia-test-1797108553-3488-app@sha256%3Ab89c834ac7a98d0925c7a6c27c3aeaa4d0b720dcd981bceaf09e733566f56a06?arch=amd64&tag=local`

Le champ `dockerId` du bilan identifie séparément la configuration Docker. La conclusion ne s’étend ni aux autres avis sur tar, ni à une reconstruction locale, ni à une autre architecture ou version de Node.js.

### Reproduire la vérification

Depuis la racine du dépôt, ces commandes récupèrent uniquement les deux justificatifs publics, vérifient leurs attestations GitHub et contrôlent les valeurs utilisées dans la déclaration. Elles nécessitent la CLI GitHub authentifiée et `jq`.

```sh
set -eu
repo=xifi1/Peritumia
tag=v0.1.0-beta.7
commit=dd2e8a53858b54cf6c6d966e4507807e3fb0c79a
vex=docs/security/vex/peritumia-0.1.0-beta.7-linux-amd64.openvex.json
dir=$(mktemp -d)
gh release download "$tag" --repo "$repo" --dir "$dir" -p build.json -p runtime.spdx.json
for file in build.json runtime.spdx.json
do
  gh attestation verify "$dir/$file" --repo "$repo" --deny-self-hosted-runners \
    --signer-workflow "$repo/.github/workflows/ci.yml" \
    --source-ref "refs/tags/$tag" --source-digest "$commit"
done
jq -e --arg sha "$commit" '
  .commit == $sha and .native.platform == "linux" and
  .native.arch == "x64" and .native.node == "v24.24.0"
' "$dir/build.json"
jq -e --slurpfile vex "$vex" '
  $vex[0].statements[0].products[0] as $product |
  (.relationships[] | select(.relationshipType == "DESCRIBES" and
    .spdxElementId == "SPDXRef-DOCUMENT").relatedSpdxElement) as $root |
  any(.packages[]; .SPDXID == $root and
    any(.externalRefs[]; .referenceLocator == $product["@id"]) and
    any(.checksums[]; .algorithm == "SHA256" and .checksumValue == $product.hashes["sha-256"])) and
  any(.packages[]; .name == "tar" and .versionInfo == "7.5.22" and
    any(.externalRefs[]; .referenceLocator == $product.subcomponents[0]["@id"]))
' "$dir/runtime.spdx.json"
```

Les attestations couvrent les justificatifs publiés avec la bêta 7. La déclaration VEX est une analyse ultérieure, révisable en cas de modification de l’avis.

## Ajouter ou réviser une analyse

1. Partir de l’alerte brute. Identifier l’image, sa plateforme et le paquet précis dans l’inventaire. Vérifier la provenance du bilan de construction et de l’inventaire.
2. Consigner sous un titre `## CVE-…` le lien vers l’avis, les preuves, l’empreinte de l’image, les conditions nécessaires et la procédure de vérification. La simple absence d’usage connu d’un composant ne suffit pas. En cas de doute, garder l’alerte ouverte.
3. Créer un fichier `*.openvex.json` par image ou ajouter une déclaration au fichier existant. Utiliser le PURL OCI complet de l’inventaire, le SHA-256, le PURL du composant, l’identifiant CVE et les alias GHSA éventuels. Ce registre est réservé au statut `not_affected`, avec un motif normalisé, une explication et un lien vers la preuve.
4. Réexaminer la conclusion à chaque avis révisé. Incrémenter `version` et actualiser la date UTC à chaque modification. Si les preuves ne tiennent plus, retirer la déclaration et expliquer ce retrait dans l’historique. Toute nouvelle empreinte requiert une nouvelle analyse.
5. Exécuter `node scripts/validate-vex.mjs` et `node --test scripts/validate-vex.test.mjs`. Ce contrôle hors ligne vérifie le format utilisé ici, les références aux preuves et les doublons. La vérification des attestations et du raisonnement reste distincte.
