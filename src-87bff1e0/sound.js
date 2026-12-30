// Золотой пруд. Звучащая часть работает по часам AudioContext, без привязки к FPS.
const CFG = {
  rate: 32000,       // Гц, исходные моно-сэмплы синтезатора
  slice: 2,          // мс работы между уступками главному потоку
  voices: 40,        // одновременно звучащие и запланированные источники
  ahead: .085,       // с, запас планировщика
  variants: 10,      // ударов по каждому диску
  music: .17,        // общий уровень оркестра
  ceiling: .86,      // асимптота мягкого ограничителя
  seed: 0xD0CA1932,  // повторяемые тембры и вариации
};
const SR = CFG.rate, TAU = Math.PI * 2;
const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const ratio = n => 2 ** (n / 12);
const hz = n => 440 * ratio(n - 69);
function mulberry32(a) {
  return () => {
    let t = a += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Частота основной моды (MIDI), время затухания в e раз, пары частота/вес.
// Расщепление основной моды даёт медленные биения по мере затихания.
const DISCS = {
  gold:    [84, .112, 1,1, 1.004,.29, 2.19,.47, 3.61,.27, 5.38,.13, 7.72,.05],
  silver:  [96, .189, 1,1, 1.003,.39, 1.86,.52, 2.67,.33, 4.12,.21, 5.58,.12],
  copper:  [84, .042, 1,1, 1.026,.42, 2.38,.47, 3.82,.15, 5.77,.07],
  emerald: [84, .149, 1,1, 1.002,.15, 2.71,.69, 4.04,.46, 5.43,.24, 8.19,.09],
  ruby:    [96, .122, 1,1, 1.006,.16, 1.51,.49, 2.83,.63, 3.93,.36, 5.36,.15],
};
const PENTATONIC = [0,2,4,7,9];
const SCALE = PENTATONIC.map((n,i)=>({
  rate:ratio(n), upper:Math.cos(i*Math.PI/10), lower:Math.sin(i*Math.PI/10),
}));
const FLOWS = {
  // число горстей в секунду, громкость, ширина стерео
  swim:[10,.17,.62], suck:[15,.128,.32], pour:[13,.166,.41],
  avalanche:[11,.18,.84], rumble:[6,.20,.27],
};

// Банк строится один раз, до первого жеста допустима только математика.
// Короткие уступки внутри длинных буферов нужны и на холодном старте Safari.
function* synthesize(bank) {
  const rand = mulberry32(CFG.seed);
  let x;
  function begin(seconds) { x = new Float32Array(Math.ceil(seconds * SR)); }
  function finish(key) {
    let peak = .00001;
    for (let i=0; i<x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
    for (let i=0; i<x.length; i++) x[i] *= Math.min(1, i/24, (x.length-1-i)/300) / peak;
    if (!Number.isFinite(peak)) throw new Error(`Ошибка синтеза ${key}`);
    const buffer=new AudioBuffer({length:x.length,numberOfChannels:1,sampleRate:SR});
    buffer.copyToChannel(x,0);
    bank.set(key,buffer);
  }
  // Дискретный резонатор с аналитически заданными полюсами.
  function mode(t, f, amp, decay, attack=.001) {
    const r = Math.exp(-1/(SR*decay)), w = TAU*f/SR, k = 2*r*Math.cos(w);
    const start = Math.round(t*SR), end = Math.min(x.length, start+Math.ceil(6*decay*SR));
    let a = 0, b = -amp*Math.sin(w)/r;
    for (let i=start; i<end; i++) {
      x[i] += a*Math.min(1,(i-start)/(attack*SR));
      const next = k*a - r*r*b;
      b = a; a = next;
    }
  }
  function* draw(t, len, fn) {
    const start = Math.round(t*SR), end = Math.min(x.length, start+Math.ceil(len*SR));
    for (let i=start; i<end; i++) {
      const s = (i-start)/SR;
      x[i] += fn(s, s/len) * Math.min(1,(i-start)/27,(end-i-1)/100);
      if ((i-start)%4096 === 4095) yield;
    }
  }
  function* glide(t,len,f,g,amp,fall=3,attack=.003) {
    let phase = 0;
    yield* draw(t,len,(s,u) => {
      phase += TAU*(g+(f-g)*(1-u)**3)/SR;
      return amp*Math.min(1,s/attack)*Math.exp(-u*fall)*(Math.sin(phase)+.24*Math.sin(phase*2));
    });
  }
  // Две сглаженные полосы: щётки, выдохи, дерево, воздух клапана.
  function* air(t,len,low,high,amp,attack=.01,fall=4) {
    let a=0, b=0;
    const l=1-Math.exp(-TAU*low/SR), h=1-Math.exp(-TAU*high/SR);
    yield* draw(t,len,(s,u) => {
      const n = rand()*2-1;
      a += (n-a)*l; b += (n-b)*h;
      return (b-a)*amp*Math.min(1,s/attack)*Math.exp(-u*fall);
    });
  }
  function bell(t,n,v,d=.16) {
    const f=hz(n);
    mode(t,f,v,d,.003); mode(t,f*2.013,v*.43,d*.7);
    mode(t,f*3.93,v*.27,d*.46); mode(t,f*5.42,v*.18,d*.23);
  }
  function thud(t,v=1,f=185) {
    mode(t,f,v,.036); mode(t,1.58*f,.63*v,.022); mode(t,3.8*f,.39*v,.012);
    mode(t,8.2*f,.24*v,.006);
  }
  function grain(t,f,v,d) {
    mode(t,f,v,d); mode(t,f*2.31,v*.63,d*.58);
    mode(t,f*3.87,v*.33,d*.35); mode(t,f*.54,v*.42,.004);
  }
  for (let j=0; j<CFG.variants; j++) {
    for (const [name,[note,d,...modes]] of Object.entries(DISCS)) {
      const f=hz(note)*ratio((rand()-.5)*.11), decay=d*(.91+.18*rand());
      begin(decay*5.6);
      for (let i=0; i<modes.length; i+=2) {
        const m=modes[i];
        mode(0,f*m*(i>2 ? .99+.02*rand() : 1),modes[i+1]*(.77+.46*rand()),
          decay/(1+.38*(m-1)),name==='gold' ? .0023:.0011);
        yield;
      }
      thud(0,name==='copper' ? .55:.21,360+rand()*200);
      grain(.013+.019*rand(),f*.81,.18,.012);
      finish(name+j);
    }
    if (j===0) {
      // Контрабас: резонанс деки и атака струны сохраняются на телефоне.
      begin(.75);
      for (let i=1;i<=9;i++) mode(0,hz(36)*i, [0,.8,1,.65,.36,.25,.13,.12,.08,.05][i],.205/(1+i*.12),.004);
      thud(0,.35,234); yield* air(0,.04,380,2700,.53,.001);
      finish('bass');
      begin(.99);
      yield* draw(0,.99,(s,u) => {
        const p=TAU*hz(76)*s;
        return (.9+.1*Math.cos(TAU*5.4*s))*Math.exp(-5*u)*
          (Math.sin(p)+.31*Math.exp(-8*u)*Math.sin(4.015*p)+.09*Math.sin(9.21*p));
      });
      finish('vibe');
      begin(.38);
      yield* air(0,.38,2600,10600,1,.063,3.8);
      yield* air(.007,.082,700,4600,.23,.004);
      finish('brush');
      begin(.132); yield* air(0,.132,3100,12000,1,.001,5); thud(0,.16,512);
      finish('tick');
      for (const reed of [true,false]) {
        begin(1.7);
        let phase=0;
        yield* draw(0,1.7,s=>{
          const breath=Math.min(1,s/.035)*(.88+.12*Math.exp(-10*s));
          phase+=TAU*hz(67)/SR*(1-.042*Math.exp(-93*s)+.004*Math.sin(33*s)*Math.min(1,5*s));
          const p=phase;
          return breath*(Math.sin(p)+.16*Math.sin(2*p)+.34*Math.sin(3*p)+.11*Math.sin(5*p)
            +(reed ? .07*Math.sin(7*p) : .39*Math.sin(2*p)+.2*Math.sin(4*p)+.11*Math.sin(6*p)));
        });
        yield* air(0,.13,600,3500,.14,.012);
        finish(reed?'reed':'horn');
      }
    }
    // Один источник воспроизводит целую горсть отдельных соударений.
    for (const name of Object.keys(FLOWS)) {
      const deep=name==='swim', slide=name==='avalanche', rise=name==='suck';
      if (name==='rumble') {
        begin(.56);
        yield* air(0,.56,35,255,1,.13,2.7);
        for (let i=0;i<14;i++) mode(.28*rand(),60+rand()*158,.074,.071,.025);
      } else {
        const span=deep ? .22:slide ? .257:.115, count=deep?54:slide?43:13;
        begin(span+.16);
        for (let i=0;i<count;i++) {
          const u=rand(), t=u*span;
          const base=deep?245:slide?345:rise?725+680*u:1190-490*u;
          const f=base*(.71+rand()*1.23);
          grain(t,f,(.22+rand()*.78)*(1-.47*u),(.006+rand()*.023)*(deep ? .57:1));
          if (deep || slide) thud(t,.76,112+rand()*260);
          if (!(i%8)) yield;
        }
      }
      finish(name+j);
      yield;
    }
    if (j===0) yield* effects();
  }

  function* shower(at,span,count,volume) {
    for (let i=0;i<count;i++) {
      const u=rand(), t=at+span*u*u;
      grain(t,460+rand()*2090,volume*(.24+.76*rand())*(1-.65*u),.016+.054*rand());
      if (i%6===0) yield;
    }
  }
  function* effects() {
    begin(.12); thud(0,1,482); bell(.017,91,.58,.021); finish('button');
    begin(.18); thud(0,1,222); yield* air(0,.136,130,1900,.81,.002); finish('step');
    begin(.3); thud(0,1,165); thud(.032,.42,229); yield* shower(.01,.13,9,.24); finish('land');
    begin(.21); thud(0,.75,550); bell(.008,79,.73,.027); bell(.055,88,1,.03); finish('switch');
    begin(.33); yield* glide(0,.14,265,190,1); yield* glide(.113,.17,206,149,.94); finish('denied');
    begin(.51); thud(0,.5,305); yield* glide(.014,.452,421,1630,.64,1.5,.05);
    yield* air(0,.45,1400,6000,.27,.12,2); finish('jump');
    for (const bomb of [true,false]) {
      begin(bomb?1.64:1.04);
      yield* glide(0,.34,230,62,bomb?4:1.3,4);
      thud(.012,bomb?2.45:1.6,172);
      yield* shower(.015,bomb?1.31:.76,bomb?186:98,.74);
      for (let i=0;i<12;i++) bell(.085+rand()**2*(bomb?1:.54),84+PENTATONIC[i%5],.32,.093);
      finish(bomb?'bomb':'splash');
    }
    begin(.46); thud(0,1,185); thud(.041,.81,341);
    yield* air(0,.19,220,3300,.93,.002); mode(.027,92,.55,.07); finish('stamp');
    begin(1.69); thud(0,1.36,193); thud(.065,.87,349);
    yield* air(.036,.328,960,7300,.95,.043,2.6); bell(.16,84,1.13,.267);
    // Медные духовые: подхват терцией, затем раскрытие в секстаккорд.
    for (const [t,n,len] of [[.28,67,.105],[.388,72,.112],[.51,76,.128],[.66,79,.51],[.66,72,.41],[.66,64,.38]]) {
      const f=hz(n);
      yield* draw(t,len,(s,u)=>{
        const p=TAU*f*(s-.0004*(1-Math.exp(-90*s)));
        return .34*Math.min(1,s/.019,(1-u)*3)*(Math.sin(p)+.53*Math.sin(2*p)+.3*Math.sin(3*p));
      });
    }
    bell(.676,93,.52,.155); finish('silo_full');
    begin(.71); thud(0,.6,354); bell(0,79,1,.09); bell(.105,84,.82,.106); finish('tower_full');
    begin(.92); thud(0,1,221); thud(.086,.8,382); yield* glide(.088,.24,380,744,.35);
    yield* shower(.18,.42,49,.55); bell(.238,88,.78,.13); finish('chest');
    for (const [key,notes,gap] of [
      ['treasure',[72,79,83,88,93],.083],['pick',[76,84,91],.061],
      ['star',[84,91],.075],['win',[67,72,76,79,81,88,91,96],.089],
    ]) {
      begin(notes.length*gap+1);
      notes.forEach((n,i)=>bell(gap*i,n,1,i===notes.length-1 ? .212:.114));
      finish(key); yield;
    }
    begin(.22); yield* air(0,.15,680,5500,1,.042,2); thud(.068,.43,418); finish('card');
    begin(.87);
    for(let i=0;i<11;i++) {
      const t=.044*i+.002*i*i;
      thud(t,.72+rand()*.32,181+i*4); mode(t,503, .36,.069);
    }
    yield* air(0,.78,130,940,.74,.12,1.7); finish('door_wheel');
    begin(1.62); thud(0,1,187); thud(.103,.9,241);
    yield* air(.087,1.35,87,755,1.39,.34,1.57); yield* glide(.1,1.13,109,79,.36,1.8,.26);
    thud(1.17,1.2,162); mode(1.17,252,.71,.079); finish('door_open');
    begin(.56); thud(0,.8,349); yield* glide(0,.51,116,317,1,3.4); finish('board');
    begin(.52); yield* air(0,.52,240,2190,1,.176,2.7); finish('whoosh');
    begin(1.13); yield* glide(0,.27,388,71,1); thud(.017,1.25,168);
    yield* air(.013,.78,110,6800,1.34,.009,3.8);
    mode(.012,587,.55,.16); mode(.014,941,.28,.14); yield* shower(.103,.71,65,.4); finish('pipe_burst');
    begin(.39); yield* glide(0,.182,323,1048,.8,2); yield* shower(.064,.176,18,.53); finish('spit');
    begin(.32); yield* air(0,.24,490,3730,.82,.08,2); thud(.127,1,388); finish('hat');
    for (const [mood,len,start,mid,end] of [
      ['happy',.313,185,305,222],['shock',.398,196,427,353],['angry',.443,246,190,133],
    ]) {
      begin(len);
      let phase=0, a=0,b=0,c=0,d=0;
      // Пила с коррекцией скачка и две параллельные полосы (фильтры переменных состояния).
      yield* draw(0,len,(s,u)=>{
        const open=Math.sin(Math.PI*u**.68), growl=mood==='angry'?Math.sin(TAU*31*s):0;
        const step=((1-u)*start+u*end+(mid-(start+end)/2)*open+growl*14+rand()*6)/SR;
        phase=(phase+step)%1;
        let saw=phase*2-1;
        if (phase<step) saw+=(1-phase/step)**2;
        if (phase>1-step) saw-=(1+(phase-1)/step)**2;
        const f=2*Math.sin(Math.PI*(533+532*open+63*growl)/SR);
        const g=2*Math.sin(Math.PI*(2250-674*open+320*u)/SR);
        a+=f*b; b+=f*(saw-a-.31*b);
        c+=g*d; d+=g*(saw-c-.23*d);
        const jaw=mood==='shock'?1:1-.77*Math.exp(-(((u-.53)*14)**2));
        return (b+.63*d)*jaw*Math.min(1,s/.024,(1-u)*5)*(.87+growl*.12);
      });
      finish('quack_'+mood);
    }
  }
}

const bank = new Map();
let warming;
function warm() {
  if (warming) return warming;
  const gen=synthesize(bank);
  warming=new Promise(resolve=>{
    function chunk() {
      const until=performance.now()+CFG.slice;
      do {
        if(gen.next().done) { resolve(); return; }
      } while(performance.now()<until);
      setTimeout(chunk,0);
    }
    setTimeout(chunk,0);
  });
  return warming;
}

// Свинг в до мажоре. В строке такт: аккорд и пары свинговых восьмых.
// Ноль — пауза. Минус продлевает предыдущий звук до конца следующей ячейки.
const CHORDS = {
  C:[36,64,67,69], E7:[40,62,68,71], Am:[33,64,67,72], D7:[38,66,69,72],
  Dm:[38,65,69,72], G:[31,65,69,71], F:[41,64,69,72], Fm:[41,63,68,72],
  A7:[33,64,67,73], B:[35,62,65,69], Em:[40,62,67,71], C7:[36,64,67,70],
};
const SWING = [
  ['C', 0,67,72,76,0,74,0,67], ['E7',68,-1,71,74,0,0,0,76],
  ['Am',72,0,0,69,64,67,69,0], ['D7',66,-1,-1,62,0,0,0,0],
  ['Dm',0,65,69,72,0,74,0,69], ['G',71,0,69,67,65,-1,0,62],
  ['C',64,67,0,69,72,-1,-1,0], ['G',0,0,0,62,65,66,67,0],
  ['C',0,67,72,76,0,79,0,76], ['E7',74,71,0,68,0,71,0,74],
  ['Am',76,-1,72,0,69,64,0,67], ['D7',69,0,72,0,66,-1,-1,0],
  ['Dm',0,69,72,77,0,76,0,72], ['G',74,-1,0,71,67,65,62,0],
  ['C',64,0,0,67,72,-1,0,0], ['C7',0,0,70,69,67,0,64,0],
  ['F',69,-1,-1,72,76,0,0,72], ['Fm',68,0,0,65,63,-1,0,60],
  ['Em',67,-1,-1,71,74,0,0,71], ['A7',67,0,0,64,61,-1,0,64],
  ['Dm',65,0,69,72,77,-1,0,76], ['G',74,0,0,69,71,74,0,77],
  ['Em',76,-1,74,71,67,0,0,0], ['G',0,62,65,67,69,71,0,74],
  ['C',0,67,72,76,0,74,0,67], ['E7',68,-1,71,74,76,0,0,0],
  ['Am',0,64,69,72,0,71,0,67], ['D7',66,-1,69,72,74,0,0,69],
  ['Dm',72,0,0,65,69,72,0,76], ['G',74,71,0,67,65,62,0,59],
  ['C',60,64,67,0,69,0,72,-1], ['G',0,0,0,0,62,65,0,66],
];
const SCORES = {
  // У сейфа: тише, в ля миноре, с просветами между репликами.
  title:[
    ['Am',0,0,0,64,69,-1,0,72],['B',71,-1,-1,0,0,65,0,0],
    ['E7',0,0,68,71,74,-1,0,71],['Am',72,-1,-1,0,0,0,0,0],
    ['F',0,0,69,72,76,0,0,72],['Dm',77,-1,0,74,0,0,0,0],
    ['B',0,0,0,65,69,0,0,71],['E7',68,-1,-1,0,0,0,0,0],
  ],
  cinema_calm:[
    ['C',76,-1,-1,72,69,67],['Em',71,-1,-1,-1,0,67],
    ['F',69,-1,72,-1,76,-1],['C',79,-1,-1,-1,0,76],
    ['Am',72,-1,-1,69,67,64],['Dm',65,-1,69,-1,74,72],
    ['G',71,-1,69,67,65,-1],['C',64,-1,-1,-1,0,0],
  ],
  cinema_alarm:[
    ['Dm',62,0,65,0,69,0,72,0],['D7',66,69,72,0,74,0,72,74],
    ['G',71,74,77,74,71,74,77,79],['G',74,77,79,81,83,-1,0,0],
  ],
  win:[
    ['C',72,0,0,67,76,-1,79,0],['A7',81,79,76,73,0,69,0,0],
    ['Dm',74,77,81,0,77,74,0,72],['G',71,69,67,65,62,65,67,71],
    ['C',72,-1,-1,0,0,0,0,0],['C',84,-1,-1,-1,0,0,0,0],
  ],
  play:SWING, play_hot:SWING,
};
const TEMPO = {title:92, cinema_calm:88, cinema_alarm:122, play:122, play_hot:122, win:122};

function orchestra(note,random,state,beat,t,quarter) {
  const score=SCORES[state], hot=state==='play_hot', title=state==='title';
  const waltz=state==='cinema_calm', alarm=state==='cinema_alarm', coda=state==='win';
  const meter=waltz?3:4, bar=Math.floor(beat/meter), b=beat%meter;
  const round=Math.floor(bar/score.length), j=bar%score.length;
  if (coda && (round || (j>=4 && b))) return;
  const phrase=score[j], chord=CHORDS[phrase[0]], [root,third,fifth,top]=chord;
  const next=CHORDS[score[(j+1)%score.length][0]][0];
  const swing=waltz ? .5:alarm ? .52:.646;
  const level=title ? .79:alarm ? .65+.15*j:coda?1.12:1;
  function hit(key,n,at,v,duration,pan=0) {
    note(key,n,t+at*quarter,level*v*(.95+.1*random()),duration*quarter,pan);
  }
  // Двухдольный бас становится шагающим на мостике и в последней трети.
  const walk=hot || (j>=16 && j<24) || (round%3===2 && !title && !waltz);
  if (!b || (!waltz && (walk || b===2 || alarm))) {
    const n=[root,root+(third%12-root%12+12)%12,root+7,next+(next>root?-1:1)][b];
    hit('bass',n,0,.68,b ? .69:.85,-.06);
  }
  if (!coda || j<4) {
    if (!title || b%2) hit('brush',68+random()*4,0,b%2 ? .31:.21,.76,.26);
    if ((hot || alarm || b===3) && !waltz) hit('tick',72,swing,.21,.25,.25);
    if (hot && b%2) hit('tick',68,0,.18,.16,-.28);
  }
  if (alarm) {
    hit('horn',[57,62,65,67][j],b ? .02:0,.14+.024*j,.31,-.23);
  } else if (waltz?b>0:title?b===0:b%2 || (coda && j>=4)) {
    const offset=waltz || title || coda?0:(b===1 && j%2?swing:.024);
    hit('vibe',third,offset,.28,title?1.9:.66,-.32);
    hit('vibe',b===3?fifth:top,offset+.014,.21,.84,-.23);
    if (hot || (coda && j>=4)) hit('horn',fifth,offset,.13,.31,.3);
  }
  // Ответы вибрафона, смена солиста и паузы между фразами при повторах.
  const solo=title || (score===SWING && (round+j)%7===5)?'vibe':
    alarm || coda || (score===SWING && (Math.floor(j/8)+round)%3===1)?'horn':'reed';
  const breakBar=score===SWING && round%2 && (j%8===3 || j%8===6);
  for (let i=0;i<2;i++) {
    const pos=b*2+i+1, n=phrase[pos];
    if (!(n>0) || breakBar) continue;
    let length=i?1-swing:swing;
    for (let k=pos+1;phrase[k]===-1;k++) length+=k%2?swing:1-swing;
    const at=i?swing:.012;
    const held=waltz || length>1;
    hit(solo,n,at,solo==='vibe' ? .52:solo==='horn' ? .24:.264,
        solo==='vibe'?1.5:length*(held ? .97:.81),.115);
    if (hot && !i && b%2===0) hit('vibe',n+12,at,.16,.53,-.13);
  }
  if (score===SWING && (breakBar || (!phrase[1+2*b] && !phrase[2+2*b] && random()<.72))) {
    const n=chord[1+Math.floor(random()*3)];
    hit('vibe',n+12,swing,.29,.88,-.28);
    if (breakBar && b%2) hit('reed',n,0,.21,.48,.12);
  }
}

const ANCHOR = {bass:36, vibe:76, reed:67, horn:67, brush:72, tick:72};
const KEYS = new Set(('step jump bomb splash land switch denied tower_full silo_full stamp chest treasure '+
  'card pick button star win door_wheel door_open board whoosh pipe_burst quack_happy quack_shock quack_angry spit hat').split(' '));
const GAINS = {
  bomb:.83, jump:.32, step:.225, button:.27, silo_full:.53,
  quack_happy:.29, quack_shock:.29, quack_angry:.29,
};
const LASTING = new Set(['reed','horn','door_open','quack_happy','quack_angry','quack_shock','silo_full','bomb','win']);
const curve = Float32Array.from({length:4097},(_,i)=>{
  const x=i/2048-1;
  if (Math.abs(x)<=.6) return x;
  const span=CFG.ceiling-.6;
  return Math.sign(x)*(.6+span*Math.tanh((Math.abs(x)-.6)/span));
});

// offline и clock нужны только стенду. У игры нет контекста до unlock().
export function createSound({offline=null,clock=null}={}) {
  const rand=mulberry32(CFG.seed+1), musicRand=mulberry32(CFG.seed+2);
  const voices=[], streams=Object.create(null), last=Object.create(null);
  for (const [name,settings] of Object.entries(FLOWS)) {
    streams[name]={name,settings,target:0,level:0,next:0};
  }
  const flows=Object.values(streams);
  let ctx, master, band, sum, muted=false, duckLevel=0, ready=false;
  let state='off', request='off', beat=0, nextBeat=0, prev=0;
  let nextCoin=0, lastCoin=-1, step=0, lastPitch=0, lastType='', prevVariant=-1;
  let maximum=0, stolen=0, played=0, skipped=false;
  const now=clock || (()=>ctx.currentTime);
  const prepared=warm().then(()=>{ready=true; update();});
  const storageKey='zolotoy-prud.sound.v1';
  if (!offline) try { muted=localStorage.getItem(storageKey)==='1'; } catch {}

  function output() {
    master=ctx.createGain(); master.gain.value=muted?0:1;
    sum=ctx.createGain();
    band=ctx.createGain(); band.gain.value=CFG.music*(1-.82*duckLevel);
    band.connect(sum);
    // Рассеянные отражения от стен хранилища. Без обратной связи.
    const room=ctx.createChannelMerger(2);
    for(let i=0;i<2;i++) {
      const wall=ctx.createDelay(.1), wet=ctx.createGain();
      wall.delayTime.value=i ? .057:.038; wet.gain.value=.088;
      sum.connect(wall).connect(wet).connect(room,0,i);
    }
    const hp=ctx.createBiquadFilter(), limiter=ctx.createWaveShaper();
    hp.type='highpass'; hp.frequency.value=47; hp.Q.value=-.1;
    limiter.curve=curve;
    sum.connect(hp); room.connect(hp);
    hp.connect(master).connect(limiter).connect(ctx.destination);
  }
  function resume() {
    if (ctx.state!=='running' && ctx.state!=='closed' && !document.hidden)
      ctx.resume().catch(()=>{}); // При запрете автозапуска повторим на жесте.
  }
  function unlock() {
    if (!ctx) {
      const Audio=globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!offline && !Audio) return;
      ctx=offline || new Audio({latencyHint:'interactive'});
      output();
      if (!offline) {
        const primer=ctx.createBufferSource();
        primer.buffer=ctx.createBuffer(1,1,ctx.sampleRate);
        primer.connect(ctx.destination); primer.start();
        document.addEventListener('visibilitychange',()=>{
          if (document.hidden) ctx.suspend().catch(()=>{});
          else resume();
        });
        window.addEventListener('pageshow',resume);
        window.addEventListener('pointerdown',resume,{passive:true,capture:true});
        ctx.onstatechange=()=>{ if (ctx.state==='interrupted') resume(); };
        setInterval(update,35);
      }
    }
    if (!offline) resume();
    update();
    return prepared;
  }
  function setMuted(value) {
    muted=!!value;
    if (!offline) try { localStorage.setItem(storageKey,muted?'1':'0'); } catch {}
    if (ctx) master.gain.setTargetAtTime(muted?0:1,now(),.008);
  }
  // На паузе (k=1) приглушаем оркестр и убираем потоки. Кнопки остаются слышны.
  function duck(k) {
    duckLevel=clamp(k);
    if (ctx) band.gain.setTargetAtTime(CFG.music*(1-.82*duckLevel),now(),.038);
  }
  function reap(t) {
    for(let i=voices.length-1;i>=0;i--) {
      if (voices[i].end<=t) {
        voices[i]=voices[voices.length-1];
        voices.pop();
      }
    }
  }
  function release(voice,t,fade) {
    const {gain,source,start,end,vol,tail}=voice;
    if (voice.released || end<=t+fade) return;
    voice.released=true;
    if (start>=t) { source.stop(start); voice.end=t; return; }
    // Не срываем уже идущую огибающую. Автоматизация также работает в OfflineAudioContext.
    gain.cancelScheduledValues(t);
    if (t>end-tail) gain.linearRampToValueAtTime(vol*(end-t)/tail,t);
    else gain.setValueAtTime(vol,t);
    gain.linearRampToValueAtTime(0,t+fade);
    source.stop(t+fade);
    voice.end=t+fade;
  }
  function emit(key,t,vol,rate,pan,musical=false,duration=Infinity) {
    const buffer=bank.get(key);
    if (!buffer || vol<.0005) return;
    const time=now();
    if (voices.length>=CFG.voices) reap(time);
    if (voices.length>=CFG.voices) {
      let lowest=Infinity, victim=0;
      for (let i=0;i<voices.length;i++) {
        const v=voices[i];
        const age=clamp((time-v.start)/(v.end-v.start));
        const score=v.weight*(1-age)**v.decay;
        if (score<lowest) { lowest=score; victim=i; }
      }
      release(voices[victim],time,.009);
      voices[victim]=voices[voices.length-1];
      voices.pop(); stolen++;
    }
    const source=ctx.createBufferSource(), gain=ctx.createGain();
    source.buffer=buffer; source.playbackRate.value=rate;
    const len=Math.min(duration,buffer.duration/rate), end=t+len;
    const tail=Math.min(len*.41,musical ? .061:.009);
    gain.gain.value=vol;
    gain.gain.setValueAtTime(vol,end-tail);
    gain.gain.linearRampToValueAtTime(0,end);
    source.connect(gain);
    const bus=musical?band:sum;
    if (pan && ctx.createStereoPanner) {
      const stereo=ctx.createStereoPanner();
      stereo.pan.value=clamp(pan,-1,1); gain.connect(stereo).connect(bus);
    } else gain.connect(bus);
    source.start(t); source.stop(end);
    voices.push({source,gain:gain.gain,start:t,end,vol,tail,musical,
      weight:musical?vol*CFG.music*2:vol,decay:LASTING.has(key)?1:4});
    maximum=Math.max(maximum,voices.length);
    played++;
  }
  function note(key,n,t,v,d,pan) {
    emit(key,t,v,ratio(n-ANCHOR[key]),pan,true,d);
  }
  function music(name) {
    if (name==='off' || Object.hasOwn(SCORES,name)) request=name;
  }
  function flow(name,level) {
    if (streams[name]) streams[name].target=clamp(level);
  }
  function update() {
    if (!ctx || !ready || (!offline && ctx.state!=='running')) return;
    const t=now(), dt=Math.max(0,t-prev);
    prev=t;
    reap(t);
    if (nextBeat<t) nextBeat=t+.006;
    if (nextBeat<=t+CFG.ahead) {
      if (state!==request) {
        if (!(SCORES[state]===SWING && SCORES[request]===SWING)) {
          for (const v of voices) if (v.musical) release(v,nextBeat,.054);
          beat=0;
        }
        state=request;
      }
      if (state!=='off') {
        const quarter=60/TEMPO[state];
        if (!muted) orchestra(note,musicRand,state,beat,nextBeat,quarter);
        beat++; nextBeat+=quarter;
      } else nextBeat=0;
    }
    for (const f of flows) {
      const target=f.target*(1-duckLevel);
      f.level+=(target-f.level)*(1-Math.exp(-dt/(target>f.level ? .037:.078)));
      if (muted || f.level<.012) { f.next=t; continue; }
      const [density,amp,width]=f.settings;
      f.next=Math.max(t+.002,f.next);
      while (f.next<t+CFG.ahead) {
        const k=f.level;
        const key=f.name+Math.floor(rand()*CFG.variants);
        emit(key,f.next,amp*k**.69*(.79+.41*rand()),.78+.29*rand()+k*.13,width*(rand()*2-1));
        f.next+=(.71+.58*rand())/(density*(.34+.66*k));
      }
    }
  }

  function play(name,options) {
    if (!ctx || muted) return;
    const v=clamp(options?.v??1,0,2);
    if (!v) return;
    const t=now();
    const pitch=options?.pitch??0, pan=options?.pan??0;
    if (name==='coin') {
      if (t<nextCoin) { skipped=true; return; }
      const type=Object.hasOwn(DISCS,options?.type)?options.type:'gold';
      const fresh=t-lastCoin>.29 || type!==lastType || pitch<lastPitch;
      // При 150 входных событиях/с не перескакиваем через десяток ступеней.
      if (fresh) step=Math.max(0,Math.floor(pitch));
      else if (pitch>lastPitch) step+=skipped?1:Math.floor(pitch)-Math.floor(lastPitch);
      // Игра ограничивает номер ступени при длинном сборе.
      else if (skipped && pitch>=SCALE.length) step++;
      skipped=false;
      lastCoin=t; lastPitch=pitch; lastType=type;
      nextCoin=t+.054+.071*Math.exp(-step*.127);
      let i=Math.floor(rand()*CFG.variants);
      if (prevVariant===i) i=(i+1)%CFG.variants;
      prevVariant=i;
      const key=ready || bank.has(type+i) ? type+i : type+0;
      const {rate,upper,lower}=SCALE[step%5];
      const firstOctave=options?.pitch!=null && step<5;
      if (!bank.has(key)) {
        prepared.then(()=>{if(!muted && now()-t<.45) emit(key,now(),.337*v,firstOctave?rate/2:rate,pan);});
        return;
      }
      // Два регистра с перекрытием не дают длинной серии уйти в ультразвук.
      const volume=v*(fresh ? .337:type==='copper' ? .19:type==='silver' ? .123:.143);
      // В непрерывной серии оставляем атаку и первые биения каждой монеты.
      const duration=fresh?Infinity:.36;
      if (!firstOctave) emit(key,t,volume*upper,rate,pan,false,duration);
      if (firstOctave || lower)
        emit(key,t,volume*(firstOctave?1:lower),rate/2,pan,false,duration);
      return;
    }
    if (!KEYS.has(name) || t<(last[name]??-1)) return;
    last[name]=t+(name.startsWith('quack') ? .46:name==='step' ? .079:.032);
    const gain=(GAINS[name]??.48)*v;
    const jitter=(name==='step' || name==='splash' || name.startsWith('quack')) ? .14 : .022;
    const rate=ratio(clamp(pitch,-12,12))*(1+(rand()-.5)*jitter);
    if (!bank.has(name)) {
      // Совсем ранний первый тап, пока банк ещё строится.
      prepared.then(()=>{if(!muted && now()-t<.45) emit(name,now(),gain,rate,pan);});
      return;
    }
    emit(name,t,gain,rate,pan);
  }
  return {unlock,setMuted,get muted(){return muted;},play,flow,music,update,duck,
    get stats(){return {voices:voices.length,maximum,stolen,played,ready,state,
      context:ctx?.state??'locked',buffers:bank.size};}};
}
