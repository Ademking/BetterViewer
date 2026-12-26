# BetterViewer privacy policy

_Last updated: December 26, 2026_

This policy covers the BetterViewer browser extension, the website
(betterviewer.web.app) and the desktop app.

**In short:** BetterViewer has no accounts, no analytics, no ads and no
tracking. The developer doesn't receive or collect any of your data. Images are
processed on your device and leave it only when you choose a feature that sends
them.

## What the extension accesses, and why

- **Images and pages you view.** The extension runs on all sites so it can open
  images shown in a tab, open an image you pick, and list a page's images when
  you ask for the gallery. This happens in your browser. Page content, addresses
  and browsing history are not recorded or sent to the developer.
- **Cookies of the image's site.** To load an image, the extension requests it
  from the site that hosts it, and your browser attaches that site's cookies as
  it normally would. BetterViewer doesn't read or store them.
- **Screenshots.** Taken only when you ask, and kept in the viewer.
- **Image metadata (EXIF)**, which can include a GPS location. It is read on
  your device to display it.

Adjustments, annotations, text recognition (OCR), background removal and QR code
scanning all run on your device.

## What is stored on your device

Your settings, including your ImgBB API key if you enter one, and cached files
such as the background removal model. Removing the extension, or clearing the
site's data, deletes them.

## What is sent to other services

Only when you use these features:

| Feature | What is sent | To |
| --- | --- | --- |
| Upload image | The image and its name (and your API key, for ImgBB) | kappa.lol or ImgBB, as you choose |
| Open in Photopea | A copy of the image, uploaded to kappa.lol or ImgBB, and its link | Photopea |
| Reverse image search | The image's web address or, for edited and local images, the link of a copy uploaded as above | Google Lens, Bing, Yandex or TinEye, as you choose |
| Map link of a photo | The photo's GPS coordinates | OpenStreetMap |

Copies made for Photopea and image search are meant to be deleted after 10
minutes. On kappa.lol this only works while BetterViewer stays open. Uploaded
images can be seen by anyone who has their link.

BetterViewer also downloads files, without sending your images:

- **Fonts** from Google Fonts, when it opens and when you pick a font.
- **The background removal model** from Hugging Face, on first use.
- **Website and desktop app only:** OCR and background removal components from
  jsDelivr, on first use. The extension includes them.

As with any download, these services receive your IP address and browser details.
Each service listed here handles data under its own privacy policy.

## Selling, sharing and limited use

Your data is never sold, used for advertising or creditworthiness, or shared
with anyone except as described above, at your request.

BetterViewer's use of information received from Google APIs will adhere to the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq),
including the Limited Use requirements.

## Changes and contact

Changes are published on this page with a new date. Questions:
[open an issue](https://github.com/Ademking/BetterViewer/issues).
