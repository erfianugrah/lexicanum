/**
 * Rehype plugin: lay dot/graphviz fences out in Courier, whose metrics Graphviz
 * knows. Courier advances 0.6em, Inconsolata 0.5em, so every label laid out for
 * Courier fits when CSS renders it in Inconsolata. A fontname in the source is
 * rewritten; a source without one gets Courier as the default, or Graphviz would
 * size its boxes for Times, which is narrower, and the labels would stick out.
 *
 * Usage in astro.config.mjs, before @beoe/rehype-graphviz in rehypePlugins:
 *   import rehypeGraphvizMonoLayout from "./src/lib/graphviz-mono-layout.mjs";
 *   // ...
 *   rehypePlugins: [rehypeGraphvizMonoLayout, rehypeGraphviz],
 */
const FONT = 'fontname="Courier"';
const inCourier = (/** @type {string} */ dot) =>
  dot
    .replace(/fontname\s*=\s*(?:"[^"]*"|[\w-]+)/gi, FONT)
    .replace(/^([ \t]*(?:strict\s+)?(?:di)?graph\b[^{\n]*\{)/im, `$1 ${FONT}; node [${FONT}]; edge [${FONT}];`);

export default function rehypeGraphvizMonoLayout() {
  const isDot = (/** @type {any} */ node) => {
    const cls = node.properties?.className;
    const list = Array.isArray(cls) ? cls : typeof cls === "string" ? cls.split(" ") : [];
    return list.includes("language-dot") || list.includes("language-graphviz");
  };
  const walk = (/** @type {any} */ node) => {
    if (node.type === "element" && node.tagName === "code" && isDot(node)) {
      for (const child of node.children ?? []) {
        if (child.type === "text") {
          child.value = inCourier(child.value);
        }
      }
      return;
    }
    node.children?.forEach(walk);
  };
  return (/** @type {any} */ tree) => walk(tree);
}

export { rehypeGraphvizMonoLayout };