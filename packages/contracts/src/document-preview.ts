// Formats accepted by the GenOffice page renderer. Keep interactive HTML
// and SVG artifacts on their existing preview path.
export function isGenOfficeDocument(name:string){
 return /\.(pdf|docx|xlsx|xlsm|csv|pptx|md|markdown)$/i.test(name);
}
