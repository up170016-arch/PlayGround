(() => {
  const canvas = document.querySelector('#game'), ctx = canvas.getContext('2d');
  const mapCanvas = document.querySelector('#mapCanvas'), mctx = mapCanvas.getContext('2d');
  const menu = document.querySelector('#menuScreen'), hud = document.querySelector('#gameHud');
  const result = document.querySelector('#resultScreen'), pause = document.querySelector('#pauseOverlay');
  const $ = id => document.getElementById(id);
  const operators = [
    {name:'VEX', role:'ASSAULT · OVERDRIVE', skill:'ADRENALINE RUSH', icon:'V', color:'#82905d', desc:'Sprint burst + damage resistance', skillColor:'#cbdc88'},
    {name:'MARA', role:'MEDIC · FIELD PATCH', skill:'FIELD PATCH', icon:'M', color:'#607d70', desc:'Restore 30 vitality instantly', skillColor:'#9bd0a2'},
    {name:'KITE', role:'RECON · ECHO PULSE', skill:'ECHO PULSE', icon:'K', color:'#71839a', desc:'Disorient nearby hostiles', skillColor:'#a5c5e0'},
    {name:'ROOK', role:'DEFENDER · HARDEN', skill:'HARDENED PLATE', icon:'R', color:'#8e7358', desc:'Deploy +35 armor plating', skillColor:'#d9b685'}
  ];
  let selected = 0, running = false, paused = false, last = 0, elapsed = 0, scale = 1, W = 0, H = 0;
  let player, enemies = [], bullets = [], particles = [], props = [], buildings = [], decals = [];
  let keys = {}, mouse = {x:0,y:0,down:false}, shots = 0, hits = 0, kills = 0, skillReady = 0, skillActive = 0, reloading = 0, ammo = 30, reserve = 120, slide = 0, timeLeft = 360, toastTimer = 0, toastText = '';
  const WORLD = {w:1900,h:1400};
  const rand = (a,b) => a + Math.random()*(b-a);
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
  const colors = ['#b07348','#7e8d59','#8b6750','#777b6b'];
  const names = ['SABLE','HOUND','WRAITH'];
  function resize(){const dpr=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;canvas.width=Math.floor(W*dpr);canvas.height=Math.floor(H*dpr);canvas.style.width=W+'px';canvas.style.height=H+'px';ctx.setTransform(dpr,0,0,dpr,0,0);scale=Math.min(1.15,Math.max(.7,Math.min(W/1000,H/650)));}
  addEventListener('resize',resize); resize();
  const opList = $('operatorList');
  operators.forEach((op,i)=>{const card=document.createElement('button');card.className='operator-card'+(i===0?' selected':'');card.innerHTML=`<span class="operator-portrait" style="background:linear-gradient(145deg,${op.color},#293328)">${op.icon}</span><span class="operator-info"><b>${op.name}</b><small>${op.role.split(' · ')[0]}</small><em>${op.desc}</em></span>`;card.onclick=()=>selectOperator(i);opList.append(card);});
  function selectOperator(i){selected=i;[...opList.children].forEach((el,n)=>el.classList.toggle('selected',n===i));$('skillName').textContent=operators[i].skill;}
  function makeMap(){
    buildings=[];props=[];decals=[];
    // Broad dusty avenues break up the tight old-town blocks.
    buildings.push({x:0,y:555,w:WORLD.w,h:150,road:true}); buildings.push({x:806,y:0,w:155,h:WORLD.h,road:true});
    const layout=[
      [90,95,250,185,'ochre'],[420,65,275,225,'stone'],[1020,90,250,210,'sand'],[1360,80,390,230,'stone'],
      [75,315,280,185,'stone'],[400,340,330,160,'sand'],[1010,350,230,155,'ochre'],[1320,345,475,170,'sand'],
      [80,785,280,205,'sand'],[420,790,310,210,'ochre'],[1010,775,270,220,'stone'],[1350,780,430,210,'ochre'],
      [100,1090,250,210,'stone'],[430,1100,300,200,'sand'],[1010,1085,260,220,'sand'],[1370,1080,360,235,'stone']
    ];
    for(const [x,y,w,h,tone] of layout) buildings.push({x,y,w,h,tone,roof:Math.random()>.45,seed:Math.random()*100});
    const boxes=[[350,220],[750,220],[990,250],[1250,258],[320,485],[710,492],[1080,490],[1500,505],[350,860],[760,920],[1000,940],[1280,920],[375,1150],[760,1160],[1280,1160],[1690,1140]];
    boxes.forEach(([x,y],i)=>props.push({x,y,w:i%3===0?37:30,h:i%2===0?26:34,type:i%4===0?'barrel':'crate'}));
    for(let i=0;i<180;i++)decals.push({x:rand(0,WORLD.w),y:rand(0,WORLD.h),r:rand(3,18),a:rand(.03,.13),type:Math.random()>.5?0:1});
    for(let i=0;i<36;i++){const x=rand(35,WORLD.w-35),y=rand(35,WORLD.h-35);if(!isBlocked(x,y,10))props.push({x,y,w:rand(15,27),h:rand(15,27),type:'bush'});}
  }
  function isBlocked(x,y,r=12){
    for(const b of buildings){if(b.road)continue;if(x+r>b.x&&x-r<b.x+b.w&&y+r>b.y&&y-r<b.y+b.h)return true;}
    for(const p of props){if(p.type==='bush')continue;if(x+r>p.x-p.w/2&&x-r<p.x+p.w/2&&y+r>p.y-p.h/2&&y-r<p.y+p.h/2)return true;}
    return x<18||y<18||x>WORLD.w-18||y>WORLD.h-18;
  }
  function clearLine(a,b){const d=Math.hypot(b.x-a.x,b.y-a.y),n=Math.ceil(d/14);for(let i=1;i<n;i++){const t=i/n;if(isBlocked(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,2))return false;}return true;}
  function setup(){makeMap();player={x:850,y:650,angle:-Math.PI/2,r:13,hp:100,armor:65,speed:175,dead:false,flash:0};enemies=[];
    const starts=[[1175,645],[680,750],[1100,735]];
    starts.forEach((p,i)=>enemies.push({x:p[0],y:p[1],angle:Math.atan2(650-p[1],850-p[0]),r:13,hp:100,armor:i===0?25:0,speed:rand(75,95),name:names[i],color:colors[i],state:'patrol',cool:rand(.5,1.4),wander:rand(0,6),flash:0,alert:0,stagger:0}));
    bullets=[];particles=[];ammo=30;reserve=120;kills=0;shots=0;hits=0;elapsed=0;timeLeft=360;skillReady=0;skillActive=0;reloading=0;slide=0;player.hp=100;player.armor=65;running=true;paused=false;last=performance.now();
    menu.classList.add('closed');hud.classList.remove('hidden');result.classList.add('hidden');pause.classList.add('hidden');$('skillName').textContent=operators[selected].skill;showToast('DEPLOYED · THREE HOSTILES IN SECTOR');updateHud();
  }
  function finish(win){running=false;result.classList.remove('hidden');$('resultTitle').innerHTML=win?'QUARTER<br/><em>SECURED</em>':'MISSION<br/><em>FAILED</em>';$('resultText').textContent=win?'All hostiles neutralized. Sector is clear.':'You were eliminated in the field.';$('resultKills').textContent=String(kills).padStart(2,'0');$('resultAccuracy').textContent=(shots?Math.round(hits/shots*100):0)+'%';const t=360-timeLeft;$('resultTime').textContent=String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');}
  function startAgain(){setup();}
  $('deployBtn').onclick=setup;$('againBtn').onclick=startAgain;$('menuBtn').onclick=()=>{result.classList.add('hidden');hud.classList.add('hidden');menu.classList.remove('closed');};
  $('pauseBtn').onclick=togglePause;$('resumeBtn').onclick=togglePause;
  function togglePause(){if(!running)return;paused=!paused;pause.classList.toggle('hidden',!paused);if(!paused)last=performance.now();}
  addEventListener('keydown',e=>{const k=e.key.toLowerCase();keys[k]=true;if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();if(k==='escape'&&running)togglePause();if(k==='r'&&running)reload();if(k==='q'&&running)useSkill();});
  addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);
  canvas.addEventListener('mousemove',e=>{mouse.x=e.clientX;mouse.y=e.clientY;});canvas.addEventListener('mousedown',e=>{if(e.button===0)mouse.down=true;});addEventListener('mouseup',()=>mouse.down=false);canvas.addEventListener('contextmenu',e=>e.preventDefault());
  function reload(){if(reloading||ammo===30||reserve<=0||!running)return;reloading=1.5;showToast('RELOADING');}
  function useSkill(){if(!running||skillReady>0)return;const op=operators[selected];skillReady=28;skillActive=5;
    if(selected===0){player.speed=260;player.armor=Math.min(100,player.armor+15);showToast('ADRENALINE · MOVE FAST');}
    if(selected===1){player.hp=Math.min(100,player.hp+30);player.armor=Math.min(100,player.armor+5);showToast('FIELD PATCH · +30 VITALS');}
    if(selected===2){enemies.forEach(e=>{if(dist(e,player)<430){e.stagger=3;e.alert=5;}});pulse=1;showToast('ECHO PULSE · HOSTILES DISORIENTED');}
    if(selected===3){player.armor=Math.min(100,player.armor+35);showToast('HARDENED PLATE · +35 ARMOR');}
  }
  let pulse=0;
  function showToast(s){toastText=s;toastTimer=2.1;const t=$('toast');t.textContent=s;t.style.opacity=1;}
  function updateHud(){ $('healthNum').textContent=Math.ceil(player.hp);$('healthFill').style.width=clamp(player.hp,0,100)+'%';$('armorNum').textContent=Math.ceil(player.armor);$('armorFill').style.width=clamp(player.armor,0,100)+'%';$('ammo').textContent=ammo;$('enemyCount').innerHTML=String(enemies.length+1).padStart(2,'0')+' <small>/ 04</small>';$('skillFill').style.width=(skillReady?((28-skillReady)/28*100):100)+'%';$('reloadLine').style.width=(reloading?((1.5-reloading)/1.5*100):100)+'%';const min=Math.floor(timeLeft/60),sec=Math.floor(timeLeft%60);$('timer').textContent=String(min).padStart(2,'0')+':'+String(sec).padStart(2,'0');}
  function update(dt){
    if(!running||paused)return;
    elapsed+=dt;timeLeft=Math.max(0,360-Math.floor(elapsed));player.fireCd=Math.max(0,(player.fireCd||0)-dt);if(timeLeft<=0){finish(true);return;}
    if(skillReady>0)skillReady=Math.max(0,skillReady-dt);if(skillActive>0){skillActive-=dt;if(selected===0&&skillActive<=0)player.speed=175;}if(pulse>0)pulse+=dt*350;if(pulse>430)pulse=0;
    if(reloading){reloading-=dt;if(reloading<=0){const n=Math.min(30-ammo,reserve);ammo+=n;reserve-=n;reloading=0;showToast('MAGAZINE READY');}}
    if(slide>0)slide-=dt;player.flash=Math.max(0,player.flash-dt);
    const aimX=player.x+(mouse.x-W/2)/scale,aimY=player.y+(mouse.y-H/2)/scale;player.angle=Math.atan2(aimY-player.y,aimX-player.x);
    let dx=(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0),dy=(keys.s||keys.arrowdown?1:0)-(keys.w||keys.arrowup?1:0);if(touchMove.x||touchMove.y){dx+=touchMove.x;dy+=touchMove.y;}const mag=Math.hypot(dx,dy);if(mag){dx/=Math.max(1,mag);dy/=Math.max(1,mag);const sprint=keys.shift?1.38:1;const sp=player.speed*sprint*(slide>0?1.6:1);moveActor(player,dx*sp*dt,dy*sp*dt);}
    if(keys[' ']&&slide<=0&&mag>.1){slide=.35;keys[' ']=false;}
    if(mouse.down&&ammo>0&&!reloading)firePlayer();
    if(mouse.down&&ammo===0&&!reloading)reload();
    for(const e of enemies)updateEnemy(e,dt);
    for(let i=bullets.length-1;i>=0;i--){const b=bullets[i];b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;if(b.life<=0||isBlocked(b.x,b.y,2)){bullets.splice(i,1);continue;}if(b.owner==='enemy'&&dist(b,player)<14){const dmg=b.damage;let absorbed=Math.min(player.armor,dmg*.7);player.armor-=absorbed;player.hp-=dmg-absorbed;player.flash=.16;bullets.splice(i,1);showToast('UNDER FIRE');if(player.hp<=0){player.hp=0;updateHud();finish(false);return;}}}
    particles=particles.filter(p=>(p.life-=dt)>0);for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=.96;p.vy*=.96;}
    if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('toast').style.opacity=0;}
    updateHud();
  }
  function moveActor(a,dx,dy){if(!isBlocked(a.x+dx,a.y,a.r))a.x+=dx;if(!isBlocked(a.x,a.y+dy,a.r))a.y+=dy;}
  function firePlayer(){if(player.fireCd>0){player.fireCd-=1/60;return;}player.fireCd=.135;ammo--;shots++;player.flash=.07;const a=player.angle,dir={x:Math.cos(a),y:Math.sin(a)};let nearest=null,nearestT=560,headshot=false;
    for(const e of enemies){const vx=e.x-player.x,vy=e.y-player.y,t=vx*dir.x+vy*dir.y;if(t<0||t>nearestT)continue;const side=Math.abs(vx*dir.y-vy*dir.x);if(side>e.r+2)continue;if(!clearLine(player,e))continue;nearest=e;nearestT=t;const hx=e.x+Math.cos(e.angle)*8,hy=e.y+Math.sin(e.angle)*8,headT=(hx-player.x)*dir.x+(hy-player.y)*dir.y,headSide=Math.abs((hx-player.x)*dir.y-(hy-player.y)*dir.x);headshot=headT>0&&headSide<5;}
    if(nearest){hits++;const dmg=headshot?130:38;let rest=dmg;if(nearest.armor){const soak=Math.min(nearest.armor,rest*.65);nearest.armor-=soak;rest-=soak;}nearest.hp-=rest;nearest.alert=5;nearest.state='engage';nearest.flash=.12;spawnImpact(nearest.x,nearest.y,headshot?'#f0d892':'#dbb59a',headshot?9:5);showHit(headshot);if(nearest.hp<=0){enemies.splice(enemies.indexOf(nearest),1);kills++;showToast(headshot?'HEADSHOT · OPERATOR DOWN':'HOSTILE NEUTRALIZED');if(!enemies.length){updateHud();finish(true);return;}}}else{const end=rayEnd(player,dir,560);spawnImpact(end.x,end.y,'#d3ba87',3);}
  }
  function rayEnd(a,d,max){for(let t=0;t<max;t+=8){const x=a.x+d.x*t,y=a.y+d.y*t;if(isBlocked(x,y,1))return{x,y};}return{x:a.x+d.x*max,y:a.y+d.y*max};}
  function showHit(head){const h=$('hitMarker');h.classList.toggle('head',head);h.style.opacity=1;clearTimeout(showHit.t);showHit.t=setTimeout(()=>h.style.opacity=0,170);}
  function spawnImpact(x,y,color,n){for(let i=0;i<n;i++){const a=rand(0,Math.PI*2),v=rand(24,100);particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:rand(.16,.42),max:.42,color,r:rand(1,3)});}}
  function updateEnemy(e,dt){e.cool-=dt;e.flash=Math.max(0,e.flash-dt);if(e.stagger>0){e.stagger-=dt;return;}const d=dist(e,player),canSee=d<470&&clearLine(e,player);if(canSee){e.alert=4;e.state='engage';}else e.alert=Math.max(0,e.alert-dt);if(e.alert>0){e.angle=Math.atan2(player.y-e.y,player.x-e.x);if(d>195){const speed=e.speed*(d<265?.62:1);let ax=(player.x-e.x)/d,ay=(player.y-e.y)/d;const strafe=Math.sin(elapsed*1.6+e.x)*.22;ax+=-ay*strafe;ay+=ax*strafe;moveActor(e,ax*speed*dt,ay*speed*dt);}if(canSee&&d<430&&e.cool<=0){enemyShoot(e);e.cool=rand(.8,1.35);}}else{e.wander-=dt;if(e.wander<=0){e.angle=rand(-Math.PI,Math.PI);e.wander=rand(1.7,4.2);}const nx=e.x+Math.cos(e.angle)*e.speed*.3*dt,ny=e.y+Math.sin(e.angle)*e.speed*.3*dt;if(isBlocked(nx,ny,e.r)){e.angle+=rand(1,2.4);}else moveActor(e,Math.cos(e.angle)*e.speed*.3*dt,Math.sin(e.angle)*e.speed*.3*dt);}}
  function enemyShoot(e){if(!clearLine(e,player))return;const a=Math.atan2(player.y-e.y,player.x-e.x)+rand(-.11,.11);bullets.push({x:e.x+Math.cos(a)*15,y:e.y+Math.sin(a)*15,vx:Math.cos(a)*520,vy:Math.sin(a)*520,life:.85,owner:'enemy',damage:rand(7,12)});e.flash=.08;}
  function draw(){ctx.clearRect(0,0,W,H);const cam=running&&player?player:{x:1050,y:690};ctx.save();ctx.translate(W/2-cam.x*scale,H/2-cam.y*scale);ctx.scale(scale,scale);drawWorld();if(running){for(const b of bullets)drawBullet(b);for(const e of enemies)drawActor(e,false);drawActor(player,true);for(const p of particles){ctx.globalAlpha=clamp(p.life/p.max,0,1);ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;if(pulse>0){ctx.strokeStyle=`rgba(166,205,225,${clamp(1-pulse/430,0,.7)})`;ctx.lineWidth=3;ctx.beginPath();ctx.arc(player.x,player.y,pulse,0,Math.PI*2);ctx.stroke();}}
    ctx.restore();if(running){drawCrosshair();drawMinimap();}else drawBackdropVignette();requestAnimationFrame(frame);}
  function frame(now){const dt=Math.min(.04,(now-last)/1000||0);last=now;update(dt);draw();}
  function drawWorld(){
    ctx.fillStyle='#777552';ctx.fillRect(0,0,WORLD.w,WORLD.h);
    // mottled packed earth and windblown dust
    for(const d of decals){ctx.fillStyle=d.type===0?`rgba(203,174,113,${d.a})`:`rgba(47,55,36,${d.a})`;ctx.beginPath();ctx.ellipse(d.x,d.y,d.r*1.8,d.r*.65,rand(-.2,.2),0,Math.PI*2);ctx.fill();}
    for(const b of buildings){if(b.road){ctx.fillStyle='#635f4b';ctx.fillRect(b.x,b.y,b.w,b.h);ctx.fillStyle='#6b6650';for(let i=0;i<Math.ceil((b.w+b.h)/65);i++){if(b.w>b.h){let x=b.x+i*67;ctx.fillRect(x,b.y,1,b.h);}else{let y=b.y+i*67;ctx.fillRect(b.x,y,b.w,1);}}ctx.fillStyle='#a89b70';if(b.w>b.h){ctx.setLineDash([14,18]);ctx.strokeStyle='#a89b70';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,b.y+b.h/2);ctx.lineTo(WORLD.w,b.y+b.h/2);ctx.stroke();ctx.setLineDash([]);}continue;}
      ctx.fillStyle='rgba(20,23,17,.35)';ctx.fillRect(b.x+9,b.y+11,b.w,b.h);ctx.fillStyle=b.tone==='ochre'?'#9b7955':b.tone==='sand'?'#aa9872':'#938c73';ctx.fillRect(b.x,b.y,b.w,b.h);ctx.strokeStyle='#504d3c';ctx.lineWidth=3;ctx.strokeRect(b.x+1.5,b.y+1.5,b.w-3,b.h-3);
      // sun-baked roof slabs, broken plaster and old parapet edge
      ctx.fillStyle=b.tone==='ochre'?'#927250':b.tone==='sand'?'#a28d67':'#837e69';ctx.fillRect(b.x+8,b.y+8,b.w-16,b.h-16);ctx.strokeStyle='rgba(226,205,155,.22)';ctx.lineWidth=2;ctx.strokeRect(b.x+8,b.y+8,b.w-16,b.h-16);
      ctx.fillStyle='rgba(61,56,41,.25)';for(let i=0;i<Math.floor(b.w/45);i++){const px=b.x+20+i*43,len=14+((i*7+Math.floor(b.seed*10))%15);ctx.fillRect(px,b.y+13,len,2);ctx.fillRect(px,b.y+b.h-15,len,2);}for(let i=0;i<Math.floor(b.h/45);i++){const py=b.y+20+i*43,len=14+((i*9+Math.floor(b.seed*12))%15);ctx.fillRect(b.x+13,py,2,len);ctx.fillRect(b.x+b.w-15,py,2,len);}
      // roof access hut and a little hard sunlight
      ctx.fillStyle='#746a52';ctx.fillRect(b.x+b.w*.39,b.y+b.h*.37,b.w*.22,b.h*.25);ctx.fillStyle='#81775c';ctx.fillRect(b.x+b.w*.4,b.y+b.h*.37,b.w*.2,b.h*.22);ctx.fillStyle='#514d3c';ctx.fillRect(b.x+b.w*.47,b.y+b.h*.53,b.w*.06,b.h*.06);
      ctx.fillStyle='rgba(214,198,150,.25)';ctx.fillRect(b.x+11,b.y+11,b.w-22,2);
    }
    for(const p of props){if(p.type==='bush'){ctx.fillStyle='rgba(27,39,25,.35)';ctx.beginPath();ctx.ellipse(p.x+3,p.y+5,p.w*.65,p.h*.55,0,0,7);ctx.fill();ctx.fillStyle='#424f34';ctx.beginPath();ctx.arc(p.x,p.y,p.w*.48,0,7);ctx.fill();ctx.fillStyle='#69724a';ctx.beginPath();ctx.arc(p.x-4,p.y-4,p.w*.22,0,7);ctx.fill();}else{ctx.fillStyle='rgba(20,24,17,.3)';ctx.fillRect(p.x-p.w/2+4,p.y-p.h/2+6,p.w,p.h);if(p.type==='crate'){ctx.fillStyle='#715d3f';ctx.fillRect(p.x-p.w/2,p.y-p.h/2,p.w,p.h);ctx.strokeStyle='#a38c5c';ctx.lineWidth=2;ctx.strokeRect(p.x-p.w/2+2,p.y-p.h/2+2,p.w-4,p.h-4);ctx.beginPath();ctx.moveTo(p.x-p.w/2+3,p.y-p.h/2+3);ctx.lineTo(p.x+p.w/2-3,p.y+p.h/2-3);ctx.moveTo(p.x+p.w/2-3,p.y-p.h/2+3);ctx.lineTo(p.x-p.w/2+3,p.y+p.h/2-3);ctx.stroke();}else{ctx.fillStyle='#795b3c';ctx.beginPath();ctx.ellipse(p.x,p.y,p.w*.45,p.h*.48,0,0,7);ctx.fill();ctx.strokeStyle='#b48b58';ctx.stroke();ctx.fillStyle='#302c22';ctx.beginPath();ctx.ellipse(p.x,p.y-p.h*.25,p.w*.2,p.h*.12,0,0,7);ctx.fill();}}}
  }
  function drawActor(a,isPlayer){ctx.save();ctx.translate(a.x,a.y);ctx.rotate(a.angle);ctx.fillStyle='rgba(10,13,10,.4)';ctx.beginPath();ctx.ellipse(2,5,14,10,0,0,7);ctx.fill();
    // rifle points toward the active sight line; compact field-kit silhouettes
    ctx.fillStyle='#252923';ctx.fillRect(1,-2,23,4);ctx.fillStyle='#4b4d3e';ctx.fillRect(10,-1,13,2);ctx.fillStyle=isPlayer?'#738258':a.color;ctx.beginPath();ctx.ellipse(0,0,12,8,0,0,7);ctx.fill();ctx.fillStyle=isPlayer?'#899566':'#a08a6b';ctx.fillRect(-6,-7,11,14);ctx.fillStyle='#34382e';ctx.fillRect(-5,-8,8,3);ctx.fillRect(-5,5,8,3);ctx.fillStyle='#c2a883';ctx.beginPath();ctx.arc(9,0,5.2,0,7);ctx.fill();ctx.fillStyle='#464639';ctx.fillRect(6,-5,7,3);ctx.fillStyle=isPlayer?'#b8ca78':'#d19165';ctx.fillRect(-2,-3,3,6);if(a.flash>0){ctx.fillStyle='#ffd994';ctx.beginPath();ctx.moveTo(24,0);ctx.lineTo(32,-4);ctx.lineTo(29,0);ctx.lineTo(32,4);ctx.closePath();ctx.fill();}if(!isPlayer){ctx.restore();ctx.fillStyle='#182018';ctx.fillRect(a.x-14,a.y-23,28,3);ctx.fillStyle='#d57e61';ctx.fillRect(a.x-14,a.y-23,28*clamp(a.hp/100,0,1),3);ctx.fillStyle='#e7e4d6';ctx.font='8px monospace';ctx.textAlign='center';ctx.fillText(a.name,a.x,a.y-28);return;}ctx.restore();}
  function drawBullet(b){ctx.strokeStyle=b.owner==='enemy'?'rgba(246,175,119,.85)':'rgba(242,222,145,.9)';ctx.lineWidth=b.owner==='enemy'?2:2.5;ctx.beginPath();ctx.moveTo(b.x-b.vx*.025,b.y-b.vy*.025);ctx.lineTo(b.x,b.y);ctx.stroke();}
  function drawCrosshair(){const x=mouse.x,y=mouse.y;ctx.save();ctx.strokeStyle='rgba(237,239,222,.88)';ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.moveTo(x-13,y);ctx.lineTo(x-5,y);ctx.moveTo(x+5,y);ctx.lineTo(x+13,y);ctx.moveTo(x,y-13);ctx.lineTo(x,y-5);ctx.moveTo(x,y+5);ctx.lineTo(x,y+13);ctx.stroke();ctx.fillStyle='#d0db98';ctx.fillRect(x-1,y-1,2,2);ctx.restore();}
  function drawMinimap(){mctx.clearRect(0,0,180,130);mctx.fillStyle='#444b39';mctx.fillRect(0,0,180,130);const sx=180/WORLD.w,sy=130/WORLD.h;for(const b of buildings){if(b.road){mctx.fillStyle='#827a5b';mctx.fillRect(b.x*sx,b.y*sy,b.w*sx,b.h*sy);}else{mctx.fillStyle='#a09270';mctx.fillRect(b.x*sx,b.y*sy,b.w*sx,b.h*sy);}}for(const e of enemies){mctx.fillStyle='#db7860';mctx.beginPath();mctx.arc(e.x*sx,e.y*sy,2.4,0,7);mctx.fill();}if(player){mctx.fillStyle='#d3e58b';mctx.beginPath();mctx.arc(player.x*sx,player.y*sy,3,0,7);mctx.fill();mctx.strokeStyle='#d3e58b';mctx.beginPath();mctx.moveTo(player.x*sx,player.y*sy);mctx.lineTo((player.x+Math.cos(player.angle)*22)*sx,(player.y+Math.sin(player.angle)*22)*sy);mctx.stroke();}}
  function drawBackdropVignette(){const g=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.2,W/2,H/2,Math.max(W,H)*.7);g.addColorStop(0,'rgba(8,12,8,0)');g.addColorStop(1,'rgba(8,12,8,.52)');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);}
  const touchMove={x:0,y:0};let stickOrigin=null;
  const zone=$('stickZone'),stick=$('stick');if(zone){zone.addEventListener('pointerdown',e=>{zone.setPointerCapture(e.pointerId);const r=zone.getBoundingClientRect();stickOrigin={x:r.left+r.width/2,y:r.top+r.height/2};moveStick(e);});zone.addEventListener('pointermove',e=>{if(stickOrigin)moveStick(e);});const stop=()=>{stickOrigin=null;touchMove.x=touchMove.y=0;stick.style.transform='translate(0,0)';};zone.addEventListener('pointerup',stop);zone.addEventListener('pointercancel',stop);function moveStick(e){const dx=e.clientX-stickOrigin.x,dy=e.clientY-stickOrigin.y,d=Math.hypot(dx,dy),max=33,k=Math.min(1,max/Math.max(1,d));touchMove.x=dx*k/max;touchMove.y=dy*k/max;stick.style.transform=`translate(${dx*k}px,${dy*k}px)`;}}
  $('fireMobile').addEventListener('pointerdown',e=>{e.preventDefault();if(player&&enemies.length){const target=enemies.slice().sort((a,b)=>dist(a,player)-dist(b,player))[0];mouse.x=W/2+(target.x-player.x)*scale;mouse.y=H/2+(target.y-player.y)*scale;}mouse.down=true;});$('fireMobile').addEventListener('pointerup',()=>mouse.down=false);$('fireMobile').addEventListener('pointercancel',()=>mouse.down=false);$('skillMobile').onclick=useSkill;
  $('soundBtn').onclick=e=>{const on=e.currentTarget.dataset.on!=='false';e.currentTarget.dataset.on=String(!on);e.currentTarget.querySelector('span').textContent=on?'SOUND OFF':'SOUND ON';};
  makeMap();player={x:850,y:650,angle:-Math.PI/2,r:13,hp:100,armor:65,speed:175,flash:0,fireCd:0};enemies=[];last=performance.now();requestAnimationFrame(frame);
})();
