'use client';
import {useEffect,useRef} from 'react';
import {useRouter,useSearchParams} from 'next/navigation';
import {CollectionCards} from './Library';
import {useTripin} from './TripinShell';
import {Data,type Trip} from '../lib/types';
import {coverStyle,tripPhoto} from '../lib/media';
import {ShareButton} from './SharePanel';
import {infoText} from '../lib/flight';
import {dateRange,slash} from '../lib/dates';

const money=(v:number,c='TWD')=>`${c} ${Number(v||0).toLocaleString()}`;
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const dayDiff=(from:string,to:string)=>Math.round((Date.parse(to+'T00:00:00')-Date.parse(from+'T00:00:00'))/86400000);

export function tripStatus(t:Trip){
 const now=today();
 if(t.end&&t.end<now)return '已結束';
 if(t.start&&t.start>now){const days=dayDiff(now,t.start);return days===1?'明天出發':`倒數 ${days} 天`;}
 if(t.start&&t.start<=now&&(!t.end||t.end>=now))return '旅行中';
 return '旅行準備中';
}


export function TripCard({trip:t}:{trip:Trip}){
 const {data,openTrip,removeTrip,leaveTrip,photo}=useTripin(),router=useRouter();
 const items=data.items.filter(x=>x.origin==='shopping'&&x.trip===t.id),done=items.filter(x=>x.bought).length,pct=items.length?Math.round(done/items.length*100):0;
 return <article className="v4-tripcard">
  <div className="v4-tripimage" style={coverStyle(t)}>
   <button className="cover-zoom" type="button" onClick={()=>photo(tripPhoto(t),t.name||'')} aria-label="放大旅行封面">⤢ 放大照片</button>
   <span className="v4-tag">{tripStatus(t)}</span>
  </div>
  <div className="v4-tripbody">
   <span className="pill">{t.country||'旅行'}{t.city?' · '+t.city:''}</span>{sharedLabel(t)&&<span className="pill shared">{sharedLabel(t)}</span>}<h3>{t.name}</h3>
   <p className="muted">{dateRange(t.start,t.end)}</p>
   <div className="row"><span>購物進度 {done}/{items.length}</span><strong>{pct}%</strong></div>
   <div className="progress"><span style={{width:`${pct}%`}}/></div>
   <div className="actions"><button className="btn primary" onClick={()=>router.push('/trips/'+encodeURIComponent(t.id))}>進入旅行</button><button className="btn" onClick={()=>openTrip(t)}>編輯</button>{t.role==='editor'?<button className="btn danger" onClick={()=>void leaveTrip(t.id)}>離開</button>:<button className="btn danger" onClick={()=>void removeTrip(t.id)}>刪除</button>}</div>
  </div>
 </article>;
}

/** 共享旅行的小標籤：我是旅伴 → 由誰建立；我建立且有旅伴 → 幾人共享 */
function sharedLabel(t:Trip){
 const n=t.members?.length||0;
 if(t.role==='editor'){const owner=t.members?.find(m=>m.role==='owner');return owner?`👥 ${owner.name} 的旅行`:'👥 共享旅行';}
 return n>1?`👥 ${n} 人共享`:'';
}

function daysUntil(date?:string){if(!date)return null;const d=dayDiff(today(),date);return Number.isFinite(d)?d:null;}

/** 首頁的數字票根：點下去進入旅行總覽 */
export function TripTicket({trip:t}:{trip:Trip}){
 const {data}=useTripin(),router=useRouter();
 const items=data.items.filter(x=>x.origin==='shopping'&&x.trip===t.id),done=items.filter(x=>x.bought).length;
 const plans=data.plans.filter(x=>x.trip===t.id).length;
 const currency=t.currency||'TWD';
 const spent=data.expenses.filter(x=>x.trip===t.id&&(x.currency||'TWD')===currency).reduce((sum,x)=>sum+x.amount,0);
 const days=daysUntil(t.start),ended=Boolean(t.end&&t.end<today());
 return <button type="button" className="ticket" onClick={()=>router.push('/trips/'+encodeURIComponent(t.id))} aria-label={`${t.name}，查看旅行總覽`}>
  <span className="ticket-photo" style={coverStyle(t)}/>
  <span className="ticket-main">
   <b className="name">{t.name}{sharedLabel(t)&&<span className="ticket-shared">{sharedLabel(t)}</span>}</b>
   <span className="dates">{dateRange(t.start,t.end)}{t.city||t.country?` · ${[t.country,t.city].filter(Boolean).join(' ')}`:''}</span>
   <span className="ticket-stats">
    <span>購物<b>{items.length?`${done}/${items.length}`:'—'}</b></span>
    <span>行程<b>{plans||'—'}</b></span>
    <span>{t.budget?'預算剩':'預算'}<b className={t.budget?'money':''}>{t.budget?(t.budget-spent).toLocaleString():'—'}</b></span>
   </span>
  </span>
  <span className={'ticket-stub'+(ended?' done':days!==null&&days>60?' later':'')}>
   {ended?<><span>已結束</span><b style={{fontSize:22}}>✓</b></>:days!==null&&days>0?<><span>倒數</span><b>{days}</b><span>天</span></>:days!==null?<><span>旅行中</span><b style={{fontSize:24}}>GO</b></>:<><span>出發日</span><b style={{fontSize:20}}>未定</b></>}
  </span>
 </button>;
}

export function Home(){
 const {data,openItem,photo}=useTripin(),router=useRouter();
 const collections=data.items.filter(x=>x.origin==='collection');
 const pending=data.items.filter(x=>x.origin==='shopping'&&!x.bought).length;
 const now=today();
 const trips=[...data.trips].sort((a,b)=>{const ae=a.end&&a.end<now?1:0,be=b.end&&b.end<now?1:0;return ae-be||(a.start||'9999').localeCompare(b.start||'9999');});
 return <>
  <div className="j-head">
   <div><h1 style={{margin:0,fontSize:28}}>下一站去哪？</h1><div className="muted">每一站，都不錯過。</div></div>
   <div className="j-actions">
    <button className="btn primary" onClick={()=>openItem()}>♡ 快速收藏</button>
    <button className="btn" aria-label="個人中心" onClick={()=>router.push('/profile')}>我的</button>
   </div>
  </div>
  <div className="j-section-title"><h2>我的旅行</h2><button className="j-link" onClick={()=>router.push('/trips')}>管理旅行</button></div>
  {trips.length?<div className="ticket-list">{trips.map(t=><TripTicket key={t.id} trip={t}/>)}</div>
   :<div className="empty">還沒有旅行。到「旅行」建立第一趟，或先把喜歡的商品、景點收進收藏庫。<div className="actions" style={{justifyContent:'center'}}><button className="btn" onClick={()=>router.push('/trips?new=1')}>去建立旅行</button></div></div>}
  <div className="stamps" aria-label="統計">
   <div className="stamp"><b>{collections.length}</b>收藏</div>
   <div className="stamp warm"><b>{pending}</b>待購</div>
   <div className="stamp"><b>{data.trips.length}</b>趟旅行</div>
  </div>
  <div className="j-section-title"><h2>最近收藏</h2><button className="j-link" onClick={()=>router.push('/library')}>收藏庫</button></div>
  {collections.length?<div className="photo-grid">{[...collections].reverse().slice(0,8).map(item=>{const image=Data.safeImage(item.image);
   return <button type="button" className="photo-card" key={item.id} onClick={()=>image?photo(image,item.name||''):openItem(item)}>
    <span className="ph" style={image?{backgroundImage:`url('${image}')`}:undefined}>{image?'':item.type||'收藏'}</span><span>{item.name}</span></button>;})}</div>
   :<div className="empty compact-empty">看到喜歡的商品、餐廳或景點，按上面的「快速收藏」先存起來。</div>}
 </>;
}

export function Trips(){
 const {data,openTrip,tripFilter:filter,setTripFilter:setFilter}=useTripin();
 const now=today();
 const searchParams=useSearchParams(),router=useRouter(),askedNew=searchParams.get('new')==='1';
 // 從首頁「去建立旅行」過來時，直接打開新增視窗
 const opened=useRef(false);
 useEffect(()=>{if(askedNew&&!opened.current){opened.current=true;router.replace('/trips');openTrip();}},[askedNew,router,openTrip]);
 const shown=data.trips.filter(t=>filter==='all'||(filter==='past'?(t.end&&t.end<now):(!t.end||t.end>=now)));
 return <>
  <div className="compact-hero"><div><span className="pill">TRIPIN · 我的旅行</span><h1>把喜歡的世界，慢慢收進來。</h1><p>記錄旅程、整理購物清單，也可以先收藏喜歡的景點與美食。</p></div>
   <div className="compact-hero-actions"><button className="btn primary" onClick={()=>openTrip()}>＋ 新增旅行</button></div></div>
  <div className="section row compact-heading"><div><h2>我的旅行</h2><p className="muted">選擇旅程，開始規劃你的下一站</p></div></div>
  <div className="v4-tabs"><button className={'btn '+(filter==='all'?'primary':'')} onClick={()=>setFilter('all')}>全部 ({data.trips.length})</button><button className={'btn '+(filter==='upcoming'?'primary':'')} onClick={()=>setFilter('upcoming')}>未結束</button><button className={'btn '+(filter==='past'?'primary':'')} onClick={()=>setFilter('past')}>已結束</button></div>
  <div className="v4-tripgrid">{shown.map(t=><TripCard key={t.id} trip={t}/>)}</div>
  {!shown.length&&<div className="empty">目前沒有符合條件的旅行，可以新增旅行或先使用收藏庫。</div>}
 </>;
}

export function Overview({id}:{id:string}){
 const {data,openTrip,photo}=useTripin(),router=useRouter();
 const t=data.trips.find(t=>t.id===id);
 if(!t)return <><div className="top"><div><h1>旅行總覽</h1><div className="muted">找不到這趟旅行，可能已被刪除。</div></div></div><button className="btn primary" onClick={()=>router.push('/trips')}>回到我的旅行</button></>;
 const go=(page:string)=>router.push(`/${page}?trip=`+encodeURIComponent(id));
 const items=data.items.filter(x=>x.origin==='shopping'&&x.trip===id),done=items.filter(x=>x.bought).length,pct=items.length?Math.round(done/items.length*100):0;
 const plans=data.plans.filter(x=>x.trip===id).sort((a,b)=>(a.date||'').localeCompare(b.date||'')||(a.time||'99').localeCompare(b.time||'99'));
 const expenses=data.expenses.filter(x=>x.trip===id),info=data.info.filter(x=>x.trip===id);
 const currency=t.currency||'TWD';
 const spentByCurrency=new Map<string,number>();for(const e of expenses)spentByCurrency.set(e.currency||'TWD',(spentByCurrency.get(e.currency||'TWD')||0)+e.amount);
 const spent=spentByCurrency.get(currency)||0,others=[...spentByCurrency].filter(([c])=>c!==currency);
 const dates=[...new Set(plans.map(p=>p.date||''))].filter(Boolean);
 const focus=dates.find(d=>d>=today())||dates[0];
 const dayPlans=plans.filter(p=>p.date===focus);
 const dayNumber=focus&&t.start?dayDiff(t.start,focus)+1:null;
 const days=daysUntil(t.start),ended=Boolean(t.end&&t.end<today());
 const cover=tripPhoto(t);
 return <>
  <div className="j-head">
   <button className="btn" onClick={()=>router.push('/trips')}>‹ 我的旅行</button>
   <span className="actions" style={{margin:0}}><ShareButton trip={t}/><button className="btn" onClick={()=>openTrip(t)}>編輯旅行</button></span>
  </div>
  <article className="pass">
   <div className="pass-cover" style={coverStyle(t,cover)}>
    <button className="cover-zoom" type="button" onClick={()=>photo(cover,t.name||'')} aria-label="放大旅行封面">⤢ 放大照片</button>
   </div>
   <div className="pass-body">
    <div className="pass-main">
     <h1>{t.name}</h1>
     <div className="muted" style={{fontSize:14}}>{[t.country,t.city].filter(Boolean).join(' · ')||'目的地未填'}</div>
     <div className="pass-meta"><div>出發<b>{slash(t.start)||'未定'}</b></div><div>回程<b>{slash(t.end)||'未定'}</b></div></div>
    </div>
    <div className={'ticket-stub'+(ended?' done':'')}>{ended?<><span>已結束</span><b style={{fontSize:24}}>✓</b></>:days!==null&&days>0?<><span>倒數</span><b>{days}</b><span>天</span></>:days!==null?<><span>旅行中</span><b style={{fontSize:26}}>GO</b></>:<><span>出發日</span><b style={{fontSize:20}}>未定</b></>}</div>
   </div>
  </article>
  <div className="j-cards">
   <button className="j-card" onClick={()=>go('shopping')}><small>購物清單</small><b>{done}<span className="muted" style={{fontSize:14}}> / {items.length} 已買</span></b><div className="progress"><span style={{width:`${pct}%`}}/></div></button>
   <button className="j-card" onClick={()=>go('wallet')}><small>旅行錢包</small><b className="money">{t.budget?(t.budget-spent).toLocaleString():spent.toLocaleString()}</b><small>{t.budget?`${currency} 剩餘 · 預算 ${t.budget.toLocaleString()}`:`${currency} 已支出 · 未設預算`}</small></button>
   <button className="j-card" onClick={()=>go('plans')}><small>行程規劃</small><b>{plans.length}</b><small>個安排 · {dates.length} 天</small></button>
   <button className="j-card" onClick={()=>go('info')}><small>旅行資訊</small><b>{info.length}</b><small>航班、住宿、票券…</small></button>
  </div>
  {others.length>0&&<p className="muted" style={{fontSize:13}}>其他幣別支出（未換算）：{others.map(([c,v])=>money(v,c)).join('、')}</p>}
  <section className="j-panel">
   <div className="j-section-title" style={{margin:'0 0 6px'}}><h2>{focus?`${dayNumber&&dayNumber>0?`DAY ${dayNumber} · `:''}${slash(focus)} 行程`:'行程'}</h2><button className="j-link" onClick={()=>go('plans')}>全部行程</button></div>
   {dayPlans.length?<ol className="timeline">{dayPlans.map(p=><li key={p.id}><b>{p.time||'未定'} {p.name}</b><small>{[p.transport,p.place].filter(Boolean).join(' · ')||'—'}</small></li>)}</ol>
    :<p className="muted">還沒有安排行程。</p>}
  </section>
  <section className="j-panel">
   <div className="j-section-title" style={{margin:0}}><h2>旅行資訊</h2><button className="j-link" onClick={()=>go('info')}>管理</button></div>
   {info.length?info.slice(0,4).map(x=><div className="info-row" key={x.id}><span className={'tag'+(x.type==='住宿'?' warm':'')}>{x.type||'其他'}</span><span>{x.name}{infoText(x,x.name)?` · ${infoText(x,x.name)}`:''}</span></div>)
    :<p className="muted">航班、住宿、訂位都可以記在這裡。</p>}
  </section>
  {t.notes&&<section className="j-panel"><h2>備註</h2><p style={{whiteSpace:'pre-wrap'}}>{t.notes}</p></section>}
 </>;
}
