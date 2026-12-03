'use client';
import {useRouter} from 'next/navigation';
import {CollectionCards} from './Library';
import {useTripin} from './TripinShell';
import {type Trip} from '../lib/types';
import {coverPos,coverZoom,tripPhoto} from '../lib/media';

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

function Stats({compact=false}:{compact?:boolean}){
 const {data}=useTripin();
 const products=data.items.filter(x=>x.origin==='shopping');
 return <div className={'statgrid'+(compact?' compact-stats':'')}>
  <div className="stat">我的旅行<b>{data.trips.length}</b></div>
  <div className="stat">收藏總數<b>{data.items.filter(x=>x.origin==='collection').length}</b></div>
  <div className="stat">待購商品<b>{products.filter(x=>!x.bought).length}</b></div>
  <div className="stat">已購商品<b>{products.filter(x=>x.bought).length}</b></div>
 </div>;
}

export function TripCard({trip:t}:{trip:Trip}){
 const {data,openTrip,removeTrip,photo}=useTripin(),router=useRouter();
 const items=data.items.filter(x=>x.origin==='shopping'&&x.trip===t.id),done=items.filter(x=>x.bought).length,pct=items.length?Math.round(done/items.length*100):0;
 return <article className="v4-tripcard">
  <div className="v4-tripimage" style={{backgroundImage:`url('${tripPhoto(t)}')`,backgroundPosition:coverPos(t),backgroundSize:`${Math.round(coverZoom(t)*100)}% auto`}}>
   <button className="cover-zoom" type="button" onClick={()=>photo(tripPhoto(t),t.name||'')} aria-label="放大旅行封面">⤢ 放大照片</button>
   <span className="v4-tag">{tripStatus(t)}</span>
  </div>
  <div className="v4-tripbody">
   <span className="pill">{t.country||'旅行'}{t.city?' · '+t.city:''}</span><h3>{t.name}</h3>
   <p className="muted">{t.start||'未定'} — {t.end||'未定'}</p>
   <div className="row"><span>購物進度 {done}/{items.length}</span><strong>{pct}%</strong></div>
   <div className="progress"><span style={{width:`${pct}%`}}/></div>
   <div className="actions"><button className="btn primary" onClick={()=>router.push('/trips/'+encodeURIComponent(t.id))}>進入旅行</button><button className="btn" onClick={()=>openTrip(t)}>編輯</button><button className="btn danger" onClick={()=>void removeTrip(t.id)}>刪除</button></div>
  </div>
 </article>;
}

export function Home(){
 const {data,openItem,openTrip}=useTripin(),router=useRouter();
 const collections=data.items.filter(x=>x.origin==='collection');
 return <>
  <div className="v4-homehero"><div><span className="pill">旅點 · TRIPIN</span><h1>把喜歡的世界，<br/>慢慢收進來。</h1><p>每一站，都不錯過。收藏喜歡的商品、景點與美食，不用先建立旅行。</p>
   <div className="actions"><button className="btn primary" onClick={()=>openItem()}>＋ 快速收藏</button><button className="btn" onClick={()=>openTrip()}>＋ 新增旅行</button><button className="btn" onClick={()=>router.push('/library')}>收藏庫</button></div></div>
   <div className="v4-homeart tripin-illustration" role="img" aria-label="旅行行李、地圖與櫻花插畫"><span>🧳</span><span>🗺️</span><span>🌸</span></div></div>
  <Stats/>
  <div className="section row"><h2>所有旅行</h2><button className="btn" onClick={()=>router.push('/trips')}>查看全部</button></div>
  {data.trips.length?<div className="v4-tripgrid">{data.trips.map(t=><TripCard key={t.id} trip={t}/>)}</div>:<div className="empty">尚無旅行，也可以先使用收藏庫。<div className="actions"><button className="btn primary" onClick={()=>openTrip()}>＋ 新增旅行</button></div></div>}
  <div className="section row"><h2>最近收藏</h2><button className="btn" onClick={()=>router.push('/library')}>查看全部</button></div>
  <CollectionCards items={[...collections].reverse().slice(0,4)}/>
 </>;
}

export function Trips(){
 const {data,openTrip,openItem,tripFilter:filter,setTripFilter:setFilter}=useTripin();
 const now=today();
 const shown=data.trips.filter(t=>filter==='all'||(filter==='past'?(t.end&&t.end<now):(!t.end||t.end>=now)));
 return <>
  <div className="compact-hero"><div><span className="pill">TRIPIN · 我的旅行</span><h1>把喜歡的世界，慢慢收進來。</h1><p>記錄旅程、整理購物清單，也可以先收藏喜歡的景點與美食。</p></div>
   <div className="compact-hero-actions"><button className="btn primary" onClick={()=>openTrip()}>＋ 新增旅行</button><button className="btn" onClick={()=>openItem()}>♡ 快速收藏</button></div></div>
  <Stats compact/>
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
 const plans=data.plans.filter(x=>x.trip===id).sort((a,b)=>(a.date||'').localeCompare(b.date||'')||(a.time||'').localeCompare(b.time||''));
 const expenses=data.expenses.filter(x=>x.trip===id),info=data.info.filter(x=>x.trip===id);
 const currency=t.currency||'TWD';
 const spentByCurrency=new Map<string,number>();for(const e of expenses)spentByCurrency.set(e.currency||'TWD',(spentByCurrency.get(e.currency||'TWD')||0)+e.amount);
 const spent=spentByCurrency.get(currency)||0,others=[...spentByCurrency].filter(([c])=>c!==currency);
 const days=new Map<string,number>();for(const p of plans)days.set(p.date||'',(days.get(p.date||'')||0)+1);
 const next=plans.find(p=>(p.date||'')>=today());
 return <>
  <div className="v4-tripimage trip-overview-cover" style={{backgroundImage:`url('${tripPhoto(t)}')`,backgroundPosition:coverPos(t),backgroundSize:`${Math.round(coverZoom(t)*100)}% auto`}}>
   <button className="cover-zoom" type="button" onClick={()=>photo(tripPhoto(t),t.name||'')} aria-label="放大旅行封面">⤢ 放大照片</button><span className="v4-tag">{tripStatus(t)}</span>
  </div>
  <div className="row"><div><span className="pill">旅行總覽</span><h1>{t.name}</h1><p className="muted">{t.start||'未定'} — {t.end||'未定'} · {t.country||''} {t.city||''}</p></div><button className="btn" onClick={()=>openTrip(t)}>編輯旅行</button></div>
  <div className="v3-features">
   <button onClick={()=>go('shopping')}><span>🛍️</span>購物清單<small>{done}/{items.length} · {pct}%</small></button>
   <button onClick={()=>go('plans')}><span>🗓️</span>行程規劃<small>{days.size} 天 · {plans.length} 個安排</small></button>
   <button onClick={()=>go('wallet')}><span>👛</span>旅行錢包<small>{expenses.length} 筆支出</small></button>
   <button onClick={()=>go('info')}><span>🧾</span>旅行資訊<small>{info.length} 筆</small></button>
  </div>
  <div className="v3-panel">
   <h2>準備進度</h2>
   <div className="row"><span>購物完成 {done}/{items.length}</span><strong>{pct}%</strong></div><div className="progress"><span style={{width:`${pct}%`}}/></div>
   <p>💰 預算 {money(t.budget||0,currency)} · 已支出 {money(spent,currency)} · 剩餘 {money((t.budget||0)-spent,currency)}</p>
   {others.length>0&&<p className="muted">其他幣別支出（未換算）：{others.map(([c,v])=>money(v,c)).join('、')}</p>}
   <p>🗓️ {next?`下一個行程：${next.date} ${next.time||''} ${next.name}`:'還沒有安排接下來的行程'}</p>
   {t.notes&&<p className="muted">📝 {t.notes}</p>}
   <div className="actions"><button className="btn primary" onClick={()=>go('shopping')}>查看購物清單</button><button className="btn" onClick={()=>go('plans')}>查看每日行程</button></div>
  </div>
 </>;
}
