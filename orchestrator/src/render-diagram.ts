#!/usr/bin/env node
// Regenerates docs/architecture.svg from the Mermaid diagram in README.md.
//
//   npm run diagram

import { resolve } from 'node:path';
import { DIAGRAM_IMAGE, renderReadmeDiagram } from './diagram.ts';

const errors = renderReadmeDiagram(resolve(import.meta.dirname, '..', '..'));
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`Rendered ${DIAGRAM_IMAGE}`);
