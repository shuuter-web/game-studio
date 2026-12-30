import http from "node:http";
import {networkInterfaces} from "node:os";
import {readFileSync,createReadStream} from "node:fs";
import {execFileSync} from "node:child_process";
import path from "node:path";
import {randomBytes} from "node:crypto";
import {createRequire} from "node:module";
process.chdir(import.meta.dirname);
const address=process.argv.includes("--lan") ? Object.values(networkInterfaces()).flat().find(n=>n.family==="IPv4" && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address))?.address : "127.0.0.1";
if(!address)throw Error("No private IPv4");
const root=path.resolve("../../../prototypes/dragon-tide");
const prefix="/"+randomBytes(16).toString("hex")+"/";
const files=new Map(["index.html","clock.js","tiles.js","pixi.min.js","test.js","PIXI-LICENSE.txt"].map(name=>[name,name]));
const tracked=execFileSync("git",["-C",root,"ls-files","-z","--","assets","js"],{encoding:"utf8",maxBuffer:8e6});
for(const name of tracked.split("\0"))if(name)files.set("game/"+name,path.join(root,name));
const game=readFileSync(path.join(root,"index.html"),"utf8");
if(!game.includes('const GAME_VERSION = "v3.484.1"'))throw Error("Expected v3.484.1");
const mime={html:"text/html",js:"text/javascript",png:"image/png",webp:"image/webp",svg:"image/svg+xml",jpg:"image/jpeg",json:"application/json",woff2:"font/woff2",mp3:"audio/mpeg",ogg:"audio/ogg",wav:"audio/wav"};
http.createServer((request,response)=>{
  response.setHeader("Referrer-Policy","no-referrer");
  response.setHeader("Cross-Origin-Resource-Policy","same-origin");
  if(request.method!=="GET"||!request.url.startsWith(prefix))return response.writeHead(404).end();
  let name;
  try{name=decodeURIComponent(request.url.slice(prefix.length).split("?")[0])||"index.html"}catch{return response.writeHead(400).end()}
  response.setHeader("Content-Type",mime[name.split(".").pop()]||"application/octet-stream");
  if(name==="game/index.html"){
    const bootstrap='<script src="../clock.js"></script><script src="../tiles.js"></script>';
    return response.end(game.replace("<head>",'<head><meta charset="utf-8">'+bootstrap));
  }
  if(!files.has(name))return response.writeHead(404).end();
  response.setHeader("Cache-Control","private,max-age=600");
  createReadStream(files.get(name)).on("error",()=>response.writeHead(404).end()).pipe(response);
}).listen(0,address,function(){
  const url="http://"+address+":"+this.address().port+prefix;
  console.log(url);
  if(address==="127.0.0.1")return;
  try{
    const qr=createRequire(import.meta.url)(path.join(path.dirname(process.execPath),"node_modules/npm/node_modules/qrcode-terminal"));
    qr.generate(url,{small:true});
  }catch{console.log("Enter the URL above on the phone.")}
  console.log("Ctrl+C to stop");
});

