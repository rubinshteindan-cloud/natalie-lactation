// End-to-end publish with real Git operations, redirected to a disposable local bare repository.
import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {once} from "node:events";
import {cp,mkdir,mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fileURLToPath,pathToFileURL} from "node:url";
import {blank} from "../studio/core.mjs";
const tmp=await mkdtemp(join(tmpdir(),"natalie-studio-test-")),root=fileURLToPath(new URL("../",import.meta.url));
const site=join(tmp,"site"), remote=join(tmp,"remote.git"),profile=join(tmp,"profile");
const sourceURL="https://github.com/rubinshteindan-cloud/natalie-lactation.git";
const env={...process.env,LOCALAPPDATA:profile,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:join(tmp,"gitconfig"),GIT_TERMINAL_PROMPT:"0",GIT_ALLOW_PROTOCOL:"file"};
const git=(...args)=>execFileSync("git",args,{cwd:site,env,encoding:"utf8",stdio:["ignore","pipe","pipe"],windowsHide:true}).trim();
let server;
try {
  await mkdir(site);await mkdir(join(site,"scripts"));await cp(join(root,"studio"),join(site,"studio"),{recursive:true});
  await cp(join(root,"scripts/visual-studio.mjs"),join(site,"scripts/visual-studio.mjs"));
  git("init","--bare",remote);git("init","-b","main");git("config","user.name","Studio test");git("config","user.email","studio@example.invalid");
  git("config","url."+pathToFileURL(remote).href+".insteadOf",sourceURL);git("remote","add","origin",sourceURL);
  git("add","studio","scripts");git("commit","-m","Fixture");git("push","origin","main");const head=git("rev-parse","HEAD");
  await writeFile(join(site,"unrelated.txt"),"private local edit");git("add","unrelated.txt");
  server=spawn(process.execPath,["scripts/visual-studio.mjs","--no-open"],{cwd:site,env,stdio:["ignore","pipe","pipe"]});
  let errors="";server.stderr.on("data",b=>errors+=b);
  await Promise.race([once(server.stdout,"data"),once(server,"exit").then(()=>{throw Error(errors);})]);
  const info=JSON.parse(await readFile(join(profile,"NatalieSiteStudio/session.json"),"utf8"));
  const origin="http://127.0.0.1:"+info.port,endpoint=origin+"/_studio/publish",draft=blank();draft.fields["copy.title"]={text:"כותרת בדיקה"};
  const send=(base,next,key=info.key,from=origin)=>fetch(endpoint,{method:"POST",headers:{Origin:from,"X-Studio-Key":key,"Content-Type":"application/json"},body:JSON.stringify({base,draft:next,page:"workshop"})});
  assert.equal((await send(blank(),draft,"not-a-key")).status,403);
  assert.equal((await send(blank(),draft,info.key,"https://other.example")).status,403);
  const r=await send(blank(),draft);assert.equal(r.status,200,await r.text());
  assert.deepEqual(JSON.parse(git("--git-dir="+remote,"show","main:studio/pages/workshop.json")),draft);
  assert.deepEqual(await (await fetch(origin+"/studio/pages/workshop.json")).json(),draft);
  assert.equal(git("--git-dir="+remote,"diff","--name-only",head,"main"),"studio/pages/workshop.json");
  assert.equal(git("rev-parse","HEAD"),head);assert.equal(git("diff","--cached","--name-only"),"unrelated.txt");
  const other=blank();other.fields["copy.title"]={text:"stale"};assert.equal((await send(blank(),other)).status,409);
  assert.equal((await fetch(origin+"/.git/config")).status,404);
  console.log("Passed: local authoring, authorized single-page Git publish, private edits preserved, stale/conflicting writes and foreign origins blocked. No production traffic.");
} finally {
  if(server && server.exitCode===null){const done=once(server,"exit");server.kill();await done;}
  await rm(tmp,{recursive:true,force:true,maxRetries:3,retryDelay:100});
}
