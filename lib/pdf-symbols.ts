import type {jsPDF} from "jspdf";

// Pattern Keeper reads chart symbols from the PDF's text layer, so every symbol is a typeable character set as text in
// the embedded font (never a drawn shape). Look-alikes are left out: O/0, I/1/l, S/5.
const SINGLE_SYMBOLS = [
  "#","/","+","%","*","=","$","&","@","!","?","<",">","~","^",
  "A","B","C","D","E","F","H","K","L","M","N","P","R","T","U","X","Y",
  "2","3","4","6","7","8","9",
  "G","J","Q","V","W","Z"
];
const TWO_CHAR_SYMBOLS: string[] = [];
for (const c of "ABCDEFGHJKLMNPQRTUVWXYZ") {
  for (const d of "2346789") TWO_CHAR_SYMBOLS.push(`${c}${d}`);
}

export const PDF_SYMBOLS: readonly string[] = [...SINGLE_SYMBOLS, ...TWO_CHAR_SYMBOLS];
export const SINGLE_SYMBOL_COUNT = SINGLE_SYMBOLS.length;

export function getPdfSymbol(index: number): string {
  if (index >= 0 && index < PDF_SYMBOLS.length) {
    return PDF_SYMBOLS[index];
  }
  // Beyond the list: A22, A23… (letter + two digits, still without look-alikes); never repeats a listed symbol.
  const letters = "ABCDEFGHJKLMNPQRTUVWXYZ", digits = "2346789";
  const n = Math.max(0, index - PDF_SYMBOLS.length);
  return `${letters[Math.floor(n / 49) % letters.length]}${digits[Math.floor(n / 7) % 7]}${digits[n % 7]}`;
}

// The same symbol as on the PDF, for on-screen charts and palette chips.
export const symbolText = getPdfSymbol;

export function drawPdfSymbol(doc:jsPDF,index:number,cx:number,cy:number,size:number,light=false,font="Manrope"){
  const symbol=getPdfSymbol(index);
  const ink=light?255:20;
  doc.setTextColor(ink,ink,ink);
  doc.setFont(font,"bold");
  if(symbol.length===1){doc.setFontSize(size*2.15);doc.text(symbol,cx,cy+size*.26,{align:"center"});return;}
  doc.setFontSize(size*(symbol.length===2?1.3:.95));doc.text(symbol,cx,cy+size*.22,{align:"center"});
}
