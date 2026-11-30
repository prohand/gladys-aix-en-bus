// -----------------------------------------------------------------------------
// Texts shown by the code (action messages, connection status, widget), in
// the four languages of the manifest. Gladys picks the user's language from
// the multi-language object, `en` being the fallback.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

const MESSAGES = {
  timetable_current: {
    en: 'Timetable up to date: version {version}, valid until {until}.',
    fr: 'Horaires à jour : version {version}, valables jusqu’au {until}.',
    de: 'Fahrplan aktuell: Version {version}, gültig bis {until}.',
    es: 'Horarios al día: versión {version}, válidos hasta el {until}.',
  },
  timetable_new: {
    en: 'New timetable downloaded: version {version}, valid until {until}.',
    fr: 'Nouveaux horaires téléchargés : version {version}, valables jusqu’au {until}.',
    de: 'Neuer Fahrplan heruntergeladen: Version {version}, gültig bis {until}.',
    es: 'Nuevos horarios descargados: versión {version}, válidos hasta el {until}.',
  },
  timetable_missing: {
    en: 'The timetable is not downloaded yet: check the internet connection, then press “Refresh the timetable”.',
    fr: 'Les horaires ne sont pas encore téléchargés : vérifiez la connexion internet, puis appuyez sur « Actualiser les horaires ».',
    de: 'Der Fahrplan ist noch nicht heruntergeladen: Internetverbindung prüfen, dann „Fahrplan aktualisieren“ drücken.',
    es: 'Los horarios aún no se han descargado: compruebe la conexión a internet y pulse «Actualizar los horarios».',
  },
  download_failed: {
    en: 'Timetable download failed, check the internet connection.',
    fr: 'Échec du téléchargement des horaires, vérifiez la connexion internet.',
    de: 'Fahrplan-Download fehlgeschlagen, Internetverbindung prüfen.',
    es: 'Error al descargar los horarios, compruebe la conexión a internet.',
  },
  timetable_expired: {
    en: 'The timetable expired on {until}: waiting for the network to publish the next one.',
    fr: 'Les horaires ont expiré le {until} : en attente de la publication des suivants par le réseau.',
    de: 'Der Fahrplan ist am {until} abgelaufen: Warten auf die Veröffentlichung des nächsten.',
    es: 'Los horarios caducaron el {until}: esperando a que la red publique los siguientes.',
  },
  unknown_stops: {
    en: 'Unknown stops: {stops}. Use the “Search a stop” button.',
    fr: 'Arrêts inconnus : {stops}. Utilisez le bouton « Chercher un arrêt ».',
    de: 'Unbekannte Haltestellen: {stops}. Die Schaltfläche „Haltestelle suchen“ verwenden.',
    es: 'Paradas desconocidas: {stops}. Use el botón «Buscar una parada».',
  },
  stops_found: {
    en: 'Stops found: {stops}.',
    fr: 'Arrêts trouvés : {stops}.',
    de: 'Gefundene Haltestellen: {stops}.',
    es: 'Paradas encontradas: {stops}.',
  },
  stops_none: {
    en: 'No stop matches “{query}”.',
    fr: 'Aucun arrêt ne correspond à « {query} ».',
    de: 'Keine Haltestelle passt zu „{query}“.',
    es: 'Ninguna parada coincide con «{query}».',
  },
  init_failed: {
    en: 'Initialization failed, check the integration logs.',
    fr: 'L’initialisation a échoué, consultez les logs de l’intégration.',
    de: 'Initialisierung fehlgeschlagen, die Protokolle der Integration prüfen.',
    es: 'La inicialización falló, consulte los registros de la integración.',
  },
  widget_no_line: {
    en: 'No line followed yet: add the lines of your stops in the Discovery tab of the integration.',
    fr: 'Aucune ligne suivie : ajoutez les lignes de vos arrêts dans l’onglet Découverte de l’intégration.',
    de: 'Noch keine Linie verfolgt: die Linien Ihrer Haltestellen im Reiter Erkennung der Integration hinzufügen.',
    es: 'Ninguna línea seguida: añada las líneas de sus paradas en la pestaña Descubrimiento de la integración.',
  },
  widget_no_departure: {
    en: 'No departure within 24 h',
    fr: 'Aucun départ sous 24 h',
    de: 'Keine Abfahrt in 24 h',
    es: 'Sin salida en 24 h',
  },
  widget_timetable: {
    en: 'Timetable',
    fr: 'Horaires',
    de: 'Fahrplan',
    es: 'Horarios',
  },
  widget_valid_until: {
    en: 'Scheduled, until {until}',
    fr: 'Théoriques, jusqu’au {until}',
    de: 'Planmäßig, bis {until}',
    es: 'Teóricos, hasta el {until}',
  },
  widget_expired: {
    en: 'Expired on {until}',
    fr: 'Expirés le {until}',
    de: 'Abgelaufen am {until}',
    es: 'Caducados el {until}',
  },
  widget_refresh: {
    en: 'Refresh',
    fr: 'Actualiser',
    de: 'Aktualisieren',
    es: 'Actualizar',
  },
  widget_now: {
    en: 'Now',
    fr: 'Imminent',
    de: 'Jetzt',
    es: 'Ahora',
  },
  widget_last: {
    en: 'last bus',
    fr: 'dernier bus',
    de: 'letzter Bus',
    es: 'último bus',
  },
};

/**
 * Multi-language message, with `{name}` placeholders replaced.
 * @param {keyof typeof MESSAGES} key
 * @param {Record<string, string | number>} [values]
 * @returns {{ en: string, fr: string, de: string, es: string }}
 */
export function message(key, values = {}) {
  const texts = MESSAGES[key];
  if (!texts) {
    throw new Error(`Unknown message ${key}`);
  }
  const result = {};
  for (const language of LANGUAGES) {
    result[language] = texts[language].replace(/\{(\w+)\}/g, (match, name) =>
      name in values ? String(values[name]) : match,
    );
  }
  return result;
}

export const MESSAGE_KEYS = Object.keys(MESSAGES);
