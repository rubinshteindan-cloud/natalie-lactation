import {blank, ordered, validate} from "./core.mjs";

const page = location.pathname.startsWith("/workshop") ? "workshop" : "home";
const url = "/studio/pages/" + page + ".json";
const asset = fetch(url, {cache:"no-cache"}).then(r => {
  if (!r.ok) throw Error("לא ניתן לטעון את הגרסה שפורסמה.");
  return r.json();
}).then(validate).then(doc => ({doc}), error => ({error}));
await window.nbPageContentReady;
const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
const fields = new Map(), groups = new Map(), blocks = new Map();
const baseStyle = el => el.getAttribute("style");
const putStyle = (el, style) => style === null ? el.removeAttribute("style") : el.setAttribute("style",style);
const plain = s => s.replace(/\s+/g," ").trim();
const str = el => plain(el.textContent);

function field(id, el, kind = "text") {
  if (!el) return;
  if (!fields.has(id)) fields.set(id, {id,kind,items:[]});
  el.dataset.veField = id;
  fields.get(id).items.push({el,text:el.textContent,src:el.getAttribute("src"),alt:el.getAttribute("alt"),style:baseStyle(el)});
}
function fieldList(prefix, selector, kind) {
  all(selector).forEach((el,i) => field(prefix+"."+i,el,kind));
}
// Wrap only the label's text node so its icon, input or other markup survives edits.
function mixed(prefix, selector) {
  all(selector).forEach((el,i) => {
    const node = [...el.childNodes].find(n => n.nodeType === 3 && plain(n.textContent));
    if (!node) return;
    const span = document.createElement("span");
    span.textContent = node.textContent;
    node.replaceWith(span);
    field(prefix+"."+i,span);
  });
}
function group(id, label, parentSelector, items, slots) {
  const parent = $(parentSelector);
  if (!parent) return;
  const g = {id,label,parent,blocks:[],slots};
  const entries = typeof items === "string" ? [...parent.querySelectorAll(":scope > "+items)].map((el,i) =>
    [id+"."+i,str(el.querySelector("h2,h3,summary,dt") || el).slice(0,40),el]) : items.map(([k,l,s])=>[k,l,parent.querySelector(":scope > "+s)]);
  for (const [k,l,el] of entries) {
    if (!el) continue;
    const b = {id:k,label:l,el,group:g,style:baseStyle(el)};
    el.dataset.veBox = k; g.blocks.push(b); blocks.set(k,b);
  }
  groups.set(id,g);
}
if (page === "home") {
  all("[data-content]").forEach(el => field(el.dataset.content,el));
  for (const [k,s] of Object.entries({
    brand:".brand strong,.brand small",menu:".nav-links a",factsHeading:".fact-heading > span",
    calcTitle:".feeding-calculator-head span",calcLabel:".feeding-calculator label",
    calcHeader:".feeding-result > div > span",calcNote:".feeding-calculator > small",
    aboutCopy:"#about > div > h2,#about > div > p",meeting:".note h3,.note li",
    contactCopy:"#contact h2,#contact p",footer:"footer > span",
    byline:".home-byline",portraitCaption:".portrait-frame figcaption",workshopLink:".site-footer a[href='/workshop/']"
  })) fieldList(k,s);
  mixed("cta",".hero-actions a,.contact-actions a");
  field("portrait",$(".portrait-frame img"),"image"); field("logo",$(".brand img"),"image");
  group("sections","חלקי הדף","main",[
    ["hero","פתיח ותמונה",".hero"],["guides","עובדות ומחשבון",".guides"],["intro","הקדמה",".intro"],["support","איך אפשר לעזור",".support"],
    ["about","קצת עליי","#about"],["testimonials","המלצות",".testimonials"],["contact","יצירת קשר","#contact"]
  ]);
  group("heroBoxes","תיבות בפתיח",".hero",[
    ["heroCopy","טקסט הפתיח",".hero-copy"],["heroPortrait","תמונת נטלי",".hero-visual"]
  ]);
  group("guideBoxes","עובדות ומחשבון",".guides-inner",[
    ["factBox","עובדות מתחלפות",".rotating-fact"],["calculator","מחשבון הנקה",".feeding-calculator"]
  ]);
  group("introBoxes","תוכן הפתיח",".hero-copy",[
    ["bylineBox","שם ותפקיד",".eyebrow"],["headline","כותרת","h1"],["description","פסקת פתיחה",".hero-introduction"],["actions","כפתורי קשר",".hero-actions"]
  ]);
  group("cards","כרטיסי השירות",".support-grid","article");
  group("aboutBoxes","תיבות היכרות","#about",[["bio","היכרות","div"],["meetingBox","מה קורה בפגישה","aside"]]);
} else {
  all("[data-copy]").forEach(el => field(["date","dateShort","dateWeekday"].includes(el.dataset.copy) ? "eventDate" : "copy."+el.dataset.copy,el,["date","dateShort","dateWeekday"].includes(el.dataset.copy) ? "date":"text"));
  for (const [k,s] of Object.entries({
    menu:".nav a",cta:".header .button,.hero .button,.details .button",
    heading:"#details-title,#faq-title,#register-title",detailLabel:".facts dt:not([data-copy])",
    topicTitle:"#topics h3",topicText:"#topics p",question:"#faq-items summary",answer:"#faq-items p",
    privacy:"#registration-privacy"
  })) fieldList(k,s);
  mixed("eyebrow",".audience .eyebrow,.learning .eyebrow");
  mixed("formLabel",".registration-fields label");
  field("postcard",$(".postcard img"),"image"); field("portrait",$(".profile-photo"),"image"); field("logo",$(".brand-mark"),"image");
  group("sections","חלקי הדף","main",[
    ["hero","פתיח",".hero"],["audience","למי הסדנה מתאימה",".audience"],["learning","מה נלמד",".learning"],
    ["profile","קצת עליי",".profile"],["details","פרטי הסדנה",".details"],["faq","שאלות נפוצות",".faq"],["register","הרשמה",".register"]
  ]);
  group("heroBoxes","תיבות בפתיח",".hero",[["heroText","טקסט",".hero-copy"],["heroImage","גלויה",".postcard"]]);
  group("profileBoxes","תיבות היכרות",".profile-inner",[["photoBox","תמונה","figure"],["profileBox","טקסט",".profile-copy"]],["portrait","copy"]);
  group("topics","כרטיסי נושאים","#topics","li");
  group("detailBoxes","פרטי המפגש",".facts","div");
  group("questions","שאלות ותשובות","#faq-items","details");
  group("registrationBoxes","תיבות הרשמה",".register-inner",[["registerText","כותרת ופתיח","div:first-child"],["formBox","טופס ההרשמה",".form-card"]]);
}
const pushed = await asset;
const original = pushed.doc || blank();
let current = blank();
const offsetStyle=document.createElement("style");
offsetStyle.textContent="[data-ve-offset]{translate:var(--ve-x,0px) var(--ve-y,0px)} @media(max-width:700px){[data-ve-offset]{translate:var(--ve-phone-x,0px) var(--ve-phone-y,0px)}}";
document.head.append(offsetStyle);
function apply(doc, editing) {
  validate(doc);
  for (const [id,f] of fields) {
    if (!(id in doc.fields) && !(id in current.fields)) continue;
    const v = doc.fields[id] || {};
    for (const o of f.items) {
      const el = o.el;
      if (f.kind === "image") {
        el.setAttribute("src",v.image ?? o.src);
        el.setAttribute("alt",v.alt ?? o.alt ?? "");
      } else if (f.kind === "date") {
        if (v.date) {
          const [y,m,d] = v.date.split("-");
          el.textContent = el.dataset.copy === "date" ? [d,m,y].join(".") : new Intl.DateTimeFormat("he-IL",
            el.dataset.copy === "dateWeekday" ? {weekday:"long",timeZone:"UTC"} : {day:"2-digit",month:"2-digit",timeZone:"UTC"}).format(new Date(v.date+"T12:00:00Z"));
        } else el.textContent = o.text;
      } else if (el !== editing) {
        const val = v.text ?? o.text;
        if (el.textContent !== val) el.textContent = val;
      }
      putStyle(el,o.style);
      if (v.color) el.style.color = v.color;
      if (v.align) { el.style.textAlign = v.align; if (getComputedStyle(el).display === "inline") el.style.display = "inline-block"; }
      if ("bold" in v) el.style.fontWeight = v.bold ? "700" : "400";
      if (v.text && v.text.includes("\n")) el.style.whiteSpace = "pre-line";
    }
  }
  for (const g of groups.values()) {
    const ids = g.blocks.map(b=>b.id);
    const order = ordered(ids,doc.groups[g.id]);
    const moved = order.some((id,i)=>id !== ids[i]);
    if (g.id in doc.groups || g.id in current.groups) {
      const before = [...g.parent.children].filter(el => ids.includes(el.dataset.veBox));
      // Only move nodes that changed slots; input state and listeners stay on the actual nodes.
      if (before.some((el,i)=>el.dataset.veBox !== order[i])) order.forEach(id=>g.parent.append(blocks.get(id).el));
    }
    for (const [i,id] of order.entries()) {
      const b = blocks.get(id), el = b.el, v = doc.boxes[id] || {};
      if (!g.slots && !(id in doc.boxes) && !(id in current.boxes)) continue;
      // Text may itself be a movable box. Restore only layout properties here.
      for (const prop of ["grid-area","inline-size","max-inline-size","margin-inline-start","margin-inline-end","margin-block-start","justify-self"]) el.style.removeProperty(prop);
      if (moved && g.slots) el.style.gridArea = g.slots[i];
      if (v.width) { el.style.inlineSize = v.width+"%"; el.style.maxInlineSize = "100%"; }
      if (v.align || v.width) {
        const a = v.align || "center";
        el.style.justifySelf = a; el.style.marginInlineStart = a === "start" ? "0":"auto"; el.style.marginInlineEnd = a === "end" ? "0":"auto";
      }
      if ("gap" in v) el.style.marginBlockStart = v.gap+"px";
      el.toggleAttribute("data-ve-offset",!!(v.x||v.y||v.phoneX||v.phoneY));
      for(const [k,css] of [["x","--ve-x"],["y","--ve-y"],["phoneX","--ve-phone-x"],["phoneY","--ve-phone-y"]]){
        if(v[k])el.style.setProperty(css,v[k]+"px");else el.style.removeProperty(css);
      }
    }
  }
  current = structuredClone(doc);
}
apply(original);
// The public document exposes no write endpoint. The same-origin studio drives only its own frame.
if (window !== parent && new URLSearchParams(location.search).has("studio")) {
  window.nbVisualPage = {page,fields,groups,blocks,original,apply,error:pushed.error?.message};
  window.dispatchEvent(new Event("nb-studio-ready"));
}
