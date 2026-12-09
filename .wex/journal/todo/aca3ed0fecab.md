# Assets : se passer des commentaires `<!--USAGE[…]-->` dans le head — zéro régression

Opened: 2026-12-09
Updated: 2026-12-09
Author: agent:main

## Contexte
Le macro `macros/assets.html.twig` entoure chaque tag d'assets du head d'une paire `<!--USAGE[type-usage-context]-->` / `<!--END_USAGE[…]-->` (~170 commentaires, ~6 Ko sur l'accueil de speech). Ils ont été posés pour injecter des assets dans le HTML en gardant un ordre. **Ça marche très bien : aucune régression tolérée.**

## Ce que dit le code aujourd'hui (à confirmer, pas encore prouvé)
- L'ordre des slots est tenu par les **placeholders** : un slot vide est rendu comme un tag vide d'id `type-usage-context-placeholder` (`AssetsService::buildTags`, PHP), que `AssetsService.addAssetEl` (TS) remplace par le vrai fichier ; un remplacement de feuille s'insère juste après l'ancienne (`assetReplacement`).
- Le commentaire `END_USAGE[…]` n'est lu qu'à un endroit (`addAssetEl`) : pour prendre son `parentNode` comme parent — toujours le `<head>`, qui est aussi le repli quand il manque — et pour vérifier que le remplaçant y est. Hors placeholder et remplacement, l'asset est ajouté **à la fin du head** (`appendChild`), pas avant le marqueur.
- Donc, si c'est confirmé, les commentaires ne portent plus l'ordre et peuvent partir sans rien changer au comportement.

## À faire
1. Confirmer : chercher tout autre lecteur (TS, PHP, tests, apps, bundles) de `USAGE[` / `END_USAGE` / nœuds commentaire du head.
2. Avant de toucher : photographier l'ordre exact du head (liste ordonnée des `link`/`script`, ids et href) sur plusieurs pages — speech, portfolio (design system, charts), Syrtis (scénario, stats, dock ouvert, panneau, modale) —, après chargement initial **et** après chargements adaptatifs (panneau, embed du dock, changement de thème / densité / responsive qui remplacent des feuilles).
3. Retirer la lecture du marqueur dans `addAssetEl` (parent = head) et les commentaires du macro.
4. Refaire les mêmes photographies : identiques, à l'ordre près. Sinon, on garde les commentaires.
5. Si un besoin d'ordre réel apparaît (insérer *avant* un groupe), un ancrage par élément (`<meta>` / `<template>` d'id stable) plutôt qu'un commentaire, ou des `@layer` CSS pour rendre l'ordre des feuilles indépendant du DOM.
