import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const manifest=JSON.parse(await readFile(path.join(root,'content/tenant-import.json'),'utf8'));
const data=structuredClone(manifest);
let fail=false,omit=false;
const requestedTypes=new Set();
const sourceRoutes=JSON.parse(await readFile(path.join(root,'content/routes.json'),'utf8'));
const server=createServer((req,res)=>{
  assert.equal(req.headers['x-serviceup-tenant'],'bloominthedesert');assert.equal(req.headers.authorization,undefined);
  let body=[],code=200;
  if(req.url.startsWith('/api/content/')){
    const t=req.url.split('/').at(-1);requestedTypes.add(t);
    if(fail&&t==='page'){code=503;body={error:'mock unavailable'};}
    else if(omit&&['gallery-images','worship-videos','bulletins'].includes(t)){code=404;body={error:'mock missing'};}
    else body=data.entries.filter(x=>x.content_type_slug===t);
  }else if(req.url.startsWith('/api/public/menu/')){
    const m=data.menus.find(x=>x.slug===req.url.split('/').at(-1));if(m)body={items:m.items};else code=404;
  }else code=404;
  res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(body));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const env={...process.env,SERVICEUP_MODE:'cms',SERVICEUP_API_BASE:base,SERVICEUP_TENANT:'bloominthedesert',ALLOW_MOCK_API:'1',BLOOM_OUTPUT:'test-dist'};
function run(extra={}){return new Promise(resolve=>{const p=spawn(process.execPath,['scripts/build.mjs'],{cwd:root,env:{...env,...extra}});let log='';p.stdout.on('data',x=>log+=x);p.stderr.on('data',x=>log+=x);p.on('exit',code=>resolve({code,log}));});}
const file=rel=>readFile(path.join(root,'test-dist',rel),'utf8');
test('CMS build: page fields, menu, gallery, drafts and new record, full details, redirects, missing optional and failed required fetch',async ()=>{
  try{
    const home=data.entries.find(e=>e.content_type_slug==='page'&&e.slug==='home');
    home.title='Test H1 & <script>';
    const hero=home.data.panels.panels[0].data;
    const bodyKey=Object.keys(hero).find(k=>k.includes('body_text'));
    hero[bodyKey]='A test body <script>alert(1)</script>';
    const about=data.entries.find(e=>e.content_type_slug==='page'&&e.slug==='about');
    about.data.panels.panels[0].data.s1_image={publicUrl:'https://example.com/panel-hero.jpg',alt:'Panel hero alt'};
    const bulletinPage=data.entries.find(e=>e.content_type_slug==='page'&&e.slug==='bulletins');
    bulletinPage.title='Sunday Bulletins Test';
    bulletinPage.data.seo_title='Bulletins SEO Test';
    bulletinPage.data.meta_description='Bulletin SEO description';
    bulletinPage.data.panels.panels[0].data.s1_body_text='Bulletin panel introduction';
    const photo=data.entries.find(e=>e.content_type_slug==='gallery-images'&&e.data.gallery==='home-hero');photo.data.image={publicUrl:'https://example.com/test-photo.jpg',alt:'Test alt'};
    data.menus.find(x=>x.slug==='desktop-home').items[0].label='Test menu';
    data.entries.push({content_type_slug:'faqs',slug:'test-new',title:'Test published FAQ',status:'published',data:{answer:'Test full answer',sort_order:50}},{content_type_slug:'faqs',slug:'test-draft',title:'PRIVATE_DRAFT_TEST',status:'draft',data:{answer:'Private',sort_order:1}},{content_type_slug:'resources',slug:'new-detail',title:'Test detail',status:'published',data:{category:'featured',url:'',summary:'PREVIEW_ONLY',body:'<p>COMPLETE_BODY</p><script>PRIVATE_SCRIPT</script><a href="javascript:alert(1)">bad link</a>',sort_order:10}},{content_type_slug:'bulletins',slug:'test-bulletin',title:'Test bulletin',status:'published',data:{service_date:'2026-12-13',pdf:{publicUrl:'https://example.com/test.pdf'},summary:'Bulletin summary only',body:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Bulletin FULL NOTES <script>',marks:[{type:'bold'}]},{type:'text',text:' safe link',marks:[{type:'link',attrs:{href:'https://example.com/'}}]},{type:'text',text:' unsafe link',marks:[{type:'link',attrs:{href:'javascript:alert(1)'}}]}]}]}}},{content_type_slug:'bulletins',slug:'draft-bulletin',title:'PRIVATE_BULLETIN',status:'draft',data:{service_date:'2026-12-20',pdf:{publicUrl:'https://example.com/private.pdf'}}});
    let result=await run();assert.equal(result.code,0,result.log);
    for(const rel of Object.values(sourceRoutes))assert.ok((await file(rel)).includes('<!doctype html>'));
    const h=await file('index.html');assert.ok(h.includes('Test H1 &amp; &lt;script&gt;'));assert.ok(h.includes('A test body &lt;script&gt;'));assert.ok(h.includes('test-photo.jpg'));assert.ok(h.includes('Test alt'));assert.ok(h.includes('Test menu'));assert.ok(requestedTypes.has('page'));assert.ok([...requestedTypes].every(t=>!t.endsWith('-page')));
    const aboutHtml=await file('about/index.html');assert.ok(aboutHtml.includes('panel-hero.jpg'));assert.ok(aboutHtml.includes('Panel hero alt'));assert.ok(!h.includes('BLOOM_SLOT_'));
    const faq=await file('faq/index.html');assert.ok(faq.includes('Test published FAQ'));assert.ok(!faq.includes('PRIVATE_DRAFT_TEST'));
    const listing=await file('resources/index.html'),detail=await file('resources/new-detail/index.html');assert.ok(listing.includes('PREVIEW_ONLY'));assert.ok(!listing.includes('COMPLETE_BODY'));assert.ok(detail.includes('COMPLETE_BODY'));assert.ok(!detail.includes('PRIVATE_SCRIPT'));assert.ok(!detail.includes('javascript:'));
    assert.ok((await file('livestreams/index.html')).includes('test.pdf'));const archive=await file('bulletins/index.html');assert.ok(archive.includes('Test bulletin'));assert.ok(archive.includes('Sunday Bulletins Test'));assert.ok(archive.includes('Bulletins SEO Test'));assert.ok(archive.includes('Bulletin panel introduction'));assert.ok(archive.includes('Bulletin summary only'));assert.ok(!archive.includes('FULL NOTES'));assert.ok(!archive.includes('PRIVATE_BULLETIN'));
    const bulletinDetail=await file('bulletins/test-bulletin/index.html');assert.ok(bulletinDetail.includes('<strong>Bulletin FULL NOTES &lt;script&gt;</strong>'));assert.ok(!bulletinDetail.includes('javascript:'));
    assert.ok((await file('_redirects')).includes('/wpstream/videos/ /livestreams/ 301'));
    assert.ok((await file('sitemap.xml')).includes('/resources/new-detail/'));
    omit=true;result=await run();assert.equal(result.code,0,result.log);assert.ok(!(await file('index.html')).includes('id="community-slider"'));assert.ok((await file('livestreams/index.html')).includes('Visit Bloom on YouTube'));
    const last=await file('index.html');fail=true;result=await run();assert.notEqual(result.code,0);assert.equal(await file('index.html'),last);
    fail=false;omit=false;
    const oldPanels=home.data.panels;home.data.panels={...oldPanels,panels:[]};
    result=await run();assert.notEqual(result.code,0);assert.equal(await file('index.html'),last);
    home.data.panels=oldPanels;home.status='draft';result=await run();assert.notEqual(result.code,0);assert.equal(await file('index.html'),last);
    home.status='published';result=await run({BLOOM_NOINDEX:'true'});assert.equal(result.code,0,result.log);assert.ok((await file('index.html')).includes('noindex,nofollow'));assert.ok((await file('robots.txt')).includes('Disallow: /'));
  }finally{server.close();await rm(path.join(root,'test-dist'),{recursive:true,force:true});await rm(path.join(root,'test-dist-staging'),{recursive:true,force:true});}
});
