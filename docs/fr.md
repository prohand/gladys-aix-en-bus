# Aix en bus

Les prochains passages des bus du réseau **Aix en bus** (Aix-en-Provence) à vos arrêts, directement dans Gladys : sur vos tableaux de bord, dans vos scènes, et dans vos messages.

L'intégration télécharge les **horaires officiels** du réseau, publiés en données ouvertes par la Métropole Aix-Marseille-Provence sur [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/reseaux-de-transports-en-commun-de-la-metropole-daix-marseille-provence-et-des-bouches-du-rhone) (Licence Ouverte v2.0). Elle calcule ensuite les prochains passages **sur votre Gladys**, sans compte ni clé d'API. Le fichier (environ 2 Mo) est vérifié une fois par jour et téléchargé à nouveau seulement s'il a changé. Si internet est coupé, la copie gardée en cache continue de servir.

> Ce sont les horaires **théoriques**, ceux des fiches horaires du réseau. Le temps réel (retards) n'est pas encore pris en charge.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Aix en bus** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration :

- **Arrêts** : les arrêts à suivre, séparés par des virgules, tels qu'ils sont écrits à l'arrêt (`Rotonde, Gare Routière`). Majuscules et accents sont ignorés. Le code d'arrêt marche aussi (`roto`).
- **Lignes** (facultatif) : pour ne garder que certaines lignes (`4, 5, A`). Laissez vide pour toutes les lignes des arrêts.
- **Alerte « bus bientôt »** : le nombre de minutes avant un départ auquel se lance le déclencheur « Bus bientôt au départ » (5 par défaut).
- **Alerte « dernier bus »** : le nombre de minutes avant le dernier bus de la journée auquel se lance le déclencheur « Dernier bus de la journée bientôt » (30 par défaut).
- **Intervalle de rafraîchissement** : la fréquence de recalcul des prochains passages (60 secondes par défaut). Le calcul est fait en local : aucun appel réseau.

Deux boutons vous aident :

- **Chercher un arrêt** : tapez une partie du nom (`gare`). Vous obtenez les noms exacts des arrêts et les lignes qui en partent.
- **Actualiser les horaires** : télécharge tout de suite les derniers horaires publiés, sans attendre la vérification du jour.

## Utilisation

Ouvrez l'onglet **Découverte** : chaque ligne qui part d'un arrêt suivi, dans chaque sens, est proposée comme un appareil, par exemple « Rotonde · Bus 4 → Pôle d'Activités ». Ajoutez celles qui vous intéressent. Chaque appareil a trois fonctionnalités :

- **Next departure** : les minutes avant le prochain départ ;
- **Following departure** : les minutes avant le départ suivant ;
- **Next times** : les trois prochaines heures de départ (`17:55 · 18:09 · 18:22`).

La valeur `1440` (24 h) veut dire « aucun départ dans les 24 heures », par exemple pour une ligne qui ne roule pas le dimanche. Un terminus n'est jamais proposé comme départ.

## Scènes et tableaux de bord

**Déclencheurs de scène** :

- **Bus bientôt au départ** : le prochain bus d'une ligne suivie part dans le nombre de minutes configuré. Il se lance une fois par départ. Filtre : la ligne à un arrêt. Variables : ligne, arrêt, destination, minutes restantes, heure de départ.
- **Dernier bus de la journée bientôt** : comme le précédent, mais seulement pour le dernier bus de la journée, avec son propre délai.
- **Nouveaux horaires publiés** : le réseau a publié de nouveaux horaires (nouvelle saison, vacances, travaux). Variables : version, date de début et date de fin de validité.

**Actions de scène** :

- **Obtenir les prochains bus** : lit les prochains passages d'une ligne à un arrêt. Sorties : un bus sous 24 h (oui/non), minutes et heure du prochain bus et du suivant, dernier bus de la journée (oui/non), ligne, arrêt, destination. Par exemple : un message « Le 4 part dans 7 minutes », ou une condition « s'il reste moins de 10 minutes ».
- **Actualiser les horaires** : télécharge les derniers horaires. Sorties : nouveaux horaires (oui/non), version, date de fin de validité.

**Widget de tableau de bord « Prochains bus »** : le tableau de vos arrêts. On y voit une ligne par ligne de bus suivie, la plus proche en premier, avec la destination, l'arrêt, les prochaines heures et un badge des minutes restantes (orange sous le délai d'alerte, rouge si le bus est imminent). Dessous : la validité des horaires et un bouton **Actualiser**. Le widget montre les appareils ajoutés. Tant qu'aucun appareil n'est ajouté, il montre les lignes de la configuration.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-aix-en-bus/issues).
