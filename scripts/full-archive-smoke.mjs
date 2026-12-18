import {createServer} from 'node:http';
import {readFile,readdir,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
const input=process.argv[2];
if(!input)throw Error('Pass a local tenant export path');
const data=JSON.parse(await readFile(input,'utf8'));
assert.equal(data.tenant_slug,'bloominthedesert');
const videos=data.entries.filter(x=>x.content_type_slug==='worship-videos'&&x.status==='published');
const server=createServer((req,res)=>{
 let result;
 if(req.url.startsWith('/api/content/'))result=data.entries.filter(e=>e.content_type_slug===req.url.split('/').at(-1)&&e.status==='published');
 else if(req.url.startsWith('/api/public/menu/'))result={items:data.menus.find(m=>m.slug===req.url.split('/').at(-1))?.items||[]};
 else if(req.url==='/api/public/organization-profile')result={profile:{updated_at:null}};
 else {res.writeHead(404);res.end();return;}
 res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(result));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
try{
 const env={...process.env,SERVICEUP_MODE:'cms',SERVICEUP_API_BASE:'http://127.0.0.1:'+server.address().port,ALLOW_MOCK_API:'1',BLOOM_OUTPUT:'archive-smoke-dist'};
 const code=await new Promise(resolve=>spawn(process.execPath,['scripts/build.mjs'],{env,stdio:'inherit'}).on('exit',resolve));
 assert.equal(code,0);
 const index=JSON.parse(await readFile('archive-smoke-dist/archive-data/livestreams.json','utf8'));
 assert.equal(index.length,videos.length);
 for(const e of index){
  const html=await readFile('archive-smoke-dist'+e.route+'index.html','utf8');
  assert.ok(html.includes('youtube-nocookie.com/embed/'));
  assert.ok(html.includes('rel="canonical" href="https://bloominthedesert.org'+e.route+'"'));
  assert.ok(html.includes('VideoObject'));
 }
 const listing=await readFile('archive-smoke-dist/livestreams/index.html','utf8');
 assert.equal((listing.match(/class="video-card"/g)||[]).length,12);
 const pages=await readdir('archive-smoke-dist/livestreams/page');
 assert.equal(pages.length,Math.ceil(videos.length/12)-1);
 console.log('Verified '+index.length+' watch routes, '+(pages.length+1)+' archive pages, canonicals, metadata, and initial 12 cards.');
}finally {server.close();}
