// Ambient declaration for plain-CSS side-effect imports (`import "./x.css"`).
// Next's own types already cover this, but newer TypeScript versions (the one
// bundled with VS Code can be newer than the workspace's) added the stricter
// ts(2882) check that sometimes fires before Next's declarations are loaded.
// This explicit declaration satisfies any TS version. The more specific
// `*.module.css` pattern from Next still wins for CSS-module imports, so
// their typing is unaffected.
declare module "*.css";
