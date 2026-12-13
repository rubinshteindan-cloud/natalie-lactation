export const pages = { home: "/", workshop: "/workshop/" };
export const blank = () => ({ version: 1, fields: {}, groups: {}, boxes: {} });
export const maxBytes = 900000;
export const validDay = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T12:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value;
};
const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
const key = k => /^[a-z][a-zA-Z0-9_.-]{0,90}$/.test(k) && !["constructor","prototype"].includes(k);
const keys = (v, allowed) => object(v) && Object.keys(v).every(k => allowed.includes(k));
const alignment = v => ["start","center","end"].includes(v);
const bounded = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
export function validate(v) {
  const fail = () => { throw new Error("קובץ עריכה לא תקין או גדול מדי."); };
  if (!keys(v, ["version","fields","groups","boxes"]) || v.version !== 1 || new TextEncoder().encode(JSON.stringify(v)).length > maxBytes) fail();
  for (const map of [v.fields,v.groups,v.boxes]) {
    if (!object(map) || Object.keys(map).length > 400 || !Object.keys(map).every(key)) fail();
  }
  for (const f of Object.values(v.fields)) {
    if (!keys(f,["text","date","image","alt","color","align","bold"])) fail();
    if ("text" in f && (typeof f.text !== "string" || f.text.length > 8000)) fail();
    if ("date" in f && !validDay(f.date)) fail();
    if ("image" in f && (typeof f.image !== "string" || f.image.length > 350000 || !/^data:image\/(?:webp|jpeg|png);base64,[a-zA-Z0-9+/]+=*$/.test(f.image))) fail();
    if ("alt" in f && (typeof f.alt !== "string" || f.alt.length > 250)) fail();
    if ("color" in f && !/^#[a-f0-9]{6}$/i.test(f.color)) fail();
    if ("align" in f && !alignment(f.align)) fail();
    if ("bold" in f && typeof f.bold !== "boolean") fail();
  }
  for (const order of Object.values(v.groups)) {
    if (!Array.isArray(order) || order.length > 60 || !order.every(k => typeof k === "string" && key(k)) || new Set(order).size !== order.length) fail();
  }
  for (const box of Object.values(v.boxes)) {
    if (!keys(box,["width","align","gap","x","y","phoneX","phoneY"]) || ("width" in box && !bounded(box.width,40,100)) || ("align" in box && !alignment(box.align)) || ("gap" in box && !bounded(box.gap,0,100))) fail();
    for (const k of ["x","y","phoneX","phoneY"]) if (k in box && !bounded(box[k],-240,240)) fail();
  }
  return v;
}
export function equal(a,b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const ks = Object.keys(a);
  return ks.length === Object.keys(b).length && ks.every(k => Object.hasOwn(b,k) && equal(a[k],b[k]));
}
export function ordered(ids, list = []) {
  return [...new Set([...list.filter(k => ids.includes(k)), ...ids])];
}
