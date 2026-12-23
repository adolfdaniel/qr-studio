# qr-studio

Make customised QR codes with an image in the middle, in your browser. No tracking, no ads, no account.

Once published, the site is at `https://adolfdaniel.github.io/qr-studio/`.

## What it does

- **Content:** a link or text, Wi-Fi details, a contact, an email, a phone number or an SMS.
- **Centre image:** choose or drop a PNG, JPEG, WebP or SVG, then set its size, padding, shape and background.
- **Design:** dot and corner shapes, solid or gradient colours, a transparent background, the quiet zone and the error correction level.
- **Checks:** warns about risky designs, and reads the finished code back to see if it still works.
- **Export:** PNG from 512 to 4096 px, SVG, or copy as PNG.

## Privacy

Everything happens in your browser. Your content and images are never uploaded, saved or put in the page address, and they are gone when you close or reload the page.

There are no analytics, cookies, external fonts or third-party requests. A Content Security Policy in the page tells the browser to block them.

Two limits to know about:

- GitHub hosts the site and may log ordinary page requests, including IP addresses.
- GitHub Pages can't set security headers. The policy is in the page itself, which can't stop other sites from framing it.

## Good to know

**Codes are static.** The content is stored in the image itself. You can't edit, expire or track a code after exporting it.

**Test before you print.** The built-in check uses one decoder on a clean image, tried at a few angles and two sizes. A pass doesn't promise that every phone will read the code, and it can occasionally fail a code that phones do read. The design warnings are cautious guidance, not a measure of how reliably a code scans.

**Images**

- Files can be up to 5 MB, 8192 px on a side and 40 megapixels. SVG files can be up to 1 MB and need a `viewBox` or a size.
- An SVG is turned into a picture before use. Its scripts never run, and linked files don't load. SVG files with embedded HTML (`foreignObject`) aren't supported.
- Cut-off PNG, JPEG and WebP files are refused, and so are PNG files with changed bytes. JPEG and WebP have no checksums, so damage inside their picture data can go unnoticed. Check the preview.
- A circle can crop the corners of an image.

**Content**

- Local phone numbers are used as you enter them, without `phone-context`, so they may not work from other countries. Start with `+` and the country code to avoid that. Extensions aren't supported.
- In a number like `+44 (0)20 7946 0958`, the `(0)` is left out, because it is only dialled inside the country.
- Wi-Fi names can be up to 32 bytes and WPA passwords 8 to 63 bytes, or exactly 64 hex digits. Accented and non-Latin characters count as more than one byte.
- Quoted email addresses, such as `"a b"@example.com`, aren't supported.
- Text is stored as UTF-8 without an ECI marker. Some older scanners may show non-English text incorrectly.

**Enlarged text**

- With text at about 200% in a short desktop window, the message shown after an export or a failed copy can cover part of a neighbouring export button or PNG size option. You can still click them, and moving keyboard focus to one brings it into view. Changing the design clears the message.
- In WebKit, the engine Safari uses, with text at about 150% or more in a narrow window (up to tablet width), tabbing backwards can leave the focused control partly or fully hidden under the preview. Scroll to bring it into view.

## Development

You need Node 26 LTS. With [nvm](https://github.com/nvm-sh/nvm):

```sh
nvm install
nvm use
npm ci
npm run dev
```

To test the built site:

```sh
npx playwright install chromium webkit
npm run build
npm test
```

The tests run against `dist`, so build again after changing the source. They use port 4174. Set `QR_TEST_PORT` to use another.

## Deploy to GitHub Pages

1. Push the repository to GitHub as `qr-studio`.
2. In **Settings > Pages**, set the source to **GitHub Actions**.
3. Push to `main`. The site is published once the checks pass.

If your repository has a different name, change `base` in `vite.config.ts`, and the matching paths in `playwright.config.ts` and `tests/browser/privacy.spec.ts`.

## Licence

[MIT](LICENSE). The site also includes open source packages, listed in [THIRD-PARTY-NOTICES.txt](public/THIRD-PARTY-NOTICES.txt).

QR Code is a registered trademark of DENSO WAVE INCORPORATED.
