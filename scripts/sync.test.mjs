import {test} from 'node:test';
import assert from 'node:assert/strict';
test('YouTube import is tenant-bound, idempotent, skips nonpublic and in-progress, retains manual overrides',async()=>{
  const channel='UC'+'a'.repeat(22),oldId='aaaaaaaaaaa',newId='bbbbbbbbbbb',privateId='ccccccccccc',liveId='ddddddddddd';
  Object.assign(process.env,{YOUTUBE_CHANNEL_ID:channel,YOUTUBE_API_KEY:'mock-not-a-real-key',YOUTUBE_SYNC_EMAIL:'mock@example.com',YOUTUBE_SYNC_PASSWORD:'mock',YOUTUBE_SYNC_APPLY:'true',YOUTUBE_AUTO_PUBLISH:'true'});
  const existing=[{id:'id-old',slug:'youtube-'+oldId,title:'Manual title',status:'draft',data:{youtube_video_id:oldId,source_title:'Old source',title_override:'Custom override',bulletin_slug:'sun',category:'Special Service',is_featured:true,sort_order:5,body:'manual'}}];
  const writes=[];const f=globalThis.fetch;
  globalThis.fetch=async(input,init={})=>{
    const u=new URL(input);let obj;
    if(u.hostname==='www.googleapis.com'){
      if(u.pathname.endsWith('/channels'))obj={items:[{id:channel,contentDetails:{relatedPlaylists:{uploads:'UUfoo'}}}]};
      else if(u.pathname.endsWith('/playlistItems'))obj={items:[oldId,newId,privateId,liveId].map(videoId=>({contentDetails:{videoId}}))};
      else obj={items:[oldId,newId,privateId,liveId].map(id=>({id,snippet:{channelId:channel,title:'YouTube '+id,publishedAt:'2026-12-14T12:00:00Z',description:'Description',liveBroadcastContent:id===liveId?'live':'none'},status:{privacyStatus:id===privateId?'private':'public',uploadStatus:'processed',embeddable:true}}))};
    }else{
      assert.equal(init.headers['X-ServiceUp-Tenant'],'bloominthedesert');
      if(u.pathname.endsWith('/auth/login'))obj={token:'mock',tenant:{slug:'bloominthedesert'}};
      else{
        assert.equal(init.headers.Authorization,'Bearer mock');
        if(init.method==='GET')obj=existing;
        else{
          const payload=JSON.parse(init.body);writes.push(payload);
          if(init.method==='PUT'){const i=existing.findIndex(e=>e.id==='id-old');existing[i]={...existing[i],...payload};obj=existing[i];}
          else {obj={...payload,id:'id-new'};existing.push(obj);}
        }
      }
    }
    return new Response(JSON.stringify(obj),{status:200,headers:{'Content-Type':'application/json'}});
  };
  try{
    await import('./sync-youtube.mjs?first');
    assert.equal(writes.length,2);assert.equal(existing[0].title,'Manual title');assert.equal(existing[0].status,'draft');
    assert.equal(existing[0].data.title_override,'Custom override');assert.equal(existing[0].data.bulletin_slug,'sun');assert.equal(existing[0].data.is_featured,true);assert.equal(existing[0].data.body,'manual');
    assert.equal(existing[1].status,'published');assert.equal(existing[1].data.youtube_video_id,newId);
    await import('./sync-youtube.mjs?second');assert.equal(writes.length,2);
  }finally{globalThis.fetch=f;}
});
