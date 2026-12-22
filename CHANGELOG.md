# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-11-30

### Added

- First version of the Aix en bus integration, created from the Gladys JavaScript template.
- Next departures of the Aix en bus network, computed locally from the official GTFS timetable
  (open data of the Métropole Aix-Marseille-Provence, Licence Ouverte v2.0): one device per line,
  direction and followed stop, with the minutes before the next and the following departure and
  the next departure times.
- Timetable downloaded once a day with an ETag, cached under `/data`, still usable offline.
- Configuration: stops, optional line filter, alert delays, refresh interval; "Search a stop" and
  "Refresh the timetable" buttons.
- Scene triggers `departure_soon`, `last_departure_soon` and `timetable_updated`; scene actions
  `get_next_departures` and `refresh_timetable`; dashboard widget `next_departures`.
- Manifest texts and messages in English, French, German and Spanish; `countries: ["FR"]`.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1, already the one of
  the template).
- Manifest `transports` set to `["cloud"]` only, `gladys_version` raised to `>=5.3.0` for
  `countries`.

### Removed

- Template example code: demo devices, Open-Meteo weather driver, `identify` action,
  `motion_detected` trigger, `identify_device` scene action, `demo_status` widget.

[Unreleased]: https://github.com/prohand/gladys-aix-en-bus/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-aix-en-bus/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-aix-en-bus/releases/tag/v1.1.0
