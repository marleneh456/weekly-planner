/* Weekly Planner adapter for the shared private-repository sync engine. */
(() => {
'use strict';
const copy=value=>JSON.parse(JSON.stringify(value));
const get=id=>document.getElementById(id);
let snapshotCache=null, lastEdit=0, composing=false;
const relevant=day=>!!(day.text||day.html||(day.images||[]).length||(day.ink||[]).length);
function toEntries(source){
 const entries={};
 for(const [date,days] of Object.entries(source.weeks)){
  if(!days.some(relevant))continue; // visiting an empty week is not a content edit
  entries[date]={activeTabId:'day-0',pages:days.map((day,i)=>({id:'day-'+i,sheetIndex:0,sheets:[day]}))};
 }
 return {entries};
}
function fromEntries(data){
 if(!data||!data.entries||typeof data.entries!=='object'||Array.isArray(data.entries))throw Error('Invalid planner snapshot.');
 const weeks={};
 for(const [date,v] of Object.entries(data.entries)){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!v||!Array.isArray(v.pages)||v.pages.length!==8||
   v.pages.some((p,i)=>!p||p.id!=='day-'+i||!Array.isArray(p.sheets)||p.sheets.length!==1))throw Error('Invalid planner week.');
  weeks[date]=v.pages.map(p=>p.sheets[0]);
 }
 const value={weekStart:0,weeks};
 if(!validBackup(value))throw Error('Invalid planner data.');
 return value;
}
function captureData(){
 if(snapshotCache?.revision===plannerRevision)return snapshotCache.data;
 const data=toEntries(copy(app));
 snapshotCache={revision:plannerRevision,data};return data;
}
document.addEventListener('input',e=>{if(e.target.closest?.('main'))lastEdit=Date.now();},true);
document.addEventListener('compositionstart',e=>{if(e.target.closest?.('.note'))composing=true;});
document.addEventListener('compositionend',()=>{composing=false;lastEdit=Date.now();});
window.syncAdapter={
 id:'weekly-planner',
 placeholder:()=>({text:'',html:'',images:[],ink:[]}),
 validate:fromEntries,
 empty:data=>Object.keys(data.entries).length===0,
 async capture({allowUnsaved=false}={}){
  await plannerReady;
  if(imageImports||composing||syncApplying)throw Error('Finish the current edit or image import before syncing.');
  if(saveTimer!==null)await saveNow();else await pending;
  if(saveError&&!allowUnsaved)throw Error('Local save failed. Download a backup or retry local save before syncing.');
  return {data:captureData(),revision:plannerRevision,unsavedState:!!saveError};
 },
 async unchanged(s){
  if(imageImports||composing||syncApplying)return false;
  if(saveTimer!==null)await saveNow();else await pending;
  return (!saveError||s.unsavedState)&&s.revision===plannerRevision;
 },
 async backupSnapshot(){await plannerReady;return toEntries(copy(app));},
 fromBackup(value){
  if(value?.version===1&&value.app==='weekly-planner'){fromEntries(value.data);return value.data;}
  if(!validBackup(value))throw Error('This is not a valid Weekly Planner backup.');
  return toEntries(migrateWeeks(value));
 },
 toBackup:fromEntries,
 interacting(){return !!window.plannerClipboard?.selecting||syncApplying||imageImports>0||composing||Date.now()-lastEdit<3000||!!get('drawing-dialog').open;},
 async apply(data,expected){
  const next=normalizeStoredAngles(copy(fromEntries(data)));
  if(imageImports||composing||get('drawing-dialog').open)throw Error('Finish the current edit first.');
  if(!await this.unchanged(expected))throw Error('Planner changed during download. Try again.');
  // Commit before replacing visible data. A failed write leaves the old planner in place.
  syncApplying=true;
  const main=document.querySelector('main'),header=document.querySelector('.app-header');
  main.inert=true;header.inert=true;
  try{
   if(db)await writeDB(next);else localStorage.setItem(STORAGE,JSON.stringify(next));
   app=next;plannerRevision++;snapshotCache=null;saveError=null;
   inkHistory={};inkRedoHistory={};currentSelection=null;inkSelected=null;annotating=false;objectOverlayPreview=null;
   render();status('✓ Saved on this device');
  }finally{syncApplying=false;main.inert=false;header.inert=false;}
 }
};

// Storage Manager: actual serialized app content and browser-origin estimates.
const dialog=document.createElement('dialog');dialog.id='storage-dialog';
dialog.innerHTML=`<div class="ds-head"><h2>Storage Manager</h2><button id="sm-close" aria-label="Close">×</button></div><p id="sm-method">Loading…</p><p id="sm-book"></p><p id="sm-quota"></p><progress id="sm-progress" max="100" value="0" hidden></progress><p id="sm-persistent"></p><div class="ds-grid"><button id="sm-refresh">Refresh usage</button><button id="sm-persist">Protect storage</button><button id="sm-backup">Download Local Backup</button><button id="sm-retry">Retry local save</button></div><p id="sm-status" role="status" aria-live="polite"></p><small>Usage and quota are browser estimates for the website origin, including other apps on that origin. Clearing browser data may delete your planner. Keep private backups.</small>`;
document.body.append(dialog);
const units=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GiB':n>=1048576?(n/1048576).toFixed(2)+' MiB':Math.round(n/1024)+' KiB';
async function refresh(){
 try{
  await plannerReady;let bytes=0,count=0,images=0,drawings=0;
  for(const days of Object.values(app.weeks)){if(!days.some(relevant))continue;count++;for(const day of days){bytes+=new Blob([JSON.stringify(day)]).size;images+=(day.images||[]).filter(i=>!i.drawing).length;drawings+=(day.images||[]).filter(i=>i.drawing).length+(day.ink||[]).length;}}
  get('sm-method').textContent='Planner storage: '+(db?'IndexedDB':'localStorage fallback');
  get('sm-book').textContent=count+' populated weeks · '+images+' images · '+drawings+' drawings/annotations · '+units(bytes)+' serialized content';
  const e=await navigator.storage?.estimate?.();
  if(e&&Number.isFinite(e.quota)&&e.quota>0){get('sm-quota').textContent='Browser estimate: '+units(e.usage||0)+' used / '+units(e.quota)+' quota ('+units(Math.max(0,e.quota-(e.usage||0)))+' available)';get('sm-progress').hidden=false;get('sm-progress').value=Math.min(100,100*(e.usage||0)/e.quota);}
  else{get('sm-progress').hidden=true;get('sm-quota').textContent='Browser storage estimate is not available.';}
  const persistent=await navigator.storage?.persisted?.();get('sm-persistent').textContent=persistent?'Persistent storage: granted':'Persistent storage: not granted or unsupported';get('sm-persist').disabled=typeof navigator.storage?.persist!=='function';
 }catch(e){get('sm-status').textContent='Unable to read storage usage: '+e.message;}
}
get('storage-manager').onclick=()=>{dialog.showModal();refresh();};
get('sm-close').onclick=()=>dialog.close();
get('sm-refresh').onclick=refresh;
get('sm-persist').onclick=async()=>{try{const ok=await navigator.storage.persist();get('sm-status').textContent=ok?'Browser granted persistent storage.':'Browser declined persistent storage. Keep backups.';await refresh();}catch{get('sm-status').textContent='Persistent storage request is unavailable.';}};
get('sm-retry').onclick=async()=>{await plannerReady;await saveNow();get('sm-status').textContent=saveError?'Changes remain unsaved. Download a backup.':'Save completed.';await refresh();};
get('sm-backup').onclick=()=>{dialog.close();document.querySelector('.ds-open').click();get('ds-backup').click();};
})();
