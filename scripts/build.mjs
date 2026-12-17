import {organizationProfile} from './organization-profile.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {churchSchedule} from './church-hours.mjs';
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=async p=>JSON.parse(await fs.readFile(path.join(ROOT,p),'utf8'));
const seed=await read('content/tenant-import.json'), bindings=await read('content/bindings.json'), routes=await read('content/routes.json');
const site='https://bloominthedesert.org';
const mode=process.env.SERVICEUP_MODE || 'cms';
const base=(process.env.SERVICEUP_API_BASE||'https://serviceup-shared-api.onrender.com').replace(/\/$/,'');
const tenant=process.env.SERVICEUP_TENANT||'bloominthedesert';
if(tenant!==seed.tenant_slug) throw Error('Wrong tenant: expected bloominthedesert');
if(!['cms','local'].includes(mode))throw Error('Invalid SERVICEUP_MODE');
if(mode==='cms'&&!base.startsWith('https://')&&!process.env.ALLOW_MOCK_API)throw Error('HTTPS required');
if(mode==='local'&&process.env.NETLIFY==='true'&&process.env.CONTEXT==='production')throw Error('Local snapshot may not be published to production');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const asText=v=>typeof v==='string'||typeof v==='number'?String(v):'';
const unescape=s=>String(s).replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[\da-f]+);/gi,m=>{let k=m.slice(1,-1).toLowerCase();if(k[0]==='#'){let n=k[1]==='x'?parseInt(k.slice(2),16):Number(k.slice(1));return n>0&&n<=0x10ffff?String.fromCodePoint(n):m;}return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0'}[k]||m});
function url(v,{asset=false,optional=false}={}){
  const s=asText(v).trim();if(!s&&optional)return '';
  if(!s||/[\x00-\x20\x7f\\]/.test(s))throw Error('Invalid or missing URL');
  if(/^\/(?!\/)/.test(s)||(!asset&&s.startsWith('#')))return s;
  if(!asset&&/^(mailto:|tel:)/i.test(s))return s;
  if(/^https:\/\//i.test(s)){const u=new URL(s);if(u.username||u.password)throw Error('Credentials in URL');return s;}
  throw Error('Unsupported URL scheme');
}
function media(v,optional=false){let s=typeof v==='string'?v:v?.publicUrl||v?.public_url||v?.url||v?.src||'';if(typeof v==='object'&&v?.bucket&&v.bucket!=='uploads-public'&&!s.startsWith('/'))throw Error('Private media is not publishable');return url(s,{asset:true,optional});}
const alt=v=>asText(v?.alt);
const paragraphs=s=>asText(s).split('\n').filter(Boolean).map(x=>'<p>'+esc(x)+'</p>').join('');
// Rich text allowlist: no arbitrary attributes, events, scripts, styles, SVG, or embeds.
// All text/entity content is escaped; supported tags are emitted only from known literals.
function richDocument(v){
  if(!v||v.type!=='doc'||!Array.isArray(v.content))return '';
  const marks={bold:'strong',italic:'em',underline:'u',strike:'s',code:'code',subscript:'sub',superscript:'sup'};
  const tags={paragraph:'p',bulletList:'ul',orderedList:'ol',listItem:'li',blockquote:'blockquote',codeBlock:'pre'};
  function render(node,depth=0){
    if(!node||typeof node!=='object'||depth>80)return '';
    if(node.type==='text'){
      let result=esc(node.text);
      for(const mark of Array.isArray(node.marks)?node.marks:[]){
        if(mark?.type==='link'){
          try{result='<a href="'+esc(url(mark.attrs?.href))+'">'+result+'</a>';}catch{}
        }else if(Object.hasOwn(marks,mark?.type)){
          const tag=marks[mark.type];result='<'+tag+'>'+result+'</'+tag+'>';
        }
      }
      return result;
    }
    if(node.type==='hardBreak')return '<br>';
    if(node.type==='horizontalRule')return '<hr>';
    const children=Array.isArray(node.content)?node.content.map(n=>render(n,depth+1)).join(''):'';
    if(node.type==='heading'){
      const level=Math.min(6,Math.max(2,Number.isInteger(node.attrs?.level)?node.attrs.level:2));
      return '<h'+level+'>'+children+'</h'+level+'>';
    }
    if(Object.hasOwn(tags,node.type)){
      const tag=tags[node.type];return '<'+tag+'>'+children+'</'+tag+'>';
    }
    return children;
  }
  return render(v);
}
function rich(v){
  if(typeof v!=='string')return richDocument(v);
  const clean=v.replace(/<(script|style|iframe|object|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
  const tags=new Set(['p','br','strong','b','em','i','ul','ol','li','blockquote','h2','h3','h4','u','s','sup','sub']);
  const stack=[];let out='';
  for(const part of clean.split(/(<[^>]*>)/g)){
    if(!part.startsWith('<')){out+=esc(unescape(part));continue;}
    const m=part.match(/^<\s*(\/?)\s*([a-z0-9]+)([\s\S]*?)>$/i);
    if(!m){out+=esc(part);continue;}
    const [,closing,raw,attrs]=m;const tag=raw.toLowerCase();
    if(tag==='a'&&!closing){const h=attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i);if(h){try{out+='<a href="'+esc(url(unescape(h[1]??h[2])))+'">';stack.push('a');}catch{}}continue;}
    if(tag!=='a'&&!tags.has(tag))continue;
    if(closing){if(stack.at(-1)===tag){stack.pop();out+='</'+tag+'>';}}else if(tag==='br'){out+='<br>';}else if(tag!=='a'){out+='<'+tag+'>';stack.push(tag);}
  }
  while(stack.length)out+='</'+stack.pop()+'>';
  return out;
}
const published=e=>String(e.status).toLowerCase()==='published';
const optionalTypes=new Set(['gallery-images','ministries','staff','faqs','events','resources','worship-videos','bulletins','announcements']);
const groups=new Map(),menuMap=new Map();
async function get(endpoint,optional=false){
  let response;
  try {response=await fetch(base+endpoint,{headers:{'X-ServiceUp-Tenant':tenant,Accept:'application/json'},signal:AbortSignal.timeout(25000),redirect:'error'});}catch(e){throw Error(endpoint+': request failed ('+e.message+')');}
  if(response.status===404&&optional)return [];
  if(!response.ok)throw Error(endpoint+': HTTP '+response.status);
  return response.json();
}
// Sequential fetching protects the shared database pool; never send a privileged token.
for(const t of seed.content_types){
  const rows=mode==='local'?seed.entries.filter(e=>e.content_type_slug===t.slug):await get('/api/content/'+t.slug,optionalTypes.has(t.slug));
  if(!Array.isArray(rows))throw Error('Invalid collection '+t.slug);
  const good=rows.filter(published);const ids=new Set();
  for(const r of good){if(!r.slug||!r.title||!r.data||typeof r.data!=='object'||ids.has(r.slug))throw Error('Malformed or duplicate record '+t.slug);ids.add(r.slug);}
  groups.set(t.slug,good);
}
for(const menu of seed.menus){
  const response=mode==='local'?{items:menu.items}:await get('/api/public/menu/'+menu.slug);
  if(!Array.isArray(response.items))throw Error('Invalid menu '+menu.slug);
  menuMap.set(menu.slug,response.items);
}
const rows=t=>groups.get(t)||[];
const record=(t,s)=>rows(t).find(e=>e.slug===s);
const shared=record('site-information','bloom')?.data||{};
const org=mode==='local'?null:organizationProfile(await get('/api/public/organization-profile'),shared);
const schedule=churchSchedule(record,org?{...shared,...org.values,worshipCity:org.worshipCity,profileConfigured:true}:shared);
const faqAnswer=e=>org?.faq[e.slug]||schedule.faqAnswer(e);
// Fixed ServiceUp Panels preserve the approved HTML section structure. Fail
// closed when a required page is unpublished or its template has been changed.
const panelConfig=seed.content_types.find(t=>t.slug==='page').fields.find(f=>f.key==='panels').config;
const pageTemplates=new Map(panelConfig.templates.map(t=>[t.key,t]));
const pagePanels=new Map();
for(const [slug,template] of pageTemplates){
  const page=record('page',slug);
  if(!page)throw Error('Missing published required entry page/'+slug);
  const value=page.data.panels, panels=value?.panels;
  if(value?.template!==slug||!Array.isArray(panels)||panels.length!==template.slots.length||
     panels.some((p,i)=>p?.type!==template.slots[i]||!p.data||typeof p.data!=='object'||Array.isArray(p.data)))
    throw Error('Invalid fixed Panel template for page/'+slug+'; retain the original template and slots');
  pagePanels.set(slug,new Map(panels.map(p=>[p.type,p.data])));
}
const panel=(slug,type)=>pagePanels.get(slug)?.get(type);

const sorted=(t,p=()=>true,key='sort_order')=>rows(t).filter(p).sort((a,b)=>(Number(a.data[key])||0)-(Number(b.data[key])||0)||a.slug.localeCompare(b.slug));
const link=(u,label,classes='',more='')=>'<a'+(classes?' class="'+esc(classes)+'"':'')+' href="'+esc(url(u))+'"'+more+'>'+esc(label)+'</a>';
const img=(v,attrs='')=>'<img src="'+esc(media(v))+'" alt="'+esc(alt(v))+'"'+attrs+'>';
const empty=s=>'<p class="muted">'+esc(s)+'</p>';
const dateSort=(a,b)=>asText(b.data.service_date||b.data.source_published_at).localeCompare(asText(a.data.service_date||a.data.source_published_at))|| (Number(a.data.sort_order)||9999)-(Number(b.data.sort_order)||9999)||a.slug.localeCompare(b.slug);
const bulletins=rows('bulletins').filter(e=>media(e.data.pdf,true)&&/^\d{4}-\d{2}-\d{2}$/.test(e.data.service_date||'')).sort(dateSort);
const videos=rows('worship-videos').filter(e=>/^[A-Za-z0-9_-]{11}$/.test(e.data.youtube_video_id||'')).sort(dateSort);
const featured=videos.find(x=>x.data.is_featured===true)||videos[0];
const vtitle=e=>e.data.title_override||e.title||e.data.source_title;
const youtube=e=>'https://www.youtube.com/watch?v='+e.data.youtube_video_id;
const bullet=e=>bulletins.find(b=>b.slug===e.data.bulletin_slug);
const galleries=gal=>sorted('gallery-images',e=>e.data.gallery===gal&&!!media(e.data.image,true));
const detailRoutes=[];
const detailSlug=e=>{if(!/^[a-zA-Z0-9_-]+$/.test(e.slug))throw Error('Invalid public entry slug');return e.slug.toLowerCase();};
const hasBody=e=>unescape(rich(e.data.body).replace(/<[^>]*>/g,'')).trim().length>0;
function detailLink(e,collection){if(!hasBody(e))return '';return link('/'+collection+'/'+detailSlug(e)+'/','Read more','button button-outline');}
function renderMenu(name,route){
  const list=['desktop-home','desktop-links','mobile-navigation','footer-navigation'].includes(name);
  return menuMap.get(name).map(x=>{
    const target=x.target==='_blank'?' target="_blank" rel="noopener noreferrer"':'';
    const active=x.url===route?' class="active" aria-current="page"':'';
    const a='<a href="'+esc(url(x.url))+'"'+active+target+'>'+esc(x.label)+'</a>';
    return list?'<li>'+a+'</li>':a;
  }).join('');
}
function block(name,route){
  if(menuMap.has(name))return renderMenu(name,route);
  if(name==='home-announcements'){
    const announcements=sorted('announcements').map(e=>{
      const d=e.data,summary=asText(d.summary).trim();
      const linked=d.link_url&&d.link_label?'<br>'+link(d.link_url,d.link_label,'announcement-link',' style="text-decoration:underline;color:inherit"'):'';
      const text=(d.include_worship_schedule===true?schedule.announcementPrefix+(summary?' ':''):'')+summary;
      return '<li><strong>'+esc(d.include_worship_schedule===true&&e.slug==='sunday-worship'&&e.title==='Sunday Worship'?schedule.worshipLabel:e.title)+'</strong><span>'+esc(text)+'</span>'+linked+'</li>';
    });
    if(!announcements.length)return '';
    return '      <aside class="hero-card reveal" aria-label="Quick information">\n        <h2>This Week at Bloom</h2>\n        <ul>\n          '+announcements.join('\n          ')+'\n        </ul>\n      </aside>';
  }
  if(name==='home-hero')return galleries(name).map((x,i)=>'<div class="hero-slide'+(!i?' active':'')+'">'+img(x.data.image,!i?' fetchpriority="high"':' loading="lazy" decoding="async"')+'</div>').join('');
  if(name==='home-community')return galleries(name).map((x,i)=>'<div class="inline-slide'+(!i?' active':'')+'">'+img(x.data.image,' loading="'+(!i?'eager':'lazy')+'" decoding="async"')+'</div>').join('');
  if(name==='community-dots')return galleries('home-community').map((_,i)=>'<button'+(!i?' class="active"':'')+' type="button" aria-label="Go to slide '+(i+1)+'"></button>').join('');
  if(name==='ministries'||name==='home-ministries'){const home=name==='home-ministries';return sorted('ministries',e=>!home||e.data.show_on_home===true,home?'home_order':'sort_order').map(e=>'<article class="card reveal">'+(home?'<span class="icon-pill">'+esc(e.data.icon)+'</span>':'')+'<h3>'+esc(e.title)+'</h3><p>'+esc(home?e.data.summary:e.data.body)+'</p></article>').join('')||empty('Contact Bloom to learn more about ministry opportunities.');}
  if(name==='staff')return sorted('staff').map(e=>'<div class="container two-col" style="margin-top:4rem;"><div class="reveal" style="margin:auto;border-radous:8px;overflow:hidden;max-width:400px;">'+(media(e.data.image,true)?img(e.data.image):'')+'</div><div class="section-heading reveal"><h2>'+esc(e.title)+'</h2>'+rich(e.data.body)+'</div></div>').join('');
  if(name==='faqs')return sorted('faqs').map(e=>'<article class="faq-item reveal"><h3>'+esc(e.title)+'</h3><p>'+esc(faqAnswer(e))+'</p></article>').join('')||empty('Contact Bloom with any questions.');
  if(name.startsWith('events-')){
    const group=name.slice(7);return sorted('events',e=>e.data.group===group).map(schedule.event).map(e=>{
      const d=e.data,time=d.time?'<p><strong>'+esc(d.time_label||'Time:')+'</strong> '+esc(d.time)+'</p>':'';
      let copy='<h4>'+esc(e.title)+'</h4>'+time+paragraphs(d.summary);
      if(group==='weekly')return '<div class="calendar-event-card"><div class="calendar-event-day">'+esc(d.weekday)+'</div><div class="calendar-event-body">'+copy+'</div></div>';
      if(group==='repeating')return '<div class="calendar-mini-card">'+copy+'</div>';
      return '<div class="special-event-card"><div class="special-event-date"><span class="month">'+esc(d.month)+'</span><span class="day">'+esc(d.day)+'</span></div><div class="special-event-body">'+copy+'</div></div>';
    }).join('')||empty('Check with the church office for upcoming gatherings.');
  }
  if(name.startsWith('resources-')){
    const cat=name.slice(10);return sorted('resources',e=>e.data.category===cat).map(e=>{
      if(cat==='featured')return '<article class="card reveal"><h3>'+esc(e.title)+'</h3><p>'+esc(e.data.summary)+'</p>'+detailLink(e,'resources')+'</article>';
      return '<li>'+(e.data.url?link(e.data.url,e.title,'',' target="_blank" rel="noopener noreferrer"'):'<strong>'+esc(e.title)+'</strong>')+(e.data.summary?'<br><span class="muted">'+esc(e.data.summary)+'</span>':'')+detailLink(e,'resources')+'</li>';
    }).join('')||(cat==='featured'?'': '<li>No resources in this category.</li>');
  }
  if(name==='bulletin-actions')return '<div class="bulletin-actions reveal">'+(bulletins[0]?link(media(bulletins[0].data.pdf),'Download Latest Sunday Bulletin','button button-primary',' target="_blank" rel="noopener noreferrer"'):'')+link('/bulletins/','See All Bulletins','button button-light')+'</div>';
  if(name==='featured-video'){
    if(!featured)return '<div class="card">'+(org&&!org.youtube?'Contact Bloom for worship videos.':link(org?.youtube||'https://www.youtube.com/@BloomInTheDesert','Watch Bloom on YouTube','button button-primary'))+'</div>';
    const e=featured,d=e.data,b=bullet(e);return '<div class="featured-video-shell reveal"><div class="featured-video-frame"><iframe src="https://www.youtube.com/embed/'+esc(d.youtube_video_id)+'?rel=0" title="'+esc(vtitle(e))+'" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div><div class="featured-video-copy"><p class="livestream-label">Featured Service</p><h3>'+esc(vtitle(e))+'</h3><p>'+esc(d.summary||'Join Bloom in worship online and revisit the featured service at your convenience.')+'</p><div class="cluster">'+link(youtube(e),'Watch on YouTube','button button-primary',' target="_blank" rel="noopener noreferrer"')+(b?link(media(b.data.pdf),'Open Bulletin','button button-outline'):'')+detailLink(e,'livestreams')+'</div></div></div>';
  }
  if(name==='videos')return videos.map(e=>{
    const d=e.data,b=bullet(e),title=vtitle(e);const thumb=media(d.thumbnail,true)||'https://i.ytimg.com/vi/'+d.youtube_video_id+'/hqdefault.jpg';
    return '<article class="video-card reveal"><a class="video-thumb" href="'+esc(youtube(e))+'" target="_blank" rel="noopener noreferrer" aria-label="Watch '+esc(title)+' on YouTube"><img src="'+esc(thumb)+'" alt="'+esc(alt(d.thumbnail)||'Thumbnail for '+title)+'" loading="lazy"><span class="video-play">▶</span></a><div class="video-card-body"><p class="video-meta">'+esc(d.category||'Worship Video')+(d.service_date?' · '+esc(d.service_date):'')+'</p><h3>'+esc(title)+'</h3>'+(d.summary?'<p>'+esc(d.summary)+'</p>':'')+'<div class="cluster">'+link(youtube(e),'Watch','button button-outline',' target="_blank" rel="noopener noreferrer"')+(b?link(media(b.data.pdf),'Bulletin','button button-light'):'')+detailLink(e,'livestreams')+'</div></div></article>';
  }).join('')||empty('Visit Bloom on YouTube for worship videos.');
  throw Error('Unknown template block '+name);
}
const routeFor=page=>page==='home'?'/':page==='404'?'/404.html':'/'+page+'/';
function renderSlots(template,route){
  return template.replace(/BLOOM_SLOT_\d+_END/g,id=>{
    const b=bindings[id];if(!b)throw Error('Unknown binding');
    if(b.mode==='schedule')return esc(schedule.value(b.key));
    const r=record(b.type,b.slug);
    if(!r)throw Error('Missing published required entry '+b.type+'/'+b.slug);
    if(b.mode==='native-title')return esc(r.title);
    const data=b.panel?panel(b.slug,b.panel):r.data;
    if(!data||!(b.key in data))throw Error('Missing field '+b.type+'/'+b.slug+'.'+(b.panel?b.panel+'.':'')+b.key);
    const v=org?org.value(b,data[b.key]):data[b.key];
    if(b.mode==='media')return esc(media(v));
    if(b.mode==='absolute-media')return esc(new URL(media(v),site).href);
    if(b.mode==='alt')return esc(alt(v));
    if(b.mode==='url')return esc(url(v,{optional:!!org}));
    let rendered=b.schedule_prose?schedule.text(v,b.schedule_prose):v;
    if(org && b.slug==='home' && b.key==='s1_text_4') rendered=String(rendered).replace('Demuth Community Center',org.worshipPlace||'Worship online or contact Bloom for the location');
    return esc(rendered);
  }).replace(/<!--BLOOM:([\w-]+)-->/g,(_,name)=>block(name,route));
}
const out=path.resolve(ROOT,process.env.BLOOM_OUTPUT||'dist');
if(!out.startsWith(ROOT+path.sep)||out===ROOT)throw Error('Unsafe output path');
const stage=out+'-staging';await fs.rm(stage,{recursive:true,force:true});await fs.mkdir(stage,{recursive:true});
await fs.cp(path.join(ROOT,'public'),stage,{recursive:true});
const sitePaths=[];
async function write(rel,html){const f=path.join(stage,rel);await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,html);}
function schemaJson(schema){return JSON.stringify(schema).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');}
let frame;
for(const [page,rel] of Object.entries(routes)){
  const route=routeFor(page); let html=await fs.readFile(path.join(ROOT,'templates',page+'.html'),'utf8');
  html=renderSlots(html,route);
  if(org){
    // Remove empty profile links rather than exposing stale contact details.
    html=html.replace(/<a\b[^>]*href=""[^>]*>[\s\S]*?<\/a>/gi,'');
    if(page==='home'){
      html=html.replace(/<div class="map-embed">[\s\S]*?<\/div>/,m=>org.worshipAddress
        ? m.replace(/src="[^"]*"/,'src="'+esc('https://maps.google.com/maps?q='+encodeURIComponent(org.worshipAddress)+'&output=embed')+'"').replace('<iframe ','<iframe title="Worship location map" ')
        : '');
    }
  }
  if(page!=='404'){
    const p=record('page',page).data;const sc=await read('templates/'+page+'.schema.json');
    const shared=record('site-information','bloom').data;
    for(const node of sc['@graph']||[]){
      if(org && node['@type']==='WebSite') node.name=org.name||undefined;
      if(node['@type']==='WebPage'){node.name=p.seo_title;node.description=p.meta_description;}
      if(node['@type']==='Organization'){
        if(node.logo)node.logo.url=new URL(media(shared.header_image),site).href;
        node.email=shared.header_link_url_info_bloominthedesert_org.replace(/^mailto:/,'');
        node.telephone=shared.header_link_url_760_327_3802.replace(/^tel:/,'');
        if(org)Object.assign(node,org.schema);
      }
    }
    if(page==='faq')sc.mainEntity=sorted('faqs').map(e=>({'@type':'Question',name:e.title,acceptedAnswer:{'@type':'Answer',text:faqAnswer(e)}}));
    html=html.replace('BLOOM_SCHEMA',()=>schemaJson(sc));
    sitePaths.push(route);
  }
  if(page==='404'&&org)html=html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/,()=>'<script type="application/ld+json">'+schemaJson({'@context':'https://schema.org','@type':'Organization',...org.schema})+'</script>');
  if(page==='home'){
    // If optional media collections are empty, remove the slider shell to prevent an empty gallery / JS crash.
    if(!galleries('home-community').length)html=html.replace(/<!--GALLERY_START-->[\s\S]*?<!--GALLERY_END-->/, '');
    
  }
  if(page==='livestreams')frame=html;
  await write(rel,html);
}
function newPage(title,description,route,body,options={}){
  let shell=frame.replace(/<title>[\s\S]*?<\/title>/,()=>'<title>'+esc(options.seoTitle||title+' | Bloom in the Desert Ministries')+'</title>')
    .replace(/<meta (?:name|property)="(?:description|og:description|twitter:description)" content="[^"]*">/g,m=>m.replace(/content="[^"]*"/,()=> 'content="'+esc(description)+'"'))
    .replace(/<meta (?:name|property)="(?:og:title|twitter:title)" content="[^"]*">/g,m=>m.replace(/content="[^"]*"/,()=> 'content="'+esc(title)+'"'))
    .replace(/<link rel="canonical" href="[^"]*">/,'<link rel="canonical" href="'+site+route+'">')
    .replace(/<meta property="og:url" content="[^"]*">/,'<meta property="og:url" content="'+site+route+'">')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/,()=>'<script type="application/ld+json">'+schemaJson({'@context':'https://schema.org','@type':'WebPage',name:title,description,url:site+route})+'</script>')
    .replace(/<main id="main-content">[\s\S]*?<\/main>/,()=>'<main id="main-content"><div class="breadcrumbs container"><a href="/">Home</a> / <a href="/livestreams/">Livestreams</a> / <span>'+esc(title)+'</span></div><section class="page-hero small-hero"><div class="hero-media"><img src="'+esc(options.heroImage?media(options.heroImage):'/assets/img/placeholders/page-livestream.jpg')+'" alt="'+esc(alt(options.heroImage))+'" aria-hidden="true"></div><div class="hero-overlay"></div><div class="container hero-content reveal"><h1>'+esc(title)+'</h1><p class="lead">'+esc(options.intro??description)+'</p></div></section><section class="section section-sky"><div class="container">'+body+'</div></section></main>');
  if(options.socialImage){
    const socialUrl=esc(new URL(media(options.socialImage),site).href);
    const socialAlt=esc(alt(options.socialImage));
    shell=shell.replace(/<meta (?:property|name)="(?:og|twitter):image" content="[^"]*">/g,m=>m.replace(/content="[^"]*"/,()=> 'content="'+socialUrl+'"'));
    shell=shell.replace(/<meta (?:property|name)="(?:og|twitter):image:alt" content="[^"]*">/g,m=>m.replace(/content="[^"]*"/,()=> 'content="'+socialAlt+'"'));
  }
  return shell;
}
const bulletinBody=bulletins.map(b=>'<article class="card reveal"><h2>'+esc(b.title)+'</h2><p>'+esc(b.data.service_date)+'</p>'+(b.data.summary?'<p>'+esc(b.data.summary)+'</p>':'')+link(media(b.data.pdf),'Download Bulletin','button button-primary',' target="_blank" rel="noopener noreferrer"')+detailLink(b,'bulletins')+'</article>').join('')||'<div class="card"><h2>Sunday bulletins</h2><p>For a copy of a Sunday bulletin, please contact the church office.</p>'+link('/connect/','Contact Bloom','button button-primary')+'</div>';
const bulletinPage=record('page','bulletins'), bulletinHero=panel('bulletins','bloom-bulletins-s1');
for(const key of ['seo_title','meta_description','social_image'])if(!(key in bulletinPage.data))throw Error('Missing bulletin page field '+key);
for(const key of ['s1_body_text','s1_image'])if(!(key in bulletinHero))throw Error('Missing bulletin hero field '+key);
await write('bulletins/index.html',newPage(bulletinPage.title,bulletinPage.data.meta_description,'/bulletins/',bulletinBody,{
  seoTitle:bulletinPage.data.seo_title, socialImage:bulletinPage.data.social_image,
  heroImage:bulletinHero.s1_image,intro:bulletinHero.s1_body_text
}));sitePaths.push('/bulletins/');
for(const [collection,list] of [['resources',rows('resources')],['livestreams',videos],['bulletins',bulletins]]){
  for(const e of list.filter(hasBody)){
    const route='/'+collection+'/'+detailSlug(e)+'/';if(sitePaths.includes(route))throw Error('Duplicate detail route '+route);
    const title=collection==='livestreams'?vtitle(e):e.title;const body='<article class="card reveal">'+rich(e.data.body)+'</article>'+(collection==='livestreams'?link(youtube(e),'Watch on YouTube','button button-primary'):collection==='bulletins'?link(media(e.data.pdf),'Download Bulletin','button button-primary'):'');
    await write(route.slice(1)+'index.html',newPage(title,e.data.summary||title,route,body));sitePaths.push(route);
  }
}
const redirects=await read('content/redirects.json');const lines=[];
for(const r of redirects){if(!/^\/(?!\/)[A-Za-z0-9_./-]+$/.test(r.from)||!sitePaths.includes(r.to)||sitePaths.includes(r.from))throw Error('Invalid redirect '+r.from);lines.push(r.from+' '+r.to+' 301');}
await write('_redirects',lines.join('\n')+'\n/* /404.html 404\n');
const staging=process.env.BLOOM_NOINDEX==='true'||(process.env.NETLIFY==='true'&&process.env.CONTEXT!=='production');
if(staging){
 for(const route of sitePaths){const f=path.join(stage,route.slice(1),'index.html');let html=await fs.readFile(f,'utf8');html=html.replace(/<meta name="robots" content="[^"]*">/,'<meta name="robots" content="noindex,nofollow">');await fs.writeFile(f,html);}
 await write('robots.txt','User-agent: *\nDisallow: /\n');
}else await write('robots.txt','User-agent: *\nAllow: /\nSitemap: '+site+'/sitemap.xml\n');
await write('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+(staging?'':sitePaths.map(r=>'<url><loc>'+site+r+'</loc></url>').join(''))+'</urlset>');
await fs.rm(out,{recursive:true,force:true});await fs.rename(stage,out);
console.log('Generated '+sitePaths.length+' public pages plus 404 ('+mode+'); assets preserved.');
