// Private, loopback-only authoring companion. Publishes one validated JSON document using the owner's Git sign-in.
import http from "node:http";
import {spawn} from "node:child_process";
import {randomBytes,createHmac,timingSafeEqual} from "node:crypto";
import {readFile,writeFile,mkdir,mkdtemp,rm} from "node:fs/promises";
import {join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {tmpdir,homedir} from "node:os";
import {equal,pages,validate,maxBytes} from "../studio/core.mjs";

const root=fileURLToPath(new URL("../",import.meta.url)), working=process.argv.includes("--preview-only"), noOpen=process.argv.includes("--no-open");
const profile=join(process.env.LOCALAPPDATA || homedir(),"NatalieSiteStudio"), statePath=join(profile,"session.json");
const secret=randomBytes(32).toString("base64url");
const hmac=(key,nonce)=>createHmac("sha256",key).update(nonce).digest("hex");
function openBrowser(url){
  if(noOpen)return;
  const p=process.platform==="win32"?spawn("rundll32.exe",["url.dll,FileProtocolHandler",url],{detached:true,stdio:"ignore",windowsHide:true}):spawn(process.platform==="darwin"?"open":"xdg-open",[url],{detached:true,stdio:"ignore"});
  p.on("error",()=>{});p.unref();
}
function safeMatch(a,b){const x=Buffer.from(a||""),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);}
function git(args,{env={},input,dir=root}={}){
  return new Promise((resolve,reject)=>{
    const p=spawn("git",args,{cwd:dir,env:{...process.env,...env},stdio:["pipe","pipe","pipe"],windowsHide:true,timeout:90000});
    const chunks=[];let len=0,errors="";p.stdout.on("data",b=>{len+=b.length;if(len>24*1024*1024)p.kill();else chunks.push(b);});
    p.stderr.on("data",b=>{if(errors.length<1000)errors+=b.toString();});p.on("error",reject);
    p.on("close",code=>code===0?resolve(Buffer.concat(chunks)):reject(Error("Git did not complete: "+(errors.match(/rejected|authentication|permission|unavailable|timed out/i)?.[0]||String(code)))));
    p.stdin.on("error",()=>{});p.stdin.end(input);
  });
}
const gitText=async(args,opts)=>(await git(args,opts)).toString("utf8").trim();
let revision="",origin="",publishing=false,lastUse=Date.now();
async function fetchMain(){
  await git(["fetch","--quiet","origin","+refs/heads/main:refs/remotes/origin/main"]);
  return gitText(["rev-parse","refs/remotes/origin/main"]);
}
function safePath(path){
  if(path==="/")return "index.html";
  if(path==="/workshop/"||path==="/studio/")return path.slice(1)+"index.html";
  const s=path.slice(1);
  return /^(?:index\.html|content\.json|(?:styles|home)\.css|favicon\.svg|(?:n3|nb-hero|logo)\.png|workshop\/(?:index\.html|workshop\.js|assets\/(?:style\.css|site\.js|[a-z-]+\.(?:webp|jpg)))|studio\/(?:index\.html|studio\.css|(?:core|page|editor)\.mjs|icons\.svg|pages\/(?:home|workshop)\.json))$/.test(s)?s:null;
}
function fail(code,msg){const e=Error(msg);e.code=code;throw e;}
async function publish(payload) {
  const {base,draft,page}=payload;
  if(!Object.hasOwn(pages,page))fail(400,"עמוד לא מוכר.");
  validate(base);validate(draft);
  const file="studio/pages/"+page+".json",temp=await mkdtemp(join(tmpdir(),"nb-studio-"));
  try {
    for(let attempt=0;attempt<2;attempt++){
      const head=await fetchMain(),current=validate(JSON.parse(await gitText(["show",head+":"+file])));
      if(equal(current,draft)){revision=head;return;}
      if(!equal(current,base))fail(409,"קיימת גרסה חדשה יותר באתר. הטיוטה נשמרה ולא החליפה אותה.");
      const env={GIT_INDEX_FILE:join(temp,"index")};
      await git(["read-tree",head],{env});
      const blob=await gitText(["hash-object","-w","--stdin"],{input:JSON.stringify(draft)+"\n"});
      await git(["update-index","--add","--cacheinfo","100644,"+blob+","+file],{env});
      const tree=await gitText(["write-tree"],{env});
      const commit=await gitText(["commit-tree",tree,"-p",head,"-m","Publish "+page+" from visual studio"]);
      try {await git(["push","origin",commit+":refs/heads/main"]);revision=commit;return;}
      catch(e){if(attempt)throw e;}
    }
  } finally {await rm(temp,{recursive:true,force:true});}
}
function send(res,code,content,type="application/json; charset=utf-8"){
  res.writeHead(code,{"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Frame-Options":"SAMEORIGIN"});res.end(content);
}
const types={html:"text/html; charset=utf-8",mjs:"text/javascript; charset=utf-8",js:"text/javascript; charset=utf-8",css:"text/css; charset=utf-8",json:"application/json; charset=utf-8",svg:"image/svg+xml",png:"image/png",webp:"image/webp",jpg:"image/jpeg"};
const server=http.createServer(async(req,res)=>{
  try {
    if(req.headers.host!==origin.slice(7))return send(res,403,"{}");
    const u=new URL(req.url,origin);if(u.origin!==origin)return send(res,403,"{}");
    if(u.pathname==="/_studio/alive" && req.method==="GET" && /^[a-f0-9]{32}$/.test(u.searchParams.get("n")||""))
      return send(res,200,JSON.stringify({proof:hmac(secret,u.searchParams.get("n"))}));
    if(u.pathname==="/_studio/publish"){
      if(working||req.method!=="POST"||req.headers.origin!==origin||!safeMatch(req.headers["x-studio-key"],secret))return send(res,403,"{}");
      if(publishing)fail(409,"כבר מתבצע פרסום. נסי שוב בעוד רגע.");
      if(req.headers["content-type"]!=="application/json")fail(415,"פורמט לא נתמך.");
      let size=0,parts=[];for await(const b of req){size+=b.length;if(size>maxBytes*2+4096)fail(413,"הטיוטה גדולה מדי.");parts.push(b);}
      let input;try{input=JSON.parse(Buffer.concat(parts));if(!Object.hasOwn(pages,input.page))throw Error();validate(input.base);validate(input.draft);}catch{fail(400,"טיוטה לא תקינה.");}
      if(publishing)fail(409,"כבר מתבצע פרסום.");
      publishing=true;try{await publish(input);}finally{publishing=false;}
      lastUse=Date.now();return send(res,200,'{"ok":true}');
    }
    if(!["GET","HEAD"].includes(req.method))return send(res,405,"{}");
    if(["/workshop","/studio"].includes(u.pathname)){res.writeHead(308,{Location:u.pathname+"/"+u.search});return res.end();}
    const file=safePath(u.pathname);if(!file)return send(res,404,"{}");lastUse=Date.now();
    const bytes=working?await readFile(join(root,file)):await git(["show",revision+":"+file]);
    send(res,200,req.method==="HEAD"?"":bytes,types[file.split(".").pop()]);
  }catch(e){send(res,Number.isInteger(e.code)?e.code:500,JSON.stringify({error:Number.isInteger(e.code)?e.message:"הפעולה לא הושלמה. בדקי את החיבור ואת הכניסה ל־GitHub. הטיוטה נשמרה."}));}
});
async function start(){
  const port=working?0:47835;
  if(!working){
    let existing;
    try{existing=JSON.parse(await readFile(statePath,"utf8"));}catch{}
    if(existing?.port===port && typeof existing.key==="string"){
      const n=randomBytes(16).toString("hex");
      try{const r=await fetch("http://127.0.0.1:"+port+"/_studio/alive?n="+n,{signal:AbortSignal.timeout(1200)});
        if(safeMatch((await r.json()).proof,hmac(existing.key,n))){openBrowser("http://127.0.0.1:"+port+"/studio/#key="+existing.key);return;}
      }catch{}
    }
    const remote=await gitText(["config","--get","remote.origin.url"]);
    if(!/^(?:https:\/\/github\.com\/|git@github\.com:)rubinshteindan-cloud\/natalie-lactation(?:\.git)?\/?$/i.test(remote))throw Error("Unexpected site repository.");
    revision=await fetchMain();
  }
  await new Promise((ok,bad)=>{server.once("error",bad);server.listen(port,"127.0.0.1",ok);});
  origin="http://127.0.0.1:"+server.address().port;
  if(!working){await mkdir(dirname(statePath),{recursive:true});await writeFile(statePath,JSON.stringify({port,key:secret}),{mode:0o600});}
  console.log("Visual editor: "+origin+"/studio/");
  openBrowser(origin+"/studio/"+(working?"":"#key="+secret));
  setInterval(()=>{if(!publishing && Date.now()-lastUse>12*60*60*1000)server.close(()=>process.exit(0));},60000).unref();
}
start().catch(e=>{console.error("Could not open the website editor. "+e.message);process.exit(1);});
