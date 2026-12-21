"use strict";
// The clipboard stores complete planner objects, not screenshots. Notes also
// export normal rich HTML for pasting into other text editors.
(()=>{
const MIME="application/x-weekly-planner-items+json", marker="weekly-planner-clipboard-v1:";
const pick=new Map();let selecting=false, localClip=null, forcedClip=null, wroteForced=false;
const clone=v=>JSON.parse(JSON.stringify(v));
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2);
const keyFor=(kind,day,id="")=>kind+":"+day+":"+id;
const tell=text=>$("clip-status").textContent=text;
const meaningful=value=>String(value||"").replace(/[\u200B-\u200D\uFEFF]/g,"").trim();
function hasText(d){
 if(meaningful(d.text))return true;
 if(!d.html)return false;
 // A contenteditable box can look empty while containing <br>, &nbsp; or
 // empty styled paragraphs. These must not push a pasted note down.
 const t=document.createElement("template");t.innerHTML=d.html;
 return !!meaningful(t.content.textContent);
}
const blankNote=note=>!meaningful(note.textContent);
const days=()=>active?week():[];
const noteAt=day=>document.querySelector('.day-content[data-day="'+day+'"] .note');
const svgAt=day=>document.querySelector('.ink-layer[data-day="'+day+'"]');
const count=b=>b.kind==="text"?1:b.days.reduce((n,d)=>n+(d.html!==undefined?1:0)+d.images.length+d.ink.length,0);
function refsForDay(day){
 const d=days()[day];if(!d)return [];
 return [...(hasText(d)?[{kind:"note",day}]:[]),...d.images.map(i=>({kind:"image",day,id:i.id})),...(d.ink||[]).map((_,index)=>({kind:"ink",day,id:index}))];
}
const refKey=r=>keyFor(r.kind,r.day,r.id);
function toggleRef(ref){
 const k=refKey(ref);if(pick.has(k))pick.delete(k);else pick.set(k,ref);refresh();
}
function decorateInk(svg,data){
 svg.querySelectorAll(".clip-ink-outline").forEach(e=>e.remove());
 if(!selecting)return;
 const day=Number(svg.dataset.day);
 (data.ink||[]).forEach((stroke,index)=>{
  if(!pick.has(keyFor("ink",day,index)))return;
  const border=selectionNode(stroke,svg,false);border.classList.add("clip-ink-outline");svg.append(border);
 });
}
function refresh(){
 document.querySelectorAll(".note").forEach(n=>{
  const day=Number(n.closest(".day-content").dataset.day);
  n.classList.toggle("clip-picked",selecting&&pick.has(keyFor("note",day)));
 });
 document.querySelectorAll(".sticker").forEach(el=>{
  el.classList.toggle("clip-picked",selecting&&pick.has(keyFor("image",Number(el.dataset.day),el.dataset.id)));
 });
 document.querySelectorAll(".ink-layer").forEach(svg=>decorateInk(svg,days()[Number(svg.dataset.day)]));
 document.querySelectorAll(".clip-day-select").forEach(b=>{
  const day=Number(b.dataset.day),refs=refsForDay(day),all=refs.length>0&&refs.every(r=>pick.has(refKey(r)));
  b.disabled=!refs.length;b.textContent=all?"Deselect box":"Select box";b.setAttribute("aria-pressed",String(all));
 });
 if(selecting)tell(pick.size+" item"+(pick.size===1?"":"s")+" selected · Tap text, pictures or annotations, or select a whole box.");
}
function setMode(on,{quiet=false}={}){
 selecting=on;pick.clear();
 if(on){
  if(document.activeElement?.classList?.contains("note"))document.activeElement.blur();
  selectNote(null);selectImage(null);annotating=false;inkSelected=null;objectOverlayPreview=null;
  getSelection()?.removeAllRanges();paintWeekInk();updateInkControls();
 }
 document.body.classList.toggle("clip-selecting",on);
 document.querySelectorAll(".note").forEach(n=>n.contentEditable=String(!on));
 $("clip-select").setAttribute("aria-pressed",String(on));$("clip-select").textContent=on?"Done selecting":"Select items";
 $("clip-all").hidden=!on;$("clip-clear").hidden=!on;
 refresh();
 if(!on&&!quiet)tell(localClip?"Items are ready to paste. Choose a destination or another week.":"Select items to copy text, images, drawings and annotations together.");
}
function addBoxControls(){
 document.querySelectorAll(".card-footer").forEach(footer=>{
  if(footer.querySelector(".clip-day-select"))return;
  const day=Number(footer.closest(".day-card").dataset.day),b=document.createElement("button");
  b.type="button";b.className="clip-day-select";b.dataset.day=day;b.setAttribute("aria-label","Select all items in "+names[day]);b.setAttribute("aria-pressed","false");b.textContent="Select box";
  b.onclick=()=>{
   const refs=refsForDay(day),all=refs.every(r=>pick.has(refKey(r)));
   for(const r of refs){if(all)pick.delete(refKey(r));else pick.set(refKey(r),r);}
   refresh();
  };
  footer.append(b);
 });
 refresh();
}
window.plannerClipboard={get selecting(){return selecting;},beforeRender(){if(selecting)setMode(false,{quiet:true});},afterRender:addBoxControls,decorateInk,toggleBehindItem(day,id){if(selecting)toggleRef({kind:"image",day,id});}};
names.forEach((name,day)=>$("clip-day").add(new Option(name,String(day))));
$("clip-select").onclick=()=>setMode(!selecting);
$("clip-all").onclick=()=>{if(!selecting)return;days().forEach((_,d)=>refsForDay(d).forEach(r=>pick.set(refKey(r),r)));refresh();};
$("clip-clear").onclick=()=>{pick.clear();refresh();};
function clickedRef(el){
 const sticker=el?.closest?.(".sticker");
 if(sticker)return {kind:"image",day:Number(sticker.dataset.day),id:sticker.dataset.id};
 const ink=el?.closest?.("[data-ink-index]");
 if(ink)return {kind:"ink",day:Number(ink.closest(".ink-layer").dataset.day),id:Number(ink.dataset.inkIndex)};
 const note=el?.closest?.(".note");
 if(note){const day=Number(note.closest(".day-content").dataset.day);if(hasText(days()[day]))return {kind:"note",day};}
 return null;
}
// Stop ordinary drag/edit actions in selection mode, but allow touch scrolling.
document.addEventListener("pointerdown",e=>{
 if(!selecting)return;
 if(e.target.closest?.(".sticker,.ink-layer [data-ink-index]"))e.stopImmediatePropagation();
},true);
document.addEventListener("focusin",e=>{
 if(selecting&&e.target.closest?.(".sticker"))e.stopImmediatePropagation();
},true);
document.addEventListener("click",e=>{
 if(!selecting)return;
 const ref=clickedRef(e.target);
 if(ref){e.preventDefault();e.stopImmediatePropagation();toggleRef(ref);return;}
 if(e.target.closest?.(".annotation-panel,.header-actions")||e.target.closest?.(".card-footer button:not(.clip-day-select)"))setMode(false,{quiet:true});
},true);
document.addEventListener("keydown",e=>{
 if(!selecting||e.defaultPrevented||e.target.closest?.("dialog,input,select,textarea"))return;
 if(e.key==="Escape"){e.preventDefault();setMode(false);return;}
 if(e.key==="Delete"||e.key==="Backspace"){e.preventDefault();e.stopImmediatePropagation();return;}
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==="a"){e.preventDefault();$("clip-all").click();return;}
 if((e.key===" "||e.key==="Enter")&&e.target.closest?.(".sticker")){e.preventDefault();e.stopImmediatePropagation();toggleRef(clickedRef(e.target));}
},true);
// Use the first selected text glyph rather than the whole block's bounding
// rectangle (which may include wide empty lines or the full list width).
function firstGlyph(note,range=null){
 const walker=document.createTreeWalker(note,NodeFilter.SHOW_TEXT);
 let node;
 while((node=walker.nextNode())){
  if(range&&!range.intersectsNode(node))continue;
  const start=range?.startContainer===node?range.startOffset:0;
  const end=range?.endContainer===node?range.endOffset:node.length;
  const chosen=node.data.slice(start,end),match=chosen.search(/[^\s\u200B-\u200D\uFEFF]/);
  if(match<0)continue;
  const glyph=document.createRange();glyph.setStart(node,start+match);glyph.setEnd(node,start+match+1);
  const rect=glyph.getBoundingClientRect();
  if(!rect.height)continue;
  const box=note.getBoundingClientRect(),style=getComputedStyle(note);
  return {x:Math.max(0,rect.left-box.left-note.clientLeft-(parseFloat(style.paddingLeft)||0)+note.scrollLeft),
          y:Math.max(0,rect.top-box.top-note.clientTop-(parseFloat(style.paddingTop)||0)+note.scrollTop)};
 }
 return null;
}
function rangePayload(note,range){
 if(!note||!range||range.collapsed||!note.contains(range.startContainer)||!note.contains(range.endContainer))return null;
 const wrapper=document.createElement("div");wrapper.append(range.cloneContents());
 // cloneContents omits formatting ancestors shared by both endpoints.
 let parent=range.commonAncestorContainer;
 if(parent.nodeType===3)parent=parent.parentElement;
 while(parent&&parent!==note){
  const shell=parent.cloneNode(false);while(wrapper.firstChild)shell.append(wrapper.firstChild);
  wrapper.append(shell);parent=parent.parentElement;
 }
 const text=range.toString(),html=safeNoteHTML(wrapper.innerHTML);
 const result={v:1,kind:"text",html,text};
 // When the selection covers all actual text, keep the whole note's original
 // line breaks and indentation, even if a selection omitted leading blanks.
 if(meaningful(text)===meaningful(note.textContent))result.layoutHtml=safeNoteHTML(note.innerHTML);
 else {
  const point=firstGlyph(note,range);
  if(point)result.position={x:Math.min(400,point.x),y:Math.min(800,point.y)};
 }
 return result;
}
function bundleFor(refs){
 const grouped=new Map();
 for(const r of refs){
  const d=days()[r.day];if(!d)continue;
  if(!grouped.has(r.day))grouped.set(r.day,{day:r.day,images:[],ink:[]});
  const g=grouped.get(r.day);
  if(r.kind==="note"&&hasText(d)){g.html=noteHTML(d);g.text=d.text||"";}
  else if(r.kind==="image"){const item=d.images.find(i=>i.id===r.id);if(item)g.images.push(clone(item));}
  else if(r.kind==="ink"&&d.ink?.[r.id])g.ink.push(clone(d.ink[r.id]));
 }
 const result={v:1,kind:"items",week:active,days:[...grouped.values()].sort((a,b)=>a.day-b.day)};
 return count(result)?result:null;
}
function capture(){
 if(!active)return null;
 if(selecting)return bundleFor([...pick.values()]);
 if(currentSelection&&selectedData())return bundleFor([{kind:"image",day:currentSelection.day,id:currentSelection.id}]);
 if(inkSelected&&selectedInk())return bundleFor([{kind:"ink",day:inkSelected.day,id:inkSelected.index}]);
 if(activeNote?.isConnected){
  captureNoteRange();
  const selected=rangePayload(activeNote,noteRange);if(selected)return selected;
  const day=Number(activeNote.closest(".day-content").dataset.day);
  return bundleFor([{kind:"note",day}]);
 }
 return null;
}
function plain(b){
 if(b.kind==="text")return b.text;
 return b.days.map(d=>[d.text,...d.images.map(i=>i.drawing?"[Drawing]":"[Image]"),...d.ink.map(i=>"["+i.kind+" annotation]")].filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
}
function htmlFor(b){
 if(b.kind==="text")return "<!--"+marker+encodeURIComponent(JSON.stringify(b))+"-->"+b.html;
 // Rich notes remain readable outside this planner. The encoded bundle restores
 // original objects, IDs are regenerated on paste, and drawing layers stay editable.
 return "<!--"+marker+encodeURIComponent(JSON.stringify(b))+"-->"+b.days.map(d=>d.html||"").filter(Boolean).map(h=>"<div>"+h+"</div>").join("");
}
function writeEvent(e,b){
 if(!e.clipboardData)return false;
 const html=htmlFor(b),text=plain(b);
 e.clipboardData.setData("text/plain",text);e.clipboardData.setData("text/html",html);
 try{e.clipboardData.setData(MIME,JSON.stringify(b));}catch(_){}
 e.preventDefault();return true;
}
function copied(b){
 localClip=b;tell("Copied "+count(b)+" item"+(count(b)===1?"":"s")+". Use Paste or Ctrl+V / Cmd+V.");
}
function inOtherEditor(target){return !["clip-day","behind-select"].includes(target?.id)&&!!target?.closest?.("dialog,input,textarea,select,[contenteditable=true]:not(.note)");}
document.addEventListener("copy",e=>{
 if(forcedClip){wroteForced=writeEvent(e,forcedClip);return;}
 if(inOtherEditor(e.target)||document.querySelector("dialog[open]"))return;
 // Preserve native copying for ordinary text outside the planner.
 const selection=getSelection();
 if(!selecting&&!currentSelection&&!inkSelected&&selection&&!selection.isCollapsed&&(!activeNote?.contains(selection.anchorNode)||!activeNote?.contains(selection.focusNode)))return;
 const b=capture();if(!b)return;
 if(writeEvent(e,b))copied(b);
});
$("clip-copy").addEventListener("pointerdown",e=>e.preventDefault());
$("clip-copy").onclick=async()=>{
 const b=capture();
 if(!b){tell("Select text or one or more planner items first.");return;}
 copied(b);forcedClip=b;wroteForced=false;
 try{document.execCommand("copy");}catch(_){}
 forcedClip=null;
 if(!wroteForced&&navigator.clipboard?.write&&typeof ClipboardItem!=="undefined"){
  try{await navigator.clipboard.write([new ClipboardItem({"text/plain":new Blob([plain(b)],{type:"text/plain"}),"text/html":new Blob([htmlFor(b)],{type:"text/html"})})]);wroteForced=true;}catch(_){}
 }
 if(!wroteForced)tell("Copied "+count(b)+" item"+(count(b)===1?"":"s")+" inside the planner. Use the Paste button if system clipboard access is unavailable.");
};
function readBundle(json,html){
 try{
  if(!json&&html){const start=html.indexOf("<!--"+marker);if(start>=0){const from=start+4+marker.length,end=html.indexOf("-->",from);if(end>=0)json=decodeURIComponent(html.slice(from,end));}}
  if(!json)return null;
  const b=JSON.parse(json);
  if(b.v!==1)return null;
  if(b.kind==="text"){
   if(typeof b.text!=="string"||typeof b.html!=="string")return null;
   const result={v:1,kind:"text",html:safeNoteHTML(b.html),text:b.text};
   if(typeof b.layoutHtml==="string")result.layoutHtml=safeNoteHTML(b.layoutHtml);
   if(b.position&&Number.isFinite(b.position.x)&&Number.isFinite(b.position.y))
    result.position={x:clamp(b.position.x,0,400),y:clamp(b.position.y,0,800)};
   return result;
  }
  if(b.kind!=="items"||!Array.isArray(b.days)||b.days.length>8||!b.days.length)return null;
  const verify=blank(),seen=new Set();
  for(const d of b.days){
   if(!Number.isInteger(d.day)||d.day<0||d.day>7||seen.has(d.day)||!Array.isArray(d.images)||!Array.isArray(d.ink)||d.html!==undefined&&(typeof d.html!=="string"||typeof d.text!=="string"))return null;
   seen.add(d.day);verify[d.day]={html:d.html||"",text:d.text||"",images:d.images,ink:d.ink};
  }
  if(!validBackup({weekStart:0,weeks:{"2000-01-02":verify}})||!count(b))return null;
  return b;
 }catch(_){return null;}
}
function putInEmptyNote(note,b){
 // Replacing invisible blank paragraphs is safe. Directly reconstructing
 // the sanitized HTML avoids the browser's insertHTML block merging, which
 // can introduce additional newlines or inherit destination indentation.
 const safe=safeNoteHTML(b.layoutHtml??b.html??"");
 if(safe)note.innerHTML=safe;
 else if(b.text)note.textContent=b.text;
 else return false;
 note.scrollTop=0;note.scrollLeft=0;
 if(!b.layoutHtml&&b.position){
  const point=firstGlyph(note);
  if(point){
   const maxX=Math.max(0,note.clientWidth-45),maxY=800;
   const dx=clamp(Math.min(b.position.x,maxX)-point.x,0,400);
   const dy=clamp(Math.min(b.position.y,maxY)-point.y,0,800);
   // Padding (rather than a margin) cannot collapse with a nested list or
   // paragraph. Store the offset in the saved rich text itself.
   if(dx>1||dy>1){
    const block=document.createElement("div");
    if(dx>1)block.style.paddingLeft=Math.round(dx)+"px";
    if(dy>1)block.style.paddingTop=Math.round(dy)+"px";
    while(note.firstChild)block.append(note.firstChild);note.append(block);
   }
  }
 }
 const sel=getSelection(),end=document.createRange();end.selectNodeContents(note);end.collapse(false);
 sel.removeAllRanges();sel.addRange(end);
 note.scrollTop=0;note.scrollLeft=0;
 note.dispatchEvent(new Event("input",{bubbles:true}));captureNoteRange();return true;
}
function richInsert(note,b,restoreRange=false){
 const {html,text}=b;
 if(!note)return false;
 if(selecting)setMode(false,{quiet:true});
 const r=restoreRange&&activeNote===note?noteRange:null;
 note.focus({preventScroll:true});
 if(blankNote(note))return putInEmptyNote(note,b);
 const sel=getSelection();
 if(r&&note.contains(r.startContainer)&&note.contains(r.endContainer)){
  sel.removeAllRanges();sel.addRange(r);
 }else if(!sel.rangeCount||!note.contains(sel.anchorNode)||!note.contains(sel.focusNode)){
  const end=document.createRange();end.selectNodeContents(note);end.collapse(false);sel.removeAllRanges();sel.addRange(end);
 }
 const safe=safeNoteHTML(html||"");
 if(safe){document.execCommand("insertHTML",false,safe);}
 else if(text){document.execCommand("insertText",false,text);}
 else return false;
 note.dispatchEvent(new Event("input",{bubbles:true}));captureNoteRange();return true;
}
function noteHTML(d){
 if(d.html)return safeNoteHTML(d.html);
 if(!d.text)return "";
 const box=document.createElement("div");for(const part of (d.text||"").split("\n")){
  const line=document.createElement("div");line.textContent=part;if(!part)line.append(document.createElement("br"));box.append(line);
 }
 return box.innerHTML;
}
function offsetPicture(img,day){
 if(img.placement){
  const p=img.placement;p.x+=3;p.y+=3;
 }else{
  img.x=clamp(img.x+3,0,100-img.w);img.y=clamp(img.y+3,0,100-img.h);
 }
}
function pasteItems(b,focusDay){
 if(!active||syncApplying||!loadFinished)return;
 const choice=$("clip-day").value;
 const target=choice!=="original"?Number(choice):Number.isInteger(focusDay)&&b.days.length===1?focusDay:null;
 const touched=new Set(),inkBefore=new Map(),images=[];
 for(const source of b.days){
  const day=target??source.day,d=days()[day],samePlace=b.week===active&&day===source.day;
  if(source.html!==undefined){
   const existing=hasText(d)?noteHTML(d):"",incoming=safeNoteHTML(source.html)||noteHTML(source);
   if(incoming)d.html=existing?existing+"<div>"+incoming+"</div>":incoming;
   touched.add(day);
  }
  for(const value of source.images){
   const item=clone(value);item.id=uid();
   // Keep the responsive placement on the original day(s). If explicitly
   // pasting to a different day, anchor the new copy to that box.
   if(day!==source.day||target!==null&&item.placement?.anchor!==day){
    if(item.placement?.anchor==="paper")delete item.placement;
    else if(item.placement)item.placement.anchor=day;
   }
   if(samePlace)offsetPicture(item,day);
   images.push({item,day});
  }
  if(source.ink.length){
   if(!inkBefore.has(day))inkBefore.set(day,[...(d.ink||[])]);
   for(const v of source.ink){let s=clone(v);if(samePlace)s=translatedStroke(s,30,30,inkRatio(svgAt(day)));(d.ink||(d.ink=[])).push(s);}
  }
 }
 if(inkBefore.size)rememberInkAction([...inkBefore].map(([day,before])=>({day,before})));
 images.sort((a,b)=>(a.item.z||0)-(b.item.z||0));for(const {item,day} of images){item.z=nextStickerZ();days()[day].images.push(item);}
 if(selecting)setMode(false,{quiet:true});
 selectNote(null);selectImage(null);annotating=false;inkSelected=null;render();
 for(const day of touched)days()[day].text=noteAt(day).innerText;
 saveNow();tell("Pasted "+count(b)+" item"+(count(b)===1?"":"s")+" into "+(target===null?"the original days":names[target])+". Existing items were kept.");
}
function pasteText(b,note,restoreRange=false){
 const choice=$("clip-day").value;
 note=note||(choice!=="original"?noteAt(Number(choice)):activeNote);
 if(!note){tell("Tap a text box or select a paste destination first.");return;}
 const empty=blankNote(note);
 if(richInsert(note,b,restoreRange)){tell(empty?"Pasted text in its original layout.":"Pasted text with formatting at the cursor.");}
}
document.addEventListener("paste",e=>{
 if(inOtherEditor(e.target)||document.querySelector("dialog[open]"))return;
 const cb=e.clipboardData;if(!cb)return;
 const note=e.target.closest?.(".note"),html=cb.getData("text/html"),text=cb.getData("text/plain"),json=cb.getData(MIME);
 const bundle=readBundle(json,html)||(localClip&&text&&text===plain(localClip)&&
  (!html||localClip.kind==="text"&&safeNoteHTML(html)===localClip.html)?localClip:null);
 if(bundle){
  e.preventDefault();localClip=bundle;
  if(bundle.kind==="items")pasteItems(bundle,note?Number(note.closest(".day-content").dataset.day):undefined);
  else pasteText(bundle,note);
  return;
 }
 const files=[...cb.files].filter(f=>f.type.startsWith("image/"));
 if(note){
  e.preventDefault();
  if(files.length&&!text&&!safeNoteHTML(html))addFiles(files,active,Number(note.closest(".day-content").dataset.day));
  else if(html||text){localClip={v:1,kind:"text",html:safeNoteHTML(html),text};pasteText(localClip,note);}
  else if(localClip?.kind==="items")pasteItems(localClip,Number(note.closest(".day-content").dataset.day));
  else if(localClip?.kind==="text")pasteText(localClip,note);
 }else if(!html&&!text&&!files.length&&localClip){e.preventDefault();if(localClip.kind==="items")pasteItems(localClip);else pasteText(localClip,null,true);}
});
document.addEventListener("keydown",e=>{
 if(e.defaultPrevented||e.isComposing||e.altKey||e.shiftKey||!(e.ctrlKey||e.metaKey)||inOtherEditor(e.target)||document.querySelector("dialog[open]"))return;
 if(e.key.toLowerCase()==="c"&&(selecting||currentSelection||inkSelected)&&capture()){
  e.preventDefault();$("clip-copy").click();
 }
});
$("clip-paste").addEventListener("pointerdown",e=>e.preventDefault());
$("clip-paste").onclick=async()=>{
 // The button works offline and on touch devices even if the browser blocks
 // OS clipboard reads. Native Ctrl+V / Cmd+V and long-press Paste still read
 // the actual system clipboard.
 if(localClip){
  if(localClip.kind==="items")pasteItems(localClip,activeNote?Number(activeNote.closest(".day-content").dataset.day):undefined);
  else pasteText(localClip,null,true);
  return;
 }
 try{
  if(navigator.clipboard?.read){
   const items=await navigator.clipboard.read();
   for(const i of items){
    const html=i.types.includes("text/html")?await (await i.getType("text/html")).text():"";
    const text=i.types.includes("text/plain")?await (await i.getType("text/plain")).text():"";
    const data=readBundle("",html);
    if(data){localClip=data;if(data.kind==="items")pasteItems(data,activeNote?Number(activeNote.closest(".day-content").dataset.day):undefined);else pasteText(data,null,true);return;}
    if(html||text){localClip={v:1,kind:"text",html:safeNoteHTML(html),text};pasteText(localClip,null,true);return;}
    const image=i.types.find(t=>t.startsWith("image/"));
    if(image){const choice=$("clip-day").value,day=choice!=="original"?Number(choice):activeNote?Number(activeNote.closest(".day-content").dataset.day):null;if(day===null){tell("Choose a day to paste the image.");return;}await addFiles([new File([await i.getType(image)],"Clipboard image",{type:image})],active,day);tell("Pasted image.");return;}
   }
  }
  tell("Clipboard is empty. Copy something first.");
 }catch(_){tell("Browser clipboard access is unavailable. Copy inside the planner, or use your normal Paste shortcut in a text box.");}
};
if(active)addBoxControls();
})();
