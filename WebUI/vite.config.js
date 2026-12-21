// `vite build` run inside WebUI/ would otherwise skip the project config
// (root, aliases and the asset/wasm copy). Re-export it so both entry points
// build the same output.
export { default } from '../vite.config.js';
