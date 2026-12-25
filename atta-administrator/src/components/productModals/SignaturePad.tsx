"use client"

import SignatureCanvas from "react-signature-canvas"

// react-signature-canvas を分離した薄いラッパー。
// これを next/dynamic({ ssr:false }) で読み込むことで、重いキャンバスライブラリを
// ホーム/一覧の初期バンドルから外し、返却フローのステップ3に到達したときだけ
// 別チャンクとしてロードする。
//
// ref は React の特殊 prop `ref` ではなく通常の prop `padRef` として渡す。
// next/dynamic のラッパーは `ref` を内部コンポーネントへ転送しない既知の制約が
// あるため、通常 prop にして内部で SignatureCanvas に付け替えることで、
// 親から padRef.current?.clear() / toDataURL() が確実に使えるようにする。
export type SignaturePadInstance = InstanceType<typeof SignatureCanvas>

interface Props {
  padRef: React.MutableRefObject<SignaturePadInstance | null>
  canvasProps: React.ComponentProps<typeof SignatureCanvas>["canvasProps"]
}

export default function SignaturePad({ padRef, canvasProps }: Props) {
  return <SignatureCanvas ref={padRef} canvasProps={canvasProps} />
}
