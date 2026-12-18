(() => {
  const root = document.querySelector('.archive-browser');
  if (!root) return;
  const form = root.querySelector('.archive-search');
  const grid = root.querySelector('[data-archive-grid]');
  const pagination = root.querySelector('[data-archive-pagination]');
  const status = root.querySelector('.archive-status');
  if (!form || !grid || !pagination || !status) return;
  const originalGrid = grid.innerHTML, originalNav = pagination.innerHTML;
  const kind = root.dataset.archive;
  if (!['livestreams','bulletins'].includes(kind)) return;
  let index, results = [], page = 0, sequence = 0;
  const size = 12;
  const element = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const safeURL = value => {
    try {
      const u = new URL(value, location.origin);
      return u.protocol === 'https:' || u.origin === location.origin ? u.href : '';
    } catch { return ''; }
  };
  const link = (url, text, cls) => {
    const a = element('a', cls, text); const safe = safeURL(url);
    if (safe) a.href = safe; return a;
  };
  function card(item) {
    const video = kind === 'livestreams';
    const article = element('article', video ? 'video-card' : 'card archive-bulletin-card');
    if (video) {
      const thumb = link(item.route, '', 'video-thumb');
      thumb.setAttribute('aria-label', 'Watch ' + item.title);
      const img = element('img'); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      img.width=480;img.height=360;
      const src=safeURL(item.thumb);if(src)img.src=src;
      const play = element('span', 'video-play', '▶'); play.setAttribute('aria-hidden','true');
      thumb.append(img,play);article.append(thumb);
    }
    const body = video ? element('div','video-card-body') : article;
    const h = element('h3');h.append(link(item.route,item.title,''));
    body.append(element('p','video-meta',item.meta),h);
    if(item.summary)body.append(element('p','',item.summary));
    const buttons=element('div','cluster');
    buttons.append(link(item.route,video?'Watch service':'View bulletin','button button-outline'));
    if(video&&item.bulletin)buttons.append(link(item.bulletin,'Bulletin','button button-light'));
    if(!video&&item.pdf){const a=link(item.pdf,'Download PDF','button button-primary');a.target='_blank';a.rel='noopener noreferrer';buttons.append(a);}
    body.append(buttons);if(video)article.append(body);return article;
  }
  function render(focus = false) {
    const total = Math.max(1, Math.ceil(results.length / size));
    page = Math.max(0, Math.min(page, total-1));
    grid.replaceChildren(...results.slice(page*size,(page+1)*size).map(card));
    if(!results.length)grid.append(element('p','','No matching results. Try another date or search term.'));
    status.textContent = results.length + (results.length===1?' result':' results') + (results.length ? ' — page '+(page+1)+' of '+total : '');
    const nav=element('nav','archive-pagination');nav.setAttribute('aria-label','Search result pages');
    for(const [label,offset,disabled] of [['Previous',-1,page===0],['Next',1,page===total-1]]) {
      const btn=element('button','button button-outline',label);btn.type='button';btn.disabled=disabled;
      btn.addEventListener('click',()=>{page+=offset;render(true);});nav.append(btn);
    }
    pagination.replaceChildren(nav);
    if(focus){status.tabIndex=-1;status.focus();}
  }
  async function search(event) {
    event.preventDefault();const current=++sequence;
    const q=form.elements.q.value.trim().toLowerCase(), year=form.elements.year.value, month=form.elements.month.value;
    if(!q&&!year&&!month){reset();return;}
    status.textContent='Searching archive…';
    try {
      if(!index){const res=await fetch('/archive-data/'+kind+'.json',{credentials:'same-origin'});if(!res.ok)throw Error('Archive not available');index=await res.json();if(!Array.isArray(index))throw Error('Invalid archive');}
      if(current!==sequence)return;
      const terms=q.split(/\s+/).filter(Boolean);
      results=index.filter(item=>(!year||item.date.startsWith(year))&&(!month||item.date.slice(5,7)===month)&&terms.every(term=>[item.title,item.date,item.meta,item.summary,item.search].join(' ').toLowerCase().includes(term)));
      page=0;render();
    } catch {
      if(current===sequence)status.textContent='Search could not load. You can still browse the archive using the page links.';
    }
  }
  function reset(){++sequence;grid.innerHTML=originalGrid;pagination.innerHTML=originalNav;status.textContent='';}
  form.addEventListener('submit',search);
  form.addEventListener('reset',reset);
  root.addEventListener('change',event=>{if(event.target.matches('.archive-page-select')){const u=safeURL(event.target.value);if(u)location.assign(u);}});
  form.hidden=false;
})();
