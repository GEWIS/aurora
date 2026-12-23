# Aurora wire protocol

Language-neutral specification of the Aurora WebSocket protocol. The reference browser client
lives in this package (`AuroraSocket`). Endpoint: `/api/ws`.

## Connecting and authentication

Open a WebSocket to `/api/ws` on the Aurora core host:

- `wss://host/api/ws` when the page or API is served over HTTPS; `ws://host/api/ws` otherwise.
- In the browser the default is `ws://<location.host>/api/ws` or `wss://<location.host>/api/ws`.

The upgrade request is authenticated with either:

- the `connect.sid` session cookie (`Cookie: connect.sid=<value>`), or
- an API key in the `X-API-Key` request header.

Native clients can set both headers on the handshake. Browsers cannot set handshake headers, so they
rely on the session cookie and the browser's `Origin` header.

`Origin` checks apply only when the header is present. It is accepted when it is listed in the
server's `CORS_ORIGINS` (comma-separated, optional whitespace) or when its hostname matches the
`Host` header. An invalid or foreign origin receives `403`. An unauthenticated request receives
`401`. Both are HTTP responses before the upgrade completes.

Only `/api/ws` is accepted by the native WebSocket server. The legacy Socket.IO endpoint
`/socket.io/` exists during the migration for old clients and is not part of this protocol.

There is no `public` channel. Every connection belongs to one authenticated user.

## Channels and access

| Channel           | Who may join                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `base`            | Any authenticated user, including integration users                                       |
| `audio`           | The user bound to an audio entity (`audioId`), or a user with a human role                |
| `screen`          | The user bound to a screen entity (`screenId`), or a user with a human role               |
| `lights`          | The user bound to a lights controller (`lightsControllerId`), or a user with a human role |
| `backoffice`      | Users with a human role only                                                              |
| `backoffice-beat` | Users with a human role only                                                              |

Human roles are `admin`, `board`, `key-holder`, `bac` and `avico`. They may join any channel.
Integration users (API keys) may join only `base`. Subscriber roles may join `base` and their own
entity channel. Access is decided from the authenticated user's identity; a channel request outside
the allowed set is refused.

An entity has at most one registered session per channel. The newest session wins; when an older
connection closes afterwards, it does not unregister its successor.

## Frames

Text frames are JSON objects. Client frames:

| Frame | Example                                                       | Purpose                     |
| ----- | ------------------------------------------------------------- | --------------------------- |
| Hello | `{"id":"1","ev":"hello","channels":["base","screen"]}`        | Set the full channel set    |
| Ping  | `{"id":"2","ev":"ping"}`                                      | Application-level keepalive |
| Event | `{"id":"3","ch":"base","ev":"status:update","payload":{...}}` | Request on a joined channel |

`id` is optional on every client frame, but a reply is only sent when `id` is present. Use a unique
string id while a request is outstanding. `payload` is optional on events.

Replies:

```json
{ "id": "3", "ok": true }
```

```json
{ "id": "3", "ok": false, "error": "Unknown event \"status:update\" on channel \"base\"" }
```

Server events have no `id`; `ch` and `ev` identify the channel and event:

```json
{
  "ch": "screen",
  "ev": "beat",
  "payload": [{ "beat": { "start": 1.25, "duration": 0.5, "confidence": 0.8 } }]
}
```

`payload` is absent when the event has no argument, is the argument itself when there is one, and is
an array of arguments when there are several. The only multi-argument event is `play_audio`, whose
payload is `[url, startTime|null]` with `startTime` in seconds or `null`.

Server events sent through `BaseScreenHandler` pass their arguments as one array, so their payload
is `[event]` (or `[]` when there are no arguments). `screen_filter` and `borrel_mode` are broadcast
directly and are not wrapped in an array.

### Hello semantics

- `channels` is the complete wanted set; it replaces the previous set. It is treated as a set.
- The hello is accepted or refused as a whole. If any channel is unknown or not allowed for the
  user, the reply is `ok: false` and the current set on the connection is left unchanged.
- On success the server replies `ok: true` before sending any event of newly joined channels.
- Re-send `hello` to change the set or after reconnecting. A connection starts with no channels.
- The hello response carries no channel data; events of joined channels follow it.

### Binary DMX frames

The server sends DMX output on `lights` as a binary WebSocket frame of exactly 514 bytes:

| Offset | Size      | Value                                                |
| ------ | --------- | ---------------------------------------------------- |
| 0      | 1 byte    | `3` — lights channel                                 |
| 1      | 1 byte    | `1` — `dmx_packet` event                             |
| 2      | 512 bytes | DMX channel values, one byte per channel (`0`–`255`) |

A client that joins `lights` receives `dmx_packet` with the 512-byte value range when the server
sends one. Core only sends DMX when a value changes, so a newly connected lights client receives
no output until the next change.

Client binary frames are not accepted; the server closes the connection with `1003`.

### Limits

A single text frame is limited to 64 KiB. Larger frames are rejected by the server's payload limit
(`1009`).

## Keepalive

Two independent mechanisms exist:

- **Server protocol ping.** The server sends a WebSocket control ping frame every 10 seconds. If a
  connection did not answer the previous ping with a pong, the server terminates it at the next
  interval. Most WebSocket libraries answer control pings with pongs automatically; ensure that
  automatic pong is enabled. Browsers do this invisibly.
- **Application ping.** A client may send `{"id":"2","ev":"ping"}` at any time; the server replies
  `{"id":"2","ok":true}`. This works on every channel state and is how the browser client detects a
  dead link: send it every 10 seconds and treat no reply within 5 seconds as a lost connection (then
  close the socket and reconnect). Browsers cannot observe protocol pings, so this JSON ping is
  their only client-side liveness check.

## Close codes

| Code              | Meaning                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------- |
| `1000`            | Normal closure, e.g. the client intentionally closes                                        |
| `1003`            | The client sent a binary frame                                                              |
| `1007`            | The client sent invalid JSON or a JSON value that is not an object                          |
| `1009`            | The frame exceeded the 64 KiB payload limit                                                 |
| `1006` / abnormal | Transport loss without a close frame, including termination after a missed server heartbeat |

A close caused by failed authentication or origin happens before the upgrade as HTTP `401` or `403`.

## Reconnect and session behaviour

- Reconnect after any closure other than an intentional client shutdown. Re-authenticate on the new
  handshake and send `hello` with the full wanted channel set after the socket opens.
- No events are replayed while disconnected. Treat a channel as connected only after the
  corresponding `hello` is acknowledged, and fetch current state over HTTP after reconnecting
  where applicable (for example poster, screen filter, borrel mode, info layout and currently
  playing track).
- Requests are only valid on a joined channel of an open connection. After reconnect, wait for the
  hello acknowledgement before sending channel events.
- Use exponential backoff for reconnect attempts, for example starting at 1 second, doubling up to
  5 seconds, and adding ±50% jitter; reset the delay after a hello is acknowledged.
- Subscribing with the same entity identity replaces the previous session for that channel.
  Closing the old connection afterwards does not drop the new one.

## Server events

### `base`

| Event            | Payload  | Meaning                                                                          |
| ---------------- | -------- | -------------------------------------------------------------------------------- |
| `handler_set`    | `string` | Name of the handler class currently assigned to the subscriber's audio or screen |
| `handler_remove` | absent   | No handler is assigned to the subscriber                                         |

### `audio`

| Event        | Payload            | Meaning                                      |
| ------------ | ------------------ | -------------------------------------------- |
| `play_audio` | `[url, startTime]` | Play `url`; `startTime` is seconds or `null` |
| `stop_audio` | absent             | Stop playback                                |
| `skip_to`    | `number`           | Seek to this position in seconds             |

### `screen`

Events from BaseScreenHandler are wrapped in a single-element array as shown.

| Event                    | Payload                                              | Meaning                                    |
| ------------------------ | ---------------------------------------------------- | ------------------------------------------ |
| `beat`                   | `[BeatEvent]`                                        | Music beat                                 |
| `change_track`           | `[TrackChangeEvent[]]`                               | Currently playing track(s) changed         |
| `orders`                 | `[{orders: OrderSummary[]}]`                         | Current orders changed                     |
| `change_colors`          | `[RgbColor[]]`                                       | Centurion colors, each a color name string |
| `horn`                   | `[{strobeTime: number, counter: number}]`            | Centurion horn                             |
| `horn_count`             | `[number \| null]`                                   | Remaining horn count                       |
| `loaded`                 | `[{name: string, artist: string, coverUrl: string}]` | Centurion mixtape loaded                   |
| `start`                  | `[]`                                                 | Centurion playback started                 |
| `stop`                   | `[]`                                                 | Centurion playback stopped                 |
| `update_posters`         | `[]`                                                 | Carousel poster list changed               |
| `update_static_poster`   | `[StaticPosterHandlerState]`                         | Static poster or clock visibility changed  |
| `info_layout`            | `[InfoScreenLayoutResponse]`                         | Layout for this screen changed             |
| `info_weather`           | `[WeatherResponse]`                                  | Current weather                            |
| `info_rainradar`         | `[RainRadarResponse]`                                | Rain radar forecast                        |
| `info_news`              | `[NewsHeadline[]]`                                   | News headlines                             |
| `info_agenda`            | `[AgendaEvent[]]`                                    | Today's agenda                             |
| `info_trains`            | `[TrainResponse[]]`                                  | Train departures                           |
| `info_pcusage`           | `[PcStatusResponse[]]`                               | Status of room PCs                         |
| `info_roomstatus`        | `[RoomStatusResponse]`                               | Room open/responsible/beer state           |
| `info_services`          | `[ServicesHealthResponse]`                           | Status page health                         |
| `info_conferencerooms`   | `[ConferenceRoomsResponse]`                          | Conference room availability               |
| `info_netbird`           | `[NetbirdPeerStatus[]]`                              | NetBird peers                              |
| `info_caller`            | `[CallerRingEvent]`                                  | Incoming call or hang-up                   |
| `race-initialized`       | `[RaceInitializedEvent]`                             | Time Trail Race initialized                |
| `race-player-registered` | `[RacePlayerRegisteredEvent]`                        | Player registered                          |
| `race-player-ready`      | `[RacePlayerReadyEvent]`                             | Player ready                               |
| `race-started`           | `[RaceStartedEvent]`                                 | Race started                               |
| `race-finished`          | `[RaceFinishedEvent]`                                | Race finished                              |
| `race-scoreboard`        | `[RaceScoreboardEvent]`                              | Race scoreboard shown                      |

Direct broadcasts on `screen` (payload is the object itself):

| Event           | Payload                                                           | Meaning                                |
| --------------- | ----------------------------------------------------------------- | -------------------------------------- |
| `screen_filter` | `{brightness: number, warmth: number, transitionSeconds: number}` | Global dimming/warmth filter changed   |
| `borrel_mode`   | `{present: boolean, enabled: boolean}`                            | Borrel mode availability/state changed |

Payload shapes:

- `BeatEvent`: `{beat: {start: number, duration: number, confidence: number}, segment?, section?, tatum?}`
  where the optional entries are Spotify analysis objects.
- `TrackChangeEvent`: `{title: string, artists: string[], startTime?: string, cover?: string, trackURI?: string}`;
  `startTime` is an ISO date string when present.
- `OrderSummary`: `{number: number, startTime: string, timeoutSeconds: number}`.
- `RgbColor`: `'white' | 'red' | 'green' | 'blue' | 'yellow' | 'lightblue' | 'orange' | 'rosered' |`
  `'purple' | 'cyan' | 'pink' | 'gold' | 'brown' | 'lightpink' | 'lime' | 'mint' | 'uv' | 'blindingwhite'`.
- `StaticPosterHandlerState`: `{activePoster: PosterResponse | null, clockVisible: boolean}`; a
  `PosterResponse` has `id`, `name`, `label?`, `type`, `enabled`, `startDate?`, `expirationDate?`,
  `accentColor?`, `footerSize`, `defaultTimeout`, `borrelMode`, `protected`, `trello`, `uri?`,
  `albums?`, `files: [{id, location, name}]`, `createdAt`, `updatedAt`.
- `InfoScreenLayoutResponse`: `{screenId, placements, modals, background, backgroundImage,`
  `backgroundColor, defaultPanelBackground}`; `placements` are widget placement objects with
  `instanceId`, `id`, `x`, `y`, `w`, `h`, optional `locked`, `settings` and `children`.
- `WeatherResponse`: `{station, temperature|null, windBft|null, humidity|null, pressure|null,`
  `description|null, iconUrl|null}`.
- `RainRadarResponse`: `{start, interval, precip: number[], noRainExpected: boolean}`.
- `NewsHeadline`: `{title, source, sourceId?}`.
- `AgendaEvent`: `{summary, start, end|null}`.
- `TrainResponse`: `{direction, plannedDateTime, delay, trainType, operator, cancelled,`
  `routeStations: string[], messages: [{style, message}]}`.
- `PcStatusResponse`: `{pcId, users: [{memberId|null, name, symbol}], remote, lockedAt|null, status}`
  with status `'free' | 'in-use' | 'locked' | 'remote' | 'offline' | 'maintenance'`.
- `RoomStatusResponse`: `{open, responsible: [{memberId|null, name, isBoard, isCandidateBoard,`
  `isKeyholder, photoUrl|null}], beerTime, lastCall, closedMessage, coffeeStatus}`.
- `ServicesHealthResponse`: `{summary, groups: [{name, state, services: [{name, host, state}]}]}`
  with state `'up' | 'down' | 'pending' | 'maintenance' | 'unknown'`.
- `ConferenceRoomsResponse`: `{summary, rooms: [{id, number, available, busy: [{start, end}]}]}`.
- `NetbirdPeerStatus`: `{name, fqdn, state}` with state `'connected' | 'connecting' | 'offline'`.
- `CallerRingEvent`: `{ringing, known, name|null, photoUrl|null}`; `ringing: false` dismisses the
  overlay.
- Race events share `sessionName: string` and `state` (`INITIALIZED`, `PLAYER_REGISTERED`,
  `PLAYER_READY`, `STARTED`, `FINISHED`, `SCOREBOARD`). `PlayerParams` is
  `{name, alcoholFree, bac, uuid}`; `ScoreboardItem` adds `timeMs: number`.
  `RaceInitializedEvent` adds `state`; `RacePlayerRegisteredEvent` adds `player` and `scoreboard`;
  `RacePlayerReadyEvent` adds `player`; `RaceStartedEvent` adds `player` and `startTime` (ISO
  date); `RaceFinishedEvent` adds `player` (a score) and `scoreboard`; `RaceScoreboardEvent` adds
  optional `player` and `scoreboard`.

### `lights`

| Event        | Payload                  | Meaning                |
| ------------ | ------------------------ | ---------------------- |
| `dmx_packet` | binary frame (see above) | 512 DMX channel values |

### `backoffice`

Payloads on this channel are not wrapped in arrays.

| Event                           | Payload                                                                  | Meaning                                              |
| ------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------- |
| `beat`                          | `BeatEvent`                                                              | Precedence beat                                      |
| `change_track`                  | `TrackChangeEvent[]`                                                     | Currently playing track(s) changed                   |
| `orders`                        | `{orders: OrderSummary[]}`                                               | Orders changed                                       |
| `status:updated`                | `{type: 'audio' \| 'screen' \| 'lights_controller', id: number, status}` | Subscriber status update                             |
| `server_settings_update`        | `string` (setting key)                                                   | Server setting changed                               |
| `audit_log_create`              | `{id, createdAt, updatedAt, userId, userName, action}`                   | New audit log entry                                  |
| `handler_audio_update`          | absent                                                                   | Audio handler assignments changed                    |
| `handler_screen_update`         | absent                                                                   | Screen handler assignments changed                   |
| `handler_lightsgroup_update`    | absent                                                                   | Lights group handler assignments changed             |
| `connect_audio`                 | absent                                                                   | An audio entity connected or disconnected            |
| `connect_screen`                | absent                                                                   | A screen entity connected or disconnected            |
| `connect_lightsgroup`           | absent                                                                   | A lights controller entity connected or disconnected |
| `screen_filter_update`          | absent                                                                   | Screen filter changed                                |
| `borrel_mode_update`            | absent                                                                   | Borrel mode changed                                  |
| `poster_request_update`         | absent                                                                   | Poster request list changed                          |
| `mode_centurion_update`         | absent                                                                   | Centurion mode changed                               |
| `mode_time-trail-racing_update` | absent                                                                   | Time Trail Race mode changed                         |
| `race-initialize`               | `RaceInitializedEvent`                                                   | Race initialized                                     |
| `race-player-registered`        | `RacePlayerRegisteredEvent`                                              | Player registered                                    |
| `race-player-ready`             | `RacePlayerReadyEvent`                                                   | Player ready                                         |
| `race-start`                    | `RaceStartedEvent`                                                       | Race started                                         |
| `race-finish`                   | `RaceFinishedEvent`                                                      | Race finished                                        |
| `race-scoreboard`               | `RaceScoreboardEvent`                                                    | Scoreboard shown                                     |

`status` in `status:updated` is `{coreTimestamp, uptimeSeconds, systemTimestamp, latencyMilliseconds}`.
Note that backoffice race event names differ from screen names: `race-initialize`, `race-start` and
`race-finish` on `backoffice`, versus `race-initialized`, `race-started` and `race-finished` on
`screen`.

### `backoffice-beat`

| Event              | Payload                     | Meaning                    |
| ------------------ | --------------------------- | -------------------------- |
| `beat`             | `{id, name, ...BeatEvent}`  | Beat from a beat generator |
| `generator_add`    | `{id, name, hasPrecedence}` | Beat generator added       |
| `generator_remove` | `{id, name, hasPrecedence}` | Beat generator removed     |

## Client events

These are the events accepted from clients. Sending any other event on a joined channel replies
`ok: false` with an error. An unknown or unjoined channel also replies `ok: false`.

| Channel | Event                | Payload                                                 | Meaning                      |
| ------- | -------------------- | ------------------------------------------------------- | ---------------------------- |
| `base`  | `status:update`      | `{uptimeSeconds, systemTimestamp, latencyMilliseconds}` | Report a subscriber's status |
| `audio` | `sync_audio_timings` | `{startTime, timestamp}`                                | Report audio clock timing    |

`status:update` adds the server's `coreTimestamp` and is forwarded to backoffice clients as
`status:updated`. `sync_audio_timings` is delivered to the core's audio timing handlers.

## Reference client usage

```ts
import { AuroraSocket } from '@gewis/aurora-wire';

const socket = new AuroraSocket(); // default: /api/ws on the current host
const screen = socket.join('screen');
const base = socket.join('base');

screen.on('connect', () => {
  // Joined (again) on this connection; fetch current state over HTTP if needed.
});
screen.on('screen_filter', (filter) => {
  // screen_filter is not wrapped.
});
screen.on('info_layout', ([layout]) => {
  // BaseScreenHandler events arrive as [event].
});

base.on('disconnect', () => {
  // Connection lost; the client reconnects automatically.
});
base.on('connect', () => {
  // Requests are only valid once the channel is joined on an open connection.
  void base.request('status:update', {
    uptimeSeconds: 1,
    systemTimestamp: Date.now(),
    latencyMilliseconds: 0,
  });
});

socket.connect();
socket.leave('screen'); // removes the channel and its listeners
socket.close(); // stops reconnecting; a later socket.connect() works again
```
