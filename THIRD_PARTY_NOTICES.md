# Third-party notices

Roomtrail source code is licensed under [GNU GPL-3.0-or-later](LICENSE). The app source implements a visible **Legal** control intended to display the copyright statement, warranty notice, complete GPL text, and bundled third-party attributions offline; verify it in a packaged build before release.

## Electron and Chromium

The app runtime uses Electron 45.5.0, Copyright Electron contributors and GitHub, under the MIT License. Its npm package license text is included. Electron includes Chromium and other third-party components. The complete upstream Chromium credits catalogue for this Electron distribution is included at [`licenses/Electron-LICENSES.chromium.html`](licenses/Electron-LICENSES.chromium.html); the Electron MIT license is in [`licenses/runtime/electron-45.5.0.txt`](licenses/runtime/electron-45.5.0.txt). Upstream: <https://github.com/electron/electron/tree/v45.5.0>.

## Ghostery ad/tracker filtering

Roomtrail uses `@ghostery/adblocker-electron` 2.20.3 and its runtime modules from Ghostery and Remusao. Ghostery package files declare MPL-2.0; retain the original notices and see [`licenses/Ghostery-MPL-2.0.txt`](licenses/Ghostery-MPL-2.0.txt) and the exact package license files in [`licenses/runtime/`](licenses/runtime/). Upstream: <https://github.com/ghostery/adblocker/tree/v2.20.3> and <https://github.com/remusao/mono>. The full locked package/version/license/source inventory is [`DEPENDENCY_ATTRIBUTIONS.md`](DEPENDENCY_ATTRIBUTIONS.md).

## EasyList and EasyPrivacy filter data

The bundled `src/filters/easylist.txt` and `src/filters/easyprivacy.txt` are attributed to “The EasyList authors” (<https://easylist.to/>). Both preserve upstream headers and identify snapshot commit [`034fb9cffccab4979c8ff818fc7cdccbe919b159`](https://github.com/easylist/easylist/tree/034fb9cffccab4979c8ff818fc7cdccbe919b159), list version `202612011816`, last modified 01 Dec 2026 18:16 UTC.

The EasyList project states that its repository contents are dual-licensed under GNU GPL version 3 or (at the user's option) any later version, or Creative Commons Attribution-ShareAlike 3.0 Unported or (at the user's option) any later version, unless otherwise noted. Roomtrail elects the GPL option for these files. See <https://easylist.to/pages/licence.html>. Filter data is included as source and is not fetched by the app at runtime.

## Build-only tools and workflow actions

These tools are used to make or verify development packages and are not Roomtrail runtime dependencies:

- `electron-builder` 26.18.0, MIT: <https://github.com/electron-userland/electron-builder/tree/v26.18.0>.
- NSIS 3.0.4.1, used by electron-builder to create the Windows installer. NSIS contributors’ source and components use different terms: the main NSIS code and zlib module use the zlib/libpng license, bzip2 uses its own license, and the LZMA module uses Common Public License 1.0. The complete upstream matrix source is bundled at [`licenses/NSIS-LICENSES.wiki`](licenses/NSIS-LICENSES.wiki); the authoritative/current version is <https://nsis.sourceforge.io/License>. Review the exact installer build before distribution.
- GitHub Actions `actions/checkout@v4`, `actions/setup-node@v4`, and `actions/upload-artifact@v4`, each published under MIT; sources: <https://github.com/actions/checkout>, <https://github.com/actions/setup-node>, and <https://github.com/actions/upload-artifact>.
- The complete npm build/dev dependency inventory and declared license metadata are in [`DEPENDENCY_ATTRIBUTIONS.md`](DEPENDENCY_ATTRIBUTIONS.md); the exact versions are locked in [`package-lock.json`](package-lock.json).

## Other assets

No third-party images, icons, or font files are bundled by Roomtrail. The interface uses project-authored HTML/CSS and platform/system fonts. Website content and downloaded files are supplied by the sites the user chooses to visit, are not Roomtrail assets, and remain subject to their owners' terms and rights.
