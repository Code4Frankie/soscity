// jsdom needs parse5, and the patched parse5 is an ES module, which Jest cannot require() before Node 24.9.
// Node itself can, and this file runs outside Jest's sandbox, so it loads parse5 here and parse5.cjs hands it on.
// On Node 24.9+ delete both files and the two settings in package.json that name them.
const { TestEnvironment } = require('jest-environment-node');
const parse5 = require('parse5');

module.exports = class extends TestEnvironment {
  async setup() {
    await super.setup();
    this.global.patchedParse5 = parse5;
  }
};
