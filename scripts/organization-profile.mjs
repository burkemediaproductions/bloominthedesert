// Public Organization Profile is authoritative once it has been saved.
// An unsaved profile preserves the approved Site Information snapshot.
// A private/removed field is NOT filled back in from historical content.
const text=v=>typeof v==='string'?v.trim():'';
const items=(p,k)=>Array.isArray(p[k])?p[k].filter(x=>x && x.is_public!==false):[];
const primary=(p,k)=>items(p,k).find(x=>x.is_primary)||items(p,k)[0]||{};
const cityLine=a=>[text(a.city),[text(a.region),text(a.postal_code)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const fullAddress=a=>[text(a.street),cityLine(a)].filter(Boolean).join(', ');
const safeHTTPS=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
const phoneHref=v=>{const digits=v.replace(/[^\d]/g,'');return digits.length===10?'tel:1'+digits:digits.length>=7?'tel:'+digits:'';};
const emailHref=v=>/^[^\s@?#&]+@[^\s@?#&]+\.[^\s@?#&]+$/.test(v)?'mailto:'+v:'';
const fallBackName='Bloom in the Desert Ministries';
export function organizationProfile(response,shared){
  if(!response || !response.profile || typeof response.profile!=='object' || Array.isArray(response.profile)) throw Error('Invalid public Organization Profile response');
  const p=response.profile;
  if(!p.updated_at)return null;
  for(const k of ['phone_numbers','email_addresses','addresses','websites','social_profiles'])if(!Array.isArray(p[k]))throw Error('Invalid Organization Profile '+k);
  const contactPhone=text(primary(p,'phone_numbers').value),contactEmail=text(primary(p,'email_addresses').value);
  const worship=items(p,'addresses').find(a=>text(a.label).toLowerCase().startsWith('worship'))||{};
  const office=items(p,'addresses').find(a=>text(a.label).toLowerCase().startsWith('office'))||{};
  // A labeled address is explicit; never use the office as the worship fallback.
  const worshipPlace=text(worship.label).replace(/^worship(?:\s*[-–—:]\s*)?/i,'').trim()|| (fullAddress(worship)?'Worship location':'');
  const name=text(p.display_name);
  const socials=items(p,'social_profiles');
  const youtube=safeHTTPS(socials.find(x=>text(x.platform).toLowerCase()==='youtube')?.url);
  const facebook=safeHTTPS(socials.find(x=>text(x.platform).toLowerCase()==='facebook')?.url);
  const phone=phoneHref(contactPhone),email=emailHref(contactEmail);
  const values={
    header_link_label:phone?contactPhone:'',header_link_url_760_327_3802:phone,
    header_link_label_2:email?contactEmail:'',header_link_url_info_bloominthedesert_org:email,
    header_emphasis_2:name===fallBackName?shared.header_emphasis_2:name,
    footer_body_text_3:worshipPlace,footer_body_text_4:fullAddress(worship),
    footer_body_text_5:text(office.street),footer_body_text_6:cityLine(office)
  };
  const connect={
    s2_body_text:worshipPlace,s2_body_text_2:text(worship.street),s2_body_text_3:cityLine(worship),
    s2_body_text_5:text(office.street),s2_body_text_6:cityLine(office),
    s2_link_url_760_327_3802:phone,s2_link_label:phone?contactPhone:'',
    s2_link_url_info_bloominthedesert_org:email,s2_link_label_2:email?contactEmail:''
  };
  // Only override designated identity/contact fields, not free editorial copy.
  function value(binding,data){
    if(binding.type==='site-information'&&Object.hasOwn(values,binding.key))return values[binding.key];
    if(binding.slug==='connect'&&binding.panel==='bloom-connect-s2'&&Object.hasOwn(connect,binding.key))return connect[binding.key];
    if((binding.slug==='terms'||binding.slug==='privacy-policy')&&binding.key==='s2_link_url_info_bloominthedesert_org')return email;
    if((binding.slug==='terms'||binding.slug==='privacy-policy')&&binding.key==='s2_link_label')return email?contactEmail:'';
    if(binding.slug==='livestreams'&&binding.key==='s3_link_url_see_full_youtube_archive')return youtube?youtube.replace(/\/$/,'')+'/videos':'';
    return data;
  }
  const siteUrl=safeHTTPS(primary(p,'websites').url);
  const schema={name:name||undefined,url:siteUrl||undefined,email:email?contactEmail:undefined,telephone:phone?contactPhone:undefined,sameAs:socials.map(s=>safeHTTPS(s.url)).filter(Boolean),address:[worship,office].filter(a=>fullAddress(a)).map(a=>({'@type':'PostalAddress',streetAddress:text(a.street),addressLocality:text(a.city),addressRegion:text(a.region),postalCode:text(a.postal_code),addressCountry:text(a.country)}))};
  const faq={
    'where-are-services-held':fullAddress(worship)?'Worship takes place at '+[worshipPlace,fullAddress(worship)].filter(Boolean).join(', ')+'.':'Contact Bloom for the current worship location.',
    'where-is-the-office':fullAddress(office)?'Bloom’s office is located at '+fullAddress(office)+'.':'Contact Bloom for the current office location.'
  };
  return {name,values,connect,value,schema,faq,worshipPlace,worshipCity:text(worship.city),worshipAddress:fullAddress(worship),youtube,facebook};
}
