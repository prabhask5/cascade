// The build, as three apps: with the old tag and the rule, without the tag, and the old tag without the rule.
import { createServer, request } from "node:http"; import { appendFileSync } from "node:fs";
const apps={3106:["OldFixed",true,true],3107:["NewIcon",false,true],3108:["OldBefore",true,false]};
for(const [port,[name,tag,rule]] of Object.entries(apps)) createServer((q,s)=>{
  if(q.url.startsWith("/__log")){ appendFileSync("/tmp/shots/log.txt",name+" "+decodeURIComponent(q.url.split("?")[1])+"\n"); s.writeHead(204).end(); return; }
  const h={...q.headers,host:"localhost:3105"}; delete h["accept-encoding"];
  const u=request({host:"127.0.0.1",port:3105,path:q.url,method:q.method,headers:h},(r)=>{
    const t=r.headers["content-type"]??""; const html=t.includes("text/html"), man=q.url.includes("webmanifest");
    const o={...r.headers}; if(o.location) o.location=o.location.replace("3105",port);
    if(!html&&!man){ s.writeHead(r.statusCode,o); r.pipe(s); return; }
    let b=""; r.setEncoding("utf8"); r.on("data",d=>b+=d); r.on("end",()=>{
      delete o["content-length"]; delete o["content-security-policy"]; delete o["transfer-encoding"];
      if(man) b=JSON.stringify({...JSON.parse(b),name,short_name:name,id:"/demo",start_url:"/demo",scope:"/demo"});
      else { b=b.replace(/content="Cascade[^"]*"/g,`content="${name}"`).replace(/<title>[^<]*<\/title>/,`<title>${name}</title>`)
        .replace("</head>",`${tag?'<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"/>':""}${rule?"":"<style>html{min-height:0!important}</style>"}<script>(()=>{const t0=Date.now();setTimeout(()=>navigator.standalone&&[...document.querySelectorAll("button")].find(b=>b.textContent==="Open the demo")?.click(),2500);let last="";setInterval(()=>{const d=document.createElement("div");d.style.cssText="position:fixed;visibility:hidden;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)";document.body?.append(d);const c=getComputedStyle(d);const nav=[...document.querySelectorAll("nav")].map(n=>n.getBoundingClientRect()).find(r=>r.width>300);const m=JSON.stringify({standalone:navigator.standalone,path:location.pathname,inner:innerHeight,screen:screen.height,top:c.paddingTop,bottom:c.paddingBottom,nav:nav&&[nav.top,nav.bottom],scroll:scrollY,docScroll:document.documentElement.scrollHeight});d.remove();if(m!==last){last=m;fetch("/__log?"+encodeURIComponent((Date.now()-t0)+"ms "+m))}},50)})()</script></head>`); }
      s.writeHead(r.statusCode,o); s.end(b); }); });
  u.on("error",()=>s.writeHead(502).end()); q.pipe(u); }).listen(+port,"127.0.0.1");
