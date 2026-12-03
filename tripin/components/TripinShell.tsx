'use client';
/* eslint-disable react-hooks/refs -- the session ref is read only inside event handlers and async callbacks passed through context, never during render. */
// Cloud version of the TRIPIN shell: same navigation and editors as the TRIPIN Beta,
// with data read from / written to Supabase for the signed-in user.
//
// Account isolation (carried over from fix/auth-guest-isolation-stage2):
// - nothing renders until the signed-in user is confirmed;
// - when the user changes or signs out, data is cleared before anything else renders;
// - results of requests started for a previous user are discarded (generation check).
import {createContext,useCallback,useContext,useEffect,useRef,useState} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {createClient} from '@/utils/supabase/client';
import {CloudError,createCloudRepository,emptyData,type CloudRepository} from '../lib/cloud';
import {Data,type Expense,type Info,type Item,type LocalData,type Plan,type ShoppingPlace,type Trip} from '../lib/types';
import {ItemEditor} from './ItemEditor';
import {TripEditor} from './TripEditor';
import {GpsProvider} from './GpsReminder';

type NavPage='home'|'trips'|'library'|'shopping'|'plans'|'wallet'|'info'|'profile';
const navs:[NavPage,string][]=[['home','⌂ 首頁'],['trips','✈ 我的旅行'],['library','♡ 收藏庫'],['shopping','▣ 購物清單'],['plans','▤ 行程規劃'],['wallet','◈ 旅行錢包'],['info','⌁ 旅行資訊'],['profile','♙ 個人中心']];

type ContextValue={
 data:LocalData;user:{id:string;email:string};
 reload:()=>Promise<void>;signOut:()=>Promise<void>;
 saveTrip:(trip:Trip)=>Promise<boolean>;removeTrip:(id:string)=>Promise<void>;openTrip:(trip?:Trip)=>void;
 openItem:(item?:Item,defaultTrip?:string)=>void;saveItem:(item:Item,editing:boolean,previous?:Item)=>Promise<boolean>;removeItem:(id:string)=>Promise<void>;toggleItem:(id:string)=>Promise<void>;
 savePlan:(plan:Plan,editing:boolean,sourceCollectionId?:string)=>Promise<boolean>;removePlan:(id:string)=>Promise<void>;reorderPlans:(ids:string[])=>Promise<boolean>;
 saveExpense:(expense:Expense,editing:boolean)=>Promise<boolean>;removeExpense:(id:string)=>Promise<void>;
 saveInfo:(info:Info,editing:boolean)=>Promise<boolean>;removeInfo:(id:string)=>Promise<void>;
 savePlace:(place:ShoppingPlace,editing:boolean)=>Promise<boolean>;removePlace:(id:string)=>Promise<void>;
 savePreferences:(prefs:{reminderEnabled:boolean;radius:number})=>Promise<boolean>;
 exportBackup:()=>string;importBackup:(text:string)=>Promise<boolean>;
 tripFilter:string;setTripFilter:(filter:string)=>void;
 notify:(text:string,error?:boolean)=>void;
 photo:(url:string,title:string)=>void;
};
const Context=createContext<ContextValue|null>(null);
export function useTripin(){const value=useContext(Context);if(!value)throw Error('Tripin provider missing');return value;}

function message(error:unknown){return error instanceof CloudError?error.message:'操作失敗，請檢查網路後再試一次。';}

export function TripinShell({children}:{children:React.ReactNode}){
 const router=useRouter(),path=usePathname();
 const [tripFilter,setTripFilter]=useState('all');
 const [user,setUser]=useState<{id:string;email:string}|null>(null);
 const [data,setData]=useState<LocalData|null>(null),[loadError,setLoadError]=useState('');
 const [toast,setToast]=useState<{text:string;error?:boolean}|null>(null);
 const [editorState,setEditorState]=useState<({trip?:Trip;kind:'trip'}|{item?:Item;defaultTrip?:string;kind:'item'})&{path:string}|null>(null),[lightbox,setLightbox]=useState<{url:string;title:string}|null>(null);
 // 可變的工作階段狀態（目前帳號的資料存取與請求世代），只在事件處理與 effect 中讀寫，不參與畫面渲染
 const session=useRef({repo:null as CloudRepository|null,generation:0,userId:undefined as string|null|undefined,photoFocus:null as HTMLElement|null}).current;
 // 換頁時自動關閉編輯視窗：只顯示在開啟它的那一頁
 const editor=editorState&&editorState.path===path?editorState:null;
 const setEditor=(next:{trip?:Trip;kind:'trip'}|{item?:Item;defaultTrip?:string;kind:'item'}|null)=>setEditorState(next?{...next,path}:null);
 const photoButton=useRef<HTMLButtonElement>(null);

 const load=useCallback(async()=>{
  const r=session.repo,gen=session.generation;if(!r)return;
  try{const next=await r.load();if(gen!==session.generation)return;setData(next);setLoadError('');}
  catch(error){if(gen!==session.generation)return;setLoadError(message(error));setData(previous=>previous||emptyData());}
 },[]);

 useEffect(()=>{
  const db=createClient();
  let alive=true;
  function adopt(id:string|null,email:string){
   if(!alive)return;
   if(id===session.userId)return;
   session.generation+=1;session.userId=id;setData(null);setEditorState(null);setLightbox(null);
   if(!id){session.repo=null;setUser(null);router.replace('/login?next='+encodeURIComponent(window.location.pathname+window.location.search));return;}
   session.repo=createCloudRepository(db,id);setUser({id,email});void load();
  }
  db.auth.getUser().then(({data:{user:u}})=>adopt(u?.id??null,u?.email??''));
  const {data:sub}=db.auth.onAuthStateChange((_event,session)=>adopt(session?.user.id??null,session?.user.email??''));
  return()=>{alive=false;sub.subscription.unsubscribe();};
 },[load,router]);

 useEffect(()=>{if(!toast)return;const t=window.setTimeout(()=>setToast(null),toast.error?6000:3000);return()=>window.clearTimeout(t);},[toast]);
 useEffect(()=>{if(!lightbox)return;document.body.classList.add('photo-open');photoButton.current?.focus();const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setLightbox(null);};window.addEventListener('keydown',key);return()=>{document.body.classList.remove('photo-open');window.removeEventListener('keydown',key);session.photoFocus?.focus();};},[lightbox]);

 const notify=(text:string,error=false)=>setToast({text,error});
 async function run(action:(r:CloudRepository)=>Promise<string|void>,done?:string){
  const r=session.repo,gen=session.generation;if(!r)return false;
  try{const result=await action(r);if(gen!==session.generation)return false;await load();const text=typeof result==='string'?result:done;if(text)notify(text);return true;}
  catch(error){if(gen===session.generation){notify(message(error),true);await load();}return false;}
 }
 const find=(id:string)=>data?.items.find(item=>item.id===id);

 async function removeTrip(id:string){if(!window.confirm('確定刪除這趟旅行？\n這趟的購物清單、行程、支出與旅行資訊會一併刪除；收藏庫的收藏不受影響。'))return;if(await run(r=>r.removeTrip(id),'已刪除旅行')&&path===('/trips/'+encodeURIComponent(id)))router.push('/trips');}
 async function removeItem(id:string){const item=find(id);if(!item||!window.confirm(item.origin==='shopping'?'確定從購物清單刪除這項商品？':'確定刪除這筆收藏？已加入旅行的商品不受影響。'))return;await run(r=>r.removeItem(item),'已刪除');}
 async function toggleItem(id:string){const item=find(id);if(item?.origin!=='shopping')return;
  // 先在畫面上切換（旅途中勾選要即時），儲存失敗時 run() 會重新讀取還原
  setData(previous=>previous&&{...previous,items:previous.items.map(x=>x.id===id?{...x,bought:!x.bought}:x)});
  await run(r=>r.toggleItem(item));}
 const confirmRun=(text:string,action:(r:CloudRepository)=>Promise<void>,done:string)=>async()=>{if(window.confirm(text))await run(action,done);};

 async function signOut(){session.generation+=1;setData(null);await createClient().auth.signOut();router.replace('/login');}

 const active=path==='/'?'home':path==='/trips'||path.startsWith('/trips/')?'trips':path==='/library'?'library':path==='/shopping'?'shopping':path==='/plans'?'plans':path==='/wallet'?'wallet':path==='/info'?'info':path==='/profile'?'profile':'';
 function navigate(page:NavPage){setEditor(null);router.push(page==='home'?'/':'/'+page);}
 const navButton=([page,label]:[NavPage,string],mobile=false)=><button key={page} className={active===page?'active':''} aria-label={mobile?label:undefined} aria-current={active===page?'page':undefined} onClick={()=>navigate(page)}>{label}</button>;

 const value:ContextValue|null=data&&user?{
  data,user,reload:load,signOut,
  saveTrip:trip=>run(r=>r.saveTrip(trip,data.trips.some(t=>t.id===trip.id)),'已儲存旅行'),
  removeTrip,openTrip:trip=>setEditor({trip,kind:'trip'}),
  openItem:(item,defaultTrip)=>setEditor({item,defaultTrip,kind:'item'}),
  saveItem:(item,editing,previous)=>run(r=>r.saveItem(item,editing,previous)),
  removeItem,toggleItem,
  savePlan:(plan,editing,source)=>run(r=>r.savePlan(plan,editing,source),editing?'已更新行程':'已新增行程'),
  removePlan:id=>confirmRun('確定刪除這個行程？',r=>r.removePlan(id),'已刪除行程')(),
  reorderPlans:ids=>run(r=>r.reorderPlans(ids)),
  saveExpense:(expense,editing)=>run(r=>r.saveExpense(expense,editing),editing?'已更新支出':'已新增支出'),
  removeExpense:id=>confirmRun('確定刪除這筆支出？',r=>r.removeExpense(id),'已刪除支出')(),
  saveInfo:(info,editing)=>run(r=>r.saveInfo(info,editing),editing?'已更新':'已新增'),
  removeInfo:id=>confirmRun('確定刪除這筆旅行資訊？',r=>r.removeInfo(id),'已刪除')(),
  savePlace:(place,editing)=>run(r=>r.savePlace(place,editing),editing?'已更新店家':'已新增店家'),
  removePlace:id=>confirmRun('確定刪除這家店？商品與這家店的提醒連結會一併移除。',r=>r.removePlace(id),'已刪除店家')(),
  savePreferences:prefs=>run(r=>r.savePreferences(prefs),'已儲存提醒設定'),
  exportBackup:()=>{const d=data;return JSON.stringify({app:'tripin-cloud-export',version:1,exportedAt:new Date().toISOString(),trips:d.trips.map(({cover:_cover,...t})=>t),items:d.items.map(({image:_image,...i})=>i),plans:d.plans,expenses:d.expenses,info:d.info,shoppingPlaces:d.shoppingPlaces,shoppingReminderRadius:d.shoppingReminderRadius},null,2);},
  importBackup:async text=>{let parsed;try{parsed=Data.normalizeBackup(JSON.parse(text));}catch{notify('檔案格式不正確，請選擇旅點 TRIPIN 匯出的備份 JSON。',true);return false;}
   const total=parsed.trips.length+parsed.items.length+parsed.plans.length+parsed.expenses.length+parsed.info.length;
   if(!window.confirm(`將匯入 ${parsed.trips.length} 趟旅行與共 ${total} 筆資料，全部新增到你的帳號，不會覆蓋或刪除現有資料。確定匯入？`))return false;
   return run(async r=>{const c=await r.importBackup(parsed as Parameters<CloudRepository['importBackup']>[0]);return `匯入完成：旅行 ${c.trips}、收藏 ${c.collections}、購物 ${c.shopping}、行程 ${c.plans}、支出 ${c.expenses}、資訊 ${c.info}、店家 ${c.places}`+(c.skipped?`；略過 ${c.skipped} 筆（沒有日期或旅行）`:'');});},
  tripFilter,setTripFilter,notify,
  photo:(url,title)=>{session.photoFocus=document.activeElement as HTMLElement;setLightbox({url,title});},
 }:null;

 return <div className="tripin-root">
  <aside><div className="brand"><span className="tripin-brand-mark" aria-hidden="true">✦</span>旅點<small>每一站，都不錯過。 · Beta</small></div><nav id="nav">{navs.map(n=>navButton(n))}</nav><div className="notice">Beta 測試版<br/>資料同步在你的帳號，換裝置登入也看得到。</div>{user&&<button className="beta-logout" onClick={()=>void signOut()}>↪ 登出</button>}</aside>
  <main id="app">{!value?<div className="notice" role="status">{user?'正在讀取雲端資料…':'正在確認登入狀態…'}</div>:<Context.Provider value={value}>{loadError&&<div className="notice" role="alert">{loadError} <button className="btn" onClick={()=>void load()}>重新讀取</button></div>}<GpsProvider key={user?.id}>{children}</GpsProvider></Context.Provider>}</main>
  <button id="mobileProfile" type="button" onClick={()=>navigate('profile')} aria-label="個人中心">♙</button>
  <div className="bottom" id="bottom">{[navs[0],navs[1],navs[3],navs[4],navs[7]].map(n=>navButton(n,true))}</div>
  <div id="overlay">{value&&editor?.kind==='trip'&&<TripEditor trip={editor.trip} onSave={value.saveTrip} onClose={()=>setEditor(null)}/>}
   {value&&editor?.kind==='item'&&<ItemEditor item={editor.item} defaultTrip={editor.defaultTrip} data={value.data} onSave={value.saveItem} onClose={()=>setEditor(null)}/>}
  </div>
  {toast&&<div className={'tripin-toast'+(toast.error?' error':'')} role={toast.error?'alert':'status'}>{toast.text}</div>}
  {user&&<button type="button" className="feedback-fab" id="feedbackFab" onClick={()=>router.push('/feedback')}>✎ 隨時回饋</button>}
  {lightbox&&<div id="photoLightbox" className="photo-lightbox" onClick={event=>{if(event.target===event.currentTarget)setLightbox(null);}}><div className="photo-lightbox-inner" role="dialog" aria-modal="true" aria-label="放大照片"><button ref={photoButton} id="photoClose" type="button" onClick={()=>setLightbox(null)} aria-label="關閉放大照片">✕</button><img id="photoLarge" src={lightbox.url} alt={lightbox.title}/><div id="photoCaption">{lightbox.title}</div></div></div>}
 </div>;
}
