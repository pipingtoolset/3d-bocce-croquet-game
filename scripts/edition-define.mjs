// The build setting that picks the edition (lib/edition.js): read by scripts/build.mjs, and by test/edition.test.js to
// prove the setting gives the app what it should.
export const defineFor = app => ({ __EDITION__: JSON.stringify(app ? 'app' : 'web') });
