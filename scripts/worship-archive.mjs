// Pure helpers; no privileged requests and no matching by an unverified upload date.
export const PAGE_SIZE=12;
export const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function uploadDay(s){
  if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(s)||Number.isNaN(Date.parse(s)))return '';
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(s));
  const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;
}
export const serviceDay=e=>validDate(e.data.service_date)?e.data.service_date:'';
export const displayDay=e=>serviceDay(e)||uploadDay(e.data.source_published_at);
export const dateLabel=s=>validDate(s)?new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',day:'numeric',year:'numeric'}).format(new Date(s+'T00:00:00Z')):'';
export function linkedBulletin(e,bulletins,videos){
  if(e.data.bulletin_slug)return bulletins.find(b=>b.slug===e.data.bulletin_slug);
  const date=serviceDay(e);
  if(!date)return undefined;
  const possible=bulletins.filter(b=>b.data.service_date===date);
  return possible.length===1&&videos.filter(v=>serviceDay(v)===date).length===1?possible[0]:undefined;
}
export function displayTitle(e,b){
  if(e.data.title_override)return e.data.title_override;
  const raw=e.title||e.data.source_title||'Worship video';
  if(raw.trim().toLowerCase().replace(/[!?.]+$/,'')==='welcome to bloom'){
    const date=dateLabel(serviceDay(e)||b?.data.service_date||uploadDay(e.data.source_published_at));
    return date?(serviceDay(e)||b?'Worship Service — ':'Worship Video — ')+date:raw;
  }
  return raw;
}
export const pages=list=>Array.from({length:Math.max(1,Math.ceil(list.length/PAGE_SIZE))},(_,i)=>list.slice(i*PAGE_SIZE,(i+1)*PAGE_SIZE));
export const listRoute=(kind,i)=>'/'+kind+'/'+(i?'page/'+(i+1)+'/':'');
