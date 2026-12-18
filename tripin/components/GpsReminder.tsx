'use client';
// GPS 智慧購物提醒（網頁前景版），由 TRIPIN Beta 的 ShoppingGPS 移植。
// - 只在使用者按下「啟用定位提醒」後才讀取位置，網頁在前景時運作。
// - 位置只在這個瀏覽器記憶體中比對，不上傳、不保存移動軌跡。
// - 同一間店的待購商品合併成一則提醒；離開範圍且超過冷卻時間才會再次提醒。
// - 提醒紀錄（避免重複通知）依帳號分開存在這個瀏覽器。
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import type {Item,ShoppingPlace} from '../lib/types';
import {useTripin} from './TripinShell';

const COOLDOWN=30*60*1000;
export const RADII=[100,150,200,300,500,1000];
type Group={store:ShoppingPlace;items:Item[]};
type Ledger=Record<string,{signature:string;lastAt:number;inside:boolean}>;
type Gps={running:boolean;status:string;start:()=>void;stop:(message?:string)=>void;openSettings:()=>void;openFinder:(item:Item)=>void;groups:Group[];radius:number};
const GpsContext=createContext<Gps|null>(null);
export function useGps(){const value=useContext(GpsContext);if(!value)throw Error('GpsProvider missing');return value;}

export function distance(a:number,b:number,c:number,d:number){const r=Math.PI/180,lat=(c-a)*r,lng=(d-b)*r;const h=Math.sin(lat/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin(lng/2)**2;return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));}
const validCoord=(lat:unknown,lng:unknown)=>lat!==''&&lng!==''&&lat!=null&&lng!=null&&Number.isFinite(Number(lat))&&Number.isFinite(Number(lng))&&Math.abs(Number(lat))<=90&&Math.abs(Number(lng))<=180;

export function storeGroups(places:ShoppingPlace[],items:Item[]):Group[]{
 return places.filter(store=>validCoord(store.lat,store.lng)).map(store=>({store,items:items.filter(item=>item.origin==='shopping'&&!item.bought&&(item.placeIds||[]).includes(store.id))})).filter(group=>group.items.length>0);
}

export function GpsProvider({children}:{children:React.ReactNode}){
 const {data,user,notify}=useTripin();
 const radius=RADII.includes(data.shoppingReminderRadius)?data.shoppingReminderRadius:300;
 const groups=useMemo(()=>storeGroups(data.shoppingPlaces,data.items),[data.shoppingPlaces,data.items]);
 const [running,setRunning]=useState(false),[status,setStatus]=useState('尚未啟用定位');
 const [alerts,setAlerts]=useState<string[]>([]);
 const [dialog,setDialog]=useState<{kind:'settings'}|{kind:'finder';item:Item}|null>(null);
 const watch=useRef<number|null>(null),ledgerKey='tripin-gps-ledger-v1:'+user.id;
 const latest=useRef({groups,radius,running});
 useEffect(()=>{latest.current={groups,radius,running};},[groups,radius,running]);

 const readLedger=useCallback(():Ledger=>{try{const saved=JSON.parse(localStorage.getItem(ledgerKey)||'{}');return saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{};}catch{return {};}},[ledgerKey]);
 const clear=()=>{if(watch.current!==null){navigator.geolocation?.clearWatch(watch.current);watch.current=null;}};
 const stop=useCallback((message='已停止定位')=>{clear();setRunning(false);setAlerts([]);setStatus(message);},[]);
 useEffect(()=>()=>clear(),[]);
 // signing out / switching account unmounts the provider, which stops the watch above.

 const onPosition=useCallback((pos:GeolocationPosition)=>{
  const {groups:currentGroups,radius:r,running:on}=latest.current;
  if(!on||document.hidden)return;
  const {latitude:lat,longitude:lng,accuracy}=pos.coords;
  if(!validCoord(lat,lng)||!Number.isFinite(accuracy)||accuracy<0||accuracy>Math.max(100,r/2)||Math.abs(Date.now()-pos.timestamp)>60000){setStatus('定位精度不足或位置已過期，等待新的 GPS 位置…');return;}
  setStatus(`定位中 · 精度約 ${Math.round(accuracy)} 公尺 · 提醒距離 ${r} 公尺`);
  const ledger=readLedger(),entering:Group[]=[],leaving:string[]=[];
  for(const g of currentGroups){
   const id=g.store.id,signature=`${g.store.lat},${g.store.lng},${r}`,d=distance(lat,lng,g.store.lat,g.store.lng);
   const old=ledger[id]&&typeof ledger[id]==='object'?ledger[id]:undefined;
   const state=old&&old.signature===signature?{...old}:{signature,lastAt:old?.lastAt||0,inside:false};
   if(d>r+100){state.inside=false;leaving.push(id);}
   else if(d<=r&&!state.inside&&(!state.lastAt||Date.now()-state.lastAt>=COOLDOWN)){state.inside=true;state.lastAt=Date.now();entering.push(g);}
   ledger[id]=state;
  }
  try{localStorage.setItem(ledgerKey,JSON.stringify(ledger));}catch{stop('無法儲存提醒紀錄，定位已停止；請釋放瀏覽器空間後重試。');return;}
  if(leaving.length||entering.length)setAlerts(previous=>[...previous.filter(id=>!leaving.includes(id)),...entering.map(g=>g.store.id).filter(id=>!previous.includes(id))]);
  for(const g of entering){
   if('Notification' in window&&Notification.permission==='granted'){
    try{new Notification(`你附近有 ${g.items.length} 項尚未購買的商品`,{body:`${g.store.name}：`+g.items.map(x=>`${x.name} × ${Math.max(1,Number(x.qty)||1)}`).join('、'),tag:'tripin-shop-'+g.store.id});}catch{/* in-page alert still shows */}
   }
  }
 },[ledgerKey,readLedger,stop]);

 const start=useCallback(()=>{
  if(!window.isSecureContext){setStatus('定位需要 HTTPS，請從安全網址開啟。');return;}
  if(!navigator.geolocation){setStatus('此瀏覽器不支援 GPS 定位。');return;}
  if(!latest.current.groups.length){setStatus('請先新增店家位置，並把至少一項未購買商品連結到該店家。');return;}
  if(watch.current!==null)return;
  setRunning(true);latest.current.running=true;setStatus('正在取得 GPS 位置…');
  try{watch.current=navigator.geolocation.watchPosition(onPosition,error=>{if(error.code===1)stop('定位權限遭拒，請在瀏覽器網站設定允許位置後重試。');else setStatus(error.code===3?'定位逾時，正在等待下一次位置…':'暫時無法取得位置，等待 GPS 恢復…');},{enableHighAccuracy:true,maximumAge:10000,timeout:20000});}
  catch{stop('無法啟動定位，請確認瀏覽器位置權限。');}
 },[onPosition,stop]);

 const shown=alerts.map(id=>groups.find(g=>g.store.id===id)).filter((g):g is Group=>Boolean(g));
 const value:Gps={running,status,start,stop,groups,radius,openSettings:()=>setDialog({kind:'settings'}),openFinder:item=>setDialog({kind:'finder',item})};
 return <GpsContext.Provider value={value}>
  {children}
  {shown.length>0&&<div className="gps-global-alerts" aria-live="polite">{shown.map(g=><article className="gps-alert" key={g.store.id}>
   <strong>你附近有 {g.items.length} 項尚未購買的商品</strong><small>{g.store.name}</small>
   <ul>{g.items.map(x=><li key={x.id}>{x.name} × {Math.max(1,Number(x.qty)||1)}{x.category?`（${x.category==='託買'&&x.recipient?x.recipient+'託買':x.category}）`:''}</li>)}</ul>
   <button className="btn" onClick={()=>setAlerts(previous=>previous.filter(id=>id!==g.store.id))}>知道了</button>
  </article>)}</div>}
  {dialog?.kind==='settings'&&<GpsSettings onClose={()=>setDialog(null)} notify={notify}/>}
  {dialog?.kind==='finder'&&<StoreFinder item={dialog.item} onClose={()=>setDialog(null)}/>}
 </GpsContext.Provider>;
}

export function GpsPanel(){
 const gps=useGps();
 return <section className="gps-panel" aria-label="GPS 購物提醒">
  <div className="gps-line">
   <div className="gps-text"><h2>📍 靠近店家提醒</h2><p className="gps-status" role="status">{gps.status}{gps.groups.length?` · ${gps.groups.length} 家店有待購`:''}</p></div>
   <div className="gps-actions">
    {gps.running?<button className="btn" onClick={()=>gps.stop()}>停止</button>:<button className="btn primary" onClick={gps.start}>啟用</button>}
    <button className="btn" onClick={gps.openSettings} aria-label="提醒設定與店家">設定</button>
   </div>
  </div>
  <details className="gps-help"><summary>怎麼用？</summary>
   <p>先在「設定」新增分店位置，再編輯商品選擇可購買的店家（可選多家）。走到 {gps.radius} 公尺內會提醒；離開範圍且距上次提醒滿 30 分鐘才會再提醒。只在旅點開著、在前景時運作，位置不會上傳。</p>
  </details>
 </section>;
}

function GpsSettings({onClose,notify}:{onClose:()=>void;notify:(text:string,error?:boolean)=>void}){
 const {data,savePlace,removePlace,savePreferences}=useTripin();
 const [editing,setEditing]=useState<ShoppingPlace|null>(null),[status,setStatus]=useState(''),[coords,setCoords]=useState<{lat:string;lng:string}>({lat:'',lng:''});
 const radius=RADII.includes(data.shoppingReminderRadius)?data.shoppingReminderRadius:300;
 function edit(place:ShoppingPlace|null){setEditing(place);setCoords(place?{lat:String(place.lat),lng:String(place.lng)}:{lat:'',lng:''});setStatus('');}
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const form=new FormData(event.currentTarget),name=String(form.get('name')||'').trim();
  if(!name||!validCoord(coords.lat,coords.lng)){setStatus('請輸入店家名稱及有效的緯度、經度。');return;}
  const place:ShoppingPlace={id:editing?.id||crypto.randomUUID(),name,lat:Number(coords.lat),lng:Number(coords.lng),address:String(form.get('address')||'')};
  if(await savePlace(place,Boolean(editing)))edit(null);
 }
 function useCurrent(){
  if(!window.isSecureContext||!navigator.geolocation){setStatus('需要 HTTPS 及定位支援。');return;}
  setStatus('正在取得目前位置…');
  navigator.geolocation.getCurrentPosition(pos=>{setCoords({lat:pos.coords.latitude.toFixed(6),lng:pos.coords.longitude.toFixed(6)});setStatus(`已填入目前位置（精度約 ${Math.round(pos.coords.accuracy)} 公尺）。`);},()=>setStatus('無法取得目前位置，請確認定位權限。'),{enableHighAccuracy:true,timeout:15000});
 }
 return <div className="modalwrap" onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
  <div className="modal gps-dialog" role="dialog" aria-modal="true" aria-labelledby="gps-settings-title" onKeyDown={event=>{if(event.key==='Escape')onClose();}}>
   <header><h2 id="gps-settings-title">提醒設定與店家</h2><button className="btn" onClick={onClose} aria-label="關閉">✕</button></header>
   <div className="two">
    <label className="field">提醒距離<select value={radius} onChange={event=>void savePreferences({reminderEnabled:data.reminderEnabled,radius:Number(event.target.value)})}>{RADII.map(r=><option key={r} value={r}>{r} 公尺</option>)}</select></label>
    <div className="field"><span>系統通知</span><button className="btn" type="button" onClick={async()=>{if(!('Notification' in window)){notify('此瀏覽器不支援系統通知，仍會在網頁中顯示提醒。');return;}const result=await Notification.requestPermission();notify(result==='granted'?'已允許系統通知':'未允許系統通知，仍會在網頁中顯示提醒。');}}>允許系統通知</button></div>
   </div>
   <h3>店家位置（{data.shoppingPlaces.length}）</h3>
   {data.shoppingPlaces.length?<ul className="gps-store-list">{data.shoppingPlaces.map(place=><li key={place.id}>
    <div><strong>{place.name}</strong><small>{place.address||`${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`} · 連結 {data.items.filter(item=>(item.placeIds||[]).includes(place.id)).length} 項商品</small></div>
    <span className="actions"><button className="btn" onClick={()=>edit(place)}>編輯</button><button className="btn danger" onClick={()=>void removePlace(place.id)}>刪除</button>
    <a className="btn" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`}>地圖</a></span>
   </li>)}</ul>:<p className="muted">還沒有店家。可在下方新增，或在商品上按「幫我找店家」。</p>}
   <form id="gpsStoreForm" key={editing?.id||'new'} onSubmit={submit}>
    <h3>{editing?'編輯店家':'新增店家'}</h3>
    <label className="field">店家／分店名稱 *<input name="name" maxLength={200} defaultValue={editing?.name} placeholder="例如：唐吉訶德 國際通店"/></label>
    <label className="field">地址（選填）<input name="address" maxLength={500} defaultValue={editing?.address}/></label>
    <div className="two">
     <label className="field">緯度 *<input type="number" step="any" min="-90" max="90" value={coords.lat} onChange={event=>setCoords({...coords,lat:event.target.value})}/></label>
     <label className="field">經度 *<input type="number" step="any" min="-180" max="180" value={coords.lng} onChange={event=>setCoords({...coords,lng:event.target.value})}/></label>
    </div>
    <p className="muted">在 Google 地圖對分店按右鍵即可複製經緯度；人在店門口時也可以直接使用目前位置。</p>
    <div className="actions"><button className="btn" type="button" onClick={useCurrent}>使用目前位置</button><button className="btn primary" type="submit">{editing?'儲存店家':'新增店家'}</button>{editing&&<button className="btn" type="button" onClick={()=>edit(null)}>取消編輯</button>}</div>
    {status&&<p className="notice" role="status">{status}</p>}
   </form>
  </div>
 </div>;
}

function StoreFinder({item,onClose}:{item:Item;onClose:()=>void}){
 const {data,saveItem,savePlace}=useTripin();
 const trip=data.trips.find(t=>t.id===item.trip);
 const [product,setProduct]=useState(item.name||''),[destination,setDestination]=useState([trip?.city||item.city,trip?.country||item.country].filter(Boolean).join(' '));
 const [store,setStore]=useState({id:'',name:'',lat:'',lng:''}),[status,setStatus]=useState('');
 async function link(){
  let placeId=store.id;
  if(!placeId){
   if(!store.name.trim()||!validCoord(store.lat,store.lng)){setStatus('請輸入分店名稱及有效的緯度、經度，或選擇已儲存分店。');return;}
   placeId=crypto.randomUUID();
   if(!await savePlace({id:placeId,name:store.name.trim(),lat:Number(store.lat),lng:Number(store.lng)},false))return;
  }
  const placeIds=[...new Set([...(item.placeIds||[]),placeId])];
  if(await saveItem({...item,placeIds},true,item))setStatus('已連結。啟用 GPS 提醒後，靠近這家店會提醒未購商品。');
 }
 return <div className="modalwrap" onClick={event=>{if(event.target===event.currentTarget)onClose();}}>
  <section className="modal" role="dialog" aria-modal="true" aria-label="幫我找店家" onKeyDown={event=>{if(event.key==='Escape')onClose();}}>
   <header><h2>幫我找店家</h2><button type="button" className="btn" onClick={onClose}>關閉</button></header>
   <p className="muted">按下搜尋後才會開啟 Google 地圖。結果是可能販售的店家，不代表有現貨。</p>
   <label className="field">商品名稱<input value={product} maxLength={150} onChange={event=>setProduct(event.target.value)}/></label>
   <label className="field">目的地（國家／城市）<input value={destination} maxLength={150} onChange={event=>setDestination(event.target.value)}/></label>
   <div className="actions"><button className="btn primary" type="button" onClick={()=>{if(!product.trim())return;window.open('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([product,destination,'哪裡買'].filter(Boolean).join(' ')),'_blank','noopener,noreferrer');}}>使用 Google 地圖找店家</button></div>
   <hr/><h3>選好分店後，建立 GPS 提醒</h3>
   <label className="field">選擇已儲存分店<select value={store.id} onChange={event=>setStore({...store,id:event.target.value})}><option value="">新增分店</option>{data.shoppingPlaces.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   {!store.id&&<><label className="field">分店名稱<input maxLength={200} value={store.name} onChange={event=>setStore({...store,name:event.target.value})} placeholder="例如：御菓子御殿 國際通店"/></label>
   <div className="two"><label className="field">緯度<input type="number" step="any" value={store.lat} onChange={event=>setStore({...store,lat:event.target.value})}/></label><label className="field">經度<input type="number" step="any" value={store.lng} onChange={event=>setStore({...store,lng:event.target.value})}/></label></div></>}
   <div className="actions"><button className="btn primary" type="button" onClick={()=>void link()}>儲存並連結 GPS 提醒</button></div>
   {status&&<p className="notice" role="status">{status}</p>}
  </section>
 </div>;
}
