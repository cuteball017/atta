// Module shim for react-signature-canvas.
// The package ships types at dist/index.d.ts but its package.json "exports"
// map doesn't expose them, so TypeScript can't resolve them automatically.
// This declaration re-exports the bundled types from the dist path.
declare module "react-signature-canvas" {
  import SignatureCanvas from "react-signature-canvas/dist";
  export * from "react-signature-canvas/dist";
  export default SignatureCanvas;
}
