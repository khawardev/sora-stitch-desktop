// Pre-publish check for a saved pattern: node --import tsx scripts/prepublish-check.mts <pattern.stitch.json> [out-dir]
// Prints pass/fail per rule and the listing summary; with out-dir, also writes the A4 and US Letter PDFs.
import fs from "node:fs";
import path from "node:path";
import {createPatternPdf,pdfFilename} from "../lib/pdf.ts";
import {restoreDmcNames,validatePattern} from "../lib/pattern.ts";
import {validatePdfSettings} from "../lib/pdf-settings.ts";
import {formatReport,prepublishCheck} from "../lib/prepublish.ts";

const [file,outDir]=process.argv.slice(2);
if(!file){console.error("usage: prepublish-check.mts <pattern.stitch.json> [out-dir]");process.exit(2);}
const pattern=validatePattern(JSON.parse(fs.readFileSync(file,"utf8")));
const report=await prepublishCheck(pattern);
console.log(formatReport(report));
if(outDir){
  fs.mkdirSync(outDir,{recursive:true});
  const p=restoreDmcNames(pattern),settings=validatePdfSettings(p.pdfSettings);
  for(const paperSize of ["a4","letter"] as const)for(const variant of ["colour","bw"] as const){
    const out=path.join(outDir,pdfFilename(p,variant).replace(/\.pdf$/,`-${paperSize}.pdf`));
    fs.writeFileSync(out,new Uint8Array(createPatternPdf(p,{...settings,paperSize,chartMode:variant}).output("arraybuffer")));
    console.log("wrote",out);
  }
}
process.exit(report.pass?0:1);
