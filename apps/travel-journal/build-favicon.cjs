// Render small transparent PNG layers directly from the project vector artwork.
const {chromium}=require('playwright');
const fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage(),images=[];
  const svg=fs.readFileSync('favicon.svg','utf8');
  for(const n of [16,32,48,64]){
   await page.setViewportSize({width:n,height:n});
   await page.setContent('<style>*{margin:0}svg{display:block;width:100%}</style>'+svg);
   images.push({n,png:await page.screenshot({omitBackground:true})});
  }
  const header=Buffer.alloc(6+images.length*16);header.writeUInt16LE(1,2);header.writeUInt16LE(images.length,4);
  let offset=header.length;
  images.forEach(({n,png},i)=>{
   const a=6+16*i;header[a]=header[a+1]=n;header.writeUInt16LE(1,a+4);header.writeUInt16LE(32,a+6);
   header.writeUInt32LE(png.length,a+8);header.writeUInt32LE(offset,a+12);offset+=png.length;
  });
  fs.writeFileSync('favicon.ico',Buffer.concat([header,...images.map(x=>x.png)]));
  fs.mkdirSync('.source',{recursive:true});fs.writeFileSync('.source/tab-icon.png',images.at(-1).png);
 }finally{await browser.close()}
})();
