// Misst, wie lange ein Wellenritt auf echten Karten hält, mit einem unsauber lenkenden Spieler (Tasten, Verzögerung, weicht Land aus) und einem, der nur Kurs hält: node tools/ritt.mjs [Fahrten je Karte] [Seeds] [Schiffe] [Art] [Werte als JSON]
import { execFileSync } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
{ let z = 20261224; Math.random = () => { z = z + 0x6d2b79f5 | 0; let t = Math.imul(z ^ z >>> 15, 1 | z); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; } // fester Zufall: jeder Lauf ergibt dasselbe
const root = path.resolve(import.meta.dirname, '..'), dir = mkdtempSync(path.join(tmpdir(), 'kreaturen-')), entry = path.join(dir, 'e.js'), out = path.join(dir, 'c.mjs'), N = +process.argv[2] || 24;
writeFileSync(entry, ['worldgen', 'sealife', 'seamonsters', 'boat', 'ocean', 'foes'].map(m => `export * from ${JSON.stringify(path.join(root, 'src/core', m + '.js'))};`).join('\n'));
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--format=esm', '--platform=node', '--log-level=error', '--outfile=' + out]); const M = await import(out);

Object.assign(M.monsterData.giants,JSON.parse(process.argv[6]||'{}'));let hm=0;const seeds=(process.argv[3]||'Nebelholm-12,test,Salzvik-40').split(','), PER=+process.argv[2]||10, ships=(process.argv[4]||'0').split(',').map(Number), kind=process.argv[5]||'zugwal';
const wr=a=>Math.atan2(Math.sin(a),Math.cos(a)), cl=(x,a,b)=>Math.max(a,Math.min(b,x)), G=M.monsterData.giants[kind];
const worlds=seeds.map(s=>{const w=M.generateWorld(s);return[w,new M.SeaLayout(w)]});
for(const ship of ships)for(const pilot of ['passiv','spieler']){const R=[],why={};let miss=0,cap=0;for(const [w,L] of worlds)for(let k=0;k<PER;k++){
 const deep=(x,z,d=3)=>w.heightAt(x,z)<-d; let q,h0,g0=0;for(;;){q=L.sea[Math.random()*L.sea.length|0];h0=Math.random()*6.283;if(Math.hypot(q[0],q[1])>(w.core||600)-60)continue;let ok=true;for(let s=0;s<=170;s+=10)ok&&=deep(q[0]-Math.sin(h0)*s,q[1]-Math.cos(h0)*s,4);if(ok||++g0>4000)break;}
 const ocean=new M.Ocean((x,z)=>w.heightAt(x,z));ocean.setSea(.5,h0+1,1);const wa=h0+(Math.random()<.5?1:-1)*(1+Math.random()*1.1),wx=-Math.sin(wa)*7.5,wz=-Math.cos(wa)*7.5;
 const b=new M.Boat({ocean,heightAt:(x,z)=>w.heightAt(x,z),windAt:(x,z,o)=>(o.x=wx,o.z=wz,o.speed=7.5,o)},ship),S=new M.SeaMonsters(L),dt=1/60;S.wait=S.giantWait=1e9;S.lairs=[];S.fields=[];b.place(q[0],q[1],h0);b.stage=2;
 let t=k*3.7,h=h0,think=0,on=0,off=0,best=0,cur=0,T=0,called=false,seen=0,last='',reason='nie auf der Welle',err=(Math.random()-.5)*8,steer=0;const end=t+75,t0=t;
 for(;t<end;t+=dt){if(!called&&t>t0+7){called=true;if(!S.call(kind,b,'hinten')){miss++;break;}}const g=S.giants[0];if(called&&!g){if(cur)reason='Tier taucht ab';break;}
  if((think-=dt)<0){think=.35+Math.random()*.3;let c=h0;if(g){seen+=.5;if(pilot==='spieler'&&seen>1.5){const p=S.onWave(g,b);if(p.front<40){const goal=(p.side<0?-1:1)*G.gap/2+err;c=g.h+cl((p.side-goal)*.05,-.45,.45);}}}
   // Land meiden wie ein Mensch
   const free=a=>{for(let s=12;s<=75;s+=9)if(!deep(b.pos[0]-Math.sin(a)*s,b.pos[2]-Math.cos(a)*s,1.5))return false;return true;};if(!free(c))for(let i=1;i<16;i++){const s=i%2?1:-1,a=c+s*Math.ceil(i/2)*.25;if(free(a)){c=a;break;}}h=c+(Math.random()-.5)*.12;}
  const e=wr(b.heading()-h)+b.w[1]*.5;steer=Math.abs(e)<.1?0:Math.sign(e);b.steer+=cl(steer-b.steer,-3*dt,3*dt);
  S.update(dt,{boat:b,sailing:true,storm:0});ocean.setPackets(S.packets());b.step(dt,t);hm=Math.max(hm,Math.abs(b.tel.heel));if(b.capsized){cap++;reason='gekentert';break;}
  if(g){const p=S.onWave(g,b);if(S.riding(b)){cur+=dt;off=0;best=Math.max(best,cur);const v=-Math.sin(g.h)*b.vel[0]-Math.cos(g.h)*b.vel[2];last='';}else if(cur){if(!off){const v=-Math.sin(g.h)*b.vel[0]-Math.cos(g.h)*b.vel[2];last=g.fade<=.5?'Tier taucht ab':p.front<=-5?'Welle vorbei':p.front>=20?'davongefahren':Math.abs(p.lane)<=.12?'seitlich heraus':v<=g.v*.7?'zu langsam/anderer Kurs':'?';}off+=dt;if(off>1.6){if(cur>=best-.01)reason=last;cur=0;off=0;}}}
 }
 if(called&&!(S.giants.length===0&&best===0&&miss&&t<t0+7.1)){R.push(best);if(best<12)why[reason]=(why[reason]||0)+1;}
 }
 R.sort((a,b)=>a-b);const pc=f=>R[Math.min(R.length-1,R.length*f|0)]?.toFixed(0);console.log(ship,pilot,'Ritte',R.length,'ohne Platz',miss,'| Viertel',pc(.25),'Mitte',pc(.5),'drei Viertel',pc(.75),'| ab 10 s',(R.filter(x=>x>=10).length/R.length*100).toFixed(0)+' %','| kurz wegen',JSON.stringify(why),'gekentert',cap,'Krängung',hm.toFixed(1));}
