# OpticalLink 0.1 (experimental)

Transfer a file from a desktop screen to a phone using QR frames. The receiver decodes and verifies the file on the device; it does not upload it.

## Send and receive

1. On Kubuntu: `sudo apt install python3-pyqt6 python3-qrcode`, then `python3 sender.py`.
2. Open the HTTPS receiver while online once so its service worker can cache the app and bundled ZXing reader.
3. Choose a file in the sender. Start the camera in the receiver and point it at the sender's screen.
4. Save once the receiver shows **Verified**. Stop and start the camera to reset the session.

Start with a small file. Raw and encoded files are capped at 100 MiB. The sender's FPS setting is a target, not a guarantee. This uses a custom XOR fountain code, not RaptorQ. The receiver runs on HTTPS or localhost. Phone camera and installed iOS web-app behavior still need a real-device test.

## Build and test

Run `npm ci` and `npm run build` from the repository root. The browser-ready ESM reader and its matching WASM land in `docs/vendor/reader/`. The decoder never uses a CDN. See the licenses in that directory for ZXing.

For the automated browser test, create a Python virtual environment with `python3 -m venv .venv`, install `qrcode` and `Pillow` in it, and run `npm test` with Google Chrome installed. The test uses an isolated browser, a synthetic camera and loopback HTTP, and checks loss recovery, offline reload and a locally verified download. Set `PYTHON` or `CHROME` to override the test executables.

GitHub Pages serves `docs/`. Bump the service worker cache version whenever a cached asset changes.
