/**
 * Jest's Node environment plus one global, `nodeCreateRequire`: the real
 * `createRequire` of the Node process that runs Jest.
 *
 * A few tests check the installed release of a package that ships ES modules
 * only, and load it through Node's own loader (see unpdf.cjs). Inside a test
 * every road to `node:module` leads to Jest's resolver, since Jest 30.5 also
 * through `process.getBuiltinModule`. An environment file runs outside that
 * sandbox, so it is the place to pass the real function in.
 */
const { createRequire } = require("node:module");
const { TestEnvironment } = require("jest-environment-node");

class NodeLoaderEnvironment extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    this.global.nodeCreateRequire = createRequire;
  }
}

module.exports = NodeLoaderEnvironment;
