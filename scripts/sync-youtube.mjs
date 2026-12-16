/** Server-side scheduled archive import. Run with Node 22+ only. */
const env=process.env;
const tenant='bloominthedesert';
if(env.SERVICEUP_TENANT&&env.SERVICEUP_TENANT!==tenant)throw Error('Wrong tenant');
const base=(env.SERVICEUP_API_BASE||'https://serviceup-shared-api.onrender.com').replace(/\/$/,'');
if(!base.startsWith('https://')&&!env.ALLOW_MOCK_API)throw Error('HTTPS ServiceUp API required');
const channel=env.YOUTUBE_CHANNEL_ID||'',key=env.YOUTUBE_API_KEY||'';
if(!/^UC[A-Za-z0-9_-]{22}$/.test(channel)||!key)throw Error('Set verified YouTube channel ID and API key');
const apply=env.YOUTUBE_SYNC_APPLY==='true',autoPublish=env.YOUTUBE_AUTO_PUBLISH==='true';
const maxPages=Math.max(1,Math.min(40,Number(env.YOUTUBE_MAX_PAGES)||5));
const videoId=/^[A-Za-z0-9_-]{11}$/;
async function request(url,options={},label='API'){
  const res=await fetch(url,{...options,signal:AbortSignal.timeout(30000),redirect:'error'});
  if(!res.ok)throw Error(label+' HTTP '+res.status);
  return res.json();
}
const yt=(endpoint,params)=>request('https://www.googleapis.com/youtube/v3/'+endpoint+'?'+new URLSearchParams({...params,key}),{},'YouTube '+endpoint);
let jwt='';
const su=(endpoint,method='GET',body)=>request(base+endpoint,{method,headers:{'X-ServiceUp-Tenant':tenant,'Content-Type':'application/json',...(jwt?{Authorization:'Bearer '+jwt}:{})},...(body?{body:JSON.stringify(body)}:{})},'ServiceUp '+endpoint);
if(!env.YOUTUBE_SYNC_EMAIL||!env.YOUTUBE_SYNC_PASSWORD)throw Error('Set a Bloom-only ServiceUp sync account in secrets');
const auth=await su('/api/auth/login','POST',{email:env.YOUTUBE_SYNC_EMAIL,password:env.YOUTUBE_SYNC_PASSWORD});
if(!auth.token||auth.tenant?.slug!==tenant)throw Error('Tenant validated login required');
jwt=auth.token;
const records=await su('/api/content/worship-videos');
if(!Array.isArray(records))throw Error('Archive collection unavailable');
const existing=new Map();
for(const e of records){
  if(videoId.test(e.data?.youtube_video_id||'')){
    if(existing.has(e.data.youtube_video_id))throw Error('Duplicate existing video IDs. Resolve before sync.');
    existing.set(e.data.youtube_video_id,e);
  }
}
const channelResult=await yt('channels',{part:'contentDetails',id:channel});
const uploads=channelResult.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
if(!uploads||channelResult.items[0].id!==channel)throw Error('Channel or uploads playlist not found');
let pageToken='',ids=[];
for(let i=0;i<maxPages;i++){
  const p=await yt('playlistItems',{part:'contentDetails',playlistId:uploads,maxResults:'50',...(pageToken?{pageToken}:{})});
  if(!Array.isArray(p.items))throw Error('Malformed YouTube playlist response');
  ids.push(...p.items.map(x=>x.contentDetails?.videoId).filter(x=>videoId.test(x||'')));
  pageToken=p.nextPageToken;if(!pageToken)break;
}
ids=[...new Set(ids)];const candidates=[];
for(let i=0;i<ids.length;i+=50){
  const p=await yt('videos',{part:'snippet,status,liveStreamingDetails',id:ids.slice(i,i+50).join(',')});
  if(!Array.isArray(p.items))throw Error('Malformed videos response');
  for(const v of p.items){
    if(!videoId.test(v.id)||v.snippet?.channelId!==channel||v.status?.privacyStatus!=='public'||v.status?.uploadStatus!=='processed'||v.status?.embeddable===false)continue;
    if(v.snippet?.liveBroadcastContent!=='none'||(v.liveStreamingDetails?.actualStartTime&&!v.liveStreamingDetails?.actualEndTime))continue;
    candidates.push(v);
  }
}
let created=0,updated=0,unchanged=0;
for(const v of candidates){
  const old=existing.get(v.id),source={youtube_video_id:v.id,source_title:v.snippet.title,source_published_at:v.snippet.publishedAt,source_description:v.snippet.description||''};
  const defaults={title_override:'',service_date:'',summary:'',body:'',category:'Worship Video',thumbnail:null,bulletin_slug:'',is_featured:false,sort_order:0};
  if(old){
    // Sync only source data. Preserve manually maintained content, native slug/status/title and media.
    const next={...old.data,...source};
    const title=old.title===old.data.source_title?source.source_title:old.title;
    if(title===old.title&&Object.keys(source).every(k=>old.data[k]===source[k])){unchanged++;continue;}
    if(apply)await su('/api/content/worship-videos/'+encodeURIComponent(old.id),'PUT',{title,slug:old.slug,status:old.status,data:next});
    updated++;
  } else{
    const data={...defaults,...source};
    if(apply)await su('/api/content/worship-videos','POST',{title:source.source_title,slug:'youtube-'+v.id,status:autoPublish?'published':'draft',data});
    created++;
  }
}
console.log(JSON.stringify({mode:apply?'apply':'dry-run',newStatus:autoPublish?'published':'draft',checked:candidates.length,created,updated,unchanged,moreHistory:!!pageToken}));
