# Aix en bus

Next departures of the Aix en bus network (Aix-en-Provence) at your stops, in Gladys.

_Prochains passages des bus d'Aix en bus à vos arrêts, dans Gladys._

The integration downloads the official timetable (GTFS open data of the Métropole
Aix-Marseille-Provence, [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/reseaux-de-transports-en-commun-de-la-metropole-daix-marseille-provence-et-des-bouches-du-rhone),
Licence Ouverte v2.0) once a day, caches it under `/data`, and computes the next departures
locally. Scheduled times only for now: no real time yet.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-aix-en-bus/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Aix en bus** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-aix-en-bus · Open in a codespace: https://codespaces.new/prohand/gladys-aix-en-bus

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-aix-en-bus:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
