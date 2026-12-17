// The game's name, in one place. Cooper's name search (2026-12-17) suggests the store name may change ("Sportifacts:
// Croquet" was his vote); until Matthew and Cooper decide, it stays BackYard Bocce & Croquet. Code reads it from here.
// The static files cannot (index.html, licenses.html, manifest.webmanifest, package.json): test/brand.test.js fails
// until each of them carries the name set here, so a rename is this edit plus the files that test lists.
export const BRAND = { name: 'BackYard Bocce & Croquet', short: 'BackYard' };
