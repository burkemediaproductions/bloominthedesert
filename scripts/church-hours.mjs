// Bloom's canonical recurring hours. All values are Pacific wall-clock times,
// not UTC timestamps. ServiceUp's native Time field stores {time,tz}.
const WEEK=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const abbreviate=d=>d.slice(0,3);
const humanList=values=>values.length===1?values[0]:values.length===2?values.join(' and '):values.slice(0,-1).join(', ')+', and '+values.at(-1);
function readTime(value,label,optional=false){
  const text=typeof value==='object'&&value!==null?value.time:value;
  if(optional&&!text)return null;
  if(typeof text!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(text))throw Error('Invalid Church Hours '+label+'; use a valid time');
  const [h,m]=text.split(':').map(Number);return {h,m,minutes:h*60+m};
}
function formatTime(t,{short=false,noon=false,lower=false}={}){
  if(noon&&t.h===12&&!t.m)return lower?'noon':'Noon';
  return ((t.h%12)||12)+(short&&!t.m?'':':'+String(t.m).padStart(2,'0'))+' '+(t.h<12?(lower?'am':'AM'):(lower?'pm':'PM'));
}
function dayNames(d){
  const indices=d.map(day=>WEEK.indexOf(day)),contiguous=indices.every((x,i)=>!i||x===indices[i-1]+1);
  return {long:contiguous&&d.length>1?d[0]+' through '+d.at(-1):humanList(d),
    short:contiguous&&d.length>1?abbreviate(d[0])+'–'+abbreviate(d.at(-1)):d.map(abbreviate).join(', '),
    dash:contiguous&&d.length>1?d[0]+'–'+d.at(-1):humanList(d),
    list:humanList(d)};
}
export function churchSchedule(record,shared){
  function read(slug){
    const entry=record('church-hours',slug);
    if(!entry)throw Error('Missing published Church Hours entry '+slug);
    const d=entry.data,selected=d.days;
    if(!Array.isArray(selected)||!selected.length||selected.some(x=>!WEEK.includes(x)))throw Error('Invalid Church Hours days for '+slug);
    const days=WEEK.filter(x=>selected.includes(x));
    const start=readTime(d.start_time,slug+' start'),end=readTime(d.end_time,slug+' end');
    if(end.minutes<=start.minutes)throw Error('Church Hours end must follow start for '+slug);
    return {days:dayNames(days),start,end,listing:slug==='worship'?readTime(d.calendar_listing_time,slug+' listing',true):null};
  }
  const w=read('worship'),o=read('office');
  const wLabel=w.days.list+' Worship',wFull=formatTime(w.start),wShort=formatTime(w.start,{short:true});
  const oStart=formatTime(o.start,{noon:true}),oEnd=formatTime(o.end),oRange=oStart+'–'+oEnd;
  const place=String(shared.footer_body_text_3||'').trim() || (shared.profileConfigured?'our worship location':'');
  if(!place)throw Error('Missing worship location in Site Information');
  const scheduled={
    worship_label:wLabel,worship_label_colon:wLabel+':',
    header_schedule:wFull+' at '+place+(shared.profileConfigured?(shared.worshipCity?' · '+shared.worshipCity:''):' · Palm Springs'),
    worship_full:wFull,worship_short:wShort,worship_badge:wLabel+' · '+wShort,
    office_days_short:o.days.short,
    office_home:oStart+' to '+formatTime(o.end,{short:true,lower:true}),
    office_home_description:'Office hours on '+o.days.long+' to support care, communication, and community connection.',
    office_footer:o.days.short+' · '+oRange,
    office_connect:o.days.long+' · '+oRange,
  };
  // Preserve the visual wording of the approved site for the initial schedule.
  if(oStart!=='Noon')scheduled.office_home=formatTime(o.start,{short:true})+' to '+formatTime(o.end,{short:true,lower:true});
  const tokens={worship_time:wFull,worship_days:w.days.list,office_days:o.days.long,office_hours:oRange};
  function text(value,where){
    let result=String(value??'');
    // Existing prose remains editable. Resolve the original schedule phrase
    // or the explicit schedule tokens on future editorial updates.
    if(where==='home')result=result.replace('every Sunday at 10:00 AM Pacific','every '+w.days.list+' at '+wFull+' Pacific');
    if(where==='livestream')result=result.replace('at 10:00 AM Pacific every Sunday','at '+wFull+' Pacific every '+w.days.list);
    return result.replace(/\{\{(worship_time|worship_days|office_days|office_hours)\}\}/g,(_,k)=>tokens[k]);
  }
  function faqAnswer(entry){
    if(entry.slug==='what-time-is-worship')return 'Every '+w.days.list+' from '+wFull+' to '+formatTime(w.end)+', followed by hospitality and conversation.';
    if(entry.slug==='what-are-office-hours')return o.days.long+' from '+(o.start.h===12&&!o.start.m?'noon':formatTime(o.start))+' to '+oEnd+', with other times by voicemail or arrangement.';
    return entry.data.answer;
  }
  function event(entry){
    const d={...entry.data};let title=entry.title;
    if(entry.slug==='weekly-sunday-worship-1'){
      title=wLabel;d.weekday=w.days.short;
      d.time=w.listing&&w.listing.minutes<w.start.minutes?formatTime(w.listing)+' listing time / worship centered at '+wFull:wFull;
    }else if(entry.slug==='repeating-office-hours-3'){
      d.time=o.days.dash+', '+(o.start.h===12&&!o.start.m?'noon':formatTime(o.start))+' to '+oEnd;
    }
    return {...entry,title,data:d};
  }
  return {value:key=>{if(!Object.hasOwn(scheduled,key))throw Error('Unknown Church Hours binding '+key);return scheduled[key];},worshipLabel:wLabel,announcementPrefix:place+' · '+wFull,text,faqAnswer,event};
}
