"use strict";
const $=id=>document.getElementById(id);
const names=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","TOP PRIORITIES"];
const colors=["#ffdf5b","#9fcddd","#e2a5ef","#a6a6a6","#b99cf0","#bceba7","#84d752","#376a9f"];
const STORAGE="weekly-planner-star-v1";
let activeNote=null, noteRange=null, colorPickerRange=null;
let syncApplying=false, saveError=null, plannerRevision=0, imageImports=0;
let app={weekStart:0,weeks:{}}, db=null, active="", currentSelection=null, uploadTarget=null, saveTimer=null, pending=Promise.resolve(), loadFinished=false;
const pad=n=>String(n).padStart(2,"0");
function key(d){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());}
function parseDate(s){const [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d);}
function addDays(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x;}
function sunday(d){return addDays(d,-d.getDay());}
function short(d){return (d.getMonth()+1)+"/"+d.getDate();}
function blank(){return names.map(()=>({text:"",html:"",images:[],ink:[]}));}
function week(){return app.weeks[active]||(app.weeks[active]=blank());}
// Sunday-based numbering: the week containing January 1 is week 1.
function weekNum(d){const year=addDays(d,6).getFullYear(), first=sunday(new Date(year,0,1));const utc=v=>Date.UTC(v.getFullYear(),v.getMonth(),v.getDate());return 1+Math.round((utc(d)-utc(first))/604800000);}
function normalizeStoredAngles(source){
 for(const entries of Object.values(source.weeks))for(const day of entries){
  for(const item of [...(day.images||[]),...(day.ink||[])])if(item.rotation!==undefined)item.rotation=normalizeAngle(item.rotation);
 }
 return source;
}
function migrateWeeks(source){
 if(source.weekStart===0)return normalizeStoredAngles(source);
 const result={weekStart:0,weeks:{}};
 function target(date){const k=key(sunday(date));return result.weeks[k]||(result.weeks[k]=blank());}
 for(const [oldKey,entries] of Object.entries(source.weeks)){
  const mondayDate=parseDate(oldKey);
  for(let i=0;i<7;i++){const date=addDays(mondayDate,i);target(date)[date.getDay()]=entries[i];}
  // Keep weekly priorities with the week containing the former Monday.
  target(mondayDate)[7]=entries[7];
 }
 return normalizeStoredAngles(result);
}
function status(msg){$("status").textContent=msg;}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(STORAGE,1);r.onupgradeneeded=()=>r.result.createObjectStore("data");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function readDB(){return new Promise((resolve,reject)=>{const t=db.transaction("data").objectStore("data").get("planner");t.onsuccess=()=>resolve(t.result);t.onerror=()=>reject(t.error);});}
function writeDB(value){return new Promise((resolve,reject)=>{const t=db.transaction("data","readwrite");t.objectStore("data").put(value,"planner");t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
function saveNow(){
 clearTimeout(saveTimer);saveTimer=null;if(!loadFinished||syncApplying)return pending;
 plannerRevision++;
 const snapshot=JSON.parse(JSON.stringify(app));status("Saving…");
 pending=pending.catch(()=>{}).then(async()=>{try{if(db)await writeDB(snapshot);else localStorage.setItem(STORAGE,JSON.stringify(snapshot));saveError=null;status("✓ Saved on this device");}catch(e){saveError=e;status("Not saved — use Backup");console.error(e);}});
 return pending;
}
function scheduleSave(){plannerRevision++;status("Saving…");clearTimeout(saveTimer);saveTimer=setTimeout(saveNow,180);}
function setWeek(date){saveNow();active=key(sunday(date));currentSelection=null;render();}
// Only allow basic formatting used by this planner. Never insert untrusted backup HTML directly.
function safeNoteHTML(html){
 const template=document.createElement("template");template.innerHTML=html;
 const output=document.createElement("div");
 const allowed=new Set(["B","STRONG","I","EM","S","STRIKE","DEL","UL","OL","LI","DIV","P","BR","SPAN","U","BLOCKQUOTE","FONT","MARK","SUB","SUP"]);
 function appendSafe(node,parent){
  if(node.nodeType===3){parent.append(document.createTextNode(node.textContent));return;}
  if(node.nodeType!==1||["SCRIPT","STYLE","IFRAME","OBJECT","EMBED","SVG","MATH","TEMPLATE"].includes(node.tagName))return;
  if(!allowed.has(node.tagName)){for(const child of node.childNodes)appendSafe(child,parent);return;}
  const el=document.createElement(node.tagName==="FONT"?"span":node.tagName.toLowerCase());
  if(node.style){
   const weight=node.style.fontWeight, italic=node.style.fontStyle, deco=node.style.textDecorationLine||node.style.textDecoration;
   if(weight==="bold"||weight==="normal"||/^[1-9]00$/.test(weight))el.style.fontWeight=weight;
   if(italic==="italic"||italic==="normal")el.style.fontStyle=italic;
   if(/^(none|line-through|underline|underline line-through|line-through underline)$/.test(deco))el.style.textDecorationLine=deco;
   // Preserve safe rich-text styles on clipboard imports and subsequent saves.
   const color=node.style.color||node.getAttribute("color")||"";
   const background=node.style.backgroundColor;
   const safeColor=v=>v&&!/url\s*\(|var\s*\(|[;{}]/i.test(v)&&CSS.supports("color",v);
   if(safeColor(color))el.style.color=color;
   if(safeColor(background))el.style.backgroundColor=background;
   const family=node.style.fontFamily||node.getAttribute("face")||"";
   if(family.length<=180&&/^[\w\s,.'"\-]+$/.test(family))el.style.fontFamily=family;
   let size=node.style.fontSize;
   if(!size&&node.tagName==="FONT"){const n=Number(node.getAttribute("size"));if(n>=1&&n<=7)size=["","10px","13px","16px","18px","24px","32px","48px"][n];}
   if(/^(?:\d+(?:\.\d+)?)(?:px|pt|em|rem|%)$/.test(size)&&parseFloat(size)>0&&parseFloat(size)<=(size.endsWith("%")?500:/(?:em|rem)$/.test(size)?6:120))el.style.fontSize=size;
   else if(/^(?:xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/.test(size))el.style.fontSize=size;
   if(/^(?:left|right|center|justify|start|end)$/.test(node.style.textAlign))el.style.textAlign=node.style.textAlign;
   const listStyle=node.style.listStyleType;
   if(/^(?:disc|circle|square|decimal|decimal-leading-zero|lower-alpha|upper-alpha|lower-roman|upper-roman|none)$/.test(listStyle))el.style.listStyleType=listStyle;
   if(/^(?:pre|pre-wrap|break-spaces|normal)$/.test(node.style.whiteSpace))el.style.whiteSpace=node.style.whiteSpace;
   // Preserve the bounded text placement offsets used when copying a
   // highlighted passage to a previously empty day box.
   for(const [property,max] of [["paddingTop",800],["paddingLeft",400]]){
    const value=node.style[property];
    if(/^\d+(?:\.\d+)?px$/.test(value)&&parseFloat(value)<=max)el.style[property]=value;
   }
   // Browser indent commands may use blockquote elements or inline left margins.
   // Keep only safe, bounded indentation values in saved notes.
   const margin=node.style.marginLeft||node.style.marginInlineStart;
   if(node.tagName!=="BLOCKQUOTE"&&/^(?:\d+(?:\.\d+)?)(?:px|em|rem|pt)$/.test(margin)&&parseFloat(margin)<=400)el.style.marginLeft=margin;
  }
  if(node.tagName==="OL"&&/^\d+$/.test(node.getAttribute("start")||""))el.setAttribute("start",node.getAttribute("start"));
  if(node.tagName==="LI"&&/^\d+$/.test(node.getAttribute("value")||""))el.setAttribute("value",node.getAttribute("value"));
  // Keep only the supported task states on actual unordered list items.
  if(node.tagName==="LI"&&parent.tagName==="UL"&&["checked","unchecked"].includes(node.dataset.checklist))el.dataset.checklist=node.dataset.checklist;

  for(const child of node.childNodes)appendSafe(child,el);
  parent.append(el);
 }
 for(const child of template.content.childNodes)appendSafe(child,output);
 return output.innerHTML;
}
// Keep empty list rows editable and preserve their spacing, but hide their
// marker until they contain visible text. Ignore nested lists when deciding
// whether the parent row itself is empty.
function updateEmptyListMarkers(note){
 function firstOwnText(node){
  for(const child of node.childNodes){
   if(child.nodeType===Node.TEXT_NODE&&/[^\s\u200B-\u200D\u2060\uFEFF]/.test(child.nodeValue))return child;
   if(child.nodeType===Node.ELEMENT_NODE&&!["UL","OL"].includes(child.tagName)){
    const first=firstOwnText(child);if(first)return first;
   }
  }
  return null;
 }
 for(const item of note.querySelectorAll("li")){
  const first=firstOwnText(item);
  item.classList.toggle("note-empty-list-item",!first);
  if(item.hasAttribute("data-checklist")&&item.parentElement?.tagName!=="UL")item.removeAttribute("data-checklist");
  // All list marker types follow the first visible text color, including
  // individually colored spans. Reset each LI independently for nested lists.
  if(first&&note.isConnected){
   const color=getComputedStyle(first.parentElement).color;
   if(item.style.getPropertyValue("--note-list-marker-color")!==color)item.style.setProperty("--note-list-marker-color",color);
  }else item.style.removeProperty("--note-list-marker-color");
  if(!first&&item.dataset.checklist==="checked")item.dataset.checklist="unchecked";
 }
}
const noteListCommands=new Set(["insertUnorderedList","insertOrderedList","insertChecklist"]);
function noteListSelection(note,range){
 const items=new Set();let plain=false;
 if(!range||!note.contains(range.startContainer)||!note.contains(range.endContainer))return {items:[],plain:true};
 const owner=node=>(node.nodeType===1?node:node.parentElement)?.closest("li");
 if(range.collapsed){const item=owner(range.startContainer);return {items:item?[item]:[],plain:!item};}
 const root=range.commonAncestorContainer;
 if(root.nodeType===3){const item=owner(root);return {items:item?[item]:[],plain:!item};}
 // A nested selection must not change its enclosing (unselected) task.
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walk.nextNode()){
  const node=walk.currentNode;if(!node.length||!range.intersectsNode(node))continue;
  const start=range.startContainer===node?range.startOffset:0,end=range.endContainer===node?range.endOffset:node.length;
  if(end<=start)continue;
  const item=owner(node);if(item)items.add(item);else if(node.data.slice(start,end).trim())plain=true;
 }
 for(const item of root.querySelectorAll?.("li.note-empty-list-item")||[]){
  if(range.intersectsNode(item)&&!item.querySelector("ul,ol"))items.add(item);
 }
 if(!items.size){const item=owner(range.startContainer);if(item)items.add(item);}
 return {items:[...items],plain};
}
function formatNoteList(note,command){
 const selection=getSelection(),range=selection.rangeCount?selection.getRangeAt(0):null;
 const {items,plain}=noteListSelection(note,range);
 const allBullets=!plain&&items.length>0&&items.every(item=>item.parentElement?.tagName==="UL");
 const allChecks=allBullets&&items.every(item=>item.hasAttribute("data-checklist"));
 if(command==="insertChecklist"&&allBullets&&!allChecks){
  items.forEach(item=>{if(!item.hasAttribute("data-checklist"))item.dataset.checklist="unchecked";});
  return true;
 }
 if(command==="insertUnorderedList"&&allBullets&&items.some(item=>item.hasAttribute("data-checklist"))){
  items.forEach(item=>item.removeAttribute("data-checklist"));return true;
 }
 if(command==="insertChecklist"&&allChecks){
  // A second press turns the selected tasks back into ordinary paragraphs,
  // just as a second press of the native bulleted-list button does.
  items.forEach(item=>item.removeAttribute("data-checklist"));
 }
 const native=command==="insertChecklist"?"insertUnorderedList":command;
 const applied=document.execCommand(native,false,null);
 const after=noteListSelection(note,selection.rangeCount?selection.getRangeAt(0):null).items;
 if(command==="insertChecklist"&&!allChecks){
  after.forEach(item=>{if(item.parentElement?.tagName==="UL"&&!item.hasAttribute("data-checklist"))item.dataset.checklist="unchecked";});
 }else if(command!=="insertChecklist"){
  after.forEach(item=>item.removeAttribute("data-checklist"));
 }
 return applied;
}
function toggleNoteCheckbox(note,item){
 if(!loadFinished||syncApplying||!note.isContentEditable||window.plannerClipboard?.selecting||
    note.closest(".planner-grid")?.classList.contains("annotating")||
    !item?.matches("ul>li[data-checklist]:not(.note-empty-list-item)")||!note.contains(item))return false;
 item.dataset.checklist=item.dataset.checklist==="checked"?"unchecked":"checked";
 note.dispatchEvent(new Event("input",{bubbles:true}));return true;
}
// The square lives in the gutter of the first text row, so clicking it
// changes the task rather than selecting or modifying its words.
function noteCheckboxHit(note,e){
 if(!note.isContentEditable||window.plannerClipboard?.selecting)return null;
 const h=e.target.closest?.("li,ul")||note;
 if(!note.contains(h))return null;
 const items=h.matches("li")?[h,...h.querySelectorAll("li[data-checklist]")]:[...h.querySelectorAll("li[data-checklist]")];
 return items.reverse().find(item=>{
  if(!item.matches("ul>li[data-checklist]:not(.note-empty-list-item)"))return false;
  const r=item.getBoundingClientRect(),style=getComputedStyle(item),fs=parseFloat(style.fontSize)||16;
  const lh=parseFloat(style.lineHeight)||fs*1.5;
  return e.clientX>=r.left-Math.max(25,fs*1.65)&&e.clientX<r.left&&e.clientY>=r.top&&e.clientY<r.top+Math.min(lh,r.height);
 })||null;
}
function wireNoteChecklist(note){
 let gesture=null,splitTask=null;
 note.addEventListener("pointerdown",e=>{
  const item=e.isPrimary&&e.button===0?noteCheckboxHit(note,e):null;
  gesture=item?{item,x:e.clientX,y:e.clientY}:null;
  if(gesture&&e.pointerType==="mouse")e.preventDefault();
 },true);
 note.addEventListener("pointermove",e=>{
  if(gesture&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>8)gesture=null;
 },{passive:true});
 note.addEventListener("pointercancel",()=>{gesture=null;});
 note.addEventListener("click",e=>{
  const pressed=gesture;gesture=null;
  if(pressed&&pressed.item===noteCheckboxHit(note,e)&&toggleNoteCheckbox(note,pressed.item)){
   e.preventDefault();e.stopImmediatePropagation();
  }
 },true);
 note.addEventListener("beforeinput",e=>{
  splitTask=null;if(e.inputType!=="insertParagraph")return;
  const selection=getSelection();
  const item=noteListSelection(note,selection.rangeCount?selection.getRangeAt(0):null).items[0];
  if(item?.hasAttribute("data-checklist"))splitTask=item;
 },true);
 note.addEventListener("input",e=>{
  if(e.inputType==="insertParagraph"&&splitTask){
   const selection=getSelection();
   const item=noteListSelection(note,selection.rangeCount?selection.getRangeAt(0):null).items[0];
   if(item?.parentElement?.tagName==="UL")item.dataset.checklist="unchecked";
  }
  splitTask=null;
 },true);
 note.addEventListener("keydown",e=>{
  if(e.key!=="Enter"||!(e.ctrlKey||e.metaKey)||e.shiftKey||e.altKey||e.isComposing)return;
  const selection=getSelection();
  const item=selection.isCollapsed?noteListSelection(note,selection.rangeCount?selection.getRangeAt(0):null).items[0]:null;
  if(toggleNoteCheckbox(note,item)){e.preventDefault();e.stopImmediatePropagation();}
 },true);
}
function captureNoteRange(){
 if(!activeNote)return;
 const selection=getSelection();
 if(selection?.rangeCount&&activeNote.contains(selection.anchorNode)&&activeNote.contains(selection.focusNode)){
  // The native color picker can temporarily collapse the browser selection.
  // Preserve its original range until the picker commits or is dismissed.
  const next=selection.getRangeAt(0).cloneRange();
  if(!next.collapsed||document.activeElement?.id!=="custom-note-color")noteRange=next;
  refreshFormatButtons();
 }
}
function refreshFormatButtons(){
 const state=activeNote?noteListSelection(activeNote,noteRange):{items:[],plain:true};
 const checks=!state.plain&&state.items.length>0&&state.items.every(item=>item.hasAttribute("data-checklist"));
 document.querySelectorAll("[data-format]").forEach(button=>{
  const cmd=button.dataset.format;
  let on=false;try{on=cmd==="insertChecklist"?checks:(cmd==="insertUnorderedList"&&checks)?false:document.queryCommandState(cmd);}catch(_){}
  button.setAttribute("aria-pressed",String(on));
 });
 const hasSelection=!!(activeNote&&noteRange&&!noteRange.collapsed&&activeNote.contains(noteRange.startContainer)&&activeNote.contains(noteRange.endContainer)&&noteRange.toString().length);
 $("text-color").disabled=$("highlight-color").disabled=!hasSelection;
}
function selectNote(note){
 if(note&&inkSelected){inkSelected=null;objectOverlayPreview=null;paintWeekInk();updateInkControls();}
 if(activeNote!==note){closeNoteColorPalette();activeNote=note;noteRange=null;colorPickerRange=null;}
 if(!note){$("text-tools").hidden=true;return;}
 selectImage(null);$("text-day").textContent=names[Number(note.closest(".day-content").dataset.day)]+" text";
 $("text-tools").hidden=false;captureNoteRange();
}
function formatNote(command,value=null,selectedOnly=false,savedRange=noteRange){
 if(!activeNote||!activeNote.isConnected)return false;
 const note=activeNote,selection=getSelection();
 // Capture before focusing: a focus event may replace noteRange with a caret.
 const range=savedRange&&note.contains(savedRange.startContainer)&&note.contains(savedRange.endContainer)?savedRange.cloneRange():null;
 if(selectedOnly&&(!range||range.collapsed||!range.toString().length))return false;
 note.focus({preventScroll:true});
 if(range){
  selection.removeAllRanges();selection.addRange(range);
 }else if(!selection.rangeCount||!note.contains(selection.anchorNode)){
  const r=document.createRange();r.selectNodeContents(note);r.collapse(false);selection.removeAllRanges();selection.addRange(r);
 }
 const colorFormat=command==="hiliteColor"||command==="foreColor";
 let applied=false;
 try{
  document.execCommand("styleWithCSS",false,colorFormat);
  applied=noteListCommands.has(command)?formatNoteList(note,command):document.execCommand(command,false,value);
 }catch(_){}finally{if(colorFormat)try{document.execCommand("styleWithCSS",false,false);}catch(_){}}
 note.dispatchEvent(new Event("input",{bubbles:true}));captureNoteRange();refreshFormatButtons();
 return applied;
}
// Only two toolbar controls. Choosing a swatch or custom color applies
// immediately to the saved text selection, even when a picker takes focus.
const noteColorPalette=$("note-color-palette"), customNoteColor=$("custom-note-color");
const noteColorChoices={foreColor:"#141821",hiliteColor:"#ffff00"};
const noteColorPresets=["#141821","#ffffff","#ff3b30","#ff9500","#ffff00","#65d46e","#00bcd4","#2684ff","#6b46c1","#ec4899","#9b6b43","#808080"];
let noteColorCommand=null,noteColorAnchor=null;
function closeNoteColorPalette(){
 noteColorPalette.hidden=true;
 for(const id of ["text-color","highlight-color"])$(id).setAttribute("aria-expanded","false");
 noteColorAnchor=null;noteColorCommand=null;colorPickerRange=null;
}
function rememberColorSelection(){
 captureNoteRange();
 colorPickerRange=activeNote&&noteRange&&!noteRange.collapsed?{note:activeNote,range:noteRange.cloneRange()}:null;
 return !!colorPickerRange;
}
function moveNoteColorPalette(){
 if(noteColorPalette.hidden||!noteColorAnchor)return;
 const r=noteColorAnchor.getBoundingClientRect(),w=noteColorPalette.offsetWidth,h=noteColorPalette.offsetHeight;
 const left=Math.max(8,Math.min(r.left+(r.width-w)/2,innerWidth-w-8));
 let top=r.top-h-7;
 if(top<8)top=Math.min(innerHeight-h-8,r.bottom+7);
 noteColorPalette.style.left=left+"px";noteColorPalette.style.top=Math.max(8,top)+"px";
}
function applyNotePaletteColor(color){
 const command=noteColorCommand,saved=colorPickerRange;
 if(!command||!saved||saved.note!==activeNote){closeNoteColorPalette();return false;}
 if(/^#[0-9a-f]{6}$/i.test(color)){
  noteColorChoices[command]=color;
  $(command==="foreColor"?"text-color":"highlight-color").style.setProperty("--note-color",color);
 }
 closeNoteColorPalette();
 return formatNote(command,color,true,saved.range);
}
function openNoteColorPalette(anchor,command){
 if(noteColorAnchor===anchor&&!noteColorPalette.hidden){closeNoteColorPalette();return;}
 closeNoteColorPalette();
 if(!rememberColorSelection())return;
 noteColorCommand=command;noteColorAnchor=anchor;
 const isHighlight=command==="hiliteColor", recent=noteColorChoices[command];
 noteColorPalette.setAttribute("aria-label",isHighlight?"Choose highlight color":"Choose text color");
 customNoteColor.value=recent;
 $("clear-highlight").hidden=!isHighlight;
 const colors=[recent,...noteColorPresets.filter(c=>c.toLowerCase()!==recent.toLowerCase())];
 const swatches=$("note-color-swatches");
 swatches.replaceChildren(...colors.map((color,index)=>{
  const b=document.createElement("button");b.type="button";b.className="note-color-swatch";
  b.style.backgroundColor=color;b.title=(index===0?"Last used: ":"")+color;
  b.setAttribute("aria-label",b.title);
  b.addEventListener("pointerdown",e=>e.preventDefault());
  b.addEventListener("click",()=>applyNotePaletteColor(color));return b;
 }));
 anchor.setAttribute("aria-expanded","true");noteColorPalette.hidden=false;moveNoteColorPalette();
}
for(const [id,command] of [["text-color","foreColor"],["highlight-color","hiliteColor"]]){
 const b=$(id);b.style.setProperty("--note-color",noteColorChoices[command]);
 b.addEventListener("pointerdown",e=>e.preventDefault());
 b.addEventListener("mousedown",e=>e.preventDefault());
 b.addEventListener("click",()=>openNoteColorPalette(b,command));
}
customNoteColor.addEventListener("change",()=>applyNotePaletteColor(customNoteColor.value));
$("clear-highlight").addEventListener("pointerdown",e=>e.preventDefault());
$("clear-highlight").addEventListener("click",()=>applyNotePaletteColor("transparent"));
document.addEventListener("pointerdown",e=>{
 if(!noteColorPalette.hidden&&!e.target.closest?.("#note-color-palette,#text-color,#highlight-color"))closeNoteColorPalette();
},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!noteColorPalette.hidden)closeNoteColorPalette();});
window.addEventListener("resize",moveNoteColorPalette);
window.addEventListener("scroll",moveNoteColorPalette,{passive:true,capture:true});
document.addEventListener("selectionchange",captureNoteRange);
document.querySelectorAll("[data-format]").forEach(button=>{
 button.addEventListener("pointerdown",e=>e.preventDefault());
 button.addEventListener("mousedown",e=>e.preventDefault());
 button.addEventListener("click",()=>formatNote(button.dataset.format));
});
$("text-done").onclick=()=>{activeNote?.blur();selectNote(null);};
function handleNoteTab(e,note){
 if(e.key!=="Tab"||e.ctrlKey||e.metaKey||e.altKey||e.isComposing)return;
 e.preventDefault();
 // Native rich-text indent/outdent nests lists and indents the selected blocks,
 // rather than inserting spaces, and preserves the browser's text undo stack.
 selectNote(note);captureNoteRange();
 formatNote(e.shiftKey?"outdent":"indent");
}
function render(){
 window.plannerClipboard?.beforeRender();
 selectNote(null);inkSelected=null;
 const start=parseDate(active), end=addDays(start,6);
 $("week-range").textContent=start.toLocaleDateString("en-US",{month:"short",day:"numeric"})+" – "+end.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"});
 $("week-number").textContent="Week "+weekNum(start);
 $("paper-range").textContent=short(start)+" – "+short(end)+", "+end.getFullYear();
 $("jump").value=active;
 const grid=$("planner");grid.replaceChildren();
 week().forEach((data,i)=>{
  const card=document.createElement("article");card.className="day-card"+(i===7?" priority":"");card.style.backgroundColor=colors[i];card.dataset.day=i;
  const head=document.createElement("div");head.className="day-head";
  const h=document.createElement("h2");h.textContent=names[i];head.append(h);
  if(i<7){const s=document.createElement("span");s.className="day-date";s.textContent=addDays(start,i).toLocaleDateString("en-US",{month:"short",day:"numeric"});head.append(s);}
  const content=document.createElement("div");content.className="day-content";content.dataset.day=i;
  const note=document.createElement("div");note.className="note";note.contentEditable="true";note.setAttribute("role","textbox");note.setAttribute("aria-multiline","true");note.setAttribute("aria-label",names[i]+" notes");note.dataset.placeholder=i===7?"Add your top priorities…":"To do list here…";if(typeof data.html==="string")note.innerHTML=safeNoteHTML(data.html);
  else if(data.text){data.text.split("\n").forEach(line=>{const block=document.createElement("div");if(line)block.textContent=line;else block.append(document.createElement("br"));note.append(block);});}
  updateEmptyListMarkers(note);wireNoteChecklist(note);
  note.addEventListener("input",()=>{updateEmptyListMarkers(note);data.text=note.innerText;data.html=safeNoteHTML(note.innerHTML);scheduleSave();captureNoteRange();});
  note.addEventListener("pointerdown",()=>{colorPickerRange=null;});
  note.addEventListener("focus",()=>selectNote(note));note.addEventListener("click",()=>selectNote(note));note.addEventListener("keyup",captureNoteRange);note.addEventListener("keydown",e=>handleNoteTab(e,note));content.append(note);
  content.addEventListener("dragover",e=>{if(e.dataTransfer.types.includes("Files"))e.preventDefault();});
  content.addEventListener("drop",e=>{e.preventDefault();addFiles(e.dataTransfer.files,active,i);});

  const footer=document.createElement("div");footer.className="card-footer";
  const add=document.createElement("button");add.textContent="+ Image";add.setAttribute("aria-label","Add image to "+names[i]);add.onclick=()=>{uploadTarget={week:active,day:i};$("image-file").click();};
  const task=document.createElement("button");task.textContent="+ Text";task.setAttribute("aria-label","Add text to "+names[i]);task.onclick=()=>{note.focus();const r=document.createRange();r.selectNodeContents(note);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);selectNote(note);captureNoteRange();};
  const drawing=document.createElement("button");drawing.textContent="+ Drawing";drawing.setAttribute("aria-label","Add drawing to "+names[i]);drawing.onclick=()=>openDrawingEditor(i);footer.append(task,add,drawing);card.append(head,content,footer,makeInkLayer(data,i));grid.append(card);updateEmptyListMarkers(note);
 });
 const layer=$("sticker-layer");layer.replaceChildren();
 const pictures=week().flatMap((data,day)=>data.images.map(img=>({img,day})));
 pictures.sort((a,b)=>(a.img.z||0)-(b.img.z||0));
 for(const {img,day} of pictures){const el=makeSticker(img,day);layer.append(el);position(el,img);}
 updateSelection();updateInkControls();
 requestAnimationFrame(()=>{paintWeekInk();layoutStickers();});
 window.plannerClipboard?.afterRender();
}
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
// The sticker layer covers the entire paper. Legacy images retain their original
// date-box coordinates until moved; free placements use an anchor for responsive layout.
function paperFrame(){return $("sticker-layer").getBoundingClientRect();}
function anchorFrame(anchor,frame){
 if(anchor==="paper")return frame;
 return document.querySelector('.day-content[data-day="'+anchor+'"]')?.getBoundingClientRect()||frame;
}
function fitStickerBox(box,frame){
 const fw=Math.max(1,frame.width),fh=Math.max(1,frame.height);
 let w=Math.max(.01,box.w),h=Math.max(.01,box.h);
 const factor=Math.min(1,fw/w,fh/h);w*=factor;h*=factor;
 return {x:clamp(box.x,0,fw-w),y:clamp(box.y,0,fh-h),w,h};
}
function imageGeometry(img,day,frame=paperFrame()){
 if(img.placement){
  const p=img.placement,r=anchorFrame(p.anchor,frame),w=r.width*p.w/100;
  return fitStickerBox({x:r.left-frame.left+r.width*p.x/100,y:r.top-frame.top+r.height*p.y/100,w,h:w/p.aspect},frame);
 }
 const r=anchorFrame(day,frame);
 return fitStickerBox({x:r.left-frame.left+r.width*img.x/100,y:r.top-frame.top+r.height*img.y/100,w:r.width*img.w/100,h:r.height*img.h/100},frame);
}
function placementAnchor(box,frame){
 const x=frame.left+box.x+box.w/2,y=frame.top+box.y+box.h/2;
 for(const card of document.querySelectorAll(".day-card")){
  const r=card.getBoundingClientRect();
  if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)return Number(card.dataset.day);
 }
 return "paper";
}
function setFreePlacement(img,box,frame=paperFrame(),anchor="paper"){
 const b=fitStickerBox(box,frame),r=anchorFrame(anchor,frame);
 if(!r.width||!r.height)return;
 img.placement={anchor,x:(frame.left+b.x-r.left)/r.width*100,y:(frame.top+b.y-r.top)/r.height*100,w:b.w/r.width*100,aspect:b.w/b.h};
}
function pictureSizeValue(img,day){const f=paperFrame();return Math.round(imageGeometry(img,day,f).w/Math.max(1,f.width)*100);}
function nextStickerZ(weekKey=active){
 return 1+Math.max(0,...(app.weeks[weekKey]||[]).flatMap(d=>d.images.map(i=>Number.isFinite(i.z)?i.z:0)));
}
function position(el,img){
 if(!el)return;
 const frame=paperFrame();if(!frame.width||!frame.height)return;
 const b=imageGeometry(img,Number(el.dataset.day),frame);
 el.style.left=b.x/frame.width*100+"%";el.style.top=b.y/frame.height*100+"%";
 el.style.width=b.w/frame.width*100+"%";el.style.height=b.h/frame.height*100+"%";
 el.style.transform="rotate("+(img.rotation||0)+"deg)";el.classList.toggle("behind-text",img.behindText===true);queueObjectOverlay();
}
function layoutStickers(){
 if(!active)return;
 for(const el of $("sticker-layer").children){const img=week()[Number(el.dataset.day)]?.images.find(i=>i.id===el.dataset.id);if(img)position(el,img);}
 if(currentSelection&&selectedData())$("size").value=pictureSizeValue(selectedData(),currentSelection.day);
 queueObjectOverlay();
}
function makeSticker(img,day){
 const el=document.createElement("div");el.className="sticker"+(img.behindText===true?" behind-text":"");el.dataset.id=img.id;el.dataset.day=day;el.tabIndex=0;el.setAttribute("role","button");el.setAttribute("aria-label","Select "+(img.drawing?"drawing":"image"));
 const pic=document.createElement("img");pic.src=img.src;pic.alt=img.name||"Sticker";pic.draggable=false;el.append(pic);
 el.addEventListener("focus",()=>{if(!window.plannerClipboard?.selecting)selectImage({day,id:img.id});});
 el.addEventListener("keydown",e=>{if(e.key==="Delete"||e.key==="Backspace"){e.preventDefault();selectImage({day,id:img.id});removeSelected();}else if(e.key==="Enter"){selectImage({day,id:img.id});}});
 el.addEventListener("pointerdown",e=>beginStickerDrag(e,el,img,day));return el;
}
function beginStickerDrag(e,el,img,day,handle=el){
  if(e.button!==0)return;e.preventDefault();e.stopPropagation();el.focus({preventScroll:true});selectImage({day,id:img.id});
  const frame=paperFrame(),box=imageGeometry(img,day,frame),original=img.placement?{...img.placement}:null;
  const offsetX=e.clientX-frame.left-box.x,offsetY=e.clientY-frame.top-box.y;
  let started=false,lastX=e.clientX,lastY=e.clientY,scrollFrame=0;
  handle.setPointerCapture(e.pointerId);
  function moveToPointer(){
   const f=paperFrame(),b={x:lastX-f.left-offsetX,y:lastY-f.top-offsetY,w:box.w,h:box.h};
   setFreePlacement(img,b,f);position(el,img);
  }
  function autoScroll(){
   scrollFrame=0;if(!started)return;
   const speed=lastY<60?-Math.min(15,(60-lastY)/4):lastY>innerHeight-60?Math.min(15,(lastY-innerHeight+60)/4):0;
   if(speed){window.scrollBy(0,speed);moveToPointer();scrollFrame=requestAnimationFrame(autoScroll);}
  }
  const move=ev=>{
   if(ev.pointerId!==e.pointerId)return;lastX=ev.clientX;lastY=ev.clientY;
   if(!started&&Math.hypot(lastX-e.clientX,lastY-e.clientY)<3)return;
   started=true;moveToPointer();if(!scrollFrame)scrollFrame=requestAnimationFrame(autoScroll);
  };
  const stop=ev=>{
   if(ev.pointerId!==e.pointerId)return;
   if(scrollFrame)cancelAnimationFrame(scrollFrame);
   handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",stop);handle.removeEventListener("pointercancel",stop);
   if(started&&ev.type==="pointerup"){
    lastX=ev.clientX;lastY=ev.clientY;moveToPointer();
    const f=paperFrame(),b=imageGeometry(img,day,f);setFreePlacement(img,b,f,placementAnchor(b,f));saveNow();
   }else if(ev.type==="pointercancel"){if(original)img.placement=original;else delete img.placement;}
   position(el,img);updateSelection();
  };
  handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",stop);handle.addEventListener("pointercancel",stop);
 }
function selectedData(){if(!currentSelection)return null;return week()[currentSelection.day].images.find(i=>i.id===currentSelection.id);}
function selectImage(s){
 if(s){selectNote(null);if(annotating||inkSelected){annotating=false;inkSelected=null;objectOverlayPreview=null;paintWeekInk();updateInkControls();}}
 currentSelection=s;updateSelection();
}
function updateBehindPicker(){
 const picker=$("behind-select"),items=week().flatMap((data,day)=>data.images.filter(i=>i.behindText===true).map(i=>({day,i})));
 $("behind-picker").hidden=!items.length;
 const options=items.map(({day,i},n)=>({value:i.id,label:n+1+". "+names[day]+" · "+(i.drawing?"Drawing":i.name||"Image")}));
 const signature=JSON.stringify(options);
 if(picker.dataset.options!==signature){
  picker.replaceChildren(new Option("Choose an item…",""),...options.map(o=>new Option(o.label,o.value)));
  picker.dataset.options=signature;
 }
 picker.value=selectedData()?.behindText===true?currentSelection.id:"";
}
$("behind-select").addEventListener("change",e=>{
 const id=e.target.value;if(!id)return;
 const day=week().findIndex(d=>d.images.some(i=>i.id===id&&i.behindText===true));
 if(day<0)return;
 if(window.plannerClipboard?.selecting){window.plannerClipboard.toggleBehindItem(day,id);e.target.value="";return;}
 selectImage({day,id});
 const el=selectedEl();
 el?.scrollIntoView({block:"center",inline:"nearest"});
 el?.focus({preventScroll:true});
 queueObjectOverlay();
});
function updateSelection(){
 const data=selectedData();$("image-tools").hidden=!data;
 document.querySelectorAll(".sticker").forEach(el=>el.classList.toggle("selected",!!data&&el.dataset.id===data.id));
 $("edit-drawing").hidden=!data?.drawing;$("image-label").textContent=data?.drawing?"Drawing":"Image";
 $("delete-image").textContent=data?.drawing?"Remove drawing":"Remove image";
 $("front").setAttribute("aria-pressed",String(!!data&&data.behindText!==true));
 $("back").setAttribute("aria-pressed",String(data?.behindText===true));
 updateBehindPicker();
 if(data){$("size").value=pictureSizeValue(data,currentSelection.day);$("rotation").value=normalizeAngle(data.rotation||0);}queueObjectOverlay();
}
function selectedEl(){return [...document.querySelectorAll(".sticker")].find(e=>e.dataset.id===currentSelection?.id);}
function removeSelected(){
 if(!currentSelection)return;const {day,id}=currentSelection;
 week()[day].images=week()[day].images.filter(x=>x.id!==id);selectedEl()?.remove();selectImage(null);saveNow();
}
function readFile(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});}
function imageDimensions(src){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve([img.naturalWidth,img.naturalHeight]);img.onerror=reject;img.src=src;});}
async function addFiles(files,targetWeek,day){
 imageImports++;try{
 const data=(app.weeks[targetWeek]||(app.weeks[targetWeek]=blank()))[day];let last=null;
 for(const file of files){
  if(!file.type.startsWith("image/")){status("Please choose an image file.");continue;}
  if(file.size>15*1024*1024){alert("Please choose an image smaller than 15 MB.");continue;}
  try{
   const src=await readFile(file);const [iw,ih]=await imageDimensions(src);
   const content=document.querySelector('.day-content[data-day="'+day+'"]');
   const ratio=content?content.clientWidth/content.clientHeight:2;let w=35,h=w*ih/iw*ratio;if(h>65){w*=65/h;h=65;}
   const id=globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2);
   last={id,src,name:file.name,x:Math.min(100-w,60-data.images.length*3%35),y:Math.min(100-h,26+data.images.length*6%40),w,h,rotation:0,z:nextStickerZ(targetWeek)};data.images.push(last);
  }catch(e){alert("Could not open "+file.name);}
 }
 if(last){if(active===targetWeek){currentSelection={day,id:last.id};render();}saveNow();}
 }finally{imageImports--;}
}
const inkKinds=["pen","highlighter","line","arrow","rectangle","circle"];
function validInk(ink){
 return ink===undefined||(Array.isArray(ink)&&ink.every(s=>s&&inkKinds.includes(s.kind)&&/^#[0-9a-f]{6}$/i.test(s.color)&&Number.isFinite(s.width)&&s.width>=1&&s.width<=18&&(s.rotation===undefined||(Number.isFinite(s.rotation)&&Math.abs(s.rotation)<=360))&&Array.isArray(s.points)&&s.points.length>=1&&s.points.length<=4000&&s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1000))));
}
let annotating=false, inkTool="pen", inkHistory={}, inkRedoHistory={}, inkSelected=null;
const svgNS="http://www.w3.org/2000/svg";
function makeSvg(tag,attrs={}){const e=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;}
function arrowHead(stroke,ratio=1){
 const a=stroke.points[0],b=stroke.points.at(-1),dx=b[0]-a[0],dy=(b[1]-a[1])/ratio;
 const length=Math.hypot(dx,dy);if(length<.001)return [b,b];
 const angle=Math.atan2(dy,dx),tip=Math.min(75,length*.36);
 return [-.55,.55].map(d=>[b[0]-tip*Math.cos(angle+d),b[1]-tip*Math.sin(angle+d)*ratio]);
}
function strokeNode(stroke,index,ratio=1){
 const points=stroke.points, a=points[0], b=points.at(-1);
 const attrs={"fill":"none","stroke":stroke.color,"stroke-width":stroke.width,"stroke-linecap":"round","stroke-linejoin":"round","vector-effect":"non-scaling-stroke","opacity":stroke.kind==="highlighter"?.32:1};
 let el;
 if(stroke.kind==="line")el=makeSvg("line",{...attrs,x1:a[0],y1:a[1],x2:b[0],y2:b[1]});
 else if(stroke.kind==="arrow"){
  const [left,right]=arrowHead(stroke,ratio);
  el=makeSvg("path",{...attrs,d:`M ${a.join(" ")} L ${b.join(" ")} M ${left.join(" ")} L ${b.join(" ")} L ${right.join(" ")}`});
 }
 else if(stroke.kind==="rectangle")el=makeSvg("rect",{...attrs,x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),width:Math.abs(a[0]-b[0]),height:Math.abs(a[1]-b[1])});
 else if(stroke.kind==="circle")el=makeSvg("ellipse",{...attrs,cx:(a[0]+b[0])/2,cy:(a[1]+b[1])/2,rx:Math.abs(a[0]-b[0])/2,ry:Math.abs(a[1]-b[1])/2});
 else{const p=points.length===1?[a,[Math.min(1000,a[0]+.3),a[1]]]:points;el=makeSvg("polyline",{...attrs,points:p.map(v=>v.join(",")).join(" ")});}
 if(stroke.rotation){
  const {cx,cy}=centerOf(stroke),a=stroke.rotation*Math.PI/180,c=Math.cos(a),si=Math.sin(a),b=si*ratio,d=-si/ratio;
  el.setAttribute("transform",`matrix(${c} ${b} ${d} ${c} ${cx-c*cx-d*cy} ${cy-b*cx-c*cy})`);
 }
 if(index!==undefined){el.dataset.inkIndex=index;el.dataset.inkKind=stroke.kind;}
 return el;
}
function strokeBounds(stroke){
 const xs=stroke.points.map(p=>p[0]),ys=stroke.points.map(p=>p[1]);
 return {left:Math.min(...xs),top:Math.min(...ys),right:Math.max(...xs),bottom:Math.max(...ys)};
}
function inkRatio(svg){const r=svg.getBoundingClientRect();return r.width>0&&r.height>0?r.width/r.height:1;}
function centerOf(stroke){const b=strokeBounds(stroke);return {cx:(b.left+b.right)/2,cy:(b.top+b.bottom)/2};}
function rotatePoint(point,stroke,ratio=1,reverse=false){
 const {cx,cy}=centerOf(stroke),a=(stroke.rotation||0)*Math.PI/180*(reverse?-1:1);
 const x=point[0]-cx,y=point[1]-cy,c=Math.cos(a),s=Math.sin(a);
 return [cx+x*c-y*s/ratio,cy+x*s*ratio+y*c];
}
function rotatedBounds(stroke,ratio=1){
 const b=strokeBounds(stroke);
 const corners=[[b.left,b.top],[b.right,b.top],[b.right,b.bottom],[b.left,b.bottom]].map(p=>rotatePoint(p,stroke,ratio));
 if(stroke.kind==="arrow")corners.push(...arrowHead(stroke,ratio).map(p=>rotatePoint(p,stroke,ratio)));
 return strokeBounds({points:corners});
}
function totalBounds(stroke,ratio=1){
 const a=strokeBounds(stroke), b=rotatedBounds(stroke,ratio);
 return {left:Math.min(a.left,b.left),right:Math.max(a.right,b.right),top:Math.min(a.top,b.top),bottom:Math.max(a.bottom,b.bottom)};
}
function scaleStroke(stroke,factor){
 const {cx,cy}=centerOf(stroke);return {...stroke,points:stroke.points.map(([x,y])=>[cx+(x-cx)*factor,cy+(y-cy)*factor])};
}
function fitStroke(stroke,ratio=1){
 const b=totalBounds(stroke,ratio),scale=Math.min(1,1000/Math.max(1,b.right-b.left),1000/Math.max(1,b.bottom-b.top));
 if(scale<1)stroke=scaleStroke(stroke,scale);
 const box=totalBounds(stroke,ratio);
 const dx=clamp(0,-box.left,1000-box.right),dy=clamp(0,-box.top,1000-box.bottom);
 return {...stroke,points:stroke.points.map(([x,y])=>[clamp(x+dx,0,1000),clamp(y+dy,0,1000)])};
}
function translatedStroke(stroke,dx,dy,ratio=1){
 return fitStroke({...stroke,points:stroke.points.map(([x,y])=>[x+dx,y+dy])},ratio);
}
function resizedStroke(stroke,factor,ratio=1){
 return fitStroke(scaleStroke(stroke,clamp(factor,.04,20)),ratio);
}
function selectionNode(stroke,svg,handles=true){
 const r=svg.getBoundingClientRect(),ratio=inkRatio(svg),b=rotatedBounds(stroke,ratio);
 const px=1000/Math.max(1,r.width),py=1000/Math.max(1,r.height);
 // SVG units are normalized; scale handles to a comfortable screen size.
 const marginX=Math.min(35,7*px),marginY=Math.min(35,7*py);
 const x=clamp(b.left-marginX,0,1000),y=clamp(b.top-marginY,0,1000);
 const right=clamp(b.right+marginX,0,1000),bottom=clamp(b.bottom+marginY,0,1000);
 const group=makeSvg("g",{class:"ink-selection"});
 group.append(makeSvg("rect",{x,y,width:Math.max(0,right-x),height:Math.max(0,bottom-y),fill:"none",stroke:"#1769ce","stroke-width":1.8,"stroke-dasharray":"5 4","vector-effect":"non-scaling-stroke"}));
 if(handles){
  const rx=Math.min(40,9*px),ry=Math.min(40,9*py);
  for(const [cx,cy] of [[x,y],[right,y],[right,bottom],[x,bottom]]){
   const h=makeSvg("ellipse",{cx:clamp(cx,rx,1000-rx),cy:clamp(cy,ry,1000-ry),rx,ry,fill:"#fff",stroke:"#1769ce","stroke-width":2,"vector-effect":"non-scaling-stroke",class:"ink-resize-handle","data-ink-resize":"true"});
   group.append(h);
  }
 }
 return group;
}
function paintInk(svg,data){
 const ratio=inkRatio(svg);
 svg.replaceChildren(...(data.ink||[]).flatMap((s,i)=>{
  const visible=strokeNode(s,i,ratio),hit=visible.cloneNode(true);
  hit.setAttribute("class","ink-hit-area");hit.setAttribute("stroke","transparent");hit.setAttribute("stroke-width",Math.max(18,s.width+8));hit.setAttribute("opacity",1);
  return [hit,visible];
 }));
 window.plannerClipboard?.decorateInk(svg,data);
 queueObjectOverlay();
}
function paintWeekInk(){document.querySelectorAll(".ink-layer").forEach(svg=>paintInk(svg,week()[Number(svg.dataset.day)]));}
function hitStroke(svg,data,ev){
 const direct=ev.target?.dataset?.inkIndex;
 if(direct!==undefined&&data.ink?.[Number(direct)])return Number(direct);
 const r=svg.getBoundingClientRect();let x=ev.clientX-r.left,y=ev.clientY-r.top;const pointer=[x/r.width*1000,y/r.height*1000];
 const point=p=>[p[0]*r.width/1000,p[1]*r.height/1000];
 function nearSegment(a,b,tolerance){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const t=dx||dy?clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy),0,1):0;
  return Math.hypot(x-a[0]-dx*t,y-a[1]-dy*t)<=tolerance;
 }
 for(let i=(data.ink?.length||0)-1;i>=0;i--){
  const s=data.ink[i],pts=s.points.map(point),tol=Math.max(12,s.width/2+6);[x,y]=point(rotatePoint(pointer,s,inkRatio(svg),true));
  if(s.kind==="rectangle"||s.kind==="circle"){
   const b=strokeBounds(s),[l,t]=point([b.left,b.top]),[rr,bb]=point([b.right,b.bottom]);
   if(s.kind==="rectangle"&&x>=l-tol&&x<=rr+tol&&y>=t-tol&&y<=bb+tol)return i;
   if(s.kind==="circle"&&((x-(l+rr)/2)/((rr-l)/2+tol))**2+((y-(t+bb)/2)/((bb-t)/2+tol))**2<=1)return i;
  }else if(pts.length===1?nearSegment(pts[0],pts[0],tol):pts.some((p,j)=>j>0&&nearSegment(pts[j-1],p,tol)))return i;
 }
 return -1;
}
function beginInkMove(svg,data,day,e){
 const index=hitStroke(svg,data,e);
 if(index<0){inkSelected=null;paintWeekInk();updateInkControls();return;}
 const original=data.ink[index],initial=inkPoint(svg,e);
 activeNote?.blur();selectNote(null);selectImage(null);
 inkSelected={day,index};paintWeekInk();updateInkControls();
 let destinationDay=day,destinationSvg=svg,moved=original,preview=null,outline=null,started=false;
 const originalElements=[...svg.querySelectorAll('[data-ink-index="'+index+'"]')];
 svg.setPointerCapture(e.pointerId);
 const removePreview=()=>{preview?.remove();outline?.remove();preview=null;outline=null;};
 const move=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  if(!started&&Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<3)return;
  if(!started){started=true;originalElements.forEach(el=>el.setAttribute("visibility","hidden"));svg.querySelector(".ink-selection")?.remove();}
  for(const layer of document.querySelectorAll(".ink-layer")){
   const r=layer.getBoundingClientRect();
   if(ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom){destinationSvg=layer;destinationDay=Number(layer.dataset.day);break;}
  }
  const p=inkPoint(destinationSvg,ev);
  moved=translatedStroke(original,p[0]-initial[0],p[1]-initial[1],inkRatio(destinationSvg));
  removePreview();preview=strokeNode(moved,undefined,inkRatio(destinationSvg));destinationSvg.append(preview);objectOverlayPreview={stroke:moved,svg:destinationSvg};queueObjectOverlay();
 };
 const finish=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  if(ev.type==="pointerup")move(ev);
  svg.removeEventListener("pointermove",move);svg.removeEventListener("pointerup",finish);svg.removeEventListener("pointercancel",finish);
  removePreview();objectOverlayPreview=null;originalElements.forEach(el=>el.removeAttribute("visibility"));
  if(started&&ev.type==="pointerup"){
   if(destinationDay===day){recordInk(day,data);data.ink[index]=moved;inkSelected={day,index};}
   else{
    const target=week()[destinationDay];recordInk(day,data,{day:destinationDay,before:[...(target.ink||[])]});
    data.ink.splice(index,1);(target.ink||(target.ink=[])).push(moved);inkSelected={day:destinationDay,index:target.ink.length-1};
   }
   saveNow();
  }
  paintWeekInk();updateInkControls();
 };
 svg.addEventListener("pointermove",move);svg.addEventListener("pointerup",finish);svg.addEventListener("pointercancel",finish);
}
function beginInkResize(svg,data,day,e){
 const index=inkSelected?.index;if(inkSelected?.day!==day||!data.ink?.[index])return;
 const original=data.ink[index],r=svg.getBoundingClientRect(),{cx,cy}=centerOf(original);
 const center=[r.left+cx*r.width/1000,r.top+cy*r.height/1000];
 const start=Math.max(5,Math.hypot(e.clientX-center[0],e.clientY-center[1]));
 let changed=false,next=original;
 svg.setPointerCapture(e.pointerId);
 const move=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  const factor=Math.hypot(ev.clientX-center[0],ev.clientY-center[1])/start;
  if(Math.abs(factor-1)>.02)changed=true;
  next=resizedStroke(original,factor,inkRatio(svg));data.ink[index]=next;paintInk(svg,data);
 };
 const finish=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  if(ev.type==="pointerup")move(ev);
  svg.removeEventListener("pointermove",move);svg.removeEventListener("pointerup",finish);svg.removeEventListener("pointercancel",finish);
  data.ink[index]=original;
  if(changed&&ev.type==="pointerup"){recordInk(day,data);data.ink[index]=next;saveNow();}
  paintInk(svg,data);updateInkControls();
 };
 svg.addEventListener("pointermove",move);svg.addEventListener("pointerup",finish);svg.addEventListener("pointercancel",finish);
}
function selectedInk(){
 if(!annotating||inkTool!=="move"||!inkSelected)return null;
 const {day,index}=inkSelected,data=week()[day],stroke=data.ink?.[index],svg=document.querySelector('.ink-layer[data-day="'+day+'"]');
 return stroke&&svg?{day,index,data,stroke,svg}:null;
}
function commitInkTransform(target,next){
 recordInk(target.day,target.data);target.data.ink[target.index]=next;paintInk(target.svg,target.data);saveNow();updateInkControls();
}
function changeInkAngle(angle){
 const item=selectedInk();if(!item||!Number.isFinite(angle))return;
 const rotation=normalizeAngle(angle);
 if(rotation===(item.stroke.rotation||0)){updateInkControls();return;}
 commitInkTransform(item,fitStroke({...item.stroke,rotation},inkRatio(item.svg)));
}
function changeInkSize(factor){const item=selectedInk();if(item)commitInkTransform(item,resizedStroke(item.stroke,factor,inkRatio(item.svg)));}
function setAngleDisplay(angle){
 angle=normalizeAngle(angle);$("ink-angle").value=angle;$("ink-wheel-needle").style.transform="rotate("+angle+"deg)";
 $("ink-wheel").setAttribute("aria-valuenow",String(angle));
 $("ink-wheel").setAttribute("aria-valuetext",angle+" degrees");
}
$("ink-angle").onchange=e=>{if(e.target.value!==""&&Number.isFinite(e.target.valueAsNumber))changeInkAngle(e.target.valueAsNumber);else updateInkControls();};
$("ink-zero").onclick=()=>changeInkAngle(0);
$("ink-smaller").onclick=()=>changeInkSize(.9);$("ink-larger").onclick=()=>changeInkSize(1.1);
$("ink-wheel").addEventListener("keydown",e=>{
 const item=selectedInk();if(!item)return;
 if(["ArrowLeft","ArrowDown","ArrowRight","ArrowUp","Home"].includes(e.key)){
  e.preventDefault();changeInkAngle(e.key==="Home"?0:(item.stroke.rotation||0)+(["ArrowLeft","ArrowDown"].includes(e.key)?-1:1)*(e.shiftKey?15:1));
 }
});
$("ink-wheel").addEventListener("pointerdown",e=>{
 if(e.button!==0)return;const item=selectedInk();if(!item)return;e.preventDefault();
 const wheel=$("ink-wheel"),original=item.stroke,r=wheel.getBoundingClientRect();
 let next=original;wheel.setPointerCapture(e.pointerId);
 const move=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  const dx=ev.clientX-(r.left+r.width/2),dy=ev.clientY-(r.top+r.height/2);
  if(Math.hypot(dx,dy)<4)return;
  const angle=normalizeAngle(Math.atan2(dx,-dy)*180/Math.PI);
  next=fitStroke({...original,rotation:angle},inkRatio(item.svg));item.data.ink[item.index]=next;paintInk(item.svg,item.data);setAngleDisplay(angle);
 };
 const finish=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  if(ev.type==="pointerup")move(ev);
  wheel.removeEventListener("pointermove",move);wheel.removeEventListener("pointerup",finish);wheel.removeEventListener("pointercancel",finish);
  item.data.ink[item.index]=original;
  if(ev.type==="pointerup"&&next!==original)commitInkTransform(item,next);
  else{paintInk(item.svg,item.data);updateInkControls();}
 };
 wheel.addEventListener("pointermove",move);wheel.addEventListener("pointerup",finish);wheel.addEventListener("pointercancel",finish);move(e);
});
function inkPoint(svg,e){const r=svg.getBoundingClientRect();return [clamp((e.clientX-r.left)/r.width*1000,0,1000),clamp((e.clientY-r.top)/r.height*1000,0,1000)];}
function rememberInkAction(changes){
 const history=inkHistory[active]||(inkHistory[active]=[]);
 history.push(changes);if(history.length>100)history.shift();
 // A new operation after undo establishes a new editing branch.
 inkRedoHistory[active]=[];
}
function recordInk(day,data,also=null){
 const changes=[{day,before:[...(data.ink||[])]}];
 if(also)changes.push(also);
 rememberInkAction(changes);
}
function transferInkHistory(from,to){
 const action=from[active]?.pop();if(!action)return false;
 const days=week(),inverse=action.map(({day})=>({day,before:[...(days[day].ink||[])]}));
 for(const {day,before} of action)days[day].ink=before;
 const history=to[active]||(to[active]=[]);history.push(inverse);if(history.length>100)history.shift();
 inkSelected=null;paintWeekInk();saveNow();updateInkControls();return true;
}
function undoInk(){return transferInkHistory(inkHistory,inkRedoHistory);}
function redoInk(){return transferInkHistory(inkRedoHistory,inkHistory);}
function makeInkLayer(data,day){
 const svg=makeSvg("svg",{class:"ink-layer",viewBox:"0 0 1000 1000",preserveAspectRatio:"none","aria-hidden":"true"});
 svg.dataset.day=day;paintInk(svg,data);
 svg.addEventListener("pointerdown",e=>{
  if(e.button!==0)return;
  if(!annotating){
   if(e.target?.dataset?.inkIndex===undefined)return;
   annotating=true;inkTool="move";updateInkControls();
  }
  e.preventDefault();e.stopPropagation();
  if(inkTool==="move"){if(e.target?.dataset?.inkResize==="true")beginInkResize(svg,data,day,e);else beginInkMove(svg,data,day,e);return;}
  if(inkTool==="eraser"){
   const i=hitStroke(svg,data,e);
   if(i>=0){recordInk(day,data);data.ink.splice(i,1);paintInk(svg,data);saveNow();updateInkControls();}
   return;
  }
  const kind=inkTool,width=Number($("ink-width").value);
  const stroke={kind,color:$("ink-color").value,width:kind==="highlighter"?Math.min(18,width*3):width,points:[inkPoint(svg,e)]};
  let preview=strokeNode(stroke,undefined,inkRatio(svg));
  svg.append(preview);svg.setPointerCapture(e.pointerId);
  const move=ev=>{
   if(ev.pointerId!==e.pointerId)return;
   const p=inkPoint(svg,ev);
   if(kind==="pen"||kind==="highlighter"){
    const last=stroke.points.at(-1);if(stroke.points.length>=4000||Math.hypot(p[0]-last[0],p[1]-last[1])<2)return;stroke.points.push(p);
   }else stroke.points=[stroke.points[0],p];
   const updated=strokeNode(stroke,undefined,inkRatio(svg));preview.replaceWith(updated);preview=updated;
  };
  const finish=ev=>{
   if(ev.pointerId!==e.pointerId)return;
   if(ev.type==="pointerup")move(ev);
   svg.removeEventListener("pointermove",move);svg.removeEventListener("pointerup",finish);svg.removeEventListener("pointercancel",finish);
   if(ev.type==="pointerup"){recordInk(day,data);(data.ink||(data.ink=[])).push(stroke);saveNow();} 
   paintInk(svg,data);updateInkControls();
  };
  svg.addEventListener("pointermove",move);svg.addEventListener("pointerup",finish);svg.addEventListener("pointercancel",finish);
 });
 return svg;
}
function updateInkControls(){
 $("planner").classList.toggle("annotating",annotating);
 $("planner").classList.toggle("ink-moving",annotating&&inkTool==="move");
 $("annotate-toggle").textContent=annotating?"Done annotating":"Start annotating";
 $("annotate-toggle").setAttribute("aria-pressed",String(annotating));
 $("annotation-controls").hidden=!annotating;
 $("ink-undo").disabled=!(inkHistory[active]?.length);
 $("ink-redo").disabled=!(inkRedoHistory[active]?.length);
 const item=selectedInk();$("ink-transform-tools").hidden=!item;if(item)setAngleDisplay(item.stroke.rotation||0);
 document.querySelectorAll("[data-ink]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.ink===inkTool)));queueObjectOverlay();
}
$("annotate-toggle").onclick=()=>{
 annotating=!annotating;inkSelected=null;paintWeekInk();
 if(annotating){activeNote?.blur();selectNote(null);selectImage(null);getSelection()?.removeAllRanges();}
 updateInkControls();
};
document.querySelectorAll("[data-ink]").forEach(b=>b.onclick=()=>{inkTool=b.dataset.ink;inkSelected=null;paintWeekInk();updateInkControls();});
$("ink-width").oninput=e=>$("ink-width-value").textContent=e.target.value;
$("ink-undo").onclick=undoInk;
$("ink-redo").onclick=redoInk;
document.addEventListener("keydown",e=>{
 if(!annotating||e.defaultPrevented||e.altKey||!(e.ctrlKey||e.metaKey)||e.isComposing)return;
 // Preserve the native undo stack when typing in notes or input fields.
 const target=e.target;
 if(target?.isContentEditable||target?.closest?.("textarea,input,[contenteditable=true]"))return;
 const key=e.key.toLowerCase();
 const redo=key==="y"||(key==="z"&&e.shiftKey);
 const undo=key==="z"&&!e.shiftKey;
 if(!undo&&!redo)return;
 e.preventDefault();
 if(redo)redoInk();else undoInk();
});
$("ink-clear").onclick=()=>{
 if(!confirm("Remove all annotations for this week? Notes and images will stay."))return;
 const changes=[];
 week().forEach((data,i)=>{if(data.ink?.length){changes.push({day:i,before:[...data.ink]});data.ink=[];}});
 if(changes.length)rememberInkAction(changes);
 render();saveNow();
};
// One on-object control design shared by stickers, inserted artwork and annotations.
let objectOverlayPreview=null,objectOverlayFrame=0;
function queueObjectOverlay(){
 if(objectOverlayFrame)return;
 objectOverlayFrame=requestAnimationFrame(()=>{objectOverlayFrame=0;syncObjectOverlay();});
}
function objectTarget(){
 const image=selectedData(),el=image&&selectedEl();
 if(image&&el)return {type:"image",image,el,day:currentSelection.day};
 const ink=selectedInk();if(ink)return {type:"ink",...ink};
 return null;
}
function targetScreenBounds(target){
 if(target.type==="image"){const r=target.el.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom};}
 const svg=objectOverlayPreview?.svg||target.svg,stroke=objectOverlayPreview?.stroke||target.stroke;
 const r=svg.getBoundingClientRect(),b=rotatedBounds(stroke,inkRatio(svg));
 return {left:r.left+b.left*r.width/1000,top:r.top+b.top*r.height/1000,right:r.left+b.right*r.width/1000,bottom:r.top+b.bottom*r.height/1000};
}
function syncObjectOverlay(){
 const frame=$("object-selection"),target=objectTarget();
 if(!target||$("drawing-dialog").open){frame.hidden=true;return;}
 const b=targetScreenBounds(target),cx=(b.left+b.right)/2,cy=(b.top+b.bottom)/2;
 const minSize=innerWidth<=690?58:50;
 const width=Math.max(minSize,b.right-b.left),height=Math.max(minSize,b.bottom-b.top);
 const top=cy-height/2,left=cx-width/2;
 if(top+height<0||top>innerHeight||left+width<0||left>innerWidth){frame.hidden=true;return;}
 $("object-move").hidden=!(target.type==="image"&&target.image.behindText===true);
 frame.hidden=false;frame.style.left=left+"px";frame.style.top=top+"px";frame.style.width=width+"px";frame.style.height=height+"px";
 // Keep the gold handle available when the selected object touches the top edge.
 frame.classList.toggle("rotate-inside",top<65);
 const angle=target.type==="image"?target.image.rotation:(objectOverlayPreview?.stroke.rotation??target.stroke.rotation);
 $("object-angle").textContent=normalizeAngle(angle||0)+"°";
}
function normalizeAngle(angle){
 const n=Math.round(Number(angle));if(!Number.isFinite(n))return 0;
 if(n>=0&&n<=360)return n||0;
 const wrapped=((n%360)+360)%360;
 return wrapped===0&&n>0?360:wrapped;
}
function resizeStickerBox(box,factor,frame){
 const ratio=box.h/box.w,cx=box.x+box.w/2,cy=box.y+box.h/2,max=Math.min(frame.width,frame.height/ratio);
 const w=clamp(box.w*factor,Math.min(8,max),max),h=w*ratio;
 return fitStickerBox({x:cx-w/2,y:cy-h/2,w,h},frame);
}
function beginObjectTransform(e,kind){
 if(e.button!==0)return;
 const item=objectTarget();if(!item)return;
 e.preventDefault();e.stopPropagation();
 const button=e.currentTarget,b=targetScreenBounds(item),cx=(b.left+b.right)/2,cy=(b.top+b.bottom)/2;
 const original=item.type==="image"?{...item.image}:item.stroke;
 const imageBox=item.type==="image"?imageGeometry(item.image,item.day):null;
 const radius=Math.max(5,Math.hypot(e.clientX-cx,e.clientY-cy));
 let lastAngle=Math.atan2(e.clientY-cy,e.clientX-cx),turn=0,next=original,changed=false;
 button.setPointerCapture(e.pointerId);
 const move=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  if(kind==="rotate"){
   const a=Math.atan2(ev.clientY-cy,ev.clientX-cx);let delta=a-lastAngle;
   while(delta>Math.PI)delta-=2*Math.PI;while(delta< -Math.PI)delta+=2*Math.PI;
   turn+=delta;lastAngle=a;
   const angle=normalizeAngle((original.rotation||0)+turn*180/Math.PI);
   next=item.type==="image"?{...original,rotation:angle}:fitStroke({...original,rotation:angle},inkRatio(item.svg));
  }else{
   const factor=Math.hypot(ev.clientX-cx,ev.clientY-cy)/radius;
   if(item.type==="image"){
    next={...original};const frame=paperFrame(),box=resizeStickerBox(imageBox,factor,frame);setFreePlacement(next,box,frame,placementAnchor(box,frame));
   }else next=resizedStroke(original,factor,inkRatio(item.svg));
  }
  changed=true;
  if(item.type==="image"){Object.assign(item.image,next);position(item.el,item.image);$("size").value=pictureSizeValue(item.image,item.day);$("rotation").value=normalizeAngle(item.image.rotation||0);}
  else{item.data.ink[item.index]=next;paintInk(item.svg,item.data);setAngleDisplay(next.rotation||0);}
  queueObjectOverlay();
 };
 const finish=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  if(ev.type==="pointerup"&&Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)>2)move(ev);
  button.removeEventListener("pointermove",move);button.removeEventListener("pointerup",finish);button.removeEventListener("pointercancel",finish);
  if(item.type==="image"){
   if(ev.type==="pointercancel"){Object.assign(item.image,original);if(!original.placement)delete item.image.placement;}
   position(item.el,item.image);updateSelection();if(changed&&ev.type==="pointerup")saveNow();
  }else{
   item.data.ink[item.index]=original;
   if(changed&&ev.type==="pointerup")commitInkTransform(item,next);
   else{paintInk(item.svg,item.data);updateInkControls();}
  }
  queueObjectOverlay();
 };
 button.addEventListener("pointermove",move);button.addEventListener("pointerup",finish);button.addEventListener("pointercancel",finish);
}
$("object-move").addEventListener("pointerdown",e=>{
 const target=objectTarget();
 if(target?.type==="image"&&target.image.behindText===true)beginStickerDrag(e,target.el,target.image,target.day,e.currentTarget);
});
$("object-rotate").addEventListener("pointerdown",e=>beginObjectTransform(e,"rotate"));
$("object-resize").addEventListener("pointerdown",e=>beginObjectTransform(e,"resize"));
$("object-close").onclick=e=>{
 e.stopPropagation();const item=objectTarget();if(!item)return;
 if(item.type==="image"){if(confirm("Remove this "+(item.image.drawing?"drawing":"image")+" from the planner?"))removeSelected();}
 else{recordInk(item.day,item.data);item.data.ink.splice(item.index,1);inkSelected=null;objectOverlayPreview=null;paintWeekInk();updateInkControls();saveNow();}
 queueObjectOverlay();
};
function deselectObject(){if(currentSelection)selectImage(null);if(inkSelected){inkSelected=null;objectOverlayPreview=null;paintWeekInk();updateInkControls();}queueObjectOverlay();}
document.addEventListener("pointerdown",e=>{
 if(e.target?.closest?.(".object-selection,.sticker,.ink-layer,.image-tools,.annotation-panel,.clipboard-tools,dialog"))return;
 deselectObject();
});
document.addEventListener("keydown",e=>{
 if(e.key==="Escape"&&!$("drawing-dialog").open){deselectObject();}
});
window.addEventListener("scroll",queueObjectOverlay,{passive:true,capture:true});
window.addEventListener("resize",queueObjectOverlay);
function validPlacement(p){
 return p===undefined||(p&&((Number.isInteger(p.anchor)&&p.anchor>=0&&p.anchor<8)||p.anchor==="paper")&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.w)&&p.w>0&&Number.isFinite(p.aspect)&&p.aspect>0);
}
function validBackup(obj){
 return obj&&typeof obj==="object"&&(obj.weekStart===undefined||obj.weekStart===0)&&obj.weeks&&typeof obj.weeks==="object"&&Object.entries(obj.weeks).every(([k,v])=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&Array.isArray(v)&&v.length===8&&v.every(d=>typeof d.text==="string"&&(d.html===undefined||typeof d.html==="string")&&validInk(d.ink)&&Array.isArray(d.images)&&d.images.every(i=>typeof i.id==="string"&&typeof i.src==="string"&&i.src.startsWith("data:image/")&&["x","y","w","h"].every(n=>Number.isFinite(i[n])&&i[n]>=0&&i[n]<=100)&&i.w>0&&i.h>0&&validPlacement(i.placement)&&(i.behindText===undefined||typeof i.behindText==="boolean")&&(i.z===undefined||(Number.isFinite(i.z)&&i.z>=0))&&(i.rotation===undefined||(Number.isFinite(i.rotation)&&Math.abs(i.rotation)<=360))&&i.x+i.w<=100.01&&i.y+i.h<=100.01)));
}
$("prev").onclick=()=>setWeek(addDays(parseDate(active),-7));
$("next").onclick=()=>setWeek(addDays(parseDate(active),7));
$("today").onclick=()=>setWeek(new Date());
$("jump").onchange=e=>{if(e.target.value)setWeek(parseDate(e.target.value));};
$("clear").onclick=()=>{if(confirm("Clear all notes, images and annotations for this week? Other weeks will stay saved.")){app.weeks[active]=blank();delete inkHistory[active];delete inkRedoHistory[active];selectImage(null);render();saveNow();}};
$("image-file").onchange=e=>{if(uploadTarget)addFiles([...e.target.files],uploadTarget.week,uploadTarget.day);e.target.value="";};
$("size").oninput=e=>{
 const data=selectedData();if(!data)return;const frame=paperFrame(),b=imageGeometry(data,currentSelection.day,frame);
 const box=resizeStickerBox(b,Number(e.target.value)*frame.width/100/b.w,frame);
 setFreePlacement(data,box,frame,placementAnchor(box,frame));position(selectedEl(),data);scheduleSave();
};
function setRotation(value){
 const data=selectedData();if(!data||!Number.isFinite(value))return;
 data.rotation=normalizeAngle(value);position(selectedEl(),data);scheduleSave();
}
$("rotation").oninput=e=>{if(e.target.value!==""&&e.target.validity.valid)setRotation(e.target.valueAsNumber);};
$("rotation").onchange=e=>{const data=selectedData();if(!data)return;if(e.target.value!==""&&Number.isFinite(e.target.valueAsNumber))setRotation(e.target.valueAsNumber);e.target.value=data.rotation||0;saveNow();};
for(const id of ["rotation","ink-angle"]){$(id).addEventListener("keydown",e=>{if(e.key==="-")e.preventDefault();});}
$("reset-rotation").onclick=()=>{setRotation(0);$("rotation").value=0;saveNow();};
function setStickerTextLayer(behind){
 const data=selectedData(),el=selectedEl();if(!data||!el)return;
 data.behindText=behind;data.z=nextStickerZ();
 el.parentElement.append(el);position(el,data);updateSelection();saveNow();
}
$("front").onclick=()=>setStickerTextLayer(false);
$("back").onclick=()=>setStickerTextLayer(true);
$("delete-image").onclick=removeSelected;
$("deselect").onclick=()=>selectImage(null);
$("print").onclick=()=>{selectImage(null);window.print();};
$("backup").onclick=()=>{const blob=new Blob([JSON.stringify(app)],{type:"application/json"}),url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="weekly-planner-backup-"+key(new Date())+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$("restore").onclick=()=>$("restore-file").click();
$("restore-file").onchange=e=>{const f=e.target.files[0];e.target.value="";if(f)window.restorePlannerBackup(f);};

document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")saveNow();});
window.addEventListener("pagehide",saveNow);
window.addEventListener("resize",()=>requestAnimationFrame(()=>{paintWeekInk();layoutStickers();}));
if(typeof ResizeObserver!=="undefined")new ResizeObserver(()=>requestAnimationFrame(layoutStickers)).observe($("sticker-layer"));
window.addEventListener("beforeprint",()=>{paintWeekInk();layoutStickers();});
const plannerReady=(async()=>{try{db=await openDB();const old=await readDB();if(validBackup(old))app=migrateWeeks(old);else{const local=localStorage.getItem(STORAGE);if(local&&validBackup(JSON.parse(local)))app=migrateWeeks(JSON.parse(local));}}catch(e){db=null;try{const old=JSON.parse(localStorage.getItem(STORAGE));if(validBackup(old))app=migrateWeeks(old);}catch(_){}}
 active=key(sunday(new Date()));loadFinished=true;render();await saveNow();})();
