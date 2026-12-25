declare module "html2pdf.js" {
  function html2pdf(): {
    set(opt: Record<string, any>): ReturnType<typeof html2pdf>
    from(element: HTMLElement | string): ReturnType<typeof html2pdf>
    outputPdf(type: "dataurlstring"): Promise<string>
    outputPdf(type: "blob"): Promise<Blob>
    outputPdf(type: string): Promise<any>
    save(): Promise<void>
  }
  export default html2pdf
}

