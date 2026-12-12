# Avis d’inapplicabilité des vulnérabilités Docker

Chaque déclaration [OpenVEX 0.2.0](https://github.com/openvex/spec/blob/main/OPENVEX-SPEC.md) précise pourquoi une alerte ne s’applique pas à **une image identifiée par son empreinte**. Le scanner conserve toutes les alertes, y compris celles documentées ici. Ces déclarations ne changent aucun seuil de publication.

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
