/**
 * PostCSS plugin for the `@structura/view` build (ADR-0020): the viewer's CSS lives in a Shadow DOM,
 * where `:root`, `html` and `body` match nothing. It
 *  - retargets the app's global selectors at the shadow host (`:root` → `:host`, `html`/`body` →
 *    `:host`), and `.dark` at the wrapper the viewer marks (kept as a plain class: it is inside the
 *    shadow tree, so the descendant selectors Tailwind writes for `dark:` still match);
 *  - drops `@import url(...)` of web fonts: the host page chooses its fonts.
 */
export default function shadowScope() {
  const retarget = (selector) =>
    selector
      .replace(/(^|[\s,>+~(])html(?![\w-])/g, "$1:host")
      .replace(/(^|[\s,>+~(])body(?![\w-])/g, "$1:host")
      .replace(/:root(?![\w-])/g, ":host");
  return {
    postcssPlugin: "structura-shadow-scope",
    AtRule: {
      import(rule) {
        if (/url\(\s*["']?https?:/.test(rule.params)) rule.remove();
      },
    },
    Rule(rule) {
      if (!rule.selector || (rule.parent?.type === "atrule" && /keyframes$/.test(rule.parent.name)))
        return;
      const next = rule.selector
        .split(",")
        .map((part) => retarget(part.trim()))
        .join(", ");
      if (next !== rule.selector) rule.selector = next;
    },
  };
}
shadowScope.postcss = true;
