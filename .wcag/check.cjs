// WCAG 2.2 Level AA release check. Node 22+, see REVIEW.md.
'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const modules=[__dirname,path.join(require('node:os').homedir(),'Codex Projects','Tools','WCAG-2.2-AA','.wcag')]; const dependency=name=>require(require.resolve(name,{paths:modules}));
const {chromium}=dependency('playwright'),axe=dependency('axe-core'),{parse}=dependency('parse5');
const setup=JSON.parse(fs.readFileSync(process.env.WCAG_CONFIG||path.join(__dirname,'config.json'),'utf8'));
const root=fs.realpathSync(process.argv[2]||setup.root);
const report={version:axe.version,html:0,images:0,documents:0,media:0,checks:[],errors:[],warnings:[],findings:{},samples:[]};
const files=[],families=new Map();
const tags=['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'];
const mime={html:'text/html',htm:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',webmanifest:'application/manifest+json',json:'application/json',svg:'image/svg+xml',png:'image/png',webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg',woff:'font/woff',woff2:'font/woff2',avif:'image/avif',mp3:'audio/mpeg',mp4:'video/mp4',vtt:'text/vtt',wasm:'application/wasm',ico:'image/x-icon'};
function walk(dir=''){
 for(const x of fs.readdirSync(path.join(root,dir),{withFileTypes:true})){
  if(x.name.startsWith('.')||x.isSymbolicLink()||['node_modules','vendor','test-results','playwright-report'].includes(x.name))continue;
  const rel=dir+x.name;
  if(x.isDirectory())walk(rel+'/');
  else if(/\.html?$/i.test(x.name))files.push(rel);
  else if(/\.(pdf|docx?|xlsx?|pptx?|epub)$/i.test(x.name))report.documents++;
  else if(/\.(mp[34]|ogg|webm|m4a|wav|mov)$/i.test(x.name))report.media++;
 }
}
function fault(rule,file){
 report.findings[rule]=(report.findings[rule]||0)+1;
 if(report.samples.length<30)report.samples.push([rule,file]);
}
function structure(file){
 const doc=parse(fs.readFileSync(path.join(root,file),'utf8'));report.html++;
 let hasTitle=false,outline=[],hasH1=false;
 function visit(n){
  const t=n.tagName,a=Object.fromEntries((n.attrs||[]).map(x=>[x.name,x.value]));
  if(t==='html'&&!a.lang?.trim())fault('html-lang',file);
  if(t==='title'&&n.namespaceURI?.endsWith('xhtml')&&n.childNodes.some(c=>c.value?.trim()))hasTitle=true;
  if(t==='h1')hasH1=true;
  if(t==='img'){report.images++;if(a.alt===undefined&&!a['aria-label']&&!a['aria-labelledby']&&!a.title&&!['none','presentation'].includes(a.role)&&a['aria-hidden']!=='true')fault('image-alternative',file)}
  if(t==='meta'&&a.name?.toLowerCase()==='viewport'&&/(?:user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*(?:0(?:\.\d+)?|1(?:\.\d+)?)(?:\s*[,;]|\s*$))/i.test(a.content))fault('zoom-disabled',file);
  if(t==='input'&&a.type==='image'&&!a.alt&&!a['aria-label']&&!a['aria-labelledby']&&!a.title)fault('image-button-name',file);
  if(['main','h1','nav','form','header','footer','body','article','dialog'].includes(t)&&outline.length<14)outline.push(t+':'+(a.class||'').split(' ')[0]);
  for(const child of n.childNodes||[])if(child.tagName||child.nodeName==='#document')visit(child);
 }
 visit(doc); if(!hasTitle)fault('page-title',file);
 if(!hasH1&&report.warnings.length<40)report.warnings.push(['Review primary heading',file]);
 const parts=file.split('/'),section=parts.length===1?'root':parts.slice(0,-1).slice(0,2).map(s=>s.replace(/[0-9]+/g,'#')).join('/');
 const key=section+'|'+outline.join('|');
 if(!families.has(key))families.set(key,file);
}
const server=http.createServer((req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost'),segments=decodeURIComponent(u.pathname).split('/').filter(Boolean);
  if(segments.some(s=>s.startsWith('.')||s.includes('\\')||s.includes(':')))throw Error();
  let file=path.join(root,...segments);
  if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');
  const relative=path.relative(root,fs.realpathSync(file));
  if(relative.startsWith('..')||path.isAbsolute(relative)||!fs.statSync(file).isFile())throw Error();
  const ext=path.extname(file).slice(1).toLowerCase();
  res.setHeader('Content-Type',(mime[ext]||'application/octet-stream')+(/^(html?|js|mjs|css|json)$/.test(ext)?'; charset=utf-8':''));
  fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch{res.writeHead(404);res.end()}
});
async function test(){
 walk();if(!files.length)throw Error('No HTML in output');
 if(!files.includes('index.html')&&!setup.entry)throw Error('Missing entry page');
 for(const f of files)structure(f);
 const pages=new Set([setup.entry||'index.html',...(setup.paths||[]),...process.argv.slice(3)]);
 if(files.length<=12)files.forEach(f=>pages.add(f));
 else {
  const sample=[...families.values()];
  for(const file of sample.slice(0,setup.sampleLimit||18))pages.add(file);
  if(sample.length>pages.size)report.warnings.push(['Additional layout groups require review',sample.length]);
 }
 report.layouts=families.size;report.selected=pages.size;
 await new Promise((resolve,reject)=>server.on('error',reject).listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port+'/';
 const edge=path.join(process.env['ProgramFiles(x86)']||'','Microsoft','Edge','Application','msedge.exe');
 const browser=await chromium.launch({executablePath:process.env.WCAG_BROWSER||(process.platform==='win32'&&fs.existsSync(edge)?edge:undefined)});
 report.browser=browser.version();
 try{
  for(const file of pages)for(const width of [1366,320,768]){
   const page=await browser.newPage({viewport:{width,height:850},hasTouch:width<1024,serviceWorkers:'block',reducedMotion:'reduce'});
   page.setDefaultTimeout(12000);
   const rec={file,width,states:[],violations:[],review:[],runtime:0};report.checks.push(rec);
   page.on('pageerror',e=>{rec.runtime++; if(process.env.WCAG_DEBUG)console.error(file,e.message.slice(0,120),e.stack?.split('\n')[1])});
   try{
    await page.route('**/*',r=>setup.redirect && r.request().url()===base+'redirect.js'?r.fulfill({contentType:'application/javascript',body:'/* inspect redirect fallback */'}):r.request().url().startsWith(base)?r.continue():r.abort());
    const response=await page.goto(base+file.replace(/(^|\/)index\.html$/i,'$1'),{waitUntil:'domcontentloaded',timeout:25000});
    if(!response?.ok())throw Error('Page load failed');
    await page.waitForLoadState('load'); if(setup.ready && file==='index.html') await page.locator(setup.ready).first().waitFor({state:'attached'}); await page.waitForTimeout(setup.settle||400);
    if(!await page.locator('body').innerText().then(t=>t.trim()))throw Error('No readable page content');
    await page.evaluate(axe.source);
    async function scan(state){
     const result=await page.evaluate(async tags=>{
      const a=await window.axe.run(document,{runOnly:{type:'tag',values:tags},resultTypes:['violations','incomplete']});
      return {violations:a.violations.map(v=>({id:v.id,count:v.nodes.length,sc:v.tags.filter(t=>/^wcag\d{3,}$/.test(t)),nodes:v.nodes.slice(0,5).map(n=>({target:n.target,reason:n.failureSummary?.slice(-250)}))})),review:a.incomplete.map(i=>[i.id,i.nodes.length]),passes:a.passes.length,overflow:document.documentElement.scrollWidth-window.innerWidth};
     },tags);
     rec.states.push(state);rec.violations.push(...result.violations.map(v=>({...v,state})));
     rec.review.push(...result.review);rec.passes=result.passes;rec.overflow=Math.max(rec.overflow||0,result.overflow);
     if(result.overflow>1)rec.violations.push({state,id:'horizontal-overflow-review',count:1});
    }
    await scan('initial');
    await page.keyboard.press('Tab');
    rec.focus=await page.evaluate(()=>{const el=document.activeElement;return el&&el!==document.body?el.tagName:null});
    if(!rec.focus&&await page.locator('a[href]:visible, button:visible:enabled, input:visible:enabled, select:visible:enabled, summary:visible').count())throw Error('First Tab did not reach an interactive element');
    for(const probe of (setup.probes||[]).filter(p=>p.file===file&&(!p.width||p.width===width))){
     const control=page.locator(probe.selector).first();
     await control.focus();
     if(probe.text)await page.keyboard.type(probe.text);
     if(probe.key)await page.keyboard.press(probe.key);
     await page.waitForTimeout(350);
     if(probe.expect)await page.locator(probe.expect).first().waitFor({state:'visible',timeout:4000});
     await scan(probe.name);
     if(probe.dismiss)await page.keyboard.press(probe.dismiss);
    }
    if(rec.runtime)throw Error('Uncaught page error. Check required services and scripts.');
   }catch(e){report.errors.push([file,width,e.message.split('\n')[0].slice(0,160)])}
   finally{await page.close()}
  }
 }finally{await browser.close()}
}
test().catch(e=>report.errors.push([e.message.split('\n')[0]])).finally(()=>{
 server.close();
 const issues=report.checks.flatMap(c=>c.violations.map(v=>[c.file,c.width,v.state,v.id,v.count]));
 console.log(report.html+' HTML files, '+report.checks.length+' browser cases, '+issues.length+' rule/state findings, '+report.errors.length+' test errors');
 if(process.env.WCAG_REPORT)fs.writeFileSync(process.env.WCAG_REPORT,JSON.stringify(report,null,2));
 if(issues.length||report.errors.length||Object.keys(report.findings).length||!report.checks.length){
  console.error(report.findings,report.samples.slice(0,6),issues.slice(0,40),report.errors.slice(0,8));process.exitCode=1
 }
 console.log('Review axe incomplete results, visual and assistive technology behavior before release. A passing scan cannot establish conformance.');
})
