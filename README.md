# QrLink Reader

A web app for the phone that scans the image codes that QrLink shows on a Windows PC, restores the image and saves it. It also reads QrLink's link codes, so that you can open or copy the link. Everything happens on the phone and nothing is uploaded.

Open https://yamikiri.github.io/qrlink-reader/ on the phone and allow the camera. On an iPhone, use Safari, tap Share, then **Add to Home Screen**. After that it works without a network.

## Change it

- After any change, raise `VERSION` in `sw.js`. Otherwise phones keep the old files.
- `codec.js` is a copy of `reader/codec.js` in QrLink. Change them together.
- ZXing-C++ (Apache License 2.0) from zxing-wasm 3.1.9 (MIT) reads the codes. See `licenses`.
