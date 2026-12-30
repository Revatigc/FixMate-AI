import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const deps = process.env.FIXMATE_NODE_MODULES;
const aliases = deps ? [
  { find: /^react$/, replacement: path.join(deps, 'react/index.js') },
  { find: /^react\/jsx-runtime$/, replacement: path.join(deps, 'react/jsx-runtime.js') },
  { find: /^react\/jsx-dev-runtime$/, replacement: path.join(deps, 'react/jsx-dev-runtime.js') },
  { find: /^react-dom\/client$/, replacement: path.join(deps, 'react-dom/client.js') },
  { find: /^react-dom$/, replacement: path.join(deps, 'react-dom/index.js') },
  { find: /^framer-motion$/, replacement: path.join(deps, 'framer-motion/dist/es/index.mjs') },
  { find: /^lucide-react$/, replacement: path.join(deps, 'lucide-react/dist/esm/lucide-react.js') },
] : [];
export default { root, plugins: [], resolve: { alias: aliases }, esbuild: { jsx: 'automatic' }, server: { host: '0.0.0.0', port: 3003, strictPort: true } };
