"use strict";
// Layer-based offline drawing editor; saved artwork also includes separate editable object layers.
const drawingDialog=$("drawing-dialog"),canvas=$("drawing-canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
const drawingW=canvas.width,drawingH=canvas.height;
let drawTool="pen",drawUndo=[],drawRedo=[],drawDirty=false,drawTarget=null,drawGesture=null,drawLoading=false,drawObjects=[],drawSelected=-1;
const drawHints={select:"Select an object, then drag to move it. Use the gold handle to rotate, red X to delete, or corner to resize.",pen:"Draw freehand with the outline color.",eraser:"Drag to erase pixels to transparency.",line:"Drag from the starting point to the ending point.",arrow:"Drag from the tail to the arrowhead.",rectangle:"Drag to draw a rectangle.",ellipse:"Drag to draw an ellipse.",triangle:"Drag to draw a triangle.",star:"Drag to draw a star.",fill:"Tap or click a closed region to fill it with the selected fill color."};
const drawingShapes={
 line:"Line",arrow:"Arrow",doubleArrow:"Double arrow",rectangle:"Rectangle",roundedRectangle:"Rounded rectangle",square:"Square",ellipse:"Oval",circle:"Circle",triangle:"Triangle",rightTriangle:"Right triangle",diamond:"Diamond",pentagon:"Pentagon",hexagon:"Hexagon",octagon:"Octagon",parallelogram:"Parallelogram",trapezoid:"Trapezoid",star:"Star",heart:"Heart"
};
const closedShapeKinds=new Set(Object.keys(drawingShapes).filter(k=>!["line","arrow","doubleArrow"].includes(k)));
const drawButtons=[...drawingDialog.querySelectorAll("[data-draw]")];
names.forEach((name,i)=>{const o=document.createElement("option");o.value=i;o.textContent=name;$("drawing-day").append(o);});
function drawSnapshot(){return ctx.getImageData(0,0,drawingW,drawingH);}
function makeDrawingBitmap(w=drawingW,h=drawingH){const c=document.createElement("canvas");c.width=Math.max(1,Math.ceil(w));c.height=Math.max(1,Math.ceil(h));return c;}
function cloneDrawingBitmap(bitmap){const c=makeDrawingBitmap(bitmap.width,bitmap.height);c.getContext("2d").drawImage(bitmap,0,0);return c;}
function objectSnapshot(){return drawObjects.map(o=>({...o}));}
function restoreObjects(snapshot){drawObjects=snapshot.map(o=>({...o}));drawSelected=-1;renderDrawObjects();}
function renderDrawObjects(draft=null){
 ctx.clearRect(0,0,drawingW,drawingH);
 for(const o of drawObjects){
  ctx.save();ctx.translate(o.x+o.w/2,o.y+o.h/2);ctx.rotate((o.rotation||0)*Math.PI/180);
  ctx.drawImage(o.bitmap,-o.w/2,-o.h/2,o.w,o.h);ctx.restore();
 }
 if(draft)ctx.drawImage(draft,0,0);
 syncDrawingSelection();
}
function drawingBounds(o){
 const angle=(o.rotation||0)*Math.PI/180,c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
 const cx=o.x+o.w/2,cy=o.y+o.h/2,w=o.w*c+o.h*s,h=o.w*s+o.h*c;
 return {x:cx-w/2,y:cy-h/2,w,h,cx,cy};
}
function fitDrawingObject(o){
 const b=drawingBounds(o),f=Math.min(1,drawingW/Math.max(1,b.w),drawingH/Math.max(1,b.h));
 let n={...o,w:o.w*f,h:o.h*f,x:b.cx-o.w*f/2,y:b.cy-o.h*f/2};
 const bounds=drawingBounds(n);n.x+=clamp(0,-bounds.x,drawingW-bounds.x-bounds.w);n.y+=clamp(0,-bounds.y,drawingH-bounds.y-bounds.h);return n;
}
function scaleDrawingObject(o,factor){
 factor=clamp(factor,.03,30);const w=Math.max(2,o.w*factor),h=Math.max(2,o.h*factor);
 return fitDrawingObject({...o,x:o.x+(o.w-w)/2,y:o.y+(o.h-h)/2,w,h});
}
function localDrawingPoint(o,p){
 const x=p[0]-(o.x+o.w/2),y=p[1]-(o.y+o.h/2),a=-(o.rotation||0)*Math.PI/180;
 return [(x*Math.cos(a)-y*Math.sin(a)+o.w/2)*o.bitmap.width/o.w,(x*Math.sin(a)+y*Math.cos(a)+o.h/2)*o.bitmap.height/o.h];
}
function drawingObjectAt(p,includeInterior=true){
 for(let i=drawObjects.length-1;i>=0;i--){
  const o=drawObjects[i],[x,y]=localDrawingPoint(o,p),w=o.bitmap.width,h=o.bitmap.height;
  if(x< -8||y< -8||x>w+8||y>h+8)continue;
  if(includeInterior&&closedShapeKinds.has(o.kind)&&x>=0&&x<w&&y>=0&&y<h){
   if(!["ellipse","circle"].includes(o.kind)||((x-w/2)/(w/2))**2+((y-h/2)/(h/2))**2<=1.1)return i;
  }
  const tol=Math.max(2,Math.ceil(8*o.bitmap.width/o.w));
  const l=Math.max(0,Math.floor(x-tol)),t=Math.max(0,Math.floor(y-tol)),r=Math.min(w,Math.ceil(x+tol+1)),b=Math.min(h,Math.ceil(y+tol+1));
  if(r<=l||b<=t)continue;
  const pixels=o.bitmap.getContext("2d",{willReadFrequently:true}).getImageData(l,t,r-l,b-t).data;
  for(let k=3;k<pixels.length;k+=4)if(pixels[k]>15)return i;
 }
 return -1;
}
function syncDrawingSelection(){
 const el=$("drawing-selection"),o=drawTool==="select"?drawObjects[drawSelected]:null;
 $("drawing-transform").hidden=!o;
 if(!o||!drawingDialog.open){el.hidden=true;return;}
 const b=drawingBounds(o),r=canvas.getBoundingClientRect(),wrap=canvas.parentElement.getBoundingClientRect();
 const sx=r.width/drawingW,sy=r.height/drawingH,w=Math.max(50,b.w*sx),h=Math.max(50,b.h*sy);
 el.style.left=(r.left-wrap.left+b.cx*sx-w/2)+"px";el.style.top=(r.top-wrap.top+b.cy*sy-h/2)+"px";
 el.style.width=w+"px";el.style.height=h+"px";el.hidden=false;
 el.classList.toggle("rotate-inside",b.y*sy<60);
 const angle=normalizeAngle(o.rotation||0);$("drawing-object-angle").textContent=angle+"°";$("drawing-angle").value=angle;
}

function updateDrawControls(){
 $("drawing-undo").disabled=!drawUndo.length||drawLoading;
 $("drawing-redo").disabled=!drawRedo.length||drawLoading;
 $("drawing-insert").disabled=drawLoading;
 $("drawing-download").disabled=drawLoading;
 drawButtons.forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.draw===drawTool)));
 canvas.dataset.tool=drawTool;$("drawing-shape").value=drawingShapes[drawTool]?drawTool:"";syncDrawingSelection();
}
function drawRemember(before){
 drawUndo.push(before);if(drawUndo.length>24)drawUndo.shift();drawRedo=[];drawDirty=true;updateDrawControls();
}
function drawUndoAction(){
 if(!drawUndo.length||drawGesture||drawLoading)return;
 drawRedo.push(objectSnapshot());restoreObjects(drawUndo.pop());drawDirty=true;updateDrawControls();
}
function drawRedoAction(){
 if(!drawRedo.length||drawGesture||drawLoading)return;
 drawUndo.push(objectSnapshot());restoreObjects(drawRedo.pop());drawDirty=true;updateDrawControls();
}
function setDrawTool(tool){drawTool=tool;if(tool!=="select")drawSelected=-1;$("drawing-hint").textContent=drawHints[tool]||("Drag on the canvas to draw: "+drawingShapes[tool]+".");updateDrawControls();}
drawButtons.forEach(b=>b.onclick=()=>setDrawTool(b.dataset.draw));
$("drawing-shape").onchange=e=>setDrawTool(drawingShapes[e.target.value]?e.target.value:"select");
$("drawing-width").oninput=e=>$("drawing-width-label").textContent=e.target.value;
$("drawing-undo").onclick=drawUndoAction;
$("drawing-redo").onclick=drawRedoAction;
$("drawing-clear").onclick=()=>{
 if(drawLoading||drawGesture||!confirm("Clear the drawing canvas? You can undo this action."))return;
 const before=objectSnapshot();drawObjects=[];drawSelected=-1;renderDrawObjects();drawRemember(before);
};
function drawingPoint(e){
 const r=canvas.getBoundingClientRect();
 return [clamp((e.clientX-r.left)*drawingW/r.width,0,drawingW-1),clamp((e.clientY-r.top)*drawingH/r.height,0,drawingH-1)];
}
function currentDrawStyle(){return {tool:drawTool,color:$("drawing-color").value,fill:$("drawing-fill").value,filled:$("drawing-filled").checked,width:Number($("drawing-width").value)};}
function drawPathSegment(a,b,style,target=ctx){
 target.save();target.globalCompositeOperation=style.tool==="eraser"?"destination-out":"source-over";
 target.lineWidth=style.tool==="eraser"?Math.max(10,style.width*2):style.width;
 target.strokeStyle=style.color;target.fillStyle=style.color;target.lineCap="round";target.lineJoin="round";
 if(a[0]===b[0]&&a[1]===b[1]){target.beginPath();target.arc(a[0],a[1],target.lineWidth/2,0,Math.PI*2);target.fill();}
 else{target.beginPath();target.moveTo(...a);target.lineTo(...b);target.stroke();}
 target.restore();
}
function constrainedShapeEnd(a,b,tool){
 if(tool!=="square"&&tool!=="circle")return b;
 const [x,y]=a,dx=b[0]-x,dy=b[1]-y,sx=dx<0?-1:1,sy=dy<0?-1:1;
 const size=Math.max(0,Math.min(Math.max(Math.abs(dx),Math.abs(dy)),sx>0?drawingW-1-x:x,sy>0?drawingH-1-y:y));
 return [x+sx*size,y+sy*size];
}
function drawArrowTip(target,tail,head,width,color){
 const [x,y]=tail,[xx,yy]=head,angle=Math.atan2(yy-y,xx-x),length=Math.hypot(xx-x,yy-y),tip=Math.min(length*.45,Math.max(12,width*3.2));
 if(length<=1)return;
 target.fillStyle=color;target.beginPath();target.moveTo(xx,yy);
 target.lineTo(xx-tip*Math.cos(angle-.5),yy-tip*Math.sin(angle-.5));
 target.lineTo(xx-tip*Math.cos(angle+.5),yy-tip*Math.sin(angle+.5));target.closePath();target.fill();
}
function drawShape(a,b,style,target=ctx){
 b=constrainedShapeEnd(a,b,style.tool);
 const [x,y]=a,[xx,yy]=b,l=Math.min(x,xx),r=Math.max(x,xx),t=Math.min(y,yy),bottom=Math.max(y,yy),w=r-l,h=bottom-t,cx=(l+r)/2,cy=(t+bottom)/2;
 target.save();target.strokeStyle=style.color;target.fillStyle=style.fill;target.lineWidth=style.width;target.lineCap="round";target.lineJoin="round";target.beginPath();
 function polygon(points){points.forEach(([px,py],i)=>i===0?target.moveTo(px,py):target.lineTo(px,py));target.closePath();}
 function regularPolygon(n){polygon(Array.from({length:n},(_,i)=>{const a=-Math.PI/2+i*Math.PI*2/n;return [cx+Math.cos(a)*w/2,cy+Math.sin(a)*h/2];}));}
 switch(style.tool){
  case "line":case "arrow":case "doubleArrow":
   target.moveTo(x,y);target.lineTo(xx,yy);target.stroke();
   if(style.tool!=="line")drawArrowTip(target,a,b,style.width,style.color);
   if(style.tool==="doubleArrow")drawArrowTip(target,b,a,style.width,style.color);
   target.restore();return;
  case "rectangle":case "square":target.rect(l,t,w,h);break;
  case "roundedRectangle":{
   const radius=Math.min(w,h)*.18;
   target.moveTo(l+radius,t);target.lineTo(r-radius,t);target.quadraticCurveTo(r,t,r,t+radius);
   target.lineTo(r,bottom-radius);target.quadraticCurveTo(r,bottom,r-radius,bottom);
   target.lineTo(l+radius,bottom);target.quadraticCurveTo(l,bottom,l,bottom-radius);
   target.lineTo(l,t+radius);target.quadraticCurveTo(l,t,l+radius,t);target.closePath();break;
  }
  case "ellipse":case "circle":target.ellipse(cx,cy,Math.max(.1,w/2),Math.max(.1,h/2),0,0,Math.PI*2);break;
  case "triangle":polygon([[cx,t],[r,bottom],[l,bottom]]);break;
  case "rightTriangle":polygon([[l,t],[r,bottom],[l,bottom]]);break;
  case "diamond":polygon([[cx,t],[r,cy],[cx,bottom],[l,cy]]);break;
  case "pentagon":regularPolygon(5);break;
  case "hexagon":regularPolygon(6);break;
  case "octagon":regularPolygon(8);break;
  case "parallelogram":polygon([[l+w*.23,t],[r,t],[r-w*.23,bottom],[l,bottom]]);break;
  case "trapezoid":polygon([[l+w*.2,t],[r-w*.2,t],[r,bottom],[l,bottom]]);break;
  case "star":
   polygon(Array.from({length:10},(_,i)=>{const angle=-Math.PI/2+i*Math.PI/5,scale=i%2?.45:1;return [cx+Math.cos(angle)*w/2*scale,cy+Math.sin(angle)*h/2*scale];}));break;
  case "heart":
   target.moveTo(cx,bottom);
   target.bezierCurveTo(l+w*.15,t+h*.74,l,t+h*.46,l+w*.05,t+h*.22);
   target.bezierCurveTo(l+w*.15,t-h*.08,l+w*.43,t,l+w*.5,t+h*.24);
   target.bezierCurveTo(l+w*.57,t,l+w*.85,t-h*.08,r-w*.05,t+h*.22);
   target.bezierCurveTo(r,t+h*.46,r-w*.15,t+h*.74,cx,bottom);
   target.closePath();break;
  default:target.restore();return;
 }
 if(style.filled)target.fill();target.stroke();target.restore();
}
function hexRGB(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16),255];}
// Four-connected bounded flood fill, including transparent regions.
function fillPixels(image,x,y,replacement,tolerance=26){
 const {width:w,height:h,data}=image;
 x=Math.floor(x);y=Math.floor(y);if(x<0||y<0||x>=w||y>=h)return false;
 const start=y*w+x,offset=start*4,target=Array.from(data.slice(offset,offset+4));
 if(target.every((v,i)=>v===replacement[i]))return false;
 const visited=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0;queue[tail++]=start;visited[start]=1;
 const matches=p=>{
  const o=p*4;
  if(target[3]<=10)return data[o+3]<=10;
  return Math.abs(data[o+3]-target[3])<=tolerance&&Math.abs(data[o]-target[0])<=tolerance&&Math.abs(data[o+1]-target[1])<=tolerance&&Math.abs(data[o+2]-target[2])<=tolerance;
 };
 const visit=p=>{if(!visited[p]){visited[p]=1;if(matches(p))queue[tail++]=p;}};
 while(head<tail){
  const p=queue[head++],o=p*4;data.set(replacement,o);
  const px=p%w,py=Math.floor(p/w);
  if(px>0)visit(p-1);if(px<w-1)visit(p+1);if(py>0)visit(p-w);if(py<h-1)visit(p+w);
 }
 return true;
}
function layerFromBitmap(bitmap,kind){
 const box=cropBounds(bitmap.getContext("2d",{willReadFrequently:true}).getImageData(0,0,bitmap.width,bitmap.height));
 if(!box)return null;
 const cropped=makeDrawingBitmap(box.w,box.h);cropped.getContext("2d").drawImage(bitmap,box.x,box.y,box.w,box.h,0,0,box.w,box.h);
 return {bitmap:cropped,x:box.x,y:box.y,w:box.w,h:box.h,rotation:0,kind};
}
function doDrawingFill(point,style){
 const before=objectSnapshot(),i=drawingObjectAt(point);
 if(i>=0){
  const original=drawObjects[i],bitmap=cloneDrawingBitmap(original.bitmap),c=bitmap.getContext("2d",{willReadFrequently:true});
  const local=localDrawingPoint(original,point),pixels=c.getImageData(0,0,bitmap.width,bitmap.height);
  if(fillPixels(pixels,local[0],local[1],hexRGB(style.fill))){c.putImageData(pixels,0,0);drawObjects[i]={...original,bitmap};renderDrawObjects();drawRemember(before);return;}
 }
 // A fill bounded by several separate strokes is stored as its own layer.
 const composite=drawSnapshot(),next=ctx.getImageData(0,0,drawingW,drawingH);
 if(!fillPixels(next,point[0],point[1],hexRGB(style.fill)))return;
 const bitmap=makeDrawingBitmap(),c=bitmap.getContext("2d"),mask=c.createImageData(drawingW,drawingH);
 for(let k=0;k<next.data.length;k+=4){
  if(next.data[k]!==composite.data[k]||next.data[k+1]!==composite.data[k+1]||next.data[k+2]!==composite.data[k+2]||next.data[k+3]!==composite.data[k+3])mask.data.set(next.data.subarray(k,k+4),k);
 }
 c.putImageData(mask,0,0);const layer=layerFromBitmap(bitmap,"fill");
 if(layer){drawObjects.push(layer);renderDrawObjects();drawRemember(before);}
}
function eraseDrawingSegment(a,b,g){
 const brush=Math.max(10,g.style.width*2);
 for(let i=0;i<drawObjects.length;i++){
  let o=drawObjects[i],bounds=drawingBounds(o);
  if(Math.max(a[0],b[0])+brush<bounds.x||Math.min(a[0],b[0])-brush>bounds.x+bounds.w||Math.max(a[1],b[1])+brush<bounds.y||Math.min(a[1],b[1])-brush>bounds.y+bounds.h)continue;
  if(!g.touched.has(i)){o=drawObjects[i]={...o,bitmap:cloneDrawingBitmap(o.bitmap)};g.touched.add(i);}
  const localStyle={...g.style,width:g.style.width*o.bitmap.width/o.w};
  drawPathSegment(localDrawingPoint(o,a),localDrawingPoint(o,b),localStyle,o.bitmap.getContext("2d"));
 }
 renderDrawObjects();
}
canvas.addEventListener("pointerdown",e=>{
 if(e.button!==0||drawGesture||drawLoading)return;e.preventDefault();
 const point=drawingPoint(e),before=objectSnapshot(),style=currentDrawStyle();
 if(style.tool==="select"){
  drawSelected=drawingObjectAt(point);syncDrawingSelection();if(drawSelected<0)return;
  drawGesture={kind:"move",pointer:e.pointerId,start:point,before,index:drawSelected,original:{...drawObjects[drawSelected]},changed:false};canvas.setPointerCapture(e.pointerId);return;
 }
 if(style.tool==="fill"){doDrawingFill(point,style);return;}
 drawSelected=-1;
 drawGesture={kind:"draw",pointer:e.pointerId,start:point,last:point,before,style,touched:new Set()};
 canvas.setPointerCapture(e.pointerId);
 if(style.tool==="eraser"){eraseDrawingSegment(point,point,drawGesture);return;}
 const draft=makeDrawingBitmap();drawGesture.draft=draft;
 const c=draft.getContext("2d");
 if(style.tool==="pen")drawPathSegment(point,point,style,c);else drawShape(point,point,style,c);
 renderDrawObjects(draft);
});
canvas.addEventListener("pointermove",e=>{
 const g=drawGesture;if(!g||g.pointer!==e.pointerId)return;e.preventDefault();
 const p=drawingPoint(e);
 if(g.kind==="move"){
  if(!g.changed&&Math.hypot(p[0]-g.start[0],p[1]-g.start[1])<2)return;
  g.changed=true;drawObjects[g.index]=fitDrawingObject({...g.original,x:g.original.x+p[0]-g.start[0],y:g.original.y+p[1]-g.start[1]});renderDrawObjects();return;
 }
 const points=typeof e.getCoalescedEvents==="function"?e.getCoalescedEvents():[e],events=points.length?points:[e];
 if(g.style.tool==="eraser"){for(const event of events){const q=drawingPoint(event);eraseDrawingSegment(g.last,q,g);g.last=q;}return;}
 const c=g.draft.getContext("2d");
 if(g.style.tool==="pen"){
  for(const event of events){const q=drawingPoint(event);drawPathSegment(g.last,q,g.style,c);g.last=q;}
 }else{c.clearRect(0,0,drawingW,drawingH);drawShape(g.start,p,g.style,c);}
 renderDrawObjects(g.draft);
});
function finishDrawing(e){
 const g=drawGesture;if(!g||g.pointer!==e.pointerId)return;
 drawGesture=null;
 if(e.type==="pointercancel"){restoreObjects(g.before);return;}
 const point=drawingPoint(e);
 if(g.kind==="move"){
  if(g.changed||Math.hypot(point[0]-g.start[0],point[1]-g.start[1])>2){drawObjects[g.index]=fitDrawingObject({...g.original,x:g.original.x+point[0]-g.start[0],y:g.original.y+point[1]-g.start[1]});drawRemember(g.before);}
  renderDrawObjects();return;
 }
 if(g.style.tool==="eraser"){
  eraseDrawingSegment(g.last,point,g);
  if(g.touched.size){
   drawObjects=drawObjects.filter((o,i)=>!g.touched.has(i)||cropBounds(o.bitmap.getContext("2d").getImageData(0,0,o.bitmap.width,o.bitmap.height),0));
   drawRemember(g.before);
  }
  renderDrawObjects();return;
 }
 const c=g.draft.getContext("2d");
 if(g.style.tool==="pen")drawPathSegment(g.last,point,g.style,c);
 else{c.clearRect(0,0,drawingW,drawingH);drawShape(g.start,point,g.style,c);}
 const layer=layerFromBitmap(g.draft,g.style.tool);
 if(layer){drawObjects.push(layer);drawRemember(g.before);if(g.style.tool!=="pen"){drawSelected=drawObjects.length-1;setDrawTool("select");}}
 renderDrawObjects();
}
canvas.addEventListener("pointerup",finishDrawing);canvas.addEventListener("pointercancel",finishDrawing);
function changeDrawingTransform(transform){
 const o=drawObjects[drawSelected];if(!o||drawGesture)return;
 const before=objectSnapshot();drawObjects[drawSelected]=transform(o);renderDrawObjects();drawRemember(before);
}
$("drawing-angle").onchange=e=>{if(Number.isFinite(e.target.valueAsNumber))changeDrawingTransform(o=>fitDrawingObject({...o,rotation:normalizeAngle(e.target.valueAsNumber)}));else syncDrawingSelection();};
$("drawing-angle").onkeydown=e=>{if(e.key==="-")e.preventDefault();};
$("drawing-zero").onclick=()=>changeDrawingTransform(o=>fitDrawingObject({...o,rotation:0}));
$("drawing-smaller").onclick=()=>changeDrawingTransform(o=>scaleDrawingObject(o,.9));
$("drawing-larger").onclick=()=>changeDrawingTransform(o=>scaleDrawingObject(o,1.1));
function removeDrawingObject(){
 if(!drawObjects[drawSelected]||drawGesture)return;
 const before=objectSnapshot();drawObjects.splice(drawSelected,1);drawSelected=-1;renderDrawObjects();drawRemember(before);
}
$("drawing-object-close").onclick=removeDrawingObject;
function beginDrawingTransform(e,kind){
 const o=drawObjects[drawSelected];if(!o||e.button!==0||drawGesture)return;
 e.preventDefault();e.stopPropagation();const index=drawSelected,original={...o},before=objectSnapshot(),button=e.currentTarget;
 const r=canvas.getBoundingClientRect(),cx=r.left+(o.x+o.w/2)*r.width/drawingW,cy=r.top+(o.y+o.h/2)*r.height/drawingH;
 const radius=Math.max(4,Math.hypot(e.clientX-cx,e.clientY-cy));let last=Math.atan2(e.clientY-cy,e.clientX-cx),delta=0,changed=false;
 drawGesture={kind:"transform",pointer:e.pointerId};button.setPointerCapture(e.pointerId);
 const move=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  let next;
  if(kind==="rotate"){
   const a=Math.atan2(ev.clientY-cy,ev.clientX-cx);let step=a-last;while(step>Math.PI)step-=2*Math.PI;while(step< -Math.PI)step+=2*Math.PI;last=a;delta+=step;
   next=fitDrawingObject({...original,rotation:normalizeAngle((original.rotation||0)+delta*180/Math.PI)});
  }else next=scaleDrawingObject(original,Math.hypot(ev.clientX-cx,ev.clientY-cy)/radius);
  changed=true;drawObjects[index]=next;renderDrawObjects();
 };
 const finish=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  if(ev.type==="pointerup"&&Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)>2)move(ev);
  button.removeEventListener("pointermove",move);button.removeEventListener("pointerup",finish);button.removeEventListener("pointercancel",finish);drawGesture=null;
  if(ev.type==="pointercancel")drawObjects[index]=original;else if(changed)drawRemember(before);
  renderDrawObjects();updateDrawControls();
 };
 button.addEventListener("pointermove",move);button.addEventListener("pointerup",finish);button.addEventListener("pointercancel",finish);
}
$("drawing-object-rotate").addEventListener("pointerdown",e=>beginDrawingTransform(e,"rotate"));
$("drawing-object-resize").addEventListener("pointerdown",e=>beginDrawingTransform(e,"resize"));
window.addEventListener("resize",()=>requestAnimationFrame(syncDrawingSelection));
function cropBounds(image,pad=5){
 const {width:w,height:h,data}=image;let left=w,top=h,right=-1,bottom=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>0){if(x<left)left=x;if(x>right)right=x;if(y<top)top=y;if(y>bottom)bottom=y;}
 if(right<0)return null;
 left=Math.max(0,left-pad);top=Math.max(0,top-pad);right=Math.min(w-1,right+pad);bottom=Math.min(h-1,bottom+pad);
 return {x:left,y:top,w:right-left+1,h:bottom-top+1};
}
function exportDrawing(){
 const box=cropBounds(drawSnapshot());if(!box){$("drawing-hint").textContent="Draw something before adding or downloading your artwork.";return null;}
 const out=document.createElement("canvas");out.width=box.w;out.height=box.h;
 out.getContext("2d").drawImage(canvas,box.x,box.y,box.w,box.h,0,0,box.w,box.h);
 return {src:out.toDataURL("image/png"),width:box.w,height:box.h,layers:drawObjects.map(o=>({src:o.bitmap.toDataURL("image/png"),x:o.x,y:o.y,w:o.w,h:o.h,rotation:normalizeAngle(o.rotation||0),kind:o.kind}))};
}
function openDrawingEditor(day=0,existing=null){
 if(drawingDialog.open||!loadFinished)return;
 if(annotating){annotating=false;inkSelected=null;paintWeekInk();updateInkControls();}
 activeNote?.blur();selectNote(null);selectImage(null);
 drawTarget={week:active,day,id:existing?.id||null};drawUndo=[];drawRedo=[];drawDirty=false;drawGesture=null;drawLoading=false;drawObjects=[];drawSelected=-1;
 ctx.clearRect(0,0,drawingW,drawingH);
 $("drawing-day").value=day;$("drawing-day").disabled=!!existing;
 $("drawing-insert").textContent=existing?"Save changes":"Add drawing";
 $("drawing-title").textContent=existing?"Edit drawing":"Drawing Editor";
 setDrawTool("pen");drawingDialog.showModal();
 if(existing){
  drawLoading=true;updateDrawControls();const target=drawTarget;
  async function imageBitmapFrom(src){
   if(typeof src!=="string"||!src.startsWith("data:image/"))throw Error("Invalid drawing source");
   const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=src;});
   const f=Math.min(1,drawingW/img.naturalWidth,drawingH/img.naturalHeight),bitmap=makeDrawingBitmap(img.naturalWidth*f,img.naturalHeight*f);
   bitmap.getContext("2d").drawImage(img,0,0,bitmap.width,bitmap.height);return bitmap;
  }
  (async()=>{
   let restored;
   try{
    if(Array.isArray(existing.drawingLayers)&&existing.drawingLayers.length&&existing.drawingLayers.every(o=>o&&["x","y","w","h"].every(k=>Number.isFinite(o[k]))&&o.w>0&&o.h>0&&typeof o.src==="string")){
     restored=await Promise.all(existing.drawingLayers.map(async o=>({...o,bitmap:await imageBitmapFrom(o.src),rotation:normalizeAngle(o.rotation||0)})));
    }else throw Error("Legacy flattened drawing");
   }catch(_){
    try{const bitmap=await imageBitmapFrom(existing.src),f=Math.min(1,(drawingW-24)/bitmap.width,(drawingH-24)/bitmap.height);restored=[{bitmap,x:(drawingW-bitmap.width*f)/2,y:(drawingH-bitmap.height*f)/2,w:bitmap.width*f,h:bitmap.height*f,rotation:0,kind:"raster"}];}
    catch(err){restored=[];}
   }
   if(drawTarget!==target||!drawingDialog.open)return;
   drawObjects=restored;drawLoading=false;renderDrawObjects();setDrawTool("select");
   if(!restored.length)$("drawing-hint").textContent="Unable to load the existing drawing.";
  })();
 }
}
$("open-drawing").onclick=()=>openDrawingEditor(currentSelection?.day??(activeNote?Number(activeNote.closest(".day-content").dataset.day):0));
$("edit-drawing").onclick=()=>{const item=selectedData(),day=currentSelection?.day;if(item?.drawing)openDrawingEditor(day,item);};
function closeDrawing(force=false){
 if(!force&&drawDirty&&!confirm("Discard unsaved drawing changes?"))return;
 drawTarget=null;drawDirty=false;drawGesture=null;drawLoading=false;drawingDialog.close();
}
$("drawing-close").onclick=()=>closeDrawing();
drawingDialog.addEventListener("cancel",e=>{e.preventDefault();closeDrawing();});
drawingDialog.addEventListener("keydown",e=>{
 if((e.key==="Delete"||e.key==="Backspace")&&drawTool==="select"&&!e.target?.matches?.("input,select,textarea")){e.preventDefault();removeDrawingObject();return;}
 if(e.altKey||!(e.ctrlKey||e.metaKey)||e.target?.matches?.("input,select,textarea"))return;
 const k=e.key.toLowerCase();if(k!=="z"&&k!=="y")return;
 e.preventDefault();e.stopPropagation();if(k==="y"||e.shiftKey)drawRedoAction();else drawUndoAction();
});
$("drawing-download").onclick=()=>{
 if(drawLoading||drawGesture)return;const image=exportDrawing();if(!image)return;
 const a=document.createElement("a");a.href=image.src;a.download="planner-drawing.png";a.click();
};
$("drawing-insert").onclick=()=>{
 if(!drawTarget||drawLoading||drawGesture)return;
 const image=exportDrawing();if(!image)return;
 const day=Number($("drawing-day").value),target=(app.weeks[drawTarget.week]||(app.weeks[drawTarget.week]=blank()))[day];
 let sticker;
 if(drawTarget.id){
  sticker=target.images.find(i=>i.id===drawTarget.id);if(!sticker){$("drawing-hint").textContent="The original drawing is no longer available.";return;}
  sticker.src=image.src;sticker.drawing=true;sticker.drawingLayers=image.layers;
 }else{
  const content=document.querySelector('.day-content[data-day="'+day+'"]'),ratio=content?content.clientWidth/content.clientHeight:2;
  let w=43,h=w*image.height/image.width*ratio;if(h>65){w*=65/h;h=65;}
  const id=globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2);
  sticker={id,src:image.src,name:"Drawing",drawing:true,drawingLayers:image.layers,x:(100-w)/2,y:(100-h)/2,w,h,rotation:0,z:nextStickerZ(drawTarget.week)};target.images.push(sticker);
 }
 const isActive=drawTarget.week===active;
 closeDrawing(true);
 if(isActive){currentSelection={day,id:sticker.id};render();}
 saveNow();
};
