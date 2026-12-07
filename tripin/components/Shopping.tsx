'use client';

import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {Data,type Item} from '../lib/types';
import {purposes} from './Library';
import {useTripin} from './TripinShell';
import {GpsPanel,useGps} from './GpsReminder';

function money(value:number,currency?:string){
  return `${currency||'TWD'} ${value.toLocaleString()}`;
}

function ProductPhoto({item}:{item:Item}){
  const {photo}=useTripin();
  const image=Data.safeImage(item.image);
  if(!image)return <div className="thumb">🎁</div>;
  return <button className="thumb zoomable-thumb" type="button" aria-label={`放大 ${item.name} 的照片`}
    onClick={()=>photo(image,item.name||'')}><img src={image} alt={item.name}/></button>;
}

export function Shopping({requestedTrip}:{requestedTrip:string}){
  const router=useRouter();
  const {data,openItem,removeItem,toggleItem}=useTripin();
  const gps=useGps();
  const [query,setQuery]=useState('');
  const [purpose,setPurpose]=useState('');
  const [view,setView]=useState<'list'|'recipient'|'store'>('list');
  const trip=data.trips.find(candidate=>candidate.id===requestedTrip);
  const tripIds=new Set(data.trips.map(candidate=>candidate.id));
  const products=data.items.filter(item=>item.origin==='shopping'&&
    (trip?item.trip===trip.id:tripIds.has(item.trip||'')));
  const toggle=(id:string)=>void toggleItem(id),remove=(id:string)=>void removeItem(id);
  const search=query.trim().toLowerCase();
  const filtered=products.filter(item=>(!purpose||(item.category||'自用')===purpose)&&
    (!search||[item.name,item.place,item.country,item.city,item.note,item.recipient]
      .some(value=>value?.toLowerCase().includes(search))));
  const bought=products.filter(item=>item.bought).length;
  const groups=new Map<string,Item[]>();
  for(const item of filtered){
    const key=item.trip||'';
    const group=groups.get(key);
    if(group)group.push(item);
    else groups.set(key,[item]);
  }

  function selectTrip(id:string){
    router.push(id?'/shopping?trip='+encodeURIComponent(id):'/shopping');
  }

  return <>
    <div className="top">
      <div><h1>購物清單</h1><div className="muted"/></div>
      {trip&&<button className="btn primary" onClick={()=>openItem(undefined,trip.id)}>＋ 新增商品</button>}
    </div>
    {trip&&<div className="shop-summary">
      <div className="ring" style={{background:`conic-gradient(var(--sage) 0 ${products.length?Math.round(bought/products.length*100):0}%, #EFE8DA 0 100%)`}}><span>{products.length?Math.round(bought/products.length*100):0}%</span></div>
      <div><div>已買 <b style={{fontSize:18,color:'var(--green)'}}>{bought}</b> / {products.length} 項</div><div className="muted" style={{fontSize:13}}>{trip.name}</div></div>
    </div>}
    {data.trips.length>0&&<GpsPanel/>}
    {!data.trips.length?<div className="empty">
      <p>新增旅行後，就能整理該趟的購物清單。也可以先把想買的商品存進收藏庫。</p>
      <div className="actions"><button className="btn primary" onClick={()=>router.push('/trips')}>我的旅行</button>
        <button className="btn" onClick={()=>router.push('/library')}>前往收藏庫</button></div>
    </div>:<>
      <div className="scopebar"><span>查看</span>
        <select aria-label="選擇旅行範圍" value={trip?.id||''} onChange={event=>selectTrip(event.target.value)}>
          <option value="">全部旅行</option>
          {data.trips.map(candidate=><option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
        </select>
      </div>
      <div className="toolbar">
        <input aria-label="搜尋商品" placeholder="搜尋商品…" value={query} onChange={event=>setQuery(event.target.value)}/>
        {trip&&<>
          <select aria-label="商品分類" value={purpose} onChange={event=>setPurpose(event.target.value)}>
            <option value="">全部分類</option>{purposes.map(value=><option key={value}>{value}</option>)}
          </select>
          <button className="btn" onClick={()=>{setPurpose('');setQuery('');}}>清除篩選</button>
          <div className="layout-switch" role="group" aria-label="整理方式">{([['list','☷ 清單'],['recipient','👤 依對象'],['store','🏬 依店家']] as const).map(([key,label])=><button key={key} className={'btn '+(view===key?'active-layout':'')} aria-pressed={view===key} onClick={()=>setView(key)}>{label}</button>)}</div>
        </>}
      </div>
      {trip&&view!=='list'?<GroupedView items={filtered} by={view} onToggle={toggle} onEdit={item=>openItem(item)}/>:trip?<>
        <div className="shop-list">{filtered.length?filtered.map(item=><div className={'shop-row'+(item.bought?' done':'')} key={item.id}>
          <ProductPhoto item={item}/>
          <div className="info">
            <strong>{item.name} × {item.qty}</strong>
            <small>{money(item.price,item.currency)}{item.qty>1?` · 小計 ${money(item.price*item.qty,item.currency)}`:''}{item.place?` · ${item.place}`:''}</small>
            <span className={'tag'+(item.category==='託買'?' warm':'')} style={{marginTop:4}}>{item.category==='託買'&&item.recipient&&item.recipient!=='自己'?`${item.recipient}託買`:item.recipient&&item.recipient!=='自己'?`${item.category||'自用'} · 給${item.recipient}`:item.category||'自用'}</span>
            <div className="row-actions"><button className="btn" onClick={()=>openItem(item)}>編輯</button><button className="btn" onClick={()=>gps.openFinder(item)}>找店家</button><button className="btn danger" onClick={()=>remove(item.id)}>刪除</button></div>
          </div>
          <input type="checkbox" checked={item.bought} onChange={()=>toggle(item.id)} aria-label={`${item.name} ${item.bought?'已購買':'未購買'}`}/>
        </div>):<div className="empty" style={{margin:'12px 0'}}>尚無符合條件的商品</div>}</div>
        <p className="notice">合計：{totals(filtered)}。不同幣別各自加總，不會自動換算。</p>
      </>:filtered.length?data.trips.map(candidate=>{
        const items=groups.get(candidate.id);
        if(!items?.length)return null;
        return <section className="scope-group" key={candidate.id}>
          <div className="scope-group-head"><h2>{candidate.name}</h2><button className="btn" onClick={()=>selectTrip(candidate.id)}>查看這趟</button></div>
          {items.map(item=><div className="scope-entry shopping-scope-entry" key={item.id}>
            <div className="shopping-scope-photo"><ProductPhoto item={item}/></div>
            <div><strong>{item.name}</strong><small>{item.place||''} · {money(item.price*item.qty,item.currency)}</small></div>
            <label><input type="checkbox" checked={item.bought} onChange={()=>toggle(item.id)}/> 已購</label>
            <button className="btn" onClick={()=>openItem(item)}>編輯</button>
          </div>)}
        </section>;
      }):<div className="empty">{search?'尚無符合條件的商品':'目前沒有資料。可選擇一趟旅行後新增商品。'}</div>}
    </>}
  </>;
}

function totals(items:Item[]){
  const sums=new Map<string,number>();
  for(const item of items)sums.set(item.currency||'TWD',(sums.get(item.currency||'TWD')||0)+item.price*item.qty);
  return sums.size?[...sums].map(([currency,total])=>money(total,currency)).join('、'):'0';
}

function GroupedView({items,by,onToggle,onEdit}:{items:Item[];by:'recipient'|'store';onToggle:(id:string)=>void;onEdit:(item:Item)=>void}){
  const {data}=useTripin();
  const groups=new Map<string,Item[]>();
  const add=(key:string,item:Item)=>{const list=groups.get(key);if(list)list.push(item);else groups.set(key,[item]);};
  for(const item of items){
    if(by==='recipient')add(item.recipient&&item.recipient!=='自己'?item.recipient:'自己',item);
    else{
      const stores=(item.placeIds||[]).map(id=>data.shoppingPlaces.find(place=>place.id===id)?.name).filter((name):name is string=>Boolean(name));
      if(stores.length)stores.forEach(name=>add(name,item));
      else add(item.place||'未指定店家',item);
    }
  }
  if(!groups.size)return <div className="empty">尚無符合條件的商品</div>;
  return <>{[...groups].map(([key,list])=>{
    const left=list.filter(item=>!item.bought);
    return <section className="scope-group" key={key}>
      <div className="scope-group-head"><h2>{by==='recipient'?'👤 ':'🏬 '}{key}</h2><span className="pill">還差 {left.length} 項 · 共 {list.reduce((sum,item)=>sum+item.qty,0)} 件</span></div>
      {list.map(item=><div className="scope-entry shopping-scope-entry" key={item.id}>
        <div className="shopping-scope-photo"><ProductPhoto item={item}/></div>
        <div><strong>{item.name} × {item.qty}</strong><small>{item.category||'自用'} · {money(item.price*item.qty,item.currency)}</small></div>
        <label><input type="checkbox" checked={item.bought} onChange={()=>onToggle(item.id)}/> 已購</label>
        <button className="btn" onClick={()=>onEdit(item)}>編輯</button>
      </div>)}
      <p className="muted">小計：{totals(list)}</p>
    </section>;
  })}</>;
}
