// Rasterize the project's own SVG. No remote resources, fonts, or icon packs.
import {chromium} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
const svg=await readFile(new URL('./harugyeol.svg',import.meta.url),'utf8');
const browser=await chromium.launch();
try{
  const page=await browser.newPage();
  await page.route('**/*',route=>route.abort());
  await page.setContent('<style>body{margin:0}svg{width:100vw;height:100vh;display:block}</style>'+svg);
  for(const size of [512,192,180,48]){
    await page.setViewportSize({width:size,height:size});
    const png=await page.screenshot({type:'png'});
    if(size===48){
      const header=Buffer.alloc(22);
      header.writeUInt16LE(1,2);header.writeUInt16LE(1,4);
      header[6]=header[7]=size;
      header.writeUInt16LE(1,10);header.writeUInt16LE(32,12);
      header.writeUInt32LE(png.length,14);header.writeUInt32LE(22,18);
      await writeFile(new URL('../public/favicon.ico',import.meta.url),Buffer.concat([header,png]));
    }else{
      const name=size===180?'apple-touch-icon.png':'icon-'+size+'.png';
      await writeFile(new URL('../public/'+name,import.meta.url),png);
    }
  }
}finally{await browser.close()}
