<p align="center">
  <img src="public/teenista-logo-512.png" alt="Teenista development icon" width="96" />
</p>

<h1 align="center">Teenista Client</h1>

<p align="center">A city of conversations.</p>
<p align="center"><a href="https://teenista.me/">Official website</a> · <a href="https://github.com/Teenista/teenista-client/issues">Issues & ideas</a> · <a href="CONTRIBUTING.md">Contribute</a> · <a href="LICENSE">GPLv3</a></p>

Teenista is an installable web client for messaging, communities, and interactive city exploration. This repository provides the JavaScript, HTML, and CSS client source from release 65, together with a local development preview.

The production server, database, deployment configuration, original brand artwork, and user data are operated separately by the project owner. The public development build uses neutral placeholder artwork and a loopback-only fixture server.

Release 65 unifies character and NFT shopping, previews gifts on profiles, adds channel leave and owner deletion actions, and brings replies, reactions and editing to map venues. Private groups use the chat composer without voice recording. Installed clients check for updates on resume and can request a test notification. The signed-in views require the corresponding server APIs and the owner's WebP asset catalog. The local preview only provides the unsigned landing page. The service worker builds a notification preview on the receiving device when keys are available. New device IDs are accepted on first use, and a different key for a known device ID is rejected.

## Getting started

Install Node.js 20 or newer, then run:

```sh
git clone https://github.com/Teenista/teenista-client.git
cd teenista-client
npm run dev
```

Open `http://localhost:5173` and select the browser preview option. The development server returns a signed-out fixture, so contributors can inspect and work on the install and authentication screens without entering a real account or contacting the production API.

Use `npm run build` to generate the versioned client modules. Run `npm run dev:pwa` to test service-worker installation and static offline assets on the local origin. After changing files with the PWA preview active, clear that local origin's development cache or reset its service-worker registration.

## Project layout

| Path | Purpose |
| --- | --- |
| `public/app.js` | Client entry point and application workflows |
| `public/*.js` | Client UI, messaging, media, map, storage and other modules |
| `public/*.css` | Application styling |
| `public/sw.js` | Service worker and offline shell |
| `ops/build-pwa-release.mjs` | Versioned module build |
| `tools/dev-server.mjs` | Local development fixture server |

## Contributing

Open an issue for ideas, bug reports, or proposed improvements. Submit changes through a pull request from your fork. The maintainer reviews changes before they enter the official project. Read the [contribution guide](CONTRIBUTING.md) and [security policy](SECURITY.md) before submitting.

## Licensing and branding

Copyright © 2026 Teenista and its contributors. The client source is licensed under the [GNU General Public License, version 3](LICENSE). Third-party libraries, fonts, and emoji assets retain their accompanying licenses. The [branding policy](BRANDING.md) describes the use of the official Teenista name and identity.
