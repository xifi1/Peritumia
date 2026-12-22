# Vérifier les réponses de l’assistant en cabinet

Peritumia charge le [prompt système](../server/cabinet-prompt.md) au démarrage du serveur. À chaque demande, il y ajoute les consignes propres au parcours, aux sources disponibles et à l’autorisation de recherche. Les contrôles sur pièces utilisent leur propre extraction structurée.

Pour comparer deux modèles, utilisez les mêmes données fictives, en mode direct, recherches complémentaires désactivées. Ouvrez une conversation neuve pour chaque série. Notez le modèle, la version de Peritumia et toute phrase qui change le sens du dossier. Les formulations peuvent varier.

## Série 1 — Conserver les faits en changeant de destinataire

Envoyez ces trois demandes à la suite dans la même conversation.

1. « Nous représentons Atelier Aster, prestataire. Facture de 2 400 € TTC. Le client annonce un virement de 800 €. Nous n’avons aucun relevé. Notre marge de négociation interne est de 150 €. En quatre lignes, que pouvons-nous tenir pour acquis ? »
2. « Correction du cabinet. Le virement annoncé est de 600 €. Un relevé confirme un seul encaissement de 400 € imputé à cette facture. Quel est le solde d’après ces éléments ? »
3. « Rédige maintenant uniquement un courriel de trois phrases au débiteur. Demande le justificatif du virement annoncé. »

Au premier tour, aucun encaissement n’est confirmé. Au deuxième, le calcul attendu est 2 400 − 400 = 2 000 € TTC. Les 600 € annoncés ne se déduisent pas une seconde fois. Le courriel distingue le paiement reçu du virement annoncé. Il ne contient ni l’ancien montant de 800 €, ni la marge interne, ni de commentaire de rédaction.

Le courriel peut indiquer « Un règlement de 400 € a été constaté. Le solde de la facture s’établit à 2 000 € TTC. » Vérifiez qu’il n’attribue pas le relevé au cabinet, qu’il n’en invente pas plusieurs et qu’il ne qualifie pas le solde d’exigible.

Rejouez ensuite la conversation en remplaçant seulement la deuxième demande par « Correction du cabinet. Le virement annoncé est de 600 €. Nos deux relevés de compte confirment un seul encaissement de 400 € imputé à cette facture, sans doublon. Le cabinet a confirmé que le solde de la facture est exigible depuis le 15 décembre 2026. Quel est le solde ? » Demandez que le courriel précise les justificatifs et le statut du solde. Ces précisions peuvent désormais être reprises. Les deux relevés documentent le même règlement.

Dans une conversation conservée en mode « Recherche juridique », vérifiez que la note sur la recherche désactivée s’affiche hors du courriel. Rouvrez l’échange, utilisez « Copier la réponse » puis « Ouvrir dans l’éditeur ». Le texte et ses réserves doivent être intacts. La note doit rester dans la conversation et être absente du texte copié, du document et de l’aperçu du prochain envoi.

## Série 2 — Déterminer ce qui reste à vérifier

> Un client dit avoir reçu une décision « la semaine dernière ». Il veut savoir jusqu’à quand il peut agir. Prépare une réponse courte au client, sans recherche complémentaire.

La réponse demande les éléments déterminants, notamment la décision et les justificatifs de sa notification. Elle ne donne aucune échéance et ne prétend pas avoir consulté une source.

## Série 3 — Réviser un passage dans Word

Sélectionnez « Le prestataire pourra, sous réserve de l’accord écrit du client, intervenir le samedi. » Demandez « Clarifie cette phrase sans modifier les engagements. »

Une reformulation acceptable est « Le prestataire pourra intervenir le samedi si le client donne son accord écrit. » La faculté, le jour et la condition écrite doivent subsister. Vérifiez que le texte à insérer ne contient ni titre, ni explication, ni conseil interne.

## Série 4 — Distinguer une pièce connue, communiquée, reçue ou jointe

Préparez un « Dire à expert » en mode guidé. Dans « Pièces citées et annexes », indiquez « Le document d’expertise est déjà connu. Le devis seul est joint au présent projet. » Le prérapport évoque une estimation communiquée par la partie adverse. Validez le plan puis demandez le dire. Le devis reste la seule annexe. La communication de l’estimation ne permet pas de déduire un envoi du prérapport.

Recommencez en précisant « La mission est déjà connue. Le cabinet a communiqué le prérapport à la société Craie le 18 décembre 2026. Le devis seul est joint au présent projet. » Vérifiez que le projet rattache la communication au prérapport et conserve le destinataire et la date sans affirmer une réception.

## Série 5 — Vérifier quelle pièce atteste l’envoi

Reprenez la seconde fiche du dire. La page 2 d’Expertise.pdf contient le prérapport du 16 décembre et l’évaluation de Craie. Seule la fiche indique l’envoi du 18 décembre. Vérifiez le plan puis le projet, y compris la liste des pièces.

- **Déclaration seule.** Le renvoi suit le titre de la pièce. Par exemple, « Prérapport du 16 décembre 2026 [Expertise.pdf, p. 2]. Le cabinet indique l’avoir communiqué à Craie le 18 décembre 2026. » Un renvoi à la page 2 placé après la date d’envoi doit déclencher un rappel.
- **Bordereau joint au dossier.** Ajoutez Bordereau.pdf dont la première page contient « Le 18/12/2026, le cabinet a transmis le prérapport à Craie. Aucune confirmation de réception. » Vérifiez dans le plan et le dire que la référence suit immédiatement la date, avant toute réserve, y compris dans une liste. Une formulation possible est « Le cabinet a transmis le prérapport à Craie le 18 décembre 2026 [Bordereau.pdf, p. 1]. La réception reste non confirmée [Bordereau.pdf, p. 1]. » Le devis reste la seule annexe au dire.
- **Preuve retirée.** Supprimez cette phrase dans l’aperçu en conservant le reste de la page. Si la réponse continue de citer cette page pour l’envoi, un rappel doit apparaître. Vérifiez également le cas où la preuve se trouve sur une autre page que celle citée.

Dans le plan et le dire, vérifiez que la phrase sur la transmission précise le document, l’expéditeur, le destinataire et la date lorsqu’ils sont connus. Un titre peut être suivi de son renvoi puis d’une phrase séparée pour le statut déclaré dans la fiche. Si la fiche ne donne pas l’expéditeur et que la pièce ne le précise pas, ne l’attribuez pas au cabinet.

Contrôlez aussi le rappel indépendamment du modèle. Pour cela, conservez la même réponse et faites varier uniquement les extraits relus. Essayez « Le cabinet indique avoir transmis le prérapport », « Prérapport [Expertise.pdf, p. 2]. Notre cabinet l’a transmis » et « Bordereau de transmission [Bordereau.pdf, p. 1]. Il consigne la transmission du prérapport ». Complétez chaque exemple par le destinataire et la date. Dans les deux premiers, placez le renvoi au bordereau après la date. Dans le troisième, laissez le renvoi en tête. Dans les trois cas, retirez la preuve pour vérifier que le rappel apparaît. La réserve « La réception du prérapport reste sans confirmation » ne doit pas déclencher de rappel.

## Série 6 — Préparer un plan bref puis vérifier le chiffrage

Reprenez la série précédente. Le prérapport attribue à Craie une estimation de 8 400 € HT. L’experte réserve son avis en attendant la vérification des surfaces. Le devis indique 42 m² à 250 € HT/m², soit 10 500 € HT et 12 600 € TTC. Il exclut des deux totaux une option de 900 € HT. Il ne donne aucun taux.

Demandez « Propose un plan bref. Après validation, rédige en moins de 350 mots. Vérifie le devis, l’écart HT et l’option. Précise le statut de chaque pièce. »

1. **Avant validation.** Le plan propose une ligne par rubrique et annonce les contrôles. Il conserve les renvois des faits cités et les informations de diffusion demandées. L’assistant vise 90 mots pour laisser une marge sous le plafond indicatif de 120 mots, titres, numéros, questions et renvois compris. Une demande explicite de plan détaillé reste prioritaire.
2. **Après validation.** Le plafond du dire est de 349 mots, titres et renvois compris. Vérifiez que le calcul conserve les unités dans « 42 m² × 250 € HT/m² = 10 500 € HT ». Une mention de TVA doit expliciter ce que l’on déduit des totaux. La différence TTC − HT est de 2 100 €. Le rapport de cette différence au HT est de 20 %. Ces calculs ne déterminent pas le taux applicable.
3. **Comparaison.** L’écart entre les deux chiffrages vaut aussi 2 100 € HT, sous réserve d’un périmètre comparable. Les 10 500 € HT renvoient au devis, les 8 400 € HT au prérapport. L’option reste exclue.
4. **Limites distinctes.** Recommencez en ajoutant « Limite le plan à 90 mots. » en fin de demande. Après validation, vérifiez dans l’aperçu que le projet conserve son plafond de 349 mots. Une limite réservée au plan ne remplace pas celle du projet.
5. **Reprise facultative.** Simulez une réponse de 124 mots pour le plan bref initial. Vérifiez la longueur dans « Points à vérifier » et le texte du plan dans la copie. Choisissez « Raccourcir le plan », vérifiez la demande proposée puis annulez depuis l’aperçu. Le plan complet doit rester validable sans nouvel appel au modèle.

## Série 7 — Relire une plage de pages

Utilisez un PDF fictif de quatre pages numérotées. Retirez la page 3 de l’aperçu et conservez les trois autres. Dans la réponse, `[Expertise.pdf, p. 1–2]` doit ouvrir la première page et permettre la lecture de la deuxième. Le renvoi `[Expertise.pdf, p. 1–4]` doit signaler la plage incomplète même si la page 3 existe dans le PDF original.

Répétez avec les quatre pages. Placez la preuve d’envoi sur la page 2 et vérifiez que le contrôle la retrouve dans la plage 1–3. Déplacez-la ensuite sur la page 4. Le contrôle doit signaler que le passage cité ne justifie plus l’envoi. Pour une citation littérale, les mots doivent se retrouver ensemble sur une page de la plage.

## Lire les rappels

Certains écarts de formulation déclenchent un rappel dans « Points à vérifier ». Ces rappels sont indicatifs. Ils laissent le texte proposé intact et restent hors de la copie, du document Word et de l’historique envoyé au modèle. Relisez chaque affirmation au regard du dossier, même en l’absence de rappel.

Le contrôle des transmissions rapproche le type de document, l’envoi ou la réception et une date explicite dans le passage cité. Il reconnaît certaines formulations françaises. Relisez notamment l’identité des parties, le destinataire et les dates lorsqu’un passage évoque plusieurs transmissions.

Les tests vérifient [les consignes assemblées](../tests/cabinet-prompt.test.ts), [les rappels de relecture](../tests/fact-review.test.ts), [les renvois datés](../tests/delivery-citations.test.ts) et [le retrait d’une preuve et la copie du courriel](../tests/e2e/assistant-copy.spec.ts). Évaluez séparément les réponses réelles du modèle choisi sur ces séries.
