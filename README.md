# QrLink Reader

A web app for the phone that scans the image codes that QrLink shows on a Windows PC, restores the image and saves it. Images are restored on the phone and are not uploaded.

Open https://yamikiri.github.io/qrlink-reader/ on the phone and allow the camera. On an iPhone, use Safari, tap Share, then **Add to Home Screen**. After that it works without a network.

## Change it

- After any change, raise `VERSION` in `sw.js`. Otherwise phones keep the old files.
- `codec.js` is a copy of `reader/codec.js` in QrLink. Change them together.
- ZXing-C++ (Apache License 2.0) from zxing-wasm 3.1.9 (MIT) reads the codes. See `licenses`.
