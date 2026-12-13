import {blank,equal,pages,ordered,validate} from "./core.mjs";

const $ = id => document.getElementById(id);
const icon = (name,doc=document) => {
  const ns="http://www.w3.org/2000/svg", svg=doc.createElementNS(ns,"svg"),use=doc.createElementNS(ns,"use");
  svg.classList.add("glyph"); svg.setAttribute("aria-hidden","true"); use.setAttribute("href","/studio/icons.svg#"+name);
  svg.append(use); return svg;
};
for (const el of document.querySelectorAll("[data-icon]")) {
  el.prepend(icon(el.dataset.icon)); if (el.title) el.setAttribute("aria-label",el.title);
}
const trim = s => s.replace(/\s+/g," ").trim();
const repo = "https://api.github.com/repos/rubinshteindan-cloud/natalie-lactation/contents/studio/pages/";
const local = location.hostname === "127.0.0.1";
const urlKey = new URLSearchParams(location.hash.slice(1)).get("key");
let sessionKey = null;
if (local) {
  if (urlKey) sessionStorage.setItem("nb-studio-key",urlKey);
  sessionKey = sessionStorage.getItem("nb-studio-key");
  if (urlKey) history.replaceState(null,"",location.pathname+location.search);
}
let page = Object.hasOwn(pages,new URLSearchParams(location.search).get("page")) ? new URLSearchParams(location.search).get("page") : "home";
let api, frame, base, draft, selectedField, selectedBox, groupId, grip, dragged, activeText, activeStart, preview=false, epoch=0, busy=false, authenticatedToken="";
let undo=[], redo=[], storageOK=true;
let moveHandle, moving=null;
const positionKeys=()=>frame?.defaultView.matchMedia("(max-width:700px)").matches?["phoneX","phoneY"]:["x","y"];
const status = (s,bad=false) => { $("status").textContent=s; $("status").toggleAttribute("data-bad",bad); };
const storageKey = () => "nb.visual.v1."+page;
const dirty = () => draft && !equal(base,draft);
const initialPanel = !matchMedia("(max-width:750px)").matches;
function panel(on) { document.body.classList.toggle("panel-hidden",!on); $("panel-toggle").setAttribute("aria-expanded",String(on)); }
panel(initialPanel); $("panel-toggle").onclick=()=>panel(document.body.classList.contains("panel-hidden")); $("close-panel").onclick=()=>panel(false);
function buttons() {
  $("undo").disabled = !undo.length || busy; $("redo").disabled=!redo.length || busy;
  $("discard").disabled=!dirty() || busy; $("publish").disabled=!dirty() || busy || !api || !!api.error;
}
function storeDraft() {
  storageOK=true;
  try { if (dirty()) localStorage.setItem(storageKey(),JSON.stringify({base,draft})); else localStorage.removeItem(storageKey()); }
  catch { storageOK=false; }
  buttons();
  status(!storageOK ? "אין מקום לשמירת הטיוטה בדפדפן. השאירי את הלשונית פתוחה עד הפרסום." : dirty() ? "טיוטה נשמרה במכשיר הזה" : "אין שינויים לפרסום",!storageOK);
}
function display() {
  api.apply(draft,activeText); updateLayers(); updateFields(); placeGrip(); buttons();
}
function checkpoint(previous) {
  if (!equal(previous,draft)) { undo.push(previous); if (undo.length>45) undo.shift(); redo=[]; }
}
function mutate(change) {
  if (!api || busy) return;
  finishTyping();
  const next=structuredClone(draft); change(next); validate(next);
  if (equal(draft,next)) return;
  const prev=draft; draft=next; checkpoint(prev); display(); storeDraft();
}
function property(doc, map, id, key, value) {
  const obj = doc[map][id] ||= {};
  if (value === undefined || value === "") delete obj[key]; else obj[key]=value;
  if (!Object.keys(obj).length) delete doc[map][id];
}
function fieldProp(k,v) { if (selectedField) mutate(doc=>property(doc,"fields",selectedField,k,v)); }
function finishTyping() {
  if (!activeText) return;
  const el=activeText; activeText=null;
  el.removeAttribute("contenteditable"); el.removeAttribute("data-ve-writing");
  checkpoint(activeStart); activeStart=null;
  api.apply(draft); buttons();
}
function historyStep(back) {
  finishTyping(); const from=back?undo:redo,to=back?redo:undo; if (!from.length) return;
  to.push(draft); draft=from.pop(); display(); storeDraft();
}
$("undo").onclick=()=>historyStep(true); $("redo").onclick=()=>historyStep(false);
function shortcut(e) {
  if (!(e.ctrlKey||e.metaKey) || !["z","y"].includes(e.key.toLowerCase())) return;
  if (e.target.closest("textarea,input,[contenteditable]")) return;
  e.preventDefault(); historyStep(e.key.toLowerCase()==="z"&&!e.shiftKey);
}
document.addEventListener("keydown",shortcut);
function selectBox(id,scroll=false) {
  if (!api.blocks.has(id)) return;
  selectedBox=id; const b=api.blocks.get(id);
  groupId=b.group.id; $("group").value=groupId;
  frame.querySelector("[data-ve-selected]")?.removeAttribute("data-ve-selected");
  b.el.setAttribute("data-ve-selected","");
  if (scroll) b.el.scrollIntoView({block:"center",behavior:"instant"});
  updateLayers(); placeGrip();
}
function selectField(id) {
  selectedField=id;
  frame.querySelectorAll("[data-ve-focused]").forEach(el=>el.removeAttribute("data-ve-focused"));
  if (id) for (const {el} of api.fields.get(id).items) el.setAttribute("data-ve-focused","");
  updateFields();
}
function updateFields() {
  const f=api.fields.get(selectedField); $("field-controls").hidden=!f; if (!f) return;
  const o=f.items[0], v=draft.fields[f.id]||{};
  $("field-title").textContent=({text:"טקסט נבחר",image:"תמונה נבחרת",date:"מועד הסדנה"})[f.kind];
  $("text-wrap").hidden=f.kind!=="text"; $("type-style").hidden=f.kind!=="text";
  $("image-wrap").hidden=f.kind!=="image"; $("date-wrap").hidden=f.kind!=="date";
  if (f.kind==="text") {
    if (document.activeElement!==$("text")) $("text").value=v.text ?? trim(o.text);
    const color=getComputedStyle(o.el).color.match(/\d+/g);
    $("color").value=v.color || (color ? "#"+color.slice(0,3).map(n=>(+n).toString(16).padStart(2,"0")).join(""):"#203139");
    $("bold").setAttribute("aria-pressed",String(v.bold ?? +getComputedStyle(o.el).fontWeight>=600)); $("text-align").value=v.align || "";
  } else if (f.kind==="date") {
    $("event-date").value=v.date || api.fields.get(f.id).items.find(o=>o.el.dataset.copy==="date").text.split(".").reverse().join("-");
  } else $("alt").value=v.alt ?? o.alt ?? "";
}
function updateLayers() {
  if (!groupId) return;
  const g=api.groups.get(groupId), ids=ordered(g.blocks.map(b=>b.id),draft.groups[groupId]);
  const list=$("layers"); list.replaceChildren();
  for (const id of ids) {
    const li=document.createElement("li"), btn=document.createElement("button"); btn.type="button"; btn.className="layer"; btn.dataset.box=id;
    btn.setAttribute("aria-current",String(id===selectedBox)); btn.draggable=true;
    const b=api.blocks.get(id); btn.append(icon("GripVertical"),b.label); li.append(btn); list.append(li);
  }
  const i=ids.indexOf(selectedBox); $("up").disabled=i<=0; $("down").disabled=i<0||i===ids.length-1;
  $("box-controls").hidden=i<0;
  const b=draft.boxes[selectedBox]||{}; $("width").value=b.width??100; $("width-value").value=b.width ? b.width+"%":"מקורי";
  $("gap").value=b.gap??0; $("gap-value").value=b.gap!==undefined ? b.gap+" px":"מקורי"; $("box-align").value=b.align||"";
  const [x,y]=positionKeys();$("pos-x").value=b[x]||0;$("pos-y").value=b[y]||0;
}
function reorder(id,to) {
  const b=api.blocks.get(id); if (!b || !Number.isInteger(to)) return;
  const ids=b.group.blocks.map(b=>b.id), order=ordered(ids,draft.groups[b.group.id]), from=order.indexOf(id);
  if (to===from || to<0 || to>=order.length) return;
  order.splice(from,1); order.splice(to,0,id);
  mutate(doc=>{ if (equal(order,ids)) delete doc.groups[b.group.id]; else doc.groups[b.group.id]=order; });
  selectBox(id,true);
}
function nudge(delta) {
  const b=api.blocks.get(selectedBox); if (!b) return;
  reorder(b.id, ordered(b.group.blocks.map(b=>b.id),draft.groups[b.group.id]).indexOf(b.id)+delta);
}
$("up").onclick=()=>nudge(-1); $("down").onclick=()=>nudge(1);
$("group").onchange=e=>{const g=api.groups.get(e.target.value); selectField(null); selectBox(ordered(g.blocks.map(b=>b.id),draft.groups[g.id])[0],true);};
$("layers").onclick=e=>{ const b=e.target.closest("[data-box]"); if(b){ finishTyping(); selectField(null); selectBox(b.dataset.box,true); }};
function dragStart(e,id) {
  if (!id || preview || busy) {e.preventDefault();return;}
  finishTyping(); dragged=id; e.dataTransfer.effectAllowed="move"; e.dataTransfer.setData("text/plain",id);
}
function dragTarget(e) {
  if (!dragged) return;
  const g=api.blocks.get(dragged).group;
  for(let el=e.target;el?.closest;el=el.parentElement){
    const id=el.dataset.box || el.dataset.veBox;
    if(api.blocks.get(id)?.group===g) return {el,id,g};
  }
}
function clearDrop() { frame?.querySelectorAll("[data-ve-drop]").forEach(e=>e.removeAttribute("data-ve-drop")); document.querySelectorAll(".dragover").forEach(e=>e.classList.remove("dragover")); }
function dragOver(e) { const t=dragTarget(e); if(!t) return; e.preventDefault(); e.dataTransfer.dropEffect="move"; clearDrop(); if(t.el.ownerDocument===frame)t.el.setAttribute("data-ve-drop","");else t.el.classList.add("dragover"); }
function drop(e) {const t=dragTarget(e); if(!t)return; e.preventDefault(); const old=dragged; dragged=null; clearDrop(); reorder(old,ordered(t.g.blocks.map(b=>b.id),draft.groups[t.g.id]).indexOf(t.id));}
$("layers").addEventListener("dragstart",e=>dragStart(e,e.target.closest("[data-box]")?.dataset.box));
for(const [event,fn] of [["dragover",dragOver],["drop",drop],["dragend",()=>{dragged=null;clearDrop();}]]) $("layers").addEventListener(event,fn);
function placeGrip(){
  if(!grip || !api)return;
  const box=api.blocks.get(selectedBox)?.el; if(!box || preview){grip.hidden=true;if(moveHandle)moveHandle.hidden=true;return;}
  const r=box.getBoundingClientRect(),win=frame.defaultView;
  grip.hidden=r.bottom<5 || r.top>win.innerHeight-10;
  grip.style.top=Math.max(3,r.top+2)+"px";grip.style.left=Math.max(3,Math.min(win.innerWidth-36,r.left+3))+"px";
  if(moveHandle){moveHandle.hidden=grip.hidden && !moving;moveHandle.style.top=grip.style.top;moveHandle.style.left=Math.min(win.innerWidth-35,parseFloat(grip.style.left)+33)+"px";}
}
function attach(){
  grip=frame.createElement("button"); grip.type="button";grip.title="גרירת התיבה למקום אחר בקבוצה";grip.setAttribute("aria-label",grip.title);
  grip.id="ve-grip";grip.draggable=true;grip.append(icon("GripVertical",frame));frame.body.append(grip);
  moveHandle=frame.createElement("button");moveHandle.id="ve-move";moveHandle.type="button";moveHandle.title="גרירה חופשית של התיבה";moveHandle.setAttribute("aria-label",moveHandle.title);moveHandle.append(icon("Move",frame));frame.body.append(moveHandle);
  moveHandle.addEventListener("pointerdown",e=>{
    if(e.button!==0||!selectedBox||moving||busy||preview)return;
    finishTyping();e.preventDefault();e.stopPropagation();const [x,y]=positionKeys(),val=draft.boxes[selectedBox]||{};
    moving={pointer:e.pointerId,box:selectedBox,x,y,left:val[x]||0,top:val[y]||0,startX:e.clientX,startY:e.clientY,before:structuredClone(draft)};
    moveHandle.setPointerCapture(e.pointerId);
  });
  moveHandle.addEventListener("pointermove",e=>{
    if(!moving||e.pointerId!==moving.pointer)return;
    const m=moving, clamp=n=>Math.max(-240,Math.min(240,Math.round(n)));
    const x=clamp(m.left+e.clientX-m.startX),y=clamp(m.top+e.clientY-m.startY);
    property(draft,"boxes",m.box,m.x,x||undefined);property(draft,"boxes",m.box,m.y,y||undefined);
    api.apply(draft);$("pos-x").value=x;$("pos-y").value=y;placeGrip();
  });
  function endMove(e){
    if(!moving || e.pointerId!==moving.pointer)return;const m=moving;moving=null;
    if(e.type==="pointercancel")draft=m.before;else checkpoint(m.before);
    display();storeDraft();
  }
  for(const event of ["pointerup","pointercancel","lostpointercapture"])moveHandle.addEventListener(event,endMove);
  const style=frame.createElement("style");style.textContent=`
    html[data-ve-edit] [data-ve-field]:hover,html[data-ve-edit] [data-ve-focused]{outline:2px dashed #19786d;outline-offset:2px}
    html[data-ve-edit] [data-ve-field]{cursor:text} html[data-ve-edit] img[data-ve-field]{cursor:pointer}
    html[data-ve-edit] [data-ve-selected]{outline:2px solid #177167;outline-offset:-2px}
    html[data-ve-edit] [data-ve-writing]{outline:2px solid #177167;cursor:text}
    html[data-ve-edit] [data-ve-drop]{outline:4px dashed #d07537!important;outline-offset:-4px}
    :is(#ve-grip,#ve-move){position:fixed;z-index:2147483646;width:32px;height:29px;min-height:0;display:grid;place-items:center;padding:0;border:1px solid white;border-radius:4px;background:#165f58;color:white;cursor:grab}
    #ve-move{cursor:move;touch-action:none}
    :is(#ve-grip,#ve-move)[hidden],html:not([data-ve-edit]) :is(#ve-grip,#ve-move){display:none}:is(#ve-grip,#ve-move) svg{width:20px;height:20px;stroke:currentColor;stroke-width:1.8;fill:none}
  `;frame.head.append(style);
  frame.documentElement.toggleAttribute("data-ve-edit",!preview);
  frame.defaultView.addEventListener("scroll",placeGrip,{passive:true}); frame.defaultView.addEventListener("resize",()=>{placeGrip();if(api)updateLayers();});
  frame.addEventListener("keydown",shortcut); frame.addEventListener("dragover",dragOver); frame.addEventListener("drop",drop);
  frame.addEventListener("dragend",()=>{dragged=null;clearDrop();});grip.addEventListener("dragstart",e=>dragStart(e,selectedBox));
  frame.addEventListener("submit",e=>{e.preventDefault();e.stopImmediatePropagation();},true);
  frame.addEventListener("click",e=>{
    if(e.target.closest("#ve-grip,#ve-move")) return;
    const link=e.target.closest("a");
    if(link || e.target.closest("button[type=submit]")) {
      e.preventDefault(); e.stopImmediatePropagation();
      if(preview && link?.hash && link.origin===location.origin && link.pathname===frame.location.pathname) frame.getElementById(link.hash.slice(1))?.scrollIntoView();
      if(preview) return;
    }
    if(preview || busy) return;
    const target=e.target.closest("[data-ve-field]"),box=e.target.closest("[data-ve-box]");
    if(target!==activeText) finishTyping();
    if(box) selectBox(box.dataset.veBox);
    selectField(target?.dataset.veField || null);
    if(!target || api.fields.get(selectedField).kind!=="text" || target===activeText) return;
    if(target.tagName==="SUMMARY") {e.preventDefault();target.parentElement.open=true;}
    activeStart=structuredClone(draft); activeText=target; target.setAttribute("contenteditable","plaintext-only");target.setAttribute("data-ve-writing","");
    target.focus({preventScroll:true});
    const r=frame.caretRangeFromPoint?.(e.clientX,e.clientY);
    if(r && target.contains(r.startContainer)){const s=frame.getSelection();s.removeAllRanges();s.addRange(r);}
  },true);
  frame.addEventListener("input",e=>{
    if(e.target!==activeText || !activeText)return;
    const value=activeText.innerText.slice(0,8000), f=api.fields.get(activeText.dataset.veField);
    if(activeText.innerText.length>8000)activeText.textContent=value;
    property(draft,"fields",f.id,"text",value===trim(f.items[0].text)?undefined:value);
    // Empty strings intentionally clear a label; style resets use undefined.
    if(!value) (draft.fields[f.id]||={}).text="";
    api.apply(draft,activeText);updateFields();storeDraft();
  });
  frame.addEventListener("focusout",e=>{if(e.target===activeText)finishTyping();});
}
function ready(win,token){
  if(token!==epoch || api || !win.nbVisualPage) return;
  api=win.nbVisualPage;frame=win.document;base=structuredClone(api.original);draft=structuredClone(base);
  let conflict=false;
  try {
    const raw=localStorage.getItem(storageKey());
    if(raw){const saved=JSON.parse(raw);validate(saved.base);validate(saved.draft);
      if(!equal(saved.draft,base)){conflict=!equal(saved.base,base);base=saved.base;draft=saved.draft;}
    } else {
      const submitted=JSON.parse(localStorage.getItem(storageKey()+".submitted")||"null");
      if(submitted && equal(submitted.previous,base) && Date.now()-submitted.time<10*60000){base=validate(submitted.next);draft=structuredClone(base);}
    }
  } catch {status("לא ניתן לקרוא את הטיוטה הישנה.",true);}
  $("group").replaceChildren(...[...api.groups.values()].map(g=>new Option(g.label,g.id)));
  attach();groupId="sections"; selectBox(api.groups.get(groupId).blocks[0].id); selectField(null);display();
  status(api.error || (conflict?"יש גרסה חדשה באתר. הטיוטה נשמרה; הפרסום מוגן מדריסה.":dirty()?"הטיוטה שלך נטענה":"הגרסה שפורסמה"),!!api.error||conflict);
}
function loadPage(next){
  finishTyping(); const token=++epoch;page=next; api=frame=grip=moveHandle=moving=groupId=selectedBox=selectedField=null;draft=null;undo=[];redo=[];
  $("layers").replaceChildren();$("group").replaceChildren();$("field-controls").hidden=$("box-controls").hidden=true;
  $("page").value=page;$("live").href=new URL(pages[page],"https://nataliebartfeld.co.il");buttons();
  const url=new URL(location.href);url.searchParams.set("page",page);history.replaceState(null,"",url);status("טוען את העמוד…");
  const iframe=$("canvas");iframe.onload=()=>{if(token!==epoch)return;const win=iframe.contentWindow;
    win.addEventListener("nb-studio-ready",()=>ready(win,token),{once:true});ready(win,token);};
  iframe.src=pages[page]+"?studio=1";
}
$("page").onchange=e=>loadPage(e.target.value);
for(const [id,on] of [["desktop",false],["mobile",true]]) $(id).onclick=()=>{
  document.body.classList.toggle("phone",on);$("mobile").setAttribute("aria-pressed",String(on));$("desktop").setAttribute("aria-pressed",String(!on));};
$("preview").onclick=()=>{finishTyping();preview=!preview;document.body.classList.toggle("preview",preview);$("preview").setAttribute("aria-pressed",String(preview));
  frame?.documentElement.toggleAttribute("data-ve-edit",!preview);placeGrip();};
$("width").oninput=e=>$("width-value").value=e.target.value+"%";$("gap").oninput=e=>$("gap-value").value=e.target.value+" px";
for(const id of ["width","gap","box-align"]) $(id).onchange=e=>mutate(doc=>property(doc,"boxes",selectedBox,id==="box-align"?"align":id,id==="box-align"?e.target.value:+e.target.value));
for(const [i,id] of ["pos-x","pos-y"].entries()) $(id).onchange=e=>{
  const n=Math.max(-240,Math.min(240,Math.round(+e.target.value||0)));e.target.value=n;
  mutate(doc=>property(doc,"boxes",selectedBox,positionKeys()[i],n||undefined));
};
$("box-reset").onclick=()=>mutate(doc=>delete doc.boxes[selectedBox]);
$("text").onchange=e=>{const t=e.target.value;mutate(doc=>{(doc.fields[selectedField]||={}).text=t;});};
$("alt").onchange=e=>fieldProp("alt",e.target.value);$("event-date").onchange=e=>{if(e.target.value)fieldProp("date",e.target.value);};
$("bold").onclick=()=>fieldProp("bold",$("bold").getAttribute("aria-pressed")!=="true");
$("color").onchange=e=>fieldProp("color",e.target.value);$("text-align").onchange=e=>fieldProp("align",e.target.value);
$("field-reset").onclick=()=>mutate(doc=>delete doc.fields[selectedField]);
$("image-file").onchange=async e=>{
  const file=e.target.files[0], id=selectedField, sequence=epoch;e.target.value="";if(!file)return;
  try { if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>12*1024*1024)throw Error("בחרי תמונת JPG, PNG או WebP עד 12MB.");
    const img=await createImageBitmap(file); const canvas=document.createElement("canvas");let image,cap=960;
    do {const s=Math.min(1,cap/Math.max(img.width,img.height));canvas.width=Math.max(1,Math.round(img.width*s));canvas.height=Math.max(1,Math.round(img.height*s));
      canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);image=canvas.toDataURL("image/webp",.78);cap=Math.floor(cap*.75);
    }while(image.length>300000&&cap>120);img.close();
    if(sequence===epoch)mutate(doc=>property(doc,"fields",id,"image",image));
  }catch(err){status(err.message,true);}
};
$("discard").onclick=()=>{if(!confirm("לבטל את טיוטת העמוד הזה ולחזור לגרסה שפורסמה?"))return;
  localStorage.removeItem(storageKey());loadPage(page);};
async function publishWeb(token){
  const headers={Authorization:"Bearer "+token,Accept:"application/vnd.github+json"};
  const file=repo+page+".json";const r=await fetch(file+"?ref=main",{headers,cache:"no-store"});
  if(!r.ok)throw Error("לא הצלחנו לקרוא את המאגר. בדקי את מפתח הפרסום ואת ההרשאות.");
  const body=await r.json(), bytes=Uint8Array.from(atob(body.content),c=>c.charCodeAt(0)),latest=validate(JSON.parse(new TextDecoder().decode(bytes)));
  if(equal(latest,draft))return;
  if(!equal(latest,base))throw Error("העמוד השתנה מאז פתיחת הטיוטה. השינויים שלך לא נדרסו. בטלי את הטיוטה כדי לטעון את הגרסה החדשה.");
  const raw=new TextEncoder().encode(JSON.stringify(draft)+"\n"); let binary="";
  for(let i=0;i<raw.length;i+=16384)binary+=String.fromCharCode(...raw.subarray(i,i+16384));
  const put=await fetch(file,{method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({message:"Publish "+page+" from visual studio",branch:"main",sha:body.sha,content:btoa(binary)})});
  if(!put.ok)throw Error(put.status===409?"יש שינוי מקביל באתר. הטיוטה נשמרה.":"הפרסום נכשל. בדקי הרשאת כתיבה למאגר; הטיוטה נשמרה.");
}
$("publish").onclick=()=>{
  finishTyping();if(!dirty())return;
  $("publish-error").textContent="";$("web-auth").hidden=!!sessionKey;
  $("publish-info").textContent="לפרסם את השינויים בעמוד "+$("page").selectedOptions[0].text+" לכל המבקרות באתר?";
  $("token").value=authenticatedToken;$("publish-dialog").showModal();
};
$("cancel").onclick=()=>{if(!busy)$("publish-dialog").close();};
$("publish-dialog").addEventListener("cancel",e=>{if(busy)e.preventDefault();});
$("publish-form").onsubmit=async e=>{
  e.preventDefault();if(busy || !dirty())return;const token=$("token").value.trim();
  if(!sessionKey && !token){$("token").focus();$("publish-error").textContent="נדרש מפתח פרסום.";return;}
  busy=true;buttons();$("confirm").disabled=$("cancel").disabled=true;$("publish-error").textContent="";
  try {
    validate(draft);
    if(sessionKey){
      const r=await fetch("/_studio/publish",{method:"POST",headers:{"Content-Type":"application/json","X-Studio-Key":sessionKey},body:JSON.stringify({page,base,draft})});
      const data=await r.json();if(!r.ok)throw Error(data.error||(r.status===403?"פתחי מחדש את קיצור הדרך לעורך במחשב. הטיוטה נשמרה.":"הפרסום נכשל. הטיוטה נשמרה."));
    }else{await publishWeb(token);authenticatedToken=token;}
    try{localStorage.setItem(storageKey()+".submitted",JSON.stringify({previous:base,next:draft,time:Date.now()}));}catch{}
    base=structuredClone(draft);api.original=structuredClone(base);undo=[];redo=[];storeDraft();$("publish-dialog").close();
    status("השינויים נשלחו לפרסום. האתר יתעדכן לאחר ההעלאה ל־Cloudflare.");
  }catch(err){$("publish-error").textContent=err.message;}finally{busy=false;$("confirm").disabled=$("cancel").disabled=false;buttons();}
};
window.addEventListener("beforeunload",e=>{if(busy||(!storageOK&&dirty())){e.preventDefault();e.returnValue="";}});
loadPage(page);
