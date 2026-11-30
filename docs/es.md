# Aix en bus

Las próximas salidas de la red de autobuses **Aix en bus** (Aix-en-Provence, Francia) en sus paradas, directamente en Gladys: en sus paneles, en sus escenas y en sus mensajes.

La integración descarga los **horarios oficiales** de la red, publicados como datos abiertos por la Métropole Aix-Marseille-Provence en [transport.data.gouv.fr](https://transport.data.gouv.fr/datasets/reseaux-de-transports-en-commun-de-la-metropole-daix-marseille-provence-et-des-bouches-du-rhone) (Licence Ouverte v2.0). Después calcula las próximas salidas **en su Gladys**, sin cuenta ni clave de API. El archivo (unos 2 MB) se comprueba una vez al día y solo se vuelve a descargar si ha cambiado. Sin internet, la copia guardada en caché sigue funcionando.

> Son los horarios **teóricos**, los de las fichas horarias de la red. El tiempo real (retrasos) aún no está disponible.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Aix en bus** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración:

- **Paradas**: las paradas a seguir, separadas por comas, tal como aparecen en la parada (`Rotonde, Gare Routière`). Se ignoran mayúsculas y acentos. El código de parada también sirve (`roto`).
- **Líneas** (opcional): conservar solo algunas líneas (`4, 5, A`). Déjelo vacío para todas las líneas de las paradas.
- **Aviso «autobús pronto»**: cuántos minutos antes de una salida se activa el disparador «Autobús a punto de salir» (5 por defecto).
- **Aviso «último autobús»**: cuántos minutos antes del último autobús del día se activa el disparador «Último autobús del día pronto» (30 por defecto).
- **Intervalo de actualización**: con qué frecuencia se recalculan las próximas salidas (60 segundos por defecto). Cálculo local: sin llamadas de red.

Dos botones ayudan:

- **Buscar una parada**: escriba parte del nombre (`gare`). Obtendrá los nombres exactos de las paradas y las líneas que salen de cada una.
- **Actualizar los horarios**: descarga ahora los últimos horarios publicados, sin esperar a la comprobación diaria.

## Uso

Abra la pestaña **Descubrimiento**: cada línea que sale de una parada seguida, en cada sentido, se propone como un dispositivo, por ejemplo «Rotonde · Bus 4 → Pôle d'Activités». Añada las que le interesen. Cada dispositivo tiene tres funciones:

- **Next departure**: minutos hasta la próxima salida;
- **Following departure**: minutos hasta la salida siguiente;
- **Next times**: las tres próximas horas de salida (`17:55 · 18:09 · 18:22`).

El valor `1440` (24 h) significa «ninguna salida en las próximas 24 horas», por ejemplo para una línea que no circula los domingos. Una cabecera de llegada nunca se propone como salida.

## Escenas y paneles

**Disparadores de escena**:

- **Autobús a punto de salir**: el próximo autobús de una línea seguida sale en el número de minutos configurado. Se activa una vez por salida. Filtro: la línea en una parada. Variables: línea, parada, destino, minutos restantes, hora de salida.
- **Último autobús del día pronto**: lo mismo, solo para el último autobús del día, con su propio plazo.
- **Nuevos horarios publicados**: la red publicó nuevos horarios (nueva temporada, vacaciones, obras). Variables: versión, inicio y fin de validez.

**Acciones de escena**:

- **Obtener los próximos autobuses**: lee las próximas salidas de una línea en una parada. Salidas: un autobús en 24 h (sí/no), minutos y hora del próximo autobús y del siguiente, último autobús del día (sí/no), línea, parada, destino. Por ejemplo, un mensaje «El 4 sale en 7 minutos», o una condición «si quedan menos de 10 minutos».
- **Actualizar los horarios**: descarga los últimos horarios. Salidas: nuevos horarios (sí/no), versión, fin de validez.

**Widget de panel «Próximos autobuses»**: el panel de sus paradas. Muestra una fila por línea de autobús seguida, la más cercana primero, con el destino, la parada, las próximas horas y una insignia con los minutos restantes (naranja por debajo del plazo de aviso, rojo si el autobús es inminente). Debajo: la validez de los horarios y un botón **Actualizar**. El widget muestra los dispositivos añadidos. Mientras no haya ninguno, muestra las líneas de la configuración.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-aix-en-bus/issues).
