// Regenerate the public output, then check the result. Run from the repository root.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const setup=require('./config.json');
process.chdir(path.dirname(__dirname));
const run=(args)=>execFileSync(process.execPath,args,{stdio:'inherit'});
let output=setup.root, temp;
try {
 if(setup.immigration){
  temp=fs.mkdtempSync(path.join(os.tmpdir(),'wcag-atlas-'));
  output=path.join(temp,'site');
  for(const file of ['build-yearly-index.cjs','test-yearly-index.cjs','test-record-access.cjs'])run(['scripts/'+file,'.',output]);
 }
 if(setup.atlasPackage){
  temp=fs.mkdtempSync(path.join(os.tmpdir(),'wcag-atlas-'));
  const dir=path.join(temp,'build');
  run(['scripts/r2-package.mjs',dir]);
  run(['scripts/r2-verify.mjs',dir]);
  output=path.join(dir,'pages');
 }
 for(const command of setup.generate||[])run(command);
 if(setup.jekyll)execFileSync(process.platform==='win32'?'bundle.bat':'bundle',['exec','jekyll','build'],{stdio:'inherit',shell:process.platform==='win32'});
 run([path.join(__dirname,'check.cjs'),output,...process.argv.slice(2)]);
} finally {
 if(temp && path.dirname(temp)===os.tmpdir() && path.basename(temp).startsWith('wcag-atlas-'))fs.rmSync(temp,{recursive:true,force:true});
}
