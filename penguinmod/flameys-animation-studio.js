// Name: Flamey's Animation Studio
// ID: flameyStudio
// Description: The blocks of Flamey's Official Animation Studio, made real in PenguinMod.
// By: Flameyter (CrazyPWAF)
// License: MIT

/* This file is made by penguinmod/build.js from the parts in penguinmod/src. Change the parts, then run
   "node penguinmod/build.js" to make it again. Every block works like it does in the studio's Blocks page,
   with the studio-only parts changed to fit PenguinMod (see penguinmod/README.md). */
(function (Scratch) {
  "use strict";

  if (!Scratch.extensions.unsandboxed) {
    throw new Error("Flamey's Animation Studio has to be loaded unsandboxed (it draws on the stage and runs control blocks).");
  }

  const vm = Scratch.vm;
  const runtime = vm.runtime;
  const Cast = Scratch.Cast;
  const BT = Scratch.BlockType;
  const AT = Scratch.ArgumentType;
  const SHAPE = Scratch.BlockShape || {};

  /* ── shared state ── */
  const ST = {
    playing: false /* true from the green flag until the stop sign: the "video" is playing */,
    frame: 0 /* the frame being played: 1 on the first frame after the green flag */,
    gen: 0 /* goes up every time the project stops, so background sounds and loops know to end */,
    error: "" /* the last error that throw error made inside a try */,
    lastId: "" /* current given ID */,
    data: null /* what store data stored */,
    done: new Set() /* the do once blocks that already ran (until the page is reloaded) */,
    vars: {} /* add variable / set variable: named boxes, saved with the project */,
  };
  const log = (line) => {
    try {
      console.log("[Flamey's Animation Studio] " + line);
    } catch (e) {}
  };

  /* ── failing, like the studio: inside a try the try catches it; outside a try the script ends and a note is logged ── */
  class FlFail extends Error {}
  const asErr = (e) => (e instanceof Error ? e : new FlFail(String(e && e.message ? e.message : e)));
  const inTry = (th) => (th.isCompiled ? (th.flTry || 0) > 0 : !!(th.flTryStack && th.flTryStack.length));
  /* th is the script's thread, taken when the block started (after an await, util.thread can be another script) */
  function onFail(e, util, isAsync, th) {
    th = th || util.thread;
    const err = asErr(e);
    if (inTry(th)) {
      if (th.isCompiled) {
        if (isAsync) return Promise.reject(err);
        throw err;
      }
      /* not compiled: the try is told, and the blocks after this one still run (the rest of the mouth can't be skipped here) */
      const top = th.flTryStack[th.flTryStack.length - 1];
      top.failed = true;
      return "";
    }
    /* a keep script that fails sends the failure back to the script that is waiting for it */
    if (th.flKeepWait) {
      th.flKeepErr = err;
      if (isAsync) {
        runtime.sequencer.retireThread(th);
        return new Promise(() => {});
      }
      util.stopThisScript();
      return "";
    }
    log("✗ " + err.message);
    if (isAsync) {
      runtime.sequencer.retireThread(th);
      return new Promise(() => {});
    }
    util.stopThisScript();
    return "";
  }

  /* ── the studio's helpers, kept the same ── */
  const bkIsNum = (x) => x !== "" && x != null && typeof x !== "boolean" && !isNaN(+x);
  const bkNum = (x) => (x === "" || x == null ? 0 : typeof x === "boolean" ? +x : +x);
  const str = (x) => (x == null ? "" : String(x));
  function bkLess(a, b) {
    const ea = a === "" || a == null,
      eb = b === "" || b == null;
    if ((bkIsNum(a) || ea) && (bkIsNum(b) || eb)) return bkNum(a) < bkNum(b);
    return str(a).toLowerCase() < str(b).toLowerCase();
  }
  /* the hexagon's rule: a real true/false stays as it is; a number anywhere in the text decides (0 is false);
     words are true until the word is "false"; empty is false */
  function bkTruthy(x) {
    if (typeof x === "boolean") return x;
    const t = x == null ? "" : String(x).trim();
    if (t === "") return false;
    const m = t.match(/-?\d*\.?\d+/);
    if (m) return parseFloat(m[0]) !== 0;
    return t.toLowerCase() !== "false";
  }
  const bkRand = (a, b) => {
    if (a > b) [a, b] = [b, a];
    if (Number.isInteger(a) && Number.isInteger(b)) return a + Math.floor(Math.random() * (b - a + 1));
    return a + Math.random() * (b - a);
  };
  /* the infinity point of N: M = N + 1, L = M ^ M, again with L until L carries an E (1e21 and up);
     if a round goes to Infinity, the step before it is the answer */
  function bkInfinityPoint(n) {
    let prev = n;
    for (let round = 0; round < 1000; round++) {
      const m = n + 1,
        L = Math.pow(m, m);
      if (L !== L) return L;
      if (!isFinite(L)) return prev;
      if (Math.abs(L) >= 1e21) return L;
      prev = n = L;
    }
    return prev;
  }
  /* lists come out as JSON text, like ["a","b"], so other PenguinMod blocks (JSON, Arrays) can read them */
  const asList = (arr) => JSON.stringify(arr);
  const bkFmt = (r) => (Array.isArray(r) ? r.map((x, i) => i + 1 + ". " + x).join("\n") : String(r));

  /* ── separate: puts spaces between the words it recognizes (the 20,000 most common English words) ── */
  const BKW = new Map();
  let bkwReady = false;
  const bkwLoad = () => {
    if (bkwReady) return;
    bkwReady = true;
    BKW_TEXT.split(" ").forEach((w, i) => BKW.set(w, i));
  };
  function bkSepRun(run) {
    bkwLoad();
    const s = run.toLowerCase(),
      n = s.length,
      INF = 1e9,
      cost = Array.from({ length: n + 1 }, () => [INF, INF, INF]),
      from = Array.from({ length: n + 1 }, () => [null, null, null]);
    const relax = (i, t, c, pi, pt) => {
      if (c < cost[i][t]) {
        cost[i][t] = c;
        from[i][t] = [pi, pt];
      }
    };
    cost[0][0] = 0;
    for (let i = 0; i < n; i++)
      for (let t = 0; t < 3; t++) {
        const c = cost[i][t];
        if (c >= INF) continue;
        for (let len = 2; len <= Math.min(20, n - i); len++) {
          const r = BKW.get(s.substr(i, len));
          if (r != null) relax(i + len, 0, c + 2 + Math.log(r + 2) * 1.2, i, t);
        }
        if ((s[i] === "a" || s[i] === "i") && t === 0) relax(i + 1, 1, c + 5, i, t);
        if (t !== 1) relax(i + 1, 2, c + 6 + (t === 2 ? 0 : 10), i, t);
      }
    let bt = 0;
    for (let t = 1; t < 3; t++) if (cost[n][t] < cost[n][bt]) bt = t;
    const parts = [];
    let i = n,
      t = bt;
    while (i > 0) {
      const [pi, pt] = from[i][t];
      parts.unshift({ x: run.slice(pi, i), u: t === 2 });
      i = pi;
      t = pt;
    }
    const out = [];
    parts.forEach((p) => {
      if (p.u && out.length && out[out.length - 1].u) out[out.length - 1].x += p.x;
      else out.push({ x: p.x, u: p.u });
    });
    return out.map((p) => p.x).join(" ");
  }
  function bkSeparate(text) {
    let t = str(text).replace(/_/g, " ");
    t = t.replace(/-/g, (m, off, all) => (/[A-Za-z]/.test(all[off - 1] || "") && /[A-Za-z]/.test(all[off + 1] || "") ? "-" : " "));
    t = t.replace(/ {2,}/g, " ").trim();
    return t.replace(/[A-Za-z']+/g, (run) => (run.includes("'") ? run : bkSepRun(run)));
  }

  /* ── look for [slang/original/simple/complex] definition of (): from the internet, remembered once found ── */
  const BKDEF = new Map();
  let bkNote = "";
  async function bkJson(url) {
    const ctl = new AbortController(),
      to = setTimeout(() => ctl.abort(), 7000);
    try {
      const r = await Scratch.fetch(url, { signal: ctl.signal });
      if (!r.ok) {
        bkNote = "the site answered " + r.status + " (" + url.split("/")[2] + ")";
        return null;
      }
      return await r.json();
    } catch (e) {
      bkNote = "couldn’t reach " + url.split("/")[2] + " (" + (e && e.name === "AbortError" ? "took too long" : "no internet, or the site blocks this page") + ")";
      return null;
    } finally {
      clearTimeout(to);
    }
  }
  const bkPlain = (h) => {
    try {
      return (new DOMParser().parseFromString(String(h), "text/html").body.textContent || "").replace(/\s+/g, " ").trim();
    } catch (e) {
      return String(h).replace(/<[^>]*>/g, "").trim();
    }
  };
  const bkWiktDefs = async (host, term) => {
    const j = await bkJson("https://" + host + "/api/rest_v1/page/definition/" + encodeURIComponent(term));
    const out = [];
    if (j && typeof j === "object") Object.keys(j).forEach((lang) => lang === "en" && (j[lang] || []).forEach((e) => (e.definitions || []).forEach((d) => d && d.definition && bkPlain(d.definition) && out.push(bkPlain(d.definition)))));
    return out;
  };
  const bkDictDefs = async (term) => {
    const j = await bkJson("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(term.toLowerCase()));
    const out = [];
    (Array.isArray(j) ? j : []).forEach((e) => (e.meanings || []).forEach((m) => (m.definitions || []).forEach((x) => x && x.definition && out.push(String(x.definition).trim()))));
    return out.length ? out : await bkWiktDefs("en.wiktionary.org", term.toLowerCase());
  };
  async function bkDefine(kind, term) {
    term = str(term).trim();
    bkNote = "";
    if (!term) return "";
    const key = kind + "|" + term.toLowerCase();
    if (BKDEF.has(key)) return BKDEF.get(key);
    let out = "";
    if (kind === "slang") {
      const ud = "https://api.urbandictionary.com/v0/define?term=" + encodeURIComponent(term);
      let j = await bkJson(ud);
      if (!j) {
        const why = bkNote;
        j = (await bkJson("https://api.allorigins.win/raw?url=" + encodeURIComponent(ud))) || (await bkJson("https://corsproxy.io/?url=" + encodeURIComponent(ud)));
        if (!j) bkNote = why + " · the backup routes failed too";
      }
      const d = j && (j.list || [])[0];
      out = d && d.definition ? String(d.definition).replace(/[\[\]]/g, "").replace(/\s*\r?\n\s*/g, " ").trim() : "";
    } else if (kind === "simple") {
      const sd = await bkWiktDefs("simple.wiktionary.org", term.toLowerCase());
      if (sd.length) out = sd[0];
      else {
        const defs = await bkDictDefs(term);
        if (defs.length) out = defs.reduce((a, b) => (b.length < a.length ? b : a));
      }
    } else {
      const defs = await bkDictDefs(term);
      if (defs.length) out = kind === "complex" ? defs.reduce((a, b) => (b.length > a.length ? b : a)) : defs[0];
    }
    if (out) BKDEF.set(key, out);
    else log("✗ look for definition · " + (bkNote || "no " + kind + " definition found for “" + term + "”"));
    return out;
  }

  /* ── the stage ── */
  const CW = () => runtime.stageWidth || 480;
  const CH = () => runtime.stageHeight || 360;
  const FPS = () => (runtime.frameLoop && runtime.frameLoop.framerate) || 30;
  /* one layer on top of the stage for particles, hitboxes and videos (it scales with the stage) */
  const OVL = { cv: null, x: null, box: null, used: false };
  function ovlCanvas() {
    if (OVL.cv) return OVL.x;
    const r = Scratch.renderer;
    if (!r || typeof document === "undefined") return null;
    const cv = document.createElement("canvas");
    cv.style.cssText = "width:100%;height:100%;pointer-events:none;display:block";
    OVL.cv = cv;
    OVL.x = cv.getContext("2d");
    if (r.addOverlay) r.addOverlay(cv, "scale");
    return OVL.x;
  }
  function videoBox() {
    if (OVL.box) return OVL.box;
    const r = Scratch.renderer;
    if (!r || typeof document === "undefined") return null;
    const box = document.createElement("div");
    box.style.cssText = "width:100%;height:100%;pointer-events:none;position:relative;overflow:hidden";
    OVL.box = box;
    if (r.addOverlay) r.addOverlay(box, "scale");
    return box;
  }

  /* the 20,000 most common English words, most common first (from the studio) */
  const BKW_TEXT = "the to and of in is for that you it on with this was be as are have at he not by but from my or we an your all so his they me if one can will just like about up out what has when more do no were who had their there her which time get been would she new people how some also them now other its our than good only after first him into know see two make over think any then could back these us want because go well said way most much very where even should may here need really did right work year years being day too going before off why made still take got many never those life say world down great through last while best such love man home long look something use same used both every am come part state three around between always better find help high little old since another does own things under during game thing give house place school again next each without against end found must show big feel sure team ever family keep might please put money free second someone away left number city days lot name night play until company doing few let real called different having set thought done however getting god government group looking public top women business care start system times week already anything case nothing person today change enough everything full live making point read told yet bad four hard mean once support tell including music power seen states stop water based believe call head men national small took white came far job side though try went yes actually american later less line order party run says service country open season shit thank children everyone general trying united using area black following law makes together war whole car face five kind maybe per president story working course games health hope important least means news within able book early friends information local oh post thanks video young ago others social talk court fact given guys half hand level mind often single become body coming control death food guy hours office pay problem south true almost fuck history known large lost research room several started taking university win wrong along anyone else girl john matter pretty remember air bit friend hit needs nice playing probably saying understand yeah york class close comes idea international looks past possible wanted cause due happy human members months move question series wait woman ask community data late leave north saw special watch either fucking future light low million morning police short stay taken age buy deal rather reason red report soon third turn whether among check development form further heart minutes myself services yourself act although asked child fire fun living major media phone players art behind building easy gonna market near non plan political quite six talking west works according available education final former front kids list ready sometimes son street bring college current example experience heard london meet program type baby chance father march process song study word across action clear gave gets himself month outside self students words board cost cut field held instead main moment mother road seems thinking town wants department energy fight fine force hear issue played points price rest results running shows space summer term wife america beautiful date goes killed land miss project sex shot site strong account especially eyes include june parents period position record similar total above club common died film happened knew lead likely military perfect personal security share won april center county couple dead english happen hold industry inside issues online player private problems return rights sense star test view weeks break british companies event higher hour member middle needed present result sorry takes training wish answer boy design finally girls gold gone guess interest july king learn policy society added alone average bank brought certain church east hands hot longer medical movie original park performance press received role sent themselves tried worked worth areas became bill books cool director exactly giving ground meeting provide questions relationship september sound source usually value evidence follow lives official production rate reading round save stand stuff tax whatever amount blue countries david drive eat fall fast federal feeling felt green league management match model picture size step trust central changes england forward groups hey key mom page paid range review science trade upon various attention brother cannot character chief cup football hate james led looked lower natural october property quality send style vote amazing august blood china complete dog economic hell involved itself language lord november oil related serious stage terms title add article attack born damn decided decision enjoy entire french january kill met perhaps poor release situation technology turned website written choice code considered continue council cover currently door election european events financial foreign hair increase legal lose michael pick race seem seven sign simple simply staff super union walk washington bed began built career changed crazy daily daughter december die difficult figure hospital knows loss modern ones paper parts popular published safe starting systems version voice whose writing army australia earth forget goal huge internet listen okay practice rules sea sir success towards waiting ways access base below created deep followed lol mark missing offer pass professional released risk schools sleep table ten truth ball box build card cases dark district europe george india mine minister note percent piece products recent seeing straight visit wall wanna wrote allowed boys culture etc fans february gives growth included married officer pain paul places respect response river rock shall speak specific standard tonight write album century charge cold create effect eight except eye funny limited moving network peace provided recently required sales spent store student tomorrow track via watching weight addition ahead allow anti association beat brown capital chinese committee conference difference double expect gas island moved normal plans population potential pressure radio russian station text treatment western ass beginning california campaign certainly completely content credit cross described despite female focus husband ice individual interesting join kept leading loved message miles nearly particular previous quickly region reported section sort speed travel consider contact drop fair feet jesus kid link positive sale throughout tour welcome absolutely additional beyond conditions earlier extra forces immediately jobs leaving minute nature numbers quick sell significant studies unless winning agree canada clean computer construction episode favorite income justice levels manager movement photo posted safety san scene sold sounds spend statement sun teams ability announced asking calling coach collection continued costs definitely designed expected friday gun happens heavy includes knowledge particularly search subject train wide wow author centre claim dad developed fear fit generally german global goals gotta hotel interested judge lady leader letter lines material named nobody opportunity plus pre product regular secretary sister stories unit workers annual anymore bar battle brain contract degree families features finished floor france growing hurt image insurance majority meant opening opinion physical pro reach rule seriously sports stupid successful active administration approach australian biggest cancer civil dance defense direction independent master none reasons russia ship stock trump weekend wonder worst africa awesome band beach cash clearly commercial compared effort ended fan fighting imagine impact lack latest learning multiple older operation organization passed pictures protect secret senior spring sunday telling wear activities address analysis anyway bought calls choose christmas color commission competition details direct dream easily finish grand increased indian literally luck marriage names necessary patients resources rich skin speaking supposed sweet thus touch yesterday caught closed congress damage directly disease doctor doubt drink driving established feels fish gay germany glad greater grow largest machine notice overall planning professor programs records reports shown sit trip associated basic captain carry cars crime effective effects explain fully highly holding japan laws male mrs parties plant reality smith spot texas winter worse advice agreement award block broken caused challenge characters christian comment equipment eventually helped holy killing lived lots nation otherwise peter prices primary purpose rates responsible shop showing sick teacher theory uses william agency avoid camera catch cell coast comments drug economy environment executive foot hall mass meaning mission nine officers operations politics pop produced ran saturday status therefore trial truly weather activity app application claims coffee complex condition division evening flight freedom heat highest interview library located location murder obama offered putting queen seconds showed sitting standing stars walking accept actual appear attempt broke channel distance eating exchange fat fell finding glass learned losing mobile northern opened placed powerful prior protection reached receive religious ride robert royal screen serve signed slow species speech traffic tree types wearing whom wonderful agreed airport animals appears begin benefits bottom cities demand engine everybody famous ideas investment keeping lie notes partner plays raised runs sad solution songs sources southern square stopped structure thomas traditional twice wind worry americans appeared becomes brand bus cent chicago count covered critical digital forced fourth fresh lake mental mentioned missed mostly mouth owner photos previously realize remain scale score separate smart starts surface throw tom totally views wedding acting actions african arms benefit budget click estate failed faith fashion feature fund generation hearing hill jack larger louis metal mid paris profile pull push returned rose seat seemed sexual target understanding village agent animal apply authority basis becoming chris draw dude employees enter follows foundation gain individuals japanese leaders memory prime projects ring rise selling served silver soul spread supply waste weird adult apparently artist chairman edition engineering grade happening healthy institute method mike monday nations obviously option prison provides remains senate smaller somebody stone strength users wild window winner arrived bag bet camp cast christ continues correct dangerous extremely firm greatest handle improve indeed leaves movies negative prevent removed richard spirit television till trouble usa videos advantage apart aware cat customers decide dinner dollars eastern fifth function gift helping herself impossible influence items joe los marketing mary materials nor produce progress proud require shooting shut standards tells thinks van wood background birth bridge carried charles classes completed concept copy dear dogs drugs efforts garden host housing inc israel journal labor leadership length lucky neither onto patient possibly prove rare setting skills software thousands tough units alive apple balance birthday bitch boss cards changing connection dress easier fellow florida horse knowing liked magic managed map owned request stick turns vehicle volume wake aid beauty believed billion busy buying cells concerned conversation corner criminal cultural develop driver ends existing farm file fix fly frank guide images investigation mexico operating paying presented raise responsibility roll slightly suggest surprise technical thoughts treat unique variety violence weapons yours youth appreciate bigger breaking discovered dont dry edge evil excited forever funds helps henry injury iron lovely mad magazine martin models offers ordered parliament prepared reference religion sites somewhere stated strategy teachers web wine accounts angeles arm audience bay blog closer core democratic description dropped excellent exist figures forms guard honest issued joined jones lee lies likes medicine mention mountain nuclear orders port presence reaction reduce shoot sides solid spanish sport steps stress taste tea victory afternoon assistant britain citizens classic clothes decisions electric emergency entered entirely facts failure festival flat fuel harry hello houses ill initial introduced johnson kick links mail massive matters pair picked pieces plane plenty prince proper providing quarter regional scott session shape sky teaching toward transfer upper useful valley watched willing windows zone accident advanced alternative anywhere articles awards bear boat bringing capacity cheap climate communities discussion drinking duty fantastic feelings flying governor hundred industrial joint mix museum options path plants policies promise proposed purchase rain remove signs spending steel steve supporting terrible tired treated turning vice warm afraid arts beer border canadian command crew crowd dating dick elements enemy ensure environmental filled fixed forest intelligence intended labour limit moon ocean powers profit proof republican soldiers suit wins appearance asian attorney banks behavior ben bodies brothers buildings chair creating debt domestic expensive grew historical homes honestly honor jump launch listed minimum native noted originally planned ray sets suddenly supreme survey tech trees update user writer yellow younger ancient attacks charges combined communication connected contains download email ending exercise express flow formed girlfriend hero illegal increasing joke loan methods officials performed planet relationships restaurant scotland selected shared shopping soft stuck sugar suggested supported surprised taught transport accepted adding affairs allows appeal applied appropriate artists boston confirmed device drama entry era factor feed golden grant grown heads hoping keeps lawyer legs lying measures mistake muslim organizations platform pool pulled regarding relations requires route saved schedule scientific shoes smoke squad teach testing tests values walked williams abuse angry businesses candidate comfortable concern developing discuss elections emotional everywhere facilities falling fox guns hole holiday interests internal ireland italian italy jersey laugh leg letters liberal listening loves lunch max milk pack payment perform recorded relatively sector sharing snow storm streets strike studio sub weak actor advance apartment asia chain chapter committed confidence cook cute equal fake finance focused hits identity journey kitchen korea leads maintain measure numerous owners posts properties quiet revealed specifically split task taxes taylor twenty urban acts affected aircraft applications approved approximately argument arrested claimed conflict considering corporate debate determined distribution documents escape extended factors faster fault fill films flowers friendly ladies lay lights millions mixed phase properly pure reduced requirements residents revenue sam sat secure smile strange talent temperature thousand tony troops truck votes authorities basically besides bird blame bob bowl causes chicken collected context coverage determine display dying elected examples experienced falls false fired forgot funding identified iii incredible inspired launched meat ministry mode neck noticed novel obvious passing positions remaining scored shirt shots slowly stadium stores surgery trading tuesday vision whenever worried zero alex allowing begins champion charged cream crisis daniel delivered editor estimated giant iran jail jim kingdom literature mayor minor moments opposite orange ourselves pages remained selection serving signal stream struggle suicide talked theme thursday tiny typically unfortunately usual vehicles virginia voted voting walls wave alcohol assembly breakfast bright brings capable carrying chosen combination conservative customer cutting desire destroyed draft drunk essential fail familiar finds granted guilty humans hundreds improved jewish largely laughing markets medium ohio opportunities papers perfectly recommend referred relevant seek sending solo spoke stands talks ticket unable upset wing answers birds bomb creative cycle dealing directed don educational entertainment extreme facility fields goods hang holds info mainly maximum newspaper offering painting republic reserve returns row salt scared scottish shares statistics switch territory threat tickets wales adults affect appointed armed aside assistance bell blow bond boyfriend careful circumstances communications concerns controlled corporation cry danger deals delivery deserve devices dollar dreams empty enjoyed explained faces folks fucked gender instance kim kinda matches mile motion moves nick pacific prize realized reasonable receiving register resolution rural ryan saving sees singing spain tools typical universe warning wars wednesday admit attitude branch brazil conducted decades dedicated definition drawing favor flag frame guest heaven independence institutions jackson kiss load plot possibility random recovery rent replace represent reviews scenes seeking senator sentence teeth tips trained understood academic academy accurate achieve adam afford andrew assume bbc bottle bunch category chat cheese chemical clinton competitive detail diet favourite fruit harder index item lane mess navy normally occurred opposition parent permanent personally pleasure prefer programme representative scheme shift stood storage tank tend tight transportation ultimately unlike weekly yard anybody assets basketball button candidates combat constitution consumer counter creation crown crying defined depending depression describe drivers employment exclusive excuse expert frequently golf grace hopefully identify importance kevin laid latter manufacturing mining object partners pattern performing personnel perspective pregnant premier promote revolution rooms severe sleeping suppose tool tournament turkey victim victims agents amazon arrest attend ban brilliant carbon catholic chose circle concert crash declared deliver depth deputy dirty doctors earned electronic error existence experiences expression factory headed interior joy legislation maintenance manner mate matt nearby noise origin pakistan panel personality plate practices prepare relief replaced resistance retail rice roads roof shame ships somewhat staying stronger surely tip updated writers absolute advertising agencies baseball bathroom bible cable calm championship checked client constant dates degrees democrats doors driven dumb empire exciting expansion heavily hide incident irish linked manage messages michigan multi nfl politicians print quit refused reporting sight significantly sing soviet weapon wet widely worldwide ages anniversary attractive bike broad burn cake causing closely constantly contest deaths depends drawn fees francisco haha hardly hat height hidden hong invited letting loud manchester marine motor officially peak portion pounds princess protein puts raw reform regions represented respond retirement sample seats secondary solar somehow stayed suffering sydney tries ultimate unknown wilson wondering attached attacked automatically balls battery bills blind breath brief carolina chest conduct debut decade destroy differences edward engaged experts expressed external fantasy grab hollywood immediate introduction joseph license paint pilot pink presidential principal recognize recognized registered regularly representatives rising seasons shipping singer smoking steam suffered survive tall thats theatre therapy witness adopted aim campus cap chances childhood clinical clubs comedy commander comparison covers dan defeat defence democracy detailed entitled exact exposed fed fee injured jan jordan kinds lets loans lock musical nose objects opposed organized plastic protected purposes quote recording semi statements suspect swear techniques tie tim trend valuable wealth wise yards aged approval aspects attempts bread burning champions contain convention dancing document eggs employee engineer equivalent facing fairly fingers ford founded functions gang graduate greek hanging inner islands lift marked memories miller monthly mountains neighborhood operate outstanding permission porn racing recommended regulations reply republicans rid roman scientists shoulder shower solutions sons stations stephen tower tradition visited visual wheel zealand achieved admitted appointment authors barely bush cabinet celebrate challenges chocolate coal colour contemporary criticism davis dna effectively eric extensive faced filed formation fought gained gallery highway historic hunt improvement inch initially junior jury kong korean marks monster obtained olympic philosophy pride promised repeat returning riding rough santa settlement smell sought speaker studied suggests surrounding tone topic toronto universal vast visitors wanting auto consistent continuing earn exists finger grey guitar heading howard ignore involving latin lewis meal meanwhile meetings naturally necessarily offices pants partnership payments percentage pocket practical primarily proved rape regardless relative represents rescue resulting rush sarah sessions sharp simon soccer stable structures supplies symptoms temporary tested trick attended audio bone brian bullshit chamber chart circuit clothing complicated confused consequences defend divided elizabeth everyday extent fishing format gap gate gotten harm healthcare household immigration impressive jews joining killer lesson limits loving ltd managers membership miami mirror mount nights occur parking proposal province purchased recognition reputation rolling shortly situations strongly tears technique thin tied accused adventure argue assessment atmosphere awful bedroom belief bound breaks carefully cats ceo choices closing cloud colorado colors contrast courses courts donald drew egg element elsewhere establish extension files founder gear georgia hills hip hitting increases infrastructure jason locations loose machines moral offensive package pointed poverty processes processing qualified railway reaching ridiculous sensitive server shock silence soldier superior supporters thick threw tons transition violent voters wash acid actress administrative alan alongside angel anxiety babies bars bonus castle charity clients compare contained cooking covering curious directors discovery discussed duke egypt encourage enforcement featuring finals flash formal formula fort governments gray gross horses hungry informed innocent jeff losses luke mac math minds mistakes mystery networks olympics palace passes penalty pet phones photography producing protest publication rating refer respectively rome scheduled select silent spoken successfully suffer temple tracks trail uncle unusual waters woods arrival asks assault awareness badly bath captured chase components concrete dave deeply expectations explanation exposure featured fiction guarantee happiness harris hearts horrible ideal illinois injuries islamic jimmy kelly legend lieutenant mini mood muscle muslims passion picking pleased procedure producer pushing rank replacement retired roles sand savings settled shadow singles tag tape thread victoria visiting wage wings andy avenue bags beating believes blocks boring charlie checking clock commissioner commitment confident containing copies crimes custom denied desk drinks ear electricity episodes farmers fbi grounds gym helpful horror iphone iraq label liverpool locked naked opens output persons pitch pizza plain pushed raising rear reveal romantic scores sisters speaks stages strategic swimming welfare winners wire worker afterwards alright android anger architecture assist attempted behalf belt capture centers ceremony comic cops cuts dallas designer diamond disappointed dressed economics efficient electrical employed enjoying entering essentially establishment expecting explains flower ghost guests handed hockey houston hunting industries islam jane judges kit lab languages maps min morgan moscow nervous newly odd ordinary participate philadelphia prayer principles racist rarely references sexy skill soil solve stomach struck studying suck supports trash ugly vegas virus walker whoever amounts anthony arthur aspect banned boost bureau colonel comfort controls cousin crack deck demands dies dragon dramatic dust dutch engineers evolution foods hired illness inspiration institution kings knife lately lowest memorial mexican minority mum opinions patterns presents priority promotion rail readers remote repair root saint steal stolen telephone tho titles trans ups vol whereas abandoned acquired actors alexander alliance annoying bid bro buddy buried butter cares columbia conclusion confirm congratulations contracts convinced crap crystal dean decent decline delay describes desert downtown elite enemies forgotten forth gods hire hop hopes insane installed israeli landing layer managing marry nah nowhere nurse obtain organic ownership participants pennsylvania poetry pot pray printed recall rugby sake sheet signing smooth spiritual stops string sudden sweden syria throwing thrown vacation abroad arab assigned associate assumed atlantic bench bother broadcast bye cambridge citizen cleaning compete consists consumers contributed cricket critics damaged disaster discover disney entrance equally fallen figured fitness francis friendship gary handling idiot intense keys lawyers lifetime liquid makeup medal mortgage narrative narrow nba observed occasionally pan physics posting potentially reduction reflect refuse researchers resource roger ross sciences seattle serves shell silly subsequent towns translation visible yep adds allen amendment angle arizona arrive belong berlin bishop channels clark commonly connect defensive designs efficiency enterprise experiment feb females findings firms forum gifts grass hence increasingly incredibly jay journalist kicked lessons lists maintained mill occasion oxford pace passenger pen pope possession races rapid regulation resident rocks shaped sixth spin styles subjects sucks suitable thirty valid vital whilst agriculture alleged anna atlanta bands christians collect commerce cop creek currency emotions exhibition fraud funeral genuine gordon honey honour hook hunter immigrants improving instructions introduce kansas lands legacy log matthew merely monitor nov patrick phil prisoners programming publishing ratio regret rejected remind resort resulted reverse routine scary seed settle sin spell summary survival sword tongue ward waves wayne achievement anderson argued asleep austin automatic begun behaviour cents coat comprehensive consent daddy destruction diego diseases divorce doc drove ears engage extraordinary fate frequency gaming gene glory headquarters heritage initiative interviews jean juice landscape logic meets melbourne microsoft objective organisation privacy procedures profits reducing regard representing residence roughly salary scoring script searching sections strip surrounded threatened transferred tube universities walter wisconsin writes ambassador ann apps awarded banking breast cant carter chelsea chemistry concluded consumption corruption cotton crossed detroit discount dozen engines epic exception exit expand fancy gorgeous grateful heroes holes impression inches indicate input johnny josh knock leather lips luxury lyrics manufacturers masters movements oct operated ought outcome painted poll preferred pulling ranked referring removal rep reporter rio risks rob screaming sept sequence singapore stretch tear tennis terrorist theater ties twelve versions virgin voices wishes wolf absence agricultural asshole ate athletes bears blues boxes bruce bull cameras commonwealth contribute contribution contributions couples delicious deny deserves ease extend fame flood generated genetic glasses impressed indicated instant investors involves kate kills liberty maria ministers monitoring occurs passengers photographs principle producers progressive punishment rally rapidly reader representation restaurants reveals roots samples shops sum swing tail texts twin upcoming veterans alert arena arguments aug billy boom boots brave claiming column commit compensation composition computers conservation constitutional crossing defending density difficulty dropping drops elementary ethnic expenses fleet foster fuckin fundamental gen genius greatly guidance hospitals infection instagram intention iowa jokes knee mechanical nigeria parks participation periods precious pregnancy premium preparing pretend priest prominent proven radical remembered requested residential reward rings robin russell satellite shake shore spots stats struggling substantial teen temperatures transmission trap uniform wildlife wooden ads aggressive anne answered apparent bang blast bones brands centuries communist complaint component connections courage cure del desperate diversity duties encouraged eve faculty feedback fighter frozen guards hiding humanity ian innovation instruments invest jacket justin legislative listing manual mothers murdered nursing occupied ongoing operator painful pound preparation punch purple railroad registration releases rick romance submitted sufficient survived suspended technologies tissue trailer trends trials ukraine underground versus virtual walks wounded ali amongst announcement arranged arsenal attending attracted biological bite blocked boards burned categories checks chip concerning dare database define discrimination disorder distributed districts documentary domain dynamic edited engagement explore favour fewer footage giants grave hamilton implementation indiana investigate jazz jon jonathan laboratory lawrence lincoln literary mask massachusetts midnight minnesota mouse oscar packed piano praise presentation psychology relation restrictions rocket ruin saudi sean sec secrets slave stability steady stones symbol terminal toilet treaty triple unlikely updates vietnam viewed affair agenda bat bow calendar cape collective conversations cooperation craft darkness deeper devil edit enable equity estimates failing finishing fortune gates goodbye graham hardware hillary hurts intellectual invite involvement kentucky madrid nuts oregon partly petition phrase physically protecting racial rated regime rivers rounds ruled sauce seal separated shield similarly slide stem summit talented throat tiger touched toy visits warriors wisdom accounting alien attacking awkward beast beef candy carrier celebration celebrity certificate cited clay coaching colleagues constructed dated dec default delhi derived dialogue disabled distinct drag educated eligible estimate execution existed fifty followers fool framework franchise funded furniture generations guaranteed integrated intelligent interaction jet journalists lifestyle lighting lisa loop mall overseas performances philippines polish recommendations recover regarded relax reliable rely remarkable responses ruling sacrifice sole stopping strategies succeed tables tale targets timing ton volunteers witnesses wore worship worthy acted alarm bass bloody breathing butt characteristics cnn collaboration con consideration counts creates crucial daughters dependent discussions drives dual edinburgh equipped expanded experimental feeding filter galaxy globe grades greece gulf highlights hoped intent involve judgment kennedy knight larry las lmao logo malaysia mature moore nazi netherlands odds peaceful philip photographer pin prevention printing promoting publicly pump repeated replied requests revenge satisfied seeds signals slip spaces spare specialist stocks stranger submit surprising tap thompson threats tourism turkish volunteer acceptable allies attempting auction bonds challenging chaos churches cleveland composed concentration copper corp corps counting credits dawn dispute earnings editing executed firing fits frequent gardens gathered hilarious huh ignored improvements investments isis margin mars maryland mechanism moderate murray oklahoma opera overcome parallel passage pit psychological publications quest radiation shocked sized stroke stunning tanks tokyo topics trains traveling treating tune utility vessel weed wherever acquisition addressed alabama alice angels anime announce autumn backed barry bold borders breathe cameron choosing classical classified clip coaches coins concepts conspiracy controversy convince cooper disappeared encounter equality exam examination fails federation fiscal guardian homeless instrument intervention jerry lover mainstream menu missouri mounted mutual nope occasions offense oral panic pays peoples pursue realise refugees removing requirement responded rip ruined scope segment spectrum stays ted terror venture virtually waited warren worn yea accompanied adams aids aimed alpha approaches arguing arrangement beliefs boats boundaries brick brooklyn colleges considerable conventional danny des designated dvd emperor employers enormous errors focusing forgive gains garage gathering guidelines handled hosted indians indonesia inquiry inspector jumped khan lion loaded lonely maintaining measured mercy nevertheless newspapers outer oxygen pipe pissed poem powder powered promises quotes racism ratings reads recovered refers roy rude screw seventh shelter signature sooner spider stewart strikes suggesting suits toys tracking tribute trigger vary venue wages wells wheels abortion accuracy albert applying artificial belongs beneath bitcoin bullet burns carl celebrated consistently conversion copyright counties democrat deposit destination dirt diverse divine emails exclusively export fastest formerly functional gather grandfather habit harvard indicates isolated jealous knocked landed laughed laura lazy mama marshall mitchell modified municipal naval neighbors nelson neutral noble oldest pat picks poland popularity professionals pussy reactions relate robot sacred securities shoe speakers springs spy steven suggestions supplied susan suspension terrorism terry toxic treasury tunnel unions upgrade warrant wider wound aaron actively afghanistan applies arrangements asset assuming backing baker barcelona blessed brazilian brush burden campbell carries casual certified charter chef civilian coalition cock complain complaints controversial denver describing differently directions discipline discussing disgusting dominant earning emma essay expense explaining furthermore graphic greg healing hiring hosts implemented instantly invasion jacob jumping laptop legendary leo maker margaret mario opponents outdoor palm parker photograph pole pub quarters queensland rangers ranks reception recipe regulatory reviewed rolls rubber secured serial settings shed snake sponsored stealing strict subsequently substance suggestion switzerland syndrome tasks trips ultra unexpected usage utah worlds accidentally affordable amateur appeals argentina baltimore batman bearing beats bin biology bobby briefly canal cancelled charlotte cheaper christopher climb competing completion cruise custody delete demonstrated departure developers developments dig eagles employer evans explosion fever fluid folk generate gop handsome holidays hotels imagination integration integrity interpretation leaf legitimate lightning loads longest magical mills motivation nasty oliver outfit pension permit perry plates pleasant portrait productive reminds reserves ron safely shirts shorter slight socialist streaming sue targeted tension thailand theories touching transactions twist ugh unemployment unity useless viewers winds woke wtf abilities advocate aims arc backup beaten bitter blown branches campaigns chips cia clever clinic closest collections continuous converted correctly creator creatures criteria declined detective difficulties disability dish douglas duck egyptian evaluation excess farming fence fifa fighters flights forcing forming franklin fred gradually gravity habits hawaii highlight holder hood hung identical imperial investigations jose ken legally lied listened males manufacturer meters nail nasa negotiations nonsense ontario operational orleans owns phoenix playoffs poet quoted relating repeatedly robinson rolled scientist sink skip slavery snap sorts souls stole swedish swim swiss tennessee transaction transformation veteran vulnerable wealthy additionally amy attract barbara beta blowing bored bronze bug caring catching cave cheating chronic cleared communicate convicted cultures dealt delayed demonstrate departments depend developer diagnosis dismissed distinguished dose eighth experiments flesh flip forty generous germans hated implement incorporated influenced jerusalem kidding laser loyal marijuana mentally missions occupation opponent paintings patch patience pic pointing pollution precisely prisoner privilege proposals protests punk radar regards relatives resist solely stepped striking terrorists tourist transit trucks trusted vessels villa volumes websites wireless wondered wrap wright yoga adopt airlines alaska albums anytime bacteria beings beside blade boot bottles bucks bulk camps cargo census christianity coastal coin colored commentary confusion congressional corn cried customs dealer deemed destiny distant electronics emerging emotion emphasis ethics excitement exploration fights filling filming glasgow graphics helen humor insight invested jennifer lit louisiana mar marie meals mississippi nerve netflix nightmare operators overnight partially participating pie platforms populations poster practically preserve produces qualify raid ram ranging ranking receives respective restricted routes samuel sandy scenario sheep situated slaves sony spotted spreading stanley sustainable sustained taxi themes threatening tobacco trace trapped turner uncomfortable wasted weakness widespread xbox accepting accessible acknowledge advised advisory animation assignment balanced bare basement bases battles bias birmingham bits cancel carpet ceiling cherry chill classification clue codes cole collapse collecting compound conscious consecutive contents costume craig deleted devoted didnt displayed dominated earl endless escaped examine floating garbage gospel grain grid grows heating identification knees lap lions liver metro metropolitan mines mixture nominated oak parliamentary patent perception physician portland proceed proceedings pupils reserved restore rifle rival runner sadly shoulders significance sits sizes slept soap spray stored stressed structural suite tbh tropical ukrainian unnecessary verse victor vintage warned watson acres adapted adoption anonymous antonio approaching artistic attendance aviation barrel beds beloved bless boxing celebrating charging chemicals chuck cinema colonial comics compliance contrary controlling corporations couch crush dam decrease defeated diabetes dressing expanding fears fires genre gentle grammar hiv idk illustrated invented jake jam jamie jessica keith kent layers lease lens licensed loyalty madison magnetic metres monsters mysterious notion partial piss placing propaganda rat reflection reminded resolve revolutionary scandal shine simultaneously substitute surveillance tactics testimony thai treasure trophy tweet tyler underlying unfair villages von acceptance accidents affects annually apologize appreciated approached arriving ash aunt benjamin blake bubble buyers casino charts clouds connecting counsel creature deadly decides der desired determination embrace emerged exhibit flew gentleman halloween hammer hitler hosting icon imposed indigenous infinite installation inter interactions introducing iranian kicking laying legislature liability maine makers manhattan marathon marvel michelle moreover mps neil organisations ours parade paradise perceived pics planes politician preliminary premiere presidency reaches react realistic remarks retain roberts rocky russians saints satisfaction scratch shade sheets sheriff shy sometime spirits sporting strictly sunshine teens thou tier tommy travelling vancouver vocal warrior worries yield accomplished admission adventures aka appearing bacon barrier belgium believing blacks bombs burst caps casting cattle classroom collins colours compromise convenient costa criminals crop earthquake elderly eliminate embarrassing farmer finest grants harbor harvey hates incidents inform ion jeremy lesbian lovers mathematics medication minded morris norway par podcast portfolio productivity promoted protocol quietly rachel replacing responsibilities salad scholarship screening sends smiling soup southeast stake stating strain suspected swift tackle tigers timeline torture traded translated tricks twins urgent vegetables vertical violation wallet welsh workshop wrapped aboard abstract accent addiction associates awake beam beans binding blank buffalo cbs commons conservatives contacts conviction corrupt cow curve depressed deserved dining disorders duration eddie emily encouraging farms fifteen flows genes graduated grandmother harsh heights horn hurry immune inflation ingredients inspection install instruction intensity inventory investigated invitation judicial justify kyle lakes lean lecture libraries logical mason meaningful migration missile motivated muscles nancy norman northwest nurses organ patrol pearl peer pepper pig pile plug provision releasing requiring revised rod scream stairs staring statistical sticks strangers succeeded sweat switched syrian tattoo teenage thunder tours tragedy trauma vincent wrestling zoo accordance acquire activist activists addresses alike applicable arrow availability bend boundary breach cabin cage chancellor cheers circles closet combine companion comparing consciousness consultant controller corresponding courtesy cuba damages demanding disc dishes dozens eagle eaten embassy engaging fascinating financing fitted flexible gaining gentlemen goodness guilt haven helicopter homework households iconic infected keen kenya lesser liberals lip mandatory manufactured mechanics mere miracle mud murphy nathan observation operates owe permitted phenomenon pittsburgh playoff precise profession prospect protective providers publisher putin reportedly retreat rookie sandwich seeks sentences separation sexually ski skilled sterling stuart surgeon theft understands valve visa washing adjacent agreements appreciation arabia athletic authorized banner beijing blew blocking brad caribbean charm chasing climbing colony complaining cookies cruel curriculum deadline deer delta demanded dive divide easter electoral eleven entity excessive exercises feminist governing ham heal interface ios jewelry journalism juan julia jungle linear occasional oriented pete pilots prayers predicted pressed preventing prof provisions pursuit rap reflected reminder restored resume rev richmond ridge samsung scholars sealed sounded sri streams strongest tends tribe unfortunate variable victorian worrying zones ace adjusted alternate arrives artwork ashley athlete attraction babe bankruptcy canon capabilities cared catherine chains closure cognitive competitors connecticut convert cooked cups deciding defender dental diplomatic divisions drum editorial enabled entertaining est establishing eternal freeze generic grandma grip handful happily harmony hmm humble hurting hybrid intentions investing keyboard lasting locally loses mild minimal mixing molecular nearest neighbor noon nowadays openly overview pairs palestinian parish pathetic poems possibilities potato potter preference promising proportion purchases rage reflects respected restoration selfish sergeant silk stamp throne thy urge voter warner wasting witch advantages ally archives array assisted backs belly booth breakdown bridges brutal calculated cam centres chapters citizenship civilians cliff conflicts consensus cycling declaration dennis derby distinction donations dragons draws examined facial faithful fatal fig fitting genuinely hardest holland honored hunger hurricane implications import innovative ipad jurisdiction laughter lemon les lifted loading lung matching mighty monetary novels nutrition ore outcomes outta pine polls poorly portugal pose pour proteins provider publish purely ralph rental resolved rewards sang seemingly senators severely shark shocking southwest studios survivors tales technically titled traditions unlimited washed watches advise anxious appearances bee bombing cafe carlos challenged cigarettes colin consisting cult dairy dakota darling delighted delivering destroying diary disagree disappear drill earliest edges entries euro evolved exports fixing flags flies forecast governance heated hug importantly indicating indoor influential intend invisible jeans jets julie karen lasted lawsuit leak lighter lucas marcus mentions meter mice musicians olive passionate potatoes prevented receiver recommendation riot rogers roster safer sells sentenced servant setup skull slot smash statue surprisingly surrender suspicious teenager tender thoroughly todd treatments tweeted vacuum variations wont acknowledged advances agrees allegations anticipated approve architect basin beneficial bleeding breed breeding bride broadway bros bud butler careers cartoon celebrities chick coke comparable confirmation console contractor contributing diameter dubai dublin dump duo dynamics elephant enhanced essays exhausted fabric fabulous fairy fathers focuses fold freak frustrated gambling gently glorious grief harrison historically hub hughes inevitable investigating labels lacking laughs layout lined lodge lords merchant merit micro myth nintendo objectives obsessed organised overwhelming pale particles pastor penalties permanently pets pockets poison predict presenting presidents pressing prints provincial raped realised rebel repairs rotation separately shaking shaw societies solved starring struggles subtle tastes throws toll tooth torn tragic trainer transformed unbelievable underneath variation viewing viral warehouse wears widow wives adjust administrator affecting allied altogether animated answering assess assumption assured austria avoided avoiding basket beard bio blanket brains bucket burger capability charming chiefs commented computing concentrate conducting consequence continent cookie cruz curse displays drain emissions ethical excellence flame forests freely fruits grabbed graduation hint horizon hostile imagined inhabitants ink inn intel kicks legends lucy magazines matrix measuring miserable momentum monkey montreal motorcycle nationwide nest newcastle nicely ninth nomination notable obligation optical outlook penny petty phd ports preserved programmes prospects publishers quantity quantum rainbow rebels recognised reed reign responding retained rises saves scan scare sectors shorts span specialized spencer submission sunny supporter testament toe tops tremendous valued wounds accommodation achievements addressing adorable allegedly ambulance ashamed assure bailey ballot batteries blessing btw cemetery chambers cheat cheer chile cigarette compact completing consulting cooling corners deficit demo demon demonstration detected detection doll donated elaborate elder encountered expertise exploring fiber filmed fried grocery guided guinea halfway happier heels holmes hull independently indication insisted instances intensive interactive intimate laundry lbs lifting linda martial nigerian northeast observe packing panels password pokemon politically presumably pretending priorities pronounced prosecution proves pulse purchasing qualities queens rational realm reforms revenues rides ripped rope shadows shout sierra smartphone specified spectacular stan streak subscription switching technological temporarily tolerance tourists traditionally traveled treats unhappy whites yup accomplish adequate alter apology arkansas attributed beg belonging booked bout bowling brass buzz clarke comeback cos crops declare designers detect diagnosed diesel dimensions dip disturbing doesnt dot dresses dylan effectiveness eliminated ellen embarrassed exceptional filing fled foul frankly freezing graph hack hannah hatred ignorant influences interact judging knights lamp limitations majesty measurement measurements median medieval milan mobility montana murders nyc omg orientation oven owen passport penis pills planets proceeds rabbit raises ranges rats retire rhythm ruth savage servers shook shooter siblings slim someday sophisticated spam speeds stack stance static subway supportive surgical symbols tablet tent thesis tide travels wallace warfare warming weekends withdraw withdrawal youngest aging airline alternatives anyways argues audit authentic ave backwards blonde blows bolt brooks bugs bust clearing clips collar columbus comply cope counted crashed creepy cum denmark divorced donate drawings dried echo editors edwards emotionally enhance experiencing extending finale flavor floors freaking gloves harper hart ignorance ignoring immigrant induced inspiring intermediate invention jesse joins joking lgbt likewise lineup logan magnificent mathematical meantime nails nevada newest nonetheless nut opposing origins orlando physicians pipeline placement planted pricing puerto questioning recreation renewed resigned shallow shanghai shitty singh sins sketch smells soda spite sponsor strengthen strings sunset taiwan thanksgiving thee thermal trades transform witnessed workplace yelling yorkshire achieving aliens amsterdam analyst arabic arctic assists bennett bristol burnt buyer calories cannabis cease championships chapel cloth conferences considers container cowboys crushed deployed differ dimensional eager elect elevated essence executives flames fork fur gps harold harvest headline hudson hype identifying impacts insist junk kenny kidney ladder lloyd lobby marc mechanisms mineral mob modest motors mph navigation nicholas orbit paragraph passive peninsula phillips pill pork portuguese profitable provinces ranch rays reasonably reject remainder schemes screens seized semester sentiment servants shipped socks suited supplement surviving thereby threshold til tin tires tribal tribes trunk uncertainty vampire varied verdict abandon accommodate accordingly aesthetic algorithm altered anchor angela apr arch associations audiences axis badge bernard bizarre bounce broadcasting bullets buses cannon carol carriers chairs cleaned complexity confusing consultation continental convenience deliberately diamonds diana dictionary dignity dimension disappointing diving doug duncan ego enthusiasm environments equation extract favorites ferry fisher flexibility flowing fridge functioning fusion gauge goat graduates gut heck helmet holders ideology idiots inclusion initiatives innings insects instructor isolation ive justified keeper lamb liar machinery mansion mega mercury namely nbc needing nerves nhl observations ordering palmer paths peers pending platinum possess praised premises probability questioned refuses resignation rider ritual ruins shelf slam stakes starter sticking subscribe superman surfaces territories tire towers transfers utterly voltage warn width workout abu activated adaptation advisor aluminum apartments attitudes attorneys bail barriers belonged bradley brandon broader buck cal caroline characterized civilization congrats contractors creativity dealers delicate den derek desires disappointment disk enters evaluate formally frames goddess hampshire harassment hats hugh insert joan lebanon leeds legit leonard liquor loser malcolm massage matched messed milwaukee musician nato nephew notably orchestra packages pad pakistani participated precision preservation priests privately prizes pulls qualifying reasoning relaxed reporters roses rumors sail salmon secretly seller sen seo sheer shifts simpson smallest specially stark struggled sympathy tan teenagers theoretical thumb timber transparent travis tweets upside urged visitor vitamin void voluntary wheat whip wipe wolves wrist abused acute admiral amanda arnold arrange banana behave betting blair borrow camping capitol celtic chan chin civic clerk conclusions considerably contacted cottage coup criticized crude dash decreased defended demons deposits disclosure disposal distinctive documented donation dragged drone encounters ensuring enterprises escort exams firmly flour gdp geneva hindu holdings indie indirect inspire institutional interim interviewed java jefferson jerk karl kindly kindness leaked locals lottery louise magnitude minus nhs noting nude organs outlet outlets parameters pause pledge portal prescription protesters proving publicity punished puppy recruitment screwed shades shakespeare silicon slice spelling spurs subscribers surveys survivor telegraph tits vaccine vinyl westminster wished wonders accurately adelaide affiliate alfred asylum barn bent bernie brussels cathedral centered clause cluster complained compounds consistency cracked cylinder dancer deaf debts denial digging dock entrepreneur evident expectation expedition expressing extends facilitate failures feat fossil founding freight generating goddamn guides honesty inappropriate infant initiated injection instrumental insult interference interstate julian launching liking linux luis mates mediterranean neat negotiate neo nicole obligations offset outbreak pal palestine perfection pigs pirates posters practicing praying probe prohibited projected propose quarterly recipes recruiting refusing rehabilitation reid remix resistant reynolds riders robots rockets roller sailing shapes skinny slipped sneak solving sore spark speculation steep stevens straw successor targeting triggered troubles uncertain upload vector violations weigh whatsoever wicked abraham absent acoustic adapt ancestors archive atomic bean bicycle bryan bump buttons cart circus claire cocaine cohen colleague compelling compiled complications construct cord crowded cyber dale debates defendant delays dense desperately doctrine expose financially freshman furious gameplay geography gig habitat harbour hazard hydrogen implies intact intake irrelevant jaw jin kitty lauren lawn manufacture martha medals mercedes mistaken moses nashville nebraska needle olds organize ottawa oval pity pond porter portions prey prophet raymond recalled reduces referendum refugee regulated rounded ruby rushed sanders satisfy scales seasonal segments sensible sequel shifted shifting shining slower spinning stanford stepping teammates touches township travelled twisted usb vienna wade whale writings admire amber ankle armor autism bachelor berry billions brady brisbane bulls bullying capitalism caution certification characteristic clan clash columns compatible concerts condemned configuration continuously convincing coupled curiosity delight determining entities exceptions explosive flooding fortunate fortunately foundations frontier frustrating frustration geographic glenn grande grasp handy hardcore harmful headache hers hispanic incentive inclusive infections jackie flamey kissing lanes licence lungs madness mandate manga memorable merger minorities occurring organizing performs poker portable priced quebec randomly rankings realizing resign revealing rico robbery rub runners sally scattered scout searched sexuality shouting slap steak succession superintendent suspicion sweep tactical talents therapist thereafter thorough tuition tumor usd variables varying wholesale wwe administered affiliated apples architectural artillery assembled bangladesh barack beaches bees boarding bothered canvas canyon casey cheek chen cincinnati circular circulation clearance closes coincidence comedian commands commissioned concentrated conscience cooler countless curry dame deceased dedication defining detention disputes drake employ enforce explicit explicitly eyed florence flu forbidden fraction hes infantry integral investor janet judged katie kidnapped lectures lightly linking maintains marble maritime melt modes monica mumbai nominee oath offence packaging patriots pee pillow pirate polar prediction preview processed pursuing puzzle rapper rebecca reconstruction renowned revelation sara scholar sharks shoots skirt socially spa spike sprint stir stuffed substantially suburbs superb supposedly tab tendency theirs toast toes touchdown traits trek tricky triumph uber underwear unto viable waist welcomed wit wreck absurd accessories adrian advocates ambitious amid annoyed appealing appointments assumptions ballet bargain binary blend blogs brake builds businessman cab chi col collision colombia compassion consumed corrected correction cough cousins critic czech defenders denying depot distress documentation doubts dramatically drank dudes eats elegant elevator ellis exchanges excuses execute factories feast finland frederick frost goin herald hike hollow homeland imported internationally iraqi itunes kane kissed lame licensing lily limiting locker mainland marking meditation messenger metals missiles munich norwegian pencil philosophical pierre pipes plasma plea punish purse quarterback reagan ref relieved replies reservation rhetoric rivals rushing salvation sanctions secular sensitivity shane sigh sixteen sovereign specifications spends spouse stat supervisor synthetic teaches tense terrifying toyota tracked traders troy varieties vegan waking walmart wang wilderness admits adviser aggregate anal anatomy annie announces applicants automobile barnes breasts cement chess citing colonies composite consequently consist councils cox curtis decorated delegates dreaming dull enables fare fashioned feared float generator grind grinding grove guessing gum hobby hunters idol illusion incorrect jun junction lance leap locate locks lou lynch manages masses medicare modeling motive nazis neighbourhood networking newer newton oppose optimal overtime packs permits playstation pops postal predictions prep profound prosecutor rebellion recipient refund remembering rescued risky robust scam sci sep shareholders sided simulation sober spice squeeze storms supervision suspects swap swept terrain terrified themed threaten thrilled towel trio tubes unconscious und varies vegetable verified vibe virtue wifi wishing workforce zombie acre airports alot amen andrews arise ashes automotive battlefield begging berkeley bloom bore bundle butterfly buys casualties catches chad clown committees conjunction costly cows cries cuban cycles darker davies descent desktop dial directory disabilities discharge discusses dodge downs drilling drums elimination enjoys espn ginger governors guild halt han henderson ibm imaging implied impress inability incoming isaac jar kay leicester liam litigation mentor merchandise minerals miners monk neighborhoods noah norm obtaining occupy offended orthodox overhead pac painter perth pierce pistol printer prone raiders readily reflecting regiment remembers reunion revival sanctuary satan satisfying seas securing sensors seoul shells siege sixty sleeve sonic soundtrack speeches spine steering substances sullivan sustain tenure texture thankful translate treasurer triangle unclear upgraded venezuela venice vladimir wizard yankees absorbed admin affection airplane altitude athens attributes baked baking beautifully betty biblical bmw boo cardiff collapsed coloured competent countryside cracking crane debris delegation demographic descriptions donor easiest educate enabling enrolled enrollment essex exceed excluding expressions fierce forgetting gabriel garlic gaza gratitude hail heroin honda hooked illustration impose indicator inequality ins interpreted jamaica joey joshua journals leisure lend lengths leon lounge luckily manuscript marco marines mint molecules montgomery notification nova oakland outline pasta polite productions professors quicker randy receipt recognise reliability researcher retailers reviewing romans runway sculpture senses sensor seth sharon showcase smoked subsidiary tampa tenth theology topped trails underwater uploaded velocity venues wax wikipedia winston yay accountability aerial albeit alcoholic amazed ambition ammunition anthem architects automated bake batch borrowed carson catalog catalogue charitable christine clicking collector compliment consisted continually coordinator damaging danish def deployment drafted enjoyable exotic exterior feminine firearms fountain fury genocide glance glow hay headlines hebrew hometown humanitarian hungary idaho immunity implementing inherited killers labeled lebron liberation likelihood lone massacre meme mitch mod nationalist nationals necessity nickname nixon observer offshore optional papa parked paste pioneer plaza prescribed pressures prosperity recreational reds refuge religions renewable richardson ricky rode ronald sack settlements sheffield shortage skies smarter smiles sophie sphere sponsors stamps stare suburban sung suppliers tablets terribly territorial thirds thriller toss transgender troubled turtle verbal violated vocals wool yang accountable advocacy aftermath aggression analyzed angles arguably armies armstrong assessed attractions balloon beers bells blamed blunt boobs bosses brakes brigade bulgaria burial canceled cardinal champ champagne cheated chorus chrome clarity classics cleaner combining conclude confidential coordination cracks dancers delaware directing discretion ditch dome dope drought ducks dumped elevation entrepreneurs epa esteem eva explored finances finishes fog framed fucks gesture ghana gibson gif gilbert gosh griffin historian horizontal hospitality hostage hottest individually inevitably jeffrey kenneth lad lakers lasts leagues leslie listings literacy marriages migrants mins misleading moisture monument mortality notices obsession opt particle peanut penn persistent personalities petroleum pharmaceutical progression quinn rack rebuild recordings rejection relaxing reservoir respects riley scrap sebastian sensation shaft shepherd shuttle slope snack sounding specialists spotlight stabbed stern stiff striker sudan sued sums sworn terrific theres titans tomatoes tory trafficking transparency trinity unemployed unite unlock vault vet vince wagon walt withdrawn accessed adverse aiming allah alumni ana awhile aye bastard behaviors bikes biography broker browser bury cellular cocktail cod conditioning consuming contracted costumes counseling crews cubs cuz dangers designing destructive develops dislike doubled doubles economies embedded emerge excluded expects farewell feeds fist fond foolish frog fry garcia gifted hacking hawks heir highlighted holocaust homer hon hopkins imprisonment indonesian irs isnt jenny lacks landlord landmark lanka launches leaning liable memphis midst misery module mommy monroe mosque moss museums mvp nursery obamacare onion perspectives peru phrases plague plains positively powell prevents profiles pursued raids recruit resting rex rogue roosevelt salaries seated sharply showers sincerely sings solidarity specialty supernatural surprises tens thirteen tomb touring traces trademark trim umbrella utilities voyage weaker willie yields abbey accepts adjustment andrea assignments attachment baron beatles belfast blah blaming bomber bunny candle carved choir clutch coconut committing comprising confession consume corridor credibility credited critically dem distracted dolphins estates ferguson ferrari filters fools fourteen geometry ghosts gossip grandparents haul header headphones highways holly immense imports incentives interfere intersection investigators juvenile karma knocking kurt leaks leverage lil lining luther manila mankind mapping masks med metric militia naming ncaa nike node obstacles opener overwhelmed performers pointless poles preferences prompted proximity qualification qualifications ranger rendered rented reversed robbed sadness scenarios selective seniors shiny socialism sour spoon stressful stretched sucking teddy tenants terrace thief transported tribunal undoubtedly uniforms verify villain whats whistle workshops yale yearly yemen abusive alley announcing appetite backyard beth beverly bids billboard blades boris bully burke cables calculate calculations chicks conceived consult crashes crowds cunt damned dissolved distinguish dominate dynasty economist endorsed europeans examining extensively fda festivals forehead foreigners forgiveness gem glen graves gregory haunted hayes heather hiking hypothesis illegally illustrations inclined informal jew learnt lending marker marsh marshal maturity maya messy mia minneapolis molly morrison mtv muhammad neighboring neighbours ninja optimistic outlined owl parenting peaks pharmacy pools preparations problematic proceeded processor promotional pros prospective psychiatric regulate renaissance repeal reuters riots roast robertson rubbish saga salon seventeen shields sliding sodium surplus swallow systematic theaters transmitted tuned unacceptable unaware uncommon underway unified unstable upstairs vague wee woo zip abs abundance advancing ahh alberta ant antique autonomy baptist behavioral biden booking breeze brett browns canadians carnival commodity congressman containers cooperative coral correlation correspondent coupon covid crosses curtain curves defines delivers demonstrates dentist dodgers dough dug endangered envelope exhibited fade fatigue fellowship fictional fragile fringe fulfill gaps granite greens handbook hardy honors insights instinct inviting irony ivan joyce judgement judiciary jumps lads legion lethal lime lively logistics lowered lynn maid manning manuel maple mickey midfielder mindset mistress moms mon monkeys morality mortal mounting nonprofit nsa oils operative outs owed panama patches pickup portraits pouring prestigious prompt quantities radius referee relay rig risen rows sacramento scroll searches smiled snacks snakes sovereignty strips stunt subjected sucked sunlight surf symbolic sync taxpayer tempted thrust trevor trilogy weights wheelchair whore wiped youre yourselves accompanying accusations acids administrators aired allowance andre apologies arbitrary atm autonomous averaged bait bark bets blogger bra brighton brotherhood buddhist builder cakes carriage celebrations censorship clarify climbed comp compilation composer comprises constitute correspondence cowboy defendants desirable devastating diagram dismiss editions erected explorer farther favorable feminism flaws forums freed galleries gasoline genesis geographical governed governmental grandson halls handles heavier herbert hints incomplete incorporate interrupted ivory kerry kirk lang lengthy levy manipulation merchants misses mlb mock necklace niche nina obscure para peterson popped porch portrayed possessed princeton proposition railways readings recession richards rim seals secondly sequences settling sherman spinal spiral spit splash stretching successive superhero taxpayers therapeutic threads timely tomato tub ufc undergraduate undertaken uranium utter vietnamese volleyball walsh wires yell advertisement analysts analyze atmospheric bangkok batting bitches bracket branded bryant cairo cardiac catholics commanding confirms confronted crashing crawford creep daylight dee dems devon disclose doe donna elbow encourages enthusiastic envy establishments exile exploitation felix futures gel genetics goose grill grounded hating heel heroic hut inmates instructed ira jenkins johns knives louisville malaysian margins marina mat melissa milton miranda monopoly nash nationally nobel norfolk outrage owning pains paperwork pitched poets poisoning promptly que rains recovering renewal repeating rifles robbie ruler screams sellers sights sincere skating skiing slaughter smashed sox sperm spill steadily stripped supplier swamp swan switches synthesis tasty tattoos teammate testify tolerate tournaments travelers treason trustees typing urine vanilla vermont vic vii violet weighing wendy activation afghan afterward agreeing ahmed allocated appealed applause bald barrels boil borough boyd breakthrough calif charities cheering chooses churchill combinations commenting competitions cone connects convey critique crushing curved cyrus decay declining depressing dessert destinations diagnostic diane differential discourse distances dominance donors downloaded economically entertain evaluated exploit fireworks flown floyd founders freeman gandhi gateway guarantees humidity humour imagery imply indicators inherent inland inning innocence investigator isle ivy justification katherine lego licenses livestock liz llc mafia manners merry mick missionary nationalism naughty nepal newman notified notorious obey olivia organizational outfits outright overly oversight panthers persian phases photographers polling popping prisons prototype pumpkin pumps punched ramp rand reactor reef refined refreshing refusal reinforced remedies reset sage shave sickness simpler sinking slots sorted staged startup statute stems straightforward strengths suffers superstar telecommunications thieves thoughtful thru tissues toddler utilized vicious victories vikings vodka wholly zoom accidental accounted addicted adjustments apollo archbishop assassination athletics basics bats belgian bibliography bot broadly calcium calvin candles capita certainty cheeks chickens christina citation clues collectively commercials commissions compression comprised confess confined congregation consolidated coordinate coordinates cube dana declaring decoration decree definitions deliberate despair discovering dividend dragging drift dye eden educators electron endure enzyme evolutionary exhibits extensions fellows fragments fraser fuels geological globally grams guru hacked hans hatch hindi historians hormone inadequate indianapolis infinity intentionally joints kilometers labs lace libya losers louder maiden marching marketplace membrane messing metallic methodology modifications monitors murderer nap nickel niece nominations numbered offerings overlooked pardon partnerships persuade pier poured practiced predecessor premise quiz rainfall recipients reckless redemption relates relied remedy replay revision rooted scent slate spells stimulus strengthening structured sunrise surge tagged tags tapes tee testified timothy token tornado tracy tunes tunnels twilight unprecedented vagina verses vocabulary wellington whoa willingness woody worthless yacht aberdeen absorb accompany accord advancement albany algorithms alt alternatively anglo archer asap assurance barber bash battalion bidding boycott bricks bruno buddies bulgarian carpenter ceased chester coding competitor creators cuisine detained dioxide dolls doom dubbed eclipse eighteen eleanor elephants enjoyment exhaust expired flee forbes forwards fries fundraising gal glimpse hahaha hawk healthier homemade honorable infectious inferior injustice inquiries insulin interpret intro jackets jill kindle lid lindsay logs manor masterpiece melody memo mic mirrors myanmar narrator nate nets nsw obesity partisan planting pony posed possessions privileged prolonged promo protestant pumping pupil recruited reliance relies reluctant relying respiratory retention rewarded ribbon rochester rodgers roommate rotten sands schedules selecting shah shawn shotgun singers snapped sofa solomon southampton spoil spoiled stephanie submarine suburb surgeons sympathetic taxation temper undergo venus weighed acquiring additions admitting afl aligned allan altar arrows atlas austrian automation awe balancing banning bishops boeing broncos builders burton caesar cans carroll cavalry clara coffin collectors colorful combo communism conductor confront constraints crow davidson decisive decorative definitive disclosed displaced disturbed diy doin epidemic eternity eugene evolve explode extraction fatty filthy fletcher flush font freestyle glue grandpa hairy homicide horns inheritance introduces ironic lacked lin luggage lyon madame maggie marion mel melting messaging microwave midwest minimize modi morocco natalie ops organisms originated ounce pablo peel pensions performer picnic pins practitioners predominantly primitive providence psychic psychologist puppet reproductive requesting responds restrict retiring retrieved ribs righteous rivalry rosa royalty sandra sausage seize sim skeleton spicy sticky sting sufficiently thankfully thrones tick traced trent trusts tutorial twentieth unpleasant unrelated ussr vacant vent vicinity wan wandering wardrobe warmth weaknesses wines wired amendments analyses asses assessments assisting axe backgrounds baldwin belle bites bombers bonuses bred brexit bubbles buddha bulletin capitalist cautious clinics commitments companions comparisons constable cooperate coordinated copied counselor curb dances darren deeds destined detached devils discounts distribute dong edgar efficiently eliminating elliott encouragement enforced evan explosives faction fascist feathers fixtures flooded fuller gamble goalkeeper grandchildren guardians harmless hearings hesitate hid hips hopeful horny hungarian hygiene iceland imaginary imprisoned inconsistent int iso jared johnston judy kindergarten latino lopez loudly mechanic megan mls modify neglect northwestern offenders oppression patriotic phillip pictured pitcher playground populated poses positioned prejudice preston probable probation projection promotes pumped rails raven receptor rehab remake rendering reproduction res reservations rey rhode shrimp similarities skins slopes spelled spokesman springfield stained stall starving strap subjective surround surroundings sweeping swinging tearing traumatic trillion tucker vatican vendor watts abbott aboriginal academics adopting alignment allergic allison amended apparatus assumes avengers backpack balcony banker bliss bodily buffer calgary chapman chopped collaborative commenced compensate compromised constructive conventions cosmic crystals daisy definite demonstrations departed depths developmental disco distraction dom dorothy doses drawer drones durham ecological ecosystem elvis euros exclude exempt exposing faint fertility fines finn floods flynn foam folded foremost forge greenhouse hears hierarchy ideals identities installations invalid jade jointly jung kits lancaster lightweight lowering melted metabolism neglected negotiated negotiating negotiation newborn newport nodes notch omega onions packers paired parental parody parole participant penguin phantom photoshop pitt precedent prevalent prom promotions python qatar questionable queue quo regrets render respondents retaining romania sailor seventy shouted simmons sims slides sociology somerset soo specify splitting stab supermarket sweater tenant tensions thomson tortured traction tractor trout turnover uganda unwanted upgrades variant vegetarian vernon visibility warnings wherein whiskey worms wyoming aaa abundant africans alexandria algebra analytics antenna attribute audition bankers biting branding bravo busted cardinals carrie certificates charleston chatting chop circuits clifford cody coleman commanded commissioners communicating comparative complement connor conquer conquest contested continuity cornwall crawl credible cursed deepest defects delightful depicted determines digit dinosaur doomed drainage drowning embarrassment equations evolving exploded fairness favored felony flats flint floral fortress fulfilled fundamentally grabbing guts hairs hammond handing hearted herb herd husbands ideological immortal incumbent insider insufficient interval jelly kai kanye kidnapping kilometres lenses lick literal lunar maternal matthews maxwell mccain mcdonald medicines memoir messi miguel modification mold nailed napoleon neighbouring nigel objection obliged observers occurrence offspring outrageous packet pads patents pathway peach persuaded plots polo presenter proclaimed prohibition prop recognizing recommends registry relieve remarkably repaired rotating sanchez sandwiches satellites scar scouts scripture seating seminar shores silva simplicity slightest softly specimens starbucks stereo supplements surrey sustainability symphony tesla textbook theological trader undercover valentine vegetation vein velvet vendors viewer webb welcoming whales wheeler worm zombies accountant activate admissions alison amusing arabs beams behold betrayed biased billionaire bloggers brewing brooke bypass calculation cancellation cane capturing catalyst cedar celebrates claude concentrations concludes cons corpse crab cruelty darwin dawson decorations dementia demonstrating designation dev dice diploma disasters discharged dispatch disputed dots duchess dunno economists eds elders exceeded explanations extinction factions foil formats freddie gardner geology gerald graduating gram greene heath heavenly hormones horrific hugo infants insect iris issuing lifts locking logging lookin maurice medications mentality metre minecraft miracles nascar neural newsletter nineteenth nitrogen norms oceans ooh patricia paulo payroll phenomenal philippine photographic pinch ping polished pots predictable privileges prix professionally protesting protocols pushes queer rebounds reckon recycling restriction resumed resurrection rover scars scholarships shannon shelves shipment slut sparks spatial stainless statutory stellar stockholm stripes stubborn summoned sussex swords syrup tackles tamil tapping teachings tightly tina tones tories transplant traps turf twitch unlocked unusually unveiled username vaccines veins ventures vip visions voiced volcano warmer webster weddings yelled zach accelerated accomplishments advertised advertisements ark armour assaulted atoms attach awaiting bayern bind blessings blu bluetooth boiling borrowing bowls bradford bum butcher chandler cheapest chloe communists compares conception congo counterparts cue deed disciplinary dreamed dwarf eighty elena eligibility embraced enacted endorsement enlisted eyebrows fcc finite flagship forensic forthcoming gallon gems glowing glucose gore govt gown greedy halo hilton ideally identifies improves infamous inspirational internally kashmir knox lateral leigh lent lib lifelong limestone liner majors marched marrying maths memes mentioning merge mesh migrant mohammed monitored moron mortar myths naive nat noises norton noticeable observing omar opted palestinians paula paypal pedro pens perfume pitching pleasing premiums prestige protects pyramid realizes relevance remotely resorts retailer rica rigid rita rom ronaldo sailors samantha sampling screenshot selfie settlers shattered signatures spacecraft specification spiders splendid strokes successes summers sundays supplying telescope temp tended terminated textile thickness threatens tossed tray uae ucla unreasonable unsure upwards utilize valuation veterinary villagers violate vivid waving accusing aided alexis allocation americas amusement antibiotics anticipation appropriately arrests arrogant assessing authorization auxiliary baggage beacon bella belts bounty boxer briefing brook budgets canterbury cartoons ceramic cereal challenger chased clergy coats cola coma comfortably commanders compass considerations consultants contempt contributes credentials croatia cured descended disappearance doyle drowned drying dwelling dwight ecology einstein eli elliot emergence enclosed endurance equals erotic evacuation exceptionally exchanged expenditure falcon favors fernando folder frequencies frightened gavin groove hbo hedge homosexuality icons ingredient initiate inserted interventions invaded ironically istanbul jacobs jealousy jewellery joker jonas kingston kisses laden learns limbs lionel liu mccarthy medicaid meta mil mit newark nod notebook offline offs overweight palette payne phenomena pneumonia policeman postponed potent preceding predators psycho rainy rams ranged recognizes renovation reverend rewarding rust salty scots scrutiny seizure serum singular skate sofia storyline stray stud subsidies sunk supper sweetheart systemic tempo thereof thirsty torch transferring tumblr turbo unchanged understandable upright uprising vain vanity violin whereby whisper worthwhile acceleration aerospace aluminium analog analytical anticipate arcade arlington arose asthma aurora averaging bacterial bankrupt blink brighter carey castro ceremonies chang childish chili clayton clearer coil combines commodities confessed constituents contention converting covenant crafts das denies devotion dilemma dis discoveries disgrace dixon emirates emmy employing employs escaping ethiopia ethnicity eventual excel exercising faded firstly flavour flex fluids franco gangs gases genus gloria glove grabs grammy grapes greed greet hank hose impacted imposing inflammation innovations lambert lamps lava longtime madonna magnet mann metaphor millionaire motives myers mysteries negro nightmares notify null ole oops oriental owing pact paramount paranoid patriot patron pearson popcorn positioning preserving proxy quantitative regain reminding renew resemble retarded retro revolt rightly roasted ruining rumor sacked saddle schmidt schooling sherlock shirley shrine shrink sniper solitary sorrow squares starters stoke sutton talkin taller termination thames thigh thrive troll uncovered undertake unpaid unsuccessful usc vest vine violating viruses warns warranty weakened windsor xxx yen zimbabwe admired airways aisle almighty amino ants apparel arbitration arising artifacts ashton atom auburn awakening bedrooms bilateral bleed brace burgers caption captures choke cholesterol classy clicks clyde compelled concealed condemn confrontation constitutes contributor cpu damon deluxe devastated dinosaurs disguise dismissal domains downstairs empathy ensemble ernest feasible flawed forged generals genres gettin goats grease greeks guessed haiti hallway harley heavens helicopters homosexual hulk hydraulic impulse incapable indies inflammatory insanity insecure institutes integrate intentional ish jeep knot laboratories landscapes lebanese lecturer lust marilyn markers mayo michel microphone miniature monks motto mouths murdering nationality natives nottingham obstacle occupational onset owes perceive persecution petrol philosopher photographed pits pixel plantation presently props prose prostitution quoting radioactive raining rang razor realization reconciliation removes restoring reunited rocking rory royals rug sacrifices salvador scanning screamed shaping slogan specimen sponsorship steals steer stefan strains strawberry strive sunglasses surfing tate temptation thrill tile tonnes tow trainers translations trusting turtles unarmed undertaking unfinished unhealthy unlawful unpopular vanessa vanished verb versa viii volatile voluntarily whitney withdrew abnormal accredited accuse ada adjusting ample analogy analyzing apex apocalypse appliances assholes backward badass barred beck bingo blogging boiler bon boulder brock calf cambodia capt clarence coating commentators consolidation continuation convictions convoy cork cosmetic cubic cyprus declares defeats defenses dept deputies descendants detector digest diplomacy directive disadvantage disruption distract downward ebook eco emphasized energetic engineered fest fills friction fulfilling funk greatness grilled guiding hackers hazardous hooker hopeless hourly illustrate imo impressions indirectly induction infrared insists instability installing invites irene irving jacques jong klein limitation linguistic listeners litter lump macro mag magistrate marginal masculine milestone mug municipality mushrooms ned neurons ninety nutrients observatory openings outdoors pcs pedestrian penetration pod posing predator preferably programmed projections prophecy proudly rebuilding recorder recurring relaxation resembles respectable respectful richer rodriguez roma romeo routinely rubbing sailed salute scripts scum serbia severity shady shutting sketches slack sleeps slick slowed slowing spontaneous starred stationed sticker stove submissions tactic template teresa texting theorem theresa tiles tore tract treaties tri tribune undergoing unexpectedly upward val vera vista vogue volcanic wagner wildly winding acclaimed accumulated adore afc akin alphabet announcements appoint apprentice auckland bananas baseline beasts benedict beware bieber bikini bisexual boulevard bracelet capsule captive carr cha christie chronicle cinnamon comprehend compulsory confederate contaminated contamination contests coping corey counterpart creed crisp crust cutter daring delegate deploy dietary dissertation dividends domination downloading emission ethan evaluating everton expelled fin fined flora folding fracture frances functionality gamma gays gaze genome grains grape gravel haircut haired hangs hastings highland histories honoured hugs hustle hyde idle indictment insulting irregular juicy jumper justices kardashian leaking limb mack mammals manually meaningless millennium misunderstanding modelling modules moody nam needles noodles offender oracle overlap patrons peek pentagon peters petersburg porsche pos pottery prairie prank premature psychiatrist quad quartz quitting residency resolutions responsive richest roar ronnie rooney rot rulers salem sank santos seahawks sidney sleeves songwriter sophia spear spies stain stella stimulation stranded stretches stylish subs sur tasted technician temples tidal transcript treasures trench trousers unwilling uruguay utc validity variants varsity verification vows vulnerability wesley whichever whipped wrath yuan zen abuses accomplishment acquisitions aide allegiance apt attracting avatar bali bangalore bans battling beads beverage blaze brendan brent broadband bullied bumper butterflies carlo caves chalk chilling coaster coated constituency contingent cornell corrections costing councillor cyclists daniels deprived diplomat disciplines dos drained eldest emphasize entirety everytime exodus explosions fallout feather figuring financed firearm fisheries flock flyers footballer footsteps forestry ghetto grim helpless hemisphere hides housed hyper inconvenience incorporating injected insured intends intervals intriguing invasive ipod irrigation killings lastly liberties lipstick macdonald manipulate mart martinez meyer midlands midway minors moist monarch monte monuments mortgages mourning mustard negatively neighbour nissan norwich nothin objections patterson persona plaque pls plymouth poetic preach preaching princes proposing punjab purity rabbi ramsey realism receipts retrieve rhodes scheduling scoop scotch scrub separating sewing shale shin shootings simplified slipping smartphones sol solicitor sophomore spreads squadron squirrel stalin stickers stigma strengthened taco takeover taliban tapped thor thumbs tinder titan trait traitor troop truths underestimate uni updating urges wallpaper wasnt watt weighs willis willow addict ale api archaeological assistants banging bathing bending bengal betrayal boiled bonding bounds breeds byron cardiovascular chic clone clusters communal compliments consortium controllers copying countdown courier danced debating decreasing defect disastrous displaying drown drummer durable efficacy erik erin exaggerated exclusion exhibitions exploited extracted faults filipino flashing freelance gerard gin girlfriends granting greeting hawaiian headaches honeymoon ignition impaired incomes investigative jewel jupiter leonardo manifest mans marx mets mourinho mutually navigate obese outreach overlooking pandemic passages perceptions perimeter pike piper preacher preceded procurement protector pulp rabbits ransom recruits reel refs reg rehearsal reinforce restart revive rigorous ringing rna scarf scenery selections sensory shelters sidewalk skeptical skype sleepy smoothly speeding staple steelers stereotypes stirring strand stunned suppression sushi suspend swelling tails terminology theatrical timer travellers trustee turnout tying unanimous unpredictable urging validation vengeance verizon visually waits wakes weighted wii zhang acc activism advent airborne alas astonishing aww bakery barracks bart bathrooms baths believer benefited blankets borne brokers bunker caffeine capped carlton chaotic chargers cite classrooms commentator commercially confirming confuse contributors copenhagen cosmetics coward dammit dell dent depart destroys detectives diminished disappears disappoint dolphin dove dumping dunn dusty embracing enduring enlightenment fibre finnish fixture focal friendships frightening fucker gala gardening garrett garrison gears generates gladly goodwill govern gradual greetings groceries hacker hal harness hashtag hassan heartbeat heh highlighting holt honourable illnesses imminent inaugural insulation intern irresponsible jakarta johannesburg judith kathy lag lays lenders locality lure malicious mattress meredith merged merits mist mole molecule monarchy mormon muscular neutrality nikki noisy notre orgasm otto panties parcel partition peculiar penguins prayed prefers proposes proprietary prostate protagonist punching puppies rafael randall rant rash realities recalls receivers referenced reflections rejects replica representations reside richie ripe rituals riverside roberto rodney sac sacrificed sane savior scenic sip slapped snail somalia spotify spun statistically stimulate strangely surveyed susceptible theodore thighs tipped toby toilets torres translates translator transmit trophies tuning tutor unsafe verge vibrant wander wong yeast abdul absorption accelerate acne advertise apologise aspirations assassin assign aston audi backlash balloons bbq believers blockchain bonnie brewery bulb cardboard casually chartered chew circumstance cliffs collateral congestion conquered courtney creditors criticised criticisms crossover crunch curtains daytime debbie deliveries demise dependence deutsche dictator diets differs digits dime dire disagreement disciples disregard distributor dominion downhill drafting dreadful drunken earnest eng erase evacuated exp extinct forbid forgiven freezer genetically greeted hare healed herein hoffman honorary immature imperative ineffective interacting jerome jess julius knit kumar kuwait laps lester manly marvin maternity meanings misconduct morale mornings mute needless nerd nokia nominees notifications novelty optimism optimization outdated oxide paints peasants pence peppers percy perez peripheral pinned pint pleaded poop pornography ppl prepares prevalence proceeding pronounce proportions provisional punches ravens reddit remark repay roland ropes rouge rumours santiago saturated scares screened shaved shooters shove skipped smashing sms snaps soaked softball southeastern spears specials spectators spur stevie storytelling stumbled stupidity suppress sweating swings tangible tara textbooks theo tilt tougher trivial turks unofficial veil versatile warsaw wed zoe acknowledging alec anthropology artery bamboo basil blackberry bolton bombay booze brennan bronx buzzing caliber cbd cellphone chord clare concessions contracting cooks corporal courtyard crafted crest crowned cynthia dang deception decor defeating derivative discomfort dominican drastically driveway duel edwin elf evenly exemption fashionable fetch fishermen flipped formidable frankie furnished fuzzy gibbs gmt gothic graffiti grenade guitars hague hamlet hampton helm herbs herman higgins highlands honours hooks hrs hugely hypocrisy imagining inaccurate inception incompetent indefinitely intervene jerseys jessie jules katy kin kirby kobe kris laurie legislators lobster logged loneliness loops mae malaria manifesto manuscripts masked maze methodist monaco monastery morals mutations naomi narrowly negligence nexus nicer nightclub numerical obsolete offences optic panda panther peas perkins posture prague preseason qaeda raging receptors refresh resonance ruthless salvage samurai sasha satire saul seafood shakes signaling simplest slash spaghetti speedy spying staging standpoint statues stein sway tasting tempting terminate torque towels trailers transforming trinidad unconstitutional undermine underwent vacancy var veto villains vocational wenger wickets withstand woodland zinc accustomed adequately ahmad alicia amazingly ambitions applicant approximate assemble averages baghdad ballots bam bargaining barrett bates baton beginnings births breakup brew bulldogs camel canberra catering charger checkout chefs chronicles chunk classmates coca cocoa comet compartment compositions conditioned contestants cooled corpus coupons cove cozy culturally currents deficiency deported deposited derivatives deserted dictatorship disrespectful dread dub dummy ecuador edmonton electorate enhancing entertained erosion explores expo favourites fibers fitzgerald flank flare fleeing flirting forex gallons gamers generators geoffrey goodnight gus handmade hartford hawkins hazards hostages icc incidence intimacy italians jul kat kerr kitten knicks koch lagos lan lender leone lever lisbon marketed marty mileage morton multiplayer municipalities mutant mutation mythology neal neon nile nolan northeastern noticing nun nutritional pathways pedal pest pillar pitches plausible pledged poly polymer precipitation prosecutors protections pup quarantine query raf rallies rapids reacted restraint rests retains revived rift romney russ salesman scarlet screws sensing serena sewer shipments shits smack sonny southwestern spared spokesperson stalking standardized stitch substrate sultan supremacy swallowed swell symptom thanked theoretically thirst transitional tuna unused valleys viewpoint vinegar wards warrants wig accessory advisors advocating affiliation aggressively align allergies amnesty angus anita apologized assad assertion astronomy atop attic attracts australians autobiography await bastards becky bing bothering broadcaster buddhism buds cache carmen carrots cds chewing coherent comfy comrades conceded condo conflicting conrad consulted criticize crooked cultivation dads decreases dicks ding discontinued displacement disrespect distorted divers dividing dow downloads drastic edible edmund ella emerson endorse enhancement evenings fax fiat fiona firefighters flick fowler funky gag gee gigantic gill groom guarded guitarist halftime hamas harriet hash helena hogan holden hydro illustrates inactive inputs inspect inspections inspectors instincts interpretations knots lana laurel lawsuits leftist legitimacy linkedin lizard lyric maximize morally mushroom naples nigga noel occupying organizers owens paradox peacefully periodic philly plead podium portray practitioner pradesh progressed puck ratios reconsider redskins reductions refrain replaces reproduce researching rigged rite rum safari saunders scaling scorer seldom shareholder simone sis slams slices soy spilled squash stacked statewide stationary styled subdivision succeeding sunderland surrendered tar tariffs temporal tracker turbine tyson unavailable universally unlucky utilizing volunteered vomiting warden warp whisky winters womb yogurt abe abolished abusing algeria alpine ambient aquatic argentine armored assert atheist balances bandwidth barbecue beforehand bipolar bladder blossom bolts bombed campaigning canned captains caravan carrot chanting chevrolet clive compressed comprise computational conceptual coolest currencies damp danielle databases debit demolition denis detailing differentiate dim discouraged discovers donkey doo downstream earrings earthquakes ebola elites ellie empirical enlarged enzymes esther fantasies faulty fertile feud filmmaker formations fortunes frankfurt freedoms furnace fuse fuss gale gamer generosity gerry gluten goodman gorilla guatemala hamburg harvested hath heavyweight humane humanities inflicted interviewing jedi jennings journeys labelled lawful lawmakers leased lena loosely lotus luna mails malik mantle mascot metabolic meth midfield militant missionaries mohammad nicolas nostalgia ottoman paddy paperback paved pavilion peasant perks philosophers pillars pointer policing predicting presume presumed printers rapist reacting rebuilt rec rectangular regulator renting restructuring ridden rudy sabotage sanctioned sarcasm savannah scans seekers sentencing sexist shaving shutdown sic slammed snp stresses suffolk surpassed swansea sweets syracuse tally tehran termed tha thriving timed trending trolls tucked tumors unanimously undefeated unfamiliar upgrading vale valencia vastly vile violently wedge wisely wizards wrecked yuri adaptive addictive affinity alloy apartheid arises arthritis authorised bale barton beaver boasts brunswick buenos caller carnegie casualty cavity chap cites colts comforting conway courthouse crank dante darn deborah decks diaries differing disgust dispatched dissolution disturbance dominic doubling emerges enclosure evangelical examinations exceeding expresses exquisite factual fading falsely famine fares feminists fiji flavors fraudulent freeway freshly gazette geek geo granny handicap hansen hmmm homage homo hostility hymn hypothetical informative infringement internship interrupt invade irritating jacksonville jasmine katrina knockout lantern linen lookout misunderstood moonlight moose mosquito motel motherfucker mueller narratives noun novelist nsfw oaks omaha onwards overthrow paradigm pavement payday perpetual pga physiology pigeon plateau playlist plc possesses possessing precinct premiership presentations proliferation prosecuted pseudo pudding reformed refrigerator regeneration regina remembrance reminiscent reps resentment resin resisted rosie rotary rupert rusty scarce sibling simulator slippery slips snyder soak sock sorting spectacle stint storey suicidal suv symposium tabs tailor terminals thrilling tottenham toughest trajectory triggers underrated unidentified unrest unseen utmost waiter weary wiki wills willy wimbledon witches wwii youths accusation adapter adjustable adulthood advisers advocated affiliates agony allergy armenian astronaut attain attendant authenticity avery backstage banners bedford benchmark benghazi benny benson beverages binge biscuits bloc bouncing bourbon breaker breathtaking browsing brutality bumps calculus cancers capitals careless caste cellar cerebral champs chant cheerful cinematic climax clippers cockpit cocktails colon communion condom consul contender crimson crypto cultivated curly debated degradation dexter disappearing discs distributors duh dundee elaine electrons emerald ensures equilibrium europa evelyn evidently exhausting extras famed fargo fascinated fences fetus flaw flawless fooled forrest gigs grad granddaughter gymnastics hale helmets hercules hereby honduras hotter humorous ignores incurred indications indoors intercourse interestingly isaiah isolate jurisdictions kathleen kendall knocks lancashire lawson lesbians lindsey listens mailing manipulated mao mare marxist meadow meadows ministries motivate mound muddy mystic ness nominal norris ohh ordinance osborne oscars outlines pairing pam parsons pertaining poke poorer portsmouth praising pres presbyterian prick prolific proportional prosperous quarry referral repost respecting restless rugged sammy sap sarcastic scholarly segregation seymour shaken sheikh shines sinclair sinister stared strait suppressed sylvia teamed tents testosterone thicker tis ventilation viking weaver weber wes williamson yankee yarn abide accumulation admiration aesthetics altering anton archie asserted attacker augusta authoritarian avail bahrain banquet barker behaved bentley benz billed billing booty brackets bravery brit browse brutally buff calorie cdc chamberlain cis claw collects coloring commence compatibility conditional congratulate constructing converts coordinating cortex courageous crawling crusade cynical damascus devised discarded disrupt donating donovan drills duplicate dynamite echoes economical elastic empowered examines exceeds exposition fart fearing fetish fixes fla fluffy fundamentals fundraiser funniest gadgets gaga garment geometric gestures goldman gracious grin gta halifax hanna happiest heap highs hum humility impeachment inherently insults inventor isa jailed jasper jewels juliet karachi kickstarter kurdish leopard librarian lobbying lumber lydia mackenzie madam marital mayer meds mis mma multitude muse nanny nineteen nipples nucleus orbital organism outgoing overhaul pancakes pas patriotism periodically piles plumbing poppy pratt precautions predecessors protested raced raleigh readiness redundant regulators rejecting remarked resemblance rested rib rods roth sacks seizures sermon shes slender sloppy snapchat socialists societal soviets spec sponge steele sucker suns superiority supervised surreal tease tendencies tiffany titanic transitions transmitter transporting typhoon unreal upheld vaccination valerie valves vampires vibration vitamins wartime weakest wicket winnipeg worcester zurich abdominal adolescent advertisers airing announcer awaited baba backdrop bae beau begged blackout bluff bollywood brushes bushes cartel casts catastrophic caucus charcoal cheesy cheryl choking cindy citrus clad clocks coached coded columnist competence condolences constituent constituted contacting contagious contexts conveniently courtroom cushion cyclist darkest diaz dictate directs discounted distributing dnc dominating doris dorm drafts drip duct eccentric educating electro electromagnetic emblem endured expands fabrics facto falcons fascism fats fearful festive flyer forecasts foreman framing gallagher geared geoff giles gina glacier gomez hindus hunted hurricanes implying improper influx informing installment isles jen judaism keller kernel kung larvae lexington liaison lima memoirs miner mosaic mustang needy nichols offenses optics orphan passions patty peyton pies pineapple pissing plaintiffs plastics poisoned potassium priceless projecting prostitute reflective rents residing resilience resisting romanian roofs rotate royce sans saxon scissors seaside semitic shampoo shaun shri silently similarity smelling socio stabbing staircase stamped steroids stitches subsidiaries swipe tang tango telecom tighter tolerant touchdowns toxicity trumpet tuberculosis ukip undergone willingly woah wrapping youthful accents adhere adidas advising affirmative agnes alarms alliances alma ambiguous archaeology arse attained aus autopsy baltic berries blitz blockade bosnia brightness bruins brushed burma calculating campuses cartridge cashier cigar circa citations claudia cloak cologne colombian colt combustion comprehension concession condoms crescent crises criticizing defective denise deportation deserving discourage disgusted disposable distressed dover dumbass dungeon dwell edison edith enforcing entrepreneurship eps erie essentials fasting fiery finalists flipping flux fueled georgetown gimme goofy hai hancock handwriting hassle heartbreaking hector hicks hobbies hog homeowners ibrahim immensely inauguration incorrectly ind indicative inexpensive instructors intercept intuitive invent irwin isabel jamaican jockey jolly jorge kazakhstan kenyan landlords latitude lea libertarian luxembourg majestic mariners mastered mastery mats mccoy metropolis mohamed mummy neville nominate offend orchard organizer outraged overdose pamela paragraphs parallels parameter passwords pathology peggy piercing plotting poisonous pounding pretended procession purge reacts relocation rhino riches ripping rosemary rubbed sandstone sanitation satisfactory scooter sculptures secrecy seeded separates sergio shameful shortest sid skipping skirts sliced soils springer staples stokes storing summed supervisors sweetie swollen tanzania technicians tor transformers traveler tunisia umm unauthorized undo unnamed upsetting vans venom victorious vines visuals wary watering wellness whispers windy winger wordpress wraps youngsters abby abdomen abducted abruptly aha aleppo alerts alps amidst antarctic antibodies aquarium armenia aspiring asteroid barbie batter baxter bedtime belongings bloomberg blush booster braves bun businessmen calculator calmly captivity catastrophe chemotherapy cinemas circulating claws cleansing clears clicked commute complementary concussion connectivity consulate contend convict craving culinary demographics departing din dir discrete disguised dissent disturb docks earns emergencies eminent encryption endeavor enthusiasts erica escapes exported fencing filtering flashes fleming flop follower franchises fraternity freaks frogs fronts furry glitter graveyard hanged hardship harlem hen hoover implication induce insecurity interrogation intimidating inventions irrational jaws lamar leafs lennon lettuce liabilities lithium lowe lucrative macmillan malone managerial mandated mango miley militants milo mister moderately mri multimedia multinational nationalists oasis oddly ons oppressed osaka ouch outsiders outskirts overlapping overs paced pagan painters pals planetary playboy porcelain processors programmer promoter psalm psychiatry psychologists pubs pursuant recycled renovated repetitive researched revelations reversal rhyme rue safest saturdays savvy scanner schizophrenia scratching seriousness sheila shelby sparkling spree stafford stakeholders stevenson submitting subsidy sup superficial sweaty tailored tame tanner taps thinner thugs tipping toni topping tracing truman upstream vapor veronica vow waitress walnut waterfront wembley whatsapp winchester witty woven wyatt zack acquaintance aires ambassadors ambush amelia amend arranging arrogance attendees audrey aussie awaits baptism beirut blames blasting bloke blond blur blvd boogie booker bothers bowel brightest brow budapest bulbs bureaucracy cabbage canton cater celtics chimney chrysler circulated cloudy colourful compassionate comrade concentrating continents convertible cory crater creeping cumulative curator dat deity desperation detrimental diarrhea disposed distortion doctoral draining drains dramas drifting edged educator entitlement esp faux favoured fearless finch fragment fulfil galaxies gangster garner gil giveaway graphs gypsy harassed heater hesitation humiliation impairment impatient incorporates indy insisting intricate irvine jensen kang kara karate kingdoms kite labeling leasing lighthouse longevity lore lush luxurious mal mash mba meg meltdown messiah meteor ministerial mmm mocking monty motions mystical obstruction odyssey onboard oneself outsider overcoming palms penetrate phelps phi philippe pioneers plaintiff planners plum plural poe portrayal prevail prevailing prostitutes publishes puff pun puzzles rag raj rampant recommending reggie regulating repairing repeats replicate replying retaliation risking rooftop rooting routing safeguard scaled sedan sentiments sewage sgt shoppers simpsons sitcom slang slid sparked spices spirited spirituality spoiler suitcase summon survives sustaining tavern teasing telegram titanium trailing tuck turbulence ulster unesco uneven urgency vibes viktor ware waterproof welcomes whining wonderfully wording zelda abdullah academia accreditation administer admittedly aforementioned algae alterations angelo apache ariel articulate asbestos atleast avoidance babylon barney bearings bjp boutique bowie brewer brits buffet burner cain casa catcher cathy charms chassis chores clap clarification colder concluding consolation consoles corresponds counters covert cringe crosby cunningham dagger dealings deferred depicting descriptive dialect dipped dolly downfall downside dryer dunk elijah empowerment endings energies ensuing ensured ethic executing expire fireplace flair fossils fugitive gpa greenwich gujarat hah hanson haunt hayden hazel headset hernandez homecoming hurdles hussein hyped icy indulge inmate inscription interpreter intuition invaluable jaime jenna kaiser kettle kylie laptops lara lasers lax lest levi lilly malta markings mcconnell mcgregor menace methane mexicans ming misuse mitigate mona nairobi nana nausea neurological nicola optimum ounces overwhelmingly oyster pastoral patented pea pearls physiological pioneering pleasures policemen poo poultry prominence prophets prosecute ptsd quartet radically raping reactive reboot renamed resides restrictive robotic runaway saturn sawyer screenplay scriptures sect seismic seminary sheldon shelley shouts sideways sighted skinned skipper slain smuggling softer sonia specs squads stash stephens stimulating strawberries striped stroll swiftly texans theatres tolerated transcription tucson tweeting unicorn uniquely unrealistic vase vat vineyard viola waterfall waved weaving welding whereabouts yah yummy zeus abortions acknowledges adobe adolescents ala alarming alexandra almond amenities amounted amused antarctica arabian ari asphalt atrocities aviv bach backbone bahamas beetle blizzard bolivia booklet bottoms brawl brittany bryce burgess butts camden cameroon celestial characterization chevy choked clashes clint comin communicated confessions conform conversely countess creations cues customary dalton debuted declines depicts devote dinners diplomats dispose distinctly evacuate everett exits experimenting exploding exploits favourable ferdinand flourish flowering fractures fragrance franz fungus gloucester griffith guarding gunfire harvesting havana heroine hilary hoax imf impending insignificant insurer intercepted interfering itv jonah kerala knowledgeable liberated lingerie lite localities locke logos lurking madden magician magistrates mai mali maneuver marrow marvelous mas mattered medicinal melanie mono murderers nas numb omitted originals overlook partnered pastry pawn pediatric persist personalized planner plaster playful pleading professions quirky quota quran randolph rationale reap rebound recess redeem reformation regimes replacements residue robotics rocked runoff rwanda salsa scanned screenshots semiconductor sentimental serbian severed shocks simultaneous slaughtered snatch sneakers somali spikes spooky squeezed staffing stanton stealth strained subscribed subset suspense suzanne swearing swore syntax tad tandem tasked tasmania televised tempered tertiary thyroid tidy timeless tokens uefa unreliable upbeat usable vanguard vomit vulgar waiver walton watershed weave wilkinson wiring yan adrenaline alexa alleviate amd anarchy ang arent ashore aura baden ballroom beginner beginners bermuda bilingual bombings bonded boosting boyle brenda brewers briggs buchanan buckingham bundles calcutta caleb canopy chennai cherish chuckle civilized comb completes complexes conceal condemnation contemplating cores cruiser cruising curl dams dared dart defends demolished denim dependency detecting dew dickens disable disconnected dishonest dosage doubtful dysfunction ecosystems encyclopedia endowment engraved enrichment erect erection eruption examiner exercised exeter expenditures expires fairfax fam fauna feds fidelity finely fischer flirt fluent flute footprint fore forefront formulated freaked freshwater fyi gareth gotham grouped halted harden hardened hateful haunting henri hepatitis honoring horace horrors howe huntington ieee inhabited inherit initiation injections insulted integrating intensely ions janeiro jeopardy joanna kensington lafayette listener lockdown mandarin mast matte mccartney mediocre middleton mixes morons morse mounts nfc niagara nicest nicotine nora nordic nos notions oranges outward overrated packaged packets paige passports pbs peanuts pep piracy platoon practise presses rave reactors recreate reeves reigns reno resembling residual restricting robe rpg rye sails sayin sensational sexism smokers sneaky socket spanning specifics spouses starvation starve stool stricken stripping subscriber systematically taxed tex thanking tibet toledo tread tripping truce tsunami turbines turmoil typed tyranny tyres unfit uphold vita volunteering wal warwick waterloo weeds weir wellbeing wikileaks wonderland wrestler yrs zimmerman zoning abandoning abolition accessibility acquainted airplanes airs aloud angular anterior appendix approx atp attackers auditorium augustine barking bauer beckham behaving benign berkshire bleach boast bowen brandy brethren brink bruh carving cas cass cctv cecil cheeky chemist choi coastline cobra collaborate comparatively compensated competed conor cosmos councillors crafting cuff curling cyclone dedicate deleting delusional deposition derive descend descending diligence disciplined discriminate distributions diversion doorway drilled dumpster emailed empower ernst ethiopian excerpt existent ezra fabricated fandom filmmakers filtered foe gatherings georgian getaway glamour heirs humphrey inbox incidentally infinitely inflated influenza informs inspected instructional interviewer introductory iot jaguar jamal judgments laurent licking ling loft lois massively mediated mediation merrill metrics millennials modular nico nutrient occupies oslo outlaw oversee pageant parachute parasite parenthood perennial persistence piers pleas porto postage praises preschool procedural profoundly prohibit pronunciation provoked quotation rappers registers relentless remnants repression reprinted resolving ridiculously roaring salisbury scandals scrapped seasoned shootout sigma simulations somethin sourced specializing spectator speculative spins stadiums stalls stripe submerged surgeries symmetry syndicate tae thornton tibetan tighten townsend trenches trustworthy tvs twelfth tyre ultrasound usher vacations vascular vets watkins weiss wholesome wiley witnessing workouts yielded absorbing adapting addicts adjoining albuquerque allegation alternating ancestry ankles annex annexed antibiotic arresting augmented avenues avid avoids badges barbados barge bartender bert birch bland blended bohemian bong bounded bows breastfeeding bribe bridal broadcasts broccoli brushing buckets buckle burlington bursts cannes canoe centred chilly chords chu cider clowns clueless cobb consciously corpses correlated correspond cradle crappy crippled damien dayton decency deficits despise destroyer diocese dispersed docs doorstep eliot embarked enriched equip faa fellas foley footing fulton garments glamorous goldberg growers handler hangover haters havent havoc hee hind hitter hive homophobic honolulu humid hyderabad illuminated imam implants indicted inexperienced influencing invading irritated jackpot javascript jurassic kangaroo klaus knowingly kuala legged lex liberalism liberia lithuania litre locomotive longing lsu mailed manny mantra mapped marcel mating mckay mesa microscope milky mixer modeled moe monumental moth multiply narcotics nicky nuggets nuisance obedience objected obligated organise outing overdue overload parasites payable paycheck peaches peaked picturesque pilgrimage pillows pivot pivotal por pressured preventive primer profitability progressing provoke pulmonary punishing rad radicals raspberry reconcile regression resilient roaming router routines ryder sabbath schneider schwartz scouting secretaries selfies seminars shortages shortened shovel skinner smelled smh specializes splits staggering statutes striving suing surname synonymous tackling tai tallest taped tedious toxins troubling tug twists utilization volkswagen walkers wink woodward yugoslavia actresses adhd alonso ancestor arbor astronomical attends attire authored autograph automobiles ava axle barley beyonce bitten blasted blasts botanical bottled braces brag breakout bumped bursting catchy cbc ceremonial chanel cheque chilled cho choreography cisco clarified cling coco coincide comedians commemorate commits concurrent corrupted coventry crocodile cub derrick diaper differentiation dine disadvantaged disadvantages disagreed dissolve diverted dubious dudley durant eagerly ecclesiastical edt egyptians elk enlightened erased escorted eur exhaustion expectancy famously fella fielding fingerprint fisherman flap folklore forgiving fractured galactic gardener getty glee grassroots gravitational grazing guinness gunshot habitats hailed hereditary hiatus homestead horribly horsepower hue icing idols ikea insurers intellect intellectuals intending interchange isabella jihad juventus kidneys knob kristen lahore lapse laundering ledger liga loaf lodged login loot lorenzo magnesium malware mclaren mimic mindful motorcycles mural murdoch musk myriad nan nasal nautical neatly negativity northampton noteworthy nuns odor oprah organising overturned overwatch paddle parrot partying patel peg pesticides pixels plunge powerless pragmatic primaries quasi quentin radiant ramsay reese refinery regained reich remorse reopened revoked rhymes rpm sanity scandinavian scotia scratched sears ser sergei sharia showdown shuffle shuts siding simulated skyline slab sprayed stacks startups stocking suarez subscriptions suites supplemental suspicions swimmer tao tariff techno teller textiles therapies theyre trance translating traveller unconditional unforgettable vacancies violates volatility weaken webcam wen weston wouldnt xavier yorker abel abolish aca accessing accommodations accumulate admirable adventurous ajax alarmed ama ammo amos analysed andreas angelina anthology antiques anyhow ape arrivals assaults assemblies auditor avalanche azerbaijan badger ballistic banter becker bidder birthdays blackburn blazing blockbuster blueprint bodied boosted bowler broadcasters byrne cadillac cameo canals caramel cassidy charismatic chromosome chunks clarkson claus comcast commencement concede conducts confiscated contestant contradictory convent converse correcting corrosion crib crossroads dearly defiance deter diner dipping disneyland disposition djs documentaries dripping ecstasy eighteenth eleventh eliza emphasizes empowering engagements enrique envoy estonia expiration exploiting expressly fabrication facilitated faggot fascination fir foreigner formulation francs frontal fullest fungi goalie gonzalez gradient gravy grenades gwen haley harmed herring hires hopper hugging hysterical implant incompatible inducing injunction innate instituted iphones jays jeremiah jude kathryn keynote kidnap kiev koreans krishna lama learners liquids mclean meats michele motivational naruto natasha nightly noir normandy notwithstanding ordained originating orphans pans paralysis patiently patrols pauline paw pharmaceuticals pianist pickles pilgrims pinterest pisses placebo podcasts pointers postpone progressively propelled psa psych punt rae raptors reinforcements repetition restraining retrospective revise righteousness rinse robbins rss sal scalp schultz scrolling sealing sharma sheds sheltered shia shutter smartest snatched sooo spans sparrow speculate spinach squat stew stirling stoned strauss stressing styling sublime subtitles sunni sweetness teamwork tequila terrestrial textures thinkers thorn thug tit toned totals triggering tulsa twenties ufo uncover unnatural unstoppable upfront urgently virginity virtues volvo vouchers waived wharf wiser wrestle yates yoo aap accountants achilles addison aggravated ahhh alberto alleging alto ambrose analyse anomaly aperture apostles apprenticeship aspire benches biodiversity biomedical blinded blurred boarded breadth bullies buster cascade casinos centralized char cleanse complains concord connector connie consolidate containment coupling crate crave crows dane dangerously denounced dillon diluted doping eddy elusive espionage establishes existential experimentation extremes extremists fanny flashback fluctuations forecasting freud friedman funnel gail gloss grading graft grips grumpy guise halves heightened horizons hush ibn imitation immersion inconvenient inspires interfaces intrigued intrinsic irresistible javier joanne kittens landmarks landslide lcd leah leash makeover manned marcos mata mater maureen melodies memorandum mercer mermaid miriam moderation moroccan nano neymar ngos nobility notation onstage ordeal painfully paranormal paso pear piston plugs politely pollen principals provoking pts puberty raided railroads ramos rbi reggae relegated respectfully rethink reviewer reviewers rewrite rodeo sas sheridan sherwood shire sinks slit snapping sobbing spitting starved stirred stockings stuffing substituted succeeds summons sutherland swung taboo teaser thatcher throttle tides trendy trimmed trivia trumps turbulent twisting unbearable underage unleashed unmarried vaguely veggies visas vortex voucher wand wanderers warmed accelerating advert afforded ain alias anaheim anchored annoy antibody apostle appalling applaud arteries asians astronauts baptized barr belarus billie bondage boredom bounced bowman breeders brilliantly brunch buckley burgundy cabinets carlisle carolyn castles changer che chem chestnut cleaners cleanup clemson cocks compose concise confinement confronting consultancy contraction contrasting convergence coughing criterion crossings crowns cummings cylinders deduction despicable detachment detectors dialog digestive diminish disclaimer disconnect discriminatory disruptive dorset dvds endlessly enthusiast epilepsy estimation ethanol excavation extremist feeder flashlight flattering floats forcibly gao garland globalization grail graphical grayson groundbreaking grouping harding holiness horrifying humiliating iced ida illustrator imbalance immoral implicated inefficient initials instrumentation intensified intolerance jeez jurors kappa keepers kendrick ketchup leukemia levine liars lineage liter looting lorraine lyons magnus manpower marley martyr masturbation mitigation mont motorway npr nypd obscene occupants octopus onward operatives opium ovarian peck penal permitting petals picasso pierced pistols plank plantations plight ponds postseason presiding privy propulsion raft registering rejoice relics ren reproduced rihanna roam rubio sandals serpent sesame shepard shi shoved sicily simplify siren slater sleeper smear snowy soooo spectral spoilers stabilize stains stalk standings statesman stink stormy subcommittee suffice surrounds swat swine symbolism tangled ticking tram tryin tutorials underwood underworld vectors vertically vigorous wandered wei wrongly yum zion abiding adele alcoholism amplifier anc apes arches astounding atheism auctions audible avocado avon bangs bashing baskets bathtub beep beneficiaries biscuit bitterness blatant boon boyfriends brat bunk candid caretaker carts ceilings cervical checklist cherokee cheshire cinderella clamp clans competitiveness composers confederation confidentiality configurations contradiction coronation counselling cracker crackers crimea cumberland cunning daly depiction depleted diabetic diaspora digitally discord distractions divides divinity donuts dorsal durability empress endeavour enroll entertainer entrusted ernie evidenced extracts fallon farrell fatalities festivities ffs finalist footballers forks gadget gasp genital glitch gong graded graders greasy grieving grooming hacks hamburger heed hideous homepage hoops howell imaginative imperfect implicit indo inlet insensitive interpreting islanders iss jars keystone knitting kramer kudos layered lieu liquidity loch lola lotion lows lucia lutheran mains manipulating mara marquis mayhem mens merging mistakenly mould neuroscience niger nipple noses nostalgic nra oppressive pasadena patronage pearce pinnacle plagued plated pods pong poorest programmers prompting prosper psi quake qualitative queries racer radial realms recap recognizable reconnaissance regent reigning reluctantly rendition resumes revisions roadside rovers saskatchewan scarlett scientifically scrambled scratches secretariat semitism sew shaky sham shortcomings shredded siberia sinai slayer smokes soothing spawned specialised stalker statistic stature steward stout strategically stripper stump submarines subordinate swimmers synagogue tentative texted tongues topical transforms uhh uneasy unfold usda uss variance vested vols wagons wah wally walters wavelength workload xii yells acquitted admiralty ageing aiding artificially asa aux barring bead berth billionaires blackmail blending blindness bragging brightly burglary busting cafeteria canary cannons capacities cardio carla caucasian ceramics cheats chilean clauses clumsy commuter composing contingency coworkers cupboard curated customized daft dani defences depended deprivation dewey disqualified disrupted diversified documenting doubted downing duly dusk edits enchanted environmentally episcopal escalated everlasting excellency executions faking feasibility federally flavored formulas freddy frenzy fridays fuckers fulfillment godfather gould gran groundwater heidi hospitalized hostilities hyundai illusions inadvertently indifferent inject insistence interiors intimidated invariably invincible jams jfk jubilee kia kinetic lam lashes latvia laurence lavender lemonade lenin lodging lowell malls mania medically menus mule mythical nathaniel neutron newcomers nicaragua nicholson nicknamed occupations oecd ooo orderly orient orion outset paralyzed parry parted patio peacock pedestrians pepsi pines pitchers plugged postcard pow powerhouse precursor preferable preparatory prism proclamation proponents provocative purposely questionnaire reclaim redevelopment reflex relocate rematch renal repayment residences restrained rhythms riddle rites rivera roach rockefeller roe royalties rubble sacrificing saddam sapphire screwing seam sectional servicing shrinking simulate sioux sloan sniff snowden soaring soluble solvent spaced squid stamford steph stocked stoked strapped streamed sturdy swarm tanker taxis terra timetable torpedo traitors trolley trolling trudeau una undertook undocumented vaginal vance verbs viability villas wat whispered widening winged wiping wolverine wrought xiii yearbook yikes abbot abduction ache advises afro ancestral anchors antiquity apocalyptic appraisal aqua aspen atlantis augustus autistic barnett baylor bearer bernstein bins bleak blender bmi bogus booming bridget bruises btc burt cages caldwell cara cavs centric chaired chaplain chlorine chow chubby clement collusion contenders contractual coroner correctional correspondents corridors couldnt creamy cubes daryl deterioration diapers dirk disbelief discreet distracting dizzy dre duet dustin dyed eisenhower elle elsa enact evaluations everest exporting expressive facilitating fiddle fists flaming foes folds fortified fran garfield generalized glossy gregg grit hammered haram harassing hauled hectares hobart homelessness hopping horrendous horrified hostel hound htc hugged illegitimate illicit importing incompetence insomnia interception invaders irl israelis juniors karaoke kemp kosovo lagoon len lesions limp lingering linguistics locating logically lucifer lumpur lunatic lyrical manifestation manitoba manufactures mastering mead mergers mhz migrate mildly miraculous moaning mocked mos mosquitoes mourn mundane narrowed nay nests ngo nielsen nutshell obsessive offending offseason oswald overboard paws pendant petite petitions pharma pimp pipelines poised pol posterior pouch predicts prescriptions probes proficiency progresses protestors psychotic racists referees reinforcement relegation repertoire repository reversing rican rumble sachs saloon sanction sexes shack sinners sire slated soaking stale stereotype sterile stride stringent sulfur surfaced suzuki tacos therapists torrent trainee transmitting trey tripped trough trunks tummy unjust upbringing uploading vaughan venezuelan vis vivian vivo wager walled warehouses whack whoops wichita wilde wilmington zambia accelerator accuses acrylic ames anchorage annexation approves ascent assassins atkinson ballad banged basel beckett bel betray betsy bigotry biotechnology blanc bookstore boomers boone bots breakers broom browne brute buffy busiest camouflage cary catalan chiefly childbirth chills chung collaborating compliant conservatism continuum corona cosplay cowardly cpr cruises css cultivate curls cyril dealership dearest decker defy della denotes densely derives devoid dhabi diagrams dickinson disparity diva divert dlc drawers eater eaton elegance elias encrypted englishman escorts exposes extraordinarily facade farmhouse fertilizer filler fishes flea footwear foxes fri fritz froze frying giovanni goodies greenland handbag handicapped haze headquartered helium hemp hitch hoc hutchinson ike incarnation inhibitors intrusion inverse inverted irritation jae juices julio keywords lavish libyan livelihood livingston mansfield marches mckenzie medic merlin midland miscellaneous misguided morrow motivations moto mozart muster mutants muted noodle nylon override ozone papua paranoia paving persecuted peruvian phosphate physicist piping plurality prehistoric prescott prohibits pronouns proton psyche quickest redesign relocated reluctance rentals reopen replication rigging rotor sediment seeming selves sneaking solitude spacing standby std straps strikers stronghold stumble suicides supermarkets talbot theorists therein triangular tricked trooper truthful turret ubiquitous unbelievably unconventional unnecessarily unnoticed untouched vega ver vibrations vin virgil visionary vitro voodoo wigan wilder witchcraft withdrawals withdrawing wrestlers yong abbas adultery agile aides anonymously aristotle artifact austerity awfully axes barca battered beatrice beethoven biking boob boosts bouquet boxers browning bullock cad candidacy cartridges carve cherished climbs clubhouse coarse collegiate commonplace compute conan confidently constrained contemplate converter coop cooperating coronary cottages cps crook cucumber cupcakes darts deco depict desmond diagnose directorate disliked diver dora dormant dotted drifted duffy embarrass emmanuel emulate encompasses endowed enquiry evasion evergreen eviction excerpts explodes explorers expulsion fades fedex figs filth firefox floated foliage foreclosure forgets fortnight fresno funnier genie georges glued goo goodwin hannibal heartbroken heats helper hesitant hoop hubby humiliated hurdle hypertension immersed immortality indefinite indices insightful invitations ipswich irrespective jacks jeanne kicker kyoto leaned leases ledge levin lgbtq lunches macbook mackay madeleine maj malt mandela marian mayors melts michaels mindfulness mined moderator momma monstrous moran morphology mustache nasdaq natal nodded novice obituary olivier ordination otis owls parity paterson percentages persuasive pests pew philips piled poking populous postwar presided prevailed proactive prob projector prominently prudent qualifier quincy radios ratified realising refining regretted reliant reputable revolver revolving ricardo rink ripple robbers routledge salts sampled scrolls seeker sentinel signalling sirens slovenia solemn spacex spacious spheres spraying sprung stacey starr substantive substitution sugars sweetest taxing tobago torah torso transcripts tremendously trojan tumble unleash unpublished untrue verbally vitality weeping whispering windshield wolfe zodiac abandonment abyss accession acquaintances alvarez alvin amateurs amir anders archived arithmetic arson astronomers auditions authoritative awarding barren basal batsman bedding bender bethlehem bicycles boi bourgeois braking bribery brunette bureaucratic buzzer cactus carlson cassette chants characterised childcare chocolates chronological cleavage clones cohort commandments conceive condensed contemporaries controversies convened conveyed crabs cuddle culprit darius daunting demos deviation diffusion dildo distrust dominates echoed elbows ellison elves embark empires entrepreneurial ether etiquette exhibiting extravagant familiarity felipe fender feng ferris fetal fiance finer fittings flushing freeing fused goa gorge greenwood groves gutted harp hartley heartfelt hinted hoodie housewife housewives hubs hypocrite incorporation insure joyful judah kabul kelley kickoff kimberly lacrosse lars latex leftover legalization localized lori malibu mammoth martyrs marvellous matchup meh merkel modem mosques motif necks newcomer nic nobles oats ominous openness optimized overheard oversized pak pandora panicked paolo papal patton pepe peril playable plunged polly pores posh practising precaution principally professionalism puppets rampage reassuring rebirth recharge rehearsals reliably renovations reservoirs retina revolves riff rosen rossi rutgers sahara scattering scrape scripted semantic shear shedding sherry shitting silicone skepticism slovakia sly smiley smithsonian snoop sponsoring stables startling strands strife stylist superheroes tattooed tenor thrift toured transformations traverse turnaround uterus validate vid vocalist warranted weakening westbrook wildcats wipes womens wrists xvi yielding zebra zionist abrams aces aft albion anesthesia anonymity anticipating antoine appropriation aria articulated assassinated babes bandits banished barefoot barrage bartlett beauties bestowed bethesda blackpool bordering bournemouth brilliance britney broth bruised buns burnley cabins campaigned centenary ceos checkpoint chloride classify clinically cocky coefficient coined collapsing collisions condemning conditioner conductors cones conglomerate consultations conversions cornerstone correctness counterfeit damian dazzling dea deacon debuts deceived delaying dentistry desks detainees dictated dino disks dismissing dortmund edgy eff elevators elton encore engages enormously epstein err erupted espresso evade fab fairs freaky freshmen futile genera germs glacial glands gloomy graceful grievances gritty hanoi hayley heartbreak heist heterosexual hewitt hinder hobbit horseback hospice hotline huang inhibition integer interdisciplinary intermittent intimidation islamist italia iteration joys kitchens kremlin langley liners liv madagascar magnum malay mandates martian mashed maxim mcdonalds mei melancholy meteorological milf misplaced misty modifying moines monsieur mop multicultural nearing negatives negligible nesting nudity obligatory oceanic oooh ornaments outpost outputs overflow oxidation panorama pascal peep pencils pervasive pickle pinky playwright pledges predatory preface prescribe punitive quits rainforest raphael reborn reddish refurbished repercussions reprint restroom rhythmic robber robes rockies roi roommates roulette rounding rowing rulings rumored rupees samoa samson satin scatter scramble scraps segregated semantics settles shameless sharif showtime silenced sinner skeletal skeletons skulls slows snapshot soar spherical spotting sprinkle spruce squared squirrels stacy stamina standalone stimuli subconscious thinker tonic tossing troublesome tumour twain uncertainties underestimated utopia vanish vigorously visibly vowed vpn waterways wetlands whitman wrecking xiv abigail abrupt acronym adaptations adversity advertiser affidavit amc antics antony appreciates artworks asserts astrology attachments authorize baroness barrow begs bengals binds biographical biomass bitcoins blanche blm blouse bodyguard borrowers botany bras bulldog caterpillar censored chatter cheered chops cleric colbert comedic compile compressor compton conferred conn constantinople contrasts cooke cougar creeps cutler czechoslovakia deadlines deceive defamation denny det digs diminishing directional disagreements disciple ditto divergent doctorate doncaster donnie downright dues dumbest dwellings electrode elemental elevate eliminates encoding excludes exemplary exited expansive fife flakes flavours geez gemini gifs gland gotcha gst guerrilla gutter hearty highschool hillside hms hodges hoo hovering hun hysteria impartial imperialism imprint incremental independents infancy infused inhibitor initiating injuring inquire inscribed insulated jang jogging jumbo kale katz keyboards kraft landowners lash latina leftovers louie lte luca madras magnets manageable manslaughter manuals marianne mecca meridian midi mikhail mir misdemeanor misfortune mondays moons mountainous ndp nearer newfoundland obnoxious olsen orphanage overseeing paused penned perpetrators phoebe pilgrim plainly positives punishments purdue qualifies rake recalling resent retreated retribution revolutions rhetorical rightful robbing royale rumour safeguards savages sbs semen senegal sequencing shapiro shea shorten sighs sixteenth slime sow sparkle spawn sql successors suffrage superiors surrogate synopsis tainted tanya ticks toddlers tomas toothbrush towed trapping treatise tristan uphill upton validated variability waltz wooded workings zac zhou acl adhesive adolf adorned affluent als ambiguity anguish annals antitrust apologizing archaeologists arid avg bandit barrister bazaar beneficiary bianca biker bipartisan birthplace bono bracelets brides brochure brokerage buildup butch canucks carly carpets carriages catholicism chained chats cheng ching chopping cigars civilisation closures coasts cobalt collaborated collapses collier colossal comm commodore compiler conserve constellation contour crispy cropped crore crowley curfew daytona decidedly delusion demi depreciation designate discard discontent dixie dopamine douche dunes dyke echoing eclectic ecstatic ejected endemic enlist entails envisioned eta exchanging exiled eyebrow fascists firefighter flashbacks fluorescent francois freakin fulham futuristic gearing hallmark hanover harrington haste hauling heathrow hybrids hyun identifiable igor illiterate immaculate improvised inclination infested insurgents interpersonal interracial intruder inward ipo itching jai jarvis jenner johann jolie judas judd kan kaplan kinky landings launcher legality lenny lessen lifespan longitudinal loosen macedonia mandy masculinity matured mcgee mcgraw microscopic midday moan moods morphine motherhood motorola murderous nirvana nonstop notoriously nrl oatmeal opaque ordnance originate otter parting pelvic percussion pigment plato populist porous preached predictive proofs pulses racially racks refunds registrar regulars rein relic retard reunite reuse reyes risked ritchie roadway rollins rustic rutherford sanitary sao saturation scams scarcity scorpion setback shaming shrubs sizable slippers smoker soho spartan speculated spilling squeezing stalled stimulated straits stun subdued surpass swapped tack tagging tart throats ting tiring toothpaste totaled transformer transient triumphant umpire unborn undisclosed undone unheard vending vicar wallets weep welch woes woken wrench wretched adler adolescence affirmed afterlife allowances ammonia analogous anarchist anecdotes anglican animations ankara appropriations apron archaic assange assaulting attribution avant baffled baird barlow benton biochemistry boise bop bordeaux breached burr carbs cavaliers censor centennial cheney cher civilizations clapping clinging clover cms coatings coils colonization connolly cookbook corinthians cosmopolitan counselors coyote crippling cristina cromwell decorate decorating deductible diagonal discredit dodd dresser duff dysfunctional ebooks elm emphasizing ems enquiries equitable estrogen etsy exert expeditions faculties felicity fernandez feudal fins flattened fleece fodder forwarded fumble galloway giggles git glare godzilla gourmet gripping handheld handshake harming hayward hefty helsinki herbal herrera hippie hops horton hump idiotic ids implements incarceration incest infect insertion interruption intrigue itch jacqueline joaquin kurds lattice leaps legitimately lends leroy linebacker lockheed lowers magically marketers mastermind materially metadata middlesex mischief modernization mums necessities neptune nerds nero noticeably occupancy oman oncology opposes outsourcing overrun parcels pasture pathological payload payout pelosi persia pertinent pigeons plentiful plumber porno portfolios preserves promoters prosecuting purchaser rahul rapes rarity realty rebellious reefs referencing reminders repealed reptiles revisit ribbons santo satirical screenings sensual sixties slapping slump soften sos souvenir spaceship spaniards sparse spinner steamer subsidized suction sunflower supplementary surveyor swallowing tailed temperament thirteenth topless torment tyrant unattractive unbeaten understatement undesirable unfairly unification vineyards wastes wastewater weaponry webpage wheeled whipping widows wildfire withheld withholding wreath yer administrations afar affectionate afp agitated akron albania angie annuity appliance aroused asserting astros authentication awaken azure bedside berger besieged biologist blowjob boilers bois bonnet bourne braun breaches breeder burying byzantine cadet calming casing catalonia catfish caucasus clerical coincided collage colonists complimentary compounded computation conjecture conspicuous constantine continual contradict cords crackdown craze crusaders cupcake cvs cybersecurity davenport degrading deli deteriorated distinguishing dreaded dui dumps dwayne dyer elongated embraces enamel encompassing escalate evicted evils exceedingly excessively faked farmland fetched fiercely flashed fostering fourteenth fps frontline geese genealogy geographically gibraltar giggle goggles golfer grammatical graphite grimm gupta haitian handgun hara heaviest hella heresy herpes hipster hispanics hostess hud hunts iceberg ideologies ignite illumination impoverished improperly ingenious inquisition interns intervened ist jab janice landfill larson learner lighten lmfao lowry maldives maroon marriott marxism masonry maui mclaughlin mechanically mikey millionaires mina moor moreno muffin nadal nigger nih novak obi oily olives ostensibly outbreaks outnumbered outspoken pacing palate pancake parkway pedestal pedigree pennies phony pinpoint pip pleasantly pluto ponder protestants prowess prussia psychologically pulitzer pursuits ramen ramirez ramon rattle recycle reimbursement reinforcing reinstated renault renee repent rescuing revert ridges rolex rowe rubin sabrina saliva senseless sermons seventeenth sha shortcut sikh skye slamming slay smoother spence spills staffed stumbling stunts summarized sweeney synth tackled takeoff tammy tat taxable trafford transmissions treadmill trucking unavoidable unilateral vicky vie vijay warped wasp watermelon webber westward whores widened yin yun academies acidic adherence adjective adjourned aint amnesia amplified angola angrily appellate approving armoured ascension aspirin atheists bard bea bearded beetles bends benevolent bestseller bis blackhawks blazers blends blooded blossoms bog bom bombardment borderline boxed brows bungalow burglar calibration cams capitalize charisma cheltenham chesapeake chun classmate claudio cognition cooker cornish coupe coveted craigslist cristiano crumbs cullen cures curled cylindrical davey deceptive deem deficiencies devastation devout dia dickson disproportionate disturbances divisive dod dracula ebony eduardo eileen elon embodied embroidered embryo eminem ensued erratic exiting fang fiesta folly foo foreseeable frenchman friedrich fumes garde garnered gerrard gilmore glazed gon griffiths hardwood hendrix highness hikes hindsight hinges homophobia houghton hume hymns indifference indispensable infirmary inflict ingram inhibit insanely intellectually interstellar intoxicated involuntary isil issuance itchy jammed jojo junta lankan laos latch libel ligament likeness lizzie loaned lofty loom luc ludicrous maharashtra maize malice manu marginalized mazda mcmahon melvin middlesbrough milestones milford milling minnie mitsubishi mixtape mods mongolia motivating munitions myrtle nemesis originality orioles ornamental oysters pancreatic parlor partnering pebble peeled perseverance persisted pharmacist phillies picky pistons pizzas poole populace pretoria pricey prima prized profiling progressives prompts propagation psychedelic pune quieter radiator randomized rapists rector redeemed regal relativity rene revered ridicule ridley roasting rocker romero rotting salman sami sculptor semifinals shalt sheen shelton showcasing sincerity sinful slander sleek slew sling socioeconomic solicitors spontaneously steamed stockton stratford studs sturgeon subpoena swam sweeps syllabus taiwanese teaming textual thinkin toad tombs troopers tsa tyrone unaffected uncles undeniable une upstate ventura vigilant visitation viva volcanoes washer watered werner wick worldly achieves additive adept advantageous aero afloat agility airbus alba alteration annoyance anon ante appointing archipelago assembling bailed barkley bdsm behaviours belmont bidders bloated blooming blooms boating bonfire bookings bowed brody bullpen cafes cali canine capsules carb carver causal centrally cheerleader christy circling citadel clifton climates colonialism comforts compromising corvette costco cowards cranes cunts cutest dashboard deficient degenerate demonic deterrent disdain disgraceful doggy dole dreamt dun eerie electing enraged envelopes eroded estimating ethel excursion exemptions exponential farce fatally fingerprints flanders flickr fling flowed flung fragmented frankenstein frantic fudge gabrielle gemma gideon glide glover gras grieve grimes grossly grudge gucci hairstyle handwritten hardships harmonic headlights heartless hectic holistic hooper hormonal huffington ict implanted informant inhabit intervening intrusive investigates invoke invoked jackass jericho jonny josephine joyous kiwi latinos leaflets licences lim limo lulu lunchtime lux mace maher malawi malignant mane mascara matchmaking maverick measles mend mentoring mich microbial migraine millennial mitt molten monsoon montage monterey morales napoli negligent netanyahu nikon nil norma ofthe opioid optimize passionately pastors pathogens penetrating persuasion phased phyllis plaid playback plush portraying portrays positivity practised precedence preferring previews pristine prognosis propeller pyramids quotas racket rags rajasthan realistically reclaimed reilly relatable reorganization resembled resided retrieval rotated roundabout saline saviour scarcely scraping serie shipbuilding shiva shrugged siemens signings slogans smoky solids solos spade spoils staffordshire steroid supplemented surveying swans tata tds temperate temps thematic threesome thunderstorms tilted toaster treble turquoise ultraviolet unbiased unc uncanny underdog unfolding ungrateful untreated usefulness vandalism vargas vibrating vowel voyager weirdo weld werewolf wrongful aba acknowledgement adored airbnb alerted alleges alligator amends annoys antagonist apa approximation aromatic assurances attendants auschwitz baroque bays behavioural belgrade benefiting berg bergen bethany biases binder blindly brig buggy bundled burnett buzzfeed calves camille canonical cautiously ceasefire celery characterize chinatown collaborations collaborators commissioning cor counsellor countered couture cramps croatian crowdfunding cutie dab dar darcy dawg dentists deploying deserts dictates dion dissatisfaction dodgy earthly eaters elective emitted endeavors enslaved ent entrances escalation ethos eureka exec eyewitness fag favours fil fitz fleeting flourished forfeit forging foundry fractions fro funerals furnishings giraffe gma gmail grinder gunman hampered hardcover healer heals hermione hinge hubbard hurley illustrating inaugurated indexes insiders intestinal intra irons islamabad jock jumpers kidd kneeling knuckles lauderdale lifestyles ludwig macbeth mamma manic manifold margot measurable medina meek mellow melon mirrored miscarriage mla mojo msnbc napa narration nassau nicki nip nxt nye oblivion observes ohhh oilers ornament outpatient pamphlet parishes pats penelope perish perpetrator pervert pharaoh philanthropy photon polluted potion premiered preparedness pretends prettier primal princesses prohibiting psalms psg psychopath pups qui quid receptive redundancy reelection reindeer relapse relish rendezvous republics reversible roche rodents rowan rudolph saharan scumbag seams seizing selectively sensed shred sideline sidelines simplistic skater skincare soc spawning spokane sta stabilized stares staten steaming substitutes supervise supervising supervisory swapping sweeter syllable synod taipei takeaway tatum teased tees tesco thorpe titus towing treacherous turnbull undermined undermining untold uplifting upsets vaccinated vaughn vents versatility visualization voicemail volt wakefield watford wielding wiggins wilkins wingers winnie wits wrongs yeh abnormalities allocate analytic ans apprehended ascending attributable aubrey barb bastion beaumont bey biopsy blackwell bolster bray briefs caitlin calais cancelling canning capitalists categorized cba cbi chopper chromosomes chunky classed clerks cohesive comey commando complication computed conquering constituencies contentious contra corbyn cosy coyotes crease cursing deadliest degraded dehydration delights denomination derbyshire desserts digestion dismantled dissatisfied distinctions docking dodging donut doubting dungeons effected embargo embodiment emptied encoded engraving enhances entrenched explanatory extremism fairfield fairies faulkner filtration finalized flagged fleets fooling formatting fracking francesca francesco fungal gabe garry garth ghz gillian glaciers glaring gloom goblin gunner hammers hamster heaps hex homosexuals hooking hopped hydra hypocritical illustrious incidental indigo inscriptions instruct insurgency intimidate ipa irregularities jamming jax kyrie labyrinth lac latency limbo linger lousy luncheon mailbox mammal mcguire membranes memorabilia midterm midtown migrated mimi muir muzzle myspace nationalities nec nurture oblivious ode oem olga olson ortiz outlining overt pacers paisley pajamas palo patriarch penthouse perjury persists pious plotted potomac powdered pregnancies prematurely presenters prioritize proprietor putnam quarrel raider rained raja rea reasoned rebate regulates reins resurgence roc rollers rooster routed rufus rushes sakura salads sanskrit scientology scooby scuba seamless selects sequels shattering shelly sheppard shite shoreline siberian sickening sidewalks silhouette slug smackdown smug soprano specialties spectroscopy spreadsheet stagnant startled steaks stephenson streaks strides strung summaries tanning tendon thc thine timmy tnt toughness tracey tractors turin unanswered unethical uniting unix uptown urinary valiant vigilante viper weekday weirdest westwood whistles whitehall wilhelm willard woe wrinkles abi abstraction adjunct administering admiring ami ascended asean aspiration atkins attentive auntie austen awakened ballpark barbarians beak beige bellamy blasphemy blinds blinking blueberry boar bosch bran breathes bribes brigadier broaden bubba bulky burdens busch cadets calendars camels cameraman carbohydrates carnage cavities chateau chavez colleen comedies commended commune compiling conclusive conservatory considerate constance constructions coo cryptocurrency cultured dans daycare debra deductions depressive descendant dips disperse disproportionately dives downed ecommerce emery enrich entrants epidemiology errands esque exaggeration exhaustive exponentially exporters externally fanbase fermentation fiasco fifteenth flares flo flops flores footed fright fruitful gall gastric gilded goddard hallelujah hastily haynes headphone heinrich hemingway horizontally hubert hurtful illuminate inaccessible incur inferno introductions inverness isabelle jog jug kgb kinder knoxville labrador latte leafy lobe loo luiz lyle maga maguire margarita masturbating mcbride meddling nadia nods ofc ollie omission orbits orchid overtake paramedics pax peabody peat pedophile peptide perfected periphery perished physicists piggy piling polarized portals pov predetermined prelude prepaid priesthood punishable rahman rao ravi reaper reassure redesigned regiments remnant renders rhys rockstar ros rosenberg rounder sanford satanic sausages scented sclerosis selfless serenity shading shrug sighting singled sipping siri sonar spat stabilization stacking starch stony stormed subtly superstars surfer taj taper teaspoon templates thorne tightening tlc tolls tos totaling toxin trademarks tudor turk typo unequal unresolved unspecified vacated veg venetian vhs waffle wanda warships washes wasps welp wha winery writ xiao yamaha zara zipper acclaim aching acquires adversary afflicted airfield akbar alienated angered archers arrays ascertain assam audits bargains beards believable billboards bitterly bloodshed boils boko breaths brigades bumping burrows cairns caracas cassie cello celsius certifications cesar chai chariot cheddar chilli cholera cio clinch clipped collide commemoration commuting complexion compulsive congenital construed consular corrective costello coworker crumble crumbling cultivating dangling daredevil decentralized dei denominations denote detox didn differentiated discrepancy dishwasher doctrines doj donaldson doodle dossier draper dunham dyes easton eastwood edna electrodes embryos eradicate excite exporter extortion extracting fay feral flips flourishing footprints forster fortnite fountains frameworks freezes generously godfrey grange greats gui hangar hardworking harms hasty hathaway hdmi hermes hijacked housekeeper husky idf iggy imitate imperfections improbable impulses incarcerated ineligible infusion jaguars jeb journalistic julien justifying kapoor kart kelvin keyword kolkata laborers laced lai lemons lincolnshire lipid looming lordship louisa mahogany malfunction mana manson marin markedly marta mccann mckenna mcqueen mediator mein mentors meow mer minions mirage mockery modulation motorists mozambique muller narrated narrower navigating navigator nes nightingale nuke occult ocd olympian opting osama ovation oversees palaces palin parades payback pediatrics perch perpendicular physique pioneered playbook pleases plywood pollutants ponies pooh ppp prettiest proficient protagonists pst punctuation purification purported quotations ramifications readable recourse regimen removable repaid responders retires retrospect roundup rowland seinfeld sensations sequential shafts signifies skates smelly solves sorta specialization spiritually sporadic stationery sudanese sunscreen sykes tau tempest tending terraces thankyou tightened tights tito tobias tofu tragedies transports trenton tripoli truss tubing tuesdays turnovers twat undue unionist unprotected unsettling upscale vader verde viewpoints vinci wacky wealthiest wearable wilcox wiltshire wreckage yvonne zeppelin aches adamant airspace alejandro allotted almonds amplitude analogue annotated anomalies archival ardent arenas assay assigning assorted axel badminton barbarian bedrock bihar blaine boardwalk boasting boldly boomer booths brittle budding cena charters chatham cheaply chiang choo clair climbers clogged cohesion colo compel complexities compromises conduit congregations constraint contradictions conveyor cpi cramped crates crawled culminating cuomo cutters dae dalai darryl dashed decimal defensively defunct degrade demonstrators denton departures diablo differed diffuse dignified disapproval disobedience dreamer dune dwellers electronically emancipation entropy epitome esa esteemed ethernet excused extradition eyesight fide finder fishy flooring forearm frail fray gathers geelong generational glaze goldfish greenville grizzly grotesque gunners hallucinations harass hooded horrid huawei hussain hwy impractical indexed insecurities insta interchangeable interrupting irreversible jacked jerks joked kaufman kfc lawless leftists legalized leggings legions leveled liza locomotives macau manifested marries maynard mayoral medley mercenaries meyers minimalist misled msm multiplied narendra objectively orbiting orchestrated packard pap parisian participates phoned plugin polishing polymers pore postcards postgraduate predicament predominant prem proverbs puke puzzled quadrant ramps recital recite reckoning recollection reconstructed refine regents reiterated rem resale retake rhine rips robb rodrigo rosy rupture salted scandalous scot seasoning securely shabby showcased sightings sinus situ skid solace spanking specialize splinter spoons squats squire standout stills stoner strengthens stung suppressing swimsuit symmetrical tac tacoma tam tenders terminator timers tinker topography unexplained unintended unmanned uno unsolved unsuccessfully uptake vantage ventured versailles virgins waldo waller watchers whim whine wil withhold worshipped yee yellowstone ying yosemite zeal abort abound adversely afternoons agendas aidan alfredo amish andersen angled antennas assertions astonished audacity banjo barbaric barbed battled beech benchmarks biz blazer blower blurry bravely bret breweries bts burmese camped cherries chevron cheyenne clinicians coercion colombo comma competency concerted constructs cont convicts cora cornelius cravings crotch crucified customize dai dartmouth dashing departmental deposed devin dharma dialysis disclosures distal ditched divisional dogma doi dupont emory emptiness encompass ensign escalating evoke expansions experimented facilitates faithfully fern fingertips firepower fixation flanked flatter flushed formative fret frontiers gastrointestinal geeks genders grader granger grasses gratification gruesome guineas harshly hedges heller henrik hezbollah hinduism hiroshima hitchcock hodge holloway huts hydrated imaginable impetus impulsive incense inhuman injure inserting intersections inventing invoice johan junkie kelsey khalid kristin kun lacey lao latent lau leans leipzig lenovo lew lexus limitless literate localization loki loretta lowly lucid lymphoma makin martini merciful mgm midget midwife minimizing mira misinformation mitochondrial mobilization monologue monoxide mosul musically mutiny nagging nephews nervously nighttime nonlinear normalized northumberland numbering oakley odi orr outweigh parasitic parsley pendulum petit petra picket placements poignant polio potency precarious presley pretext privatization proclaim quaint qualifiers raccoon raiding rallied reassurance recovers redistribution remy restrain retreating richly rioting rookies sai sanderson saver scarborough scarred secession sectarian seminal serene ses seventies shaded sharpe shipyard shrek sig silica simmer smokey snag snuck sob socrates sophistication sourcing str straighten streamlined sweaters syringe tanaka thinly thursdays timor tinted tornadoes tote trainees transverse trembling triangles tributes trident trojans tweak ubuntu undead unison unlocking unprepared unrestricted unsuitable unthinkable uplift utilizes vanderbilt vanishing venerable visualize vulcan wasteful waterfalls wilkes youngster activating adopts adverts advisable algerian angst antiquities apathy arcs artisan assortment attaching auditing bandwagon bane basins bayer bcs billings bios birdie bison blacked blacksmith blanks borg brainwashed brothel burrito bytes calmed camper carole cartilage casket charley chattanooga christchurch claimants cleanliness clothed coli collided commentaries complicate concerto concurrently contraception convex crouch culmination curing dank daphne decomposition dehydrated democracies detriment dex dhs dialects discretionary dismal dismay disparate dissemination distilled dodger dolan dolores domestically electors electrician elise endorsements equator estuary etched eternally ewing excise expel exposures facets fad fitch fledged fol forcefully foreground frown fruity frustrations fukushima gals germain gertrude gloucestershire godly golfers graeme groin grounding guangzhou gunn gunpowder guthrie guyana hamper haskell hatched helix heroism hierarchical homie hornets hover howling humbled icelandic inducted infidelity internships inventive inversion ips kahn keynes khalifa kinase kirsten knack kodak kool kosher lansing lazarus legalize lehman libby librarians licked lillian liquidation longitude lured macho maestro magna maneuvers matilda maxi mcgill mcgrath meditate mercenary microscopy missy moi morbid motifs multiplication mysteriously nadine nino nonfiction nouns nuanced occurrences olympia orb orchestral ordinarily orthodoxy outage overcame packer paternal pellets pelvis penetrated pla plz polarization potty powering preoccupied projectile protracted prussian psychiatrists puddle quay railing realist receptionist reckoned recruiter reforming reload remuneration replicated repressed reputed resigning restraints revoke richness riviera sadie scandinavia scanners secretive sediments serotonin serviced shorty silky sinatra sirius slaying smallpox snails snoring sociological sorority spd sped speechless spores spurred stair starship stemming strategist sts subaru subdivisions sunken supremacist tal ter toasted tortoise tragically transitioning translators typewriter understandably undisputed unprofessional urdu uri veggie veiled visceral vividly wannabe welded whaling wiggle wolfgang worldview wrongdoing zuckerberg abusers accommodating additives aggregation ahem albanian alistair alkaline alum antidote anus appalachian archery arterial artisans asparagus athena attest attractiveness auditors auditory avenge aversion awkwardly badgers balkans ballard balm behaves biennial bikers bologna bolted bona bony borrower bridging brighten brood budgeting bulletproof bundesliga cambodian campers cassandra ceases cecilia cemented cessation charlottesville charlton charmed chemists chemo chipped civ colby collagen combating commencing commend complied contemplated cricketer crimean crochet cruisers csi customization cypress dal dandy dependable deteriorating dickhead disagrees donny downey dresden eased easing eid elevations emeritus";

  /* ── Particles. Drawn in code, never made as assets. A particle is its settings (PT_KEYS).
     “particle maker” and “preset” give it as displayable SVG (a data: link with the settings inside),
     “implement” turns that into raw <svg> code, “add particle” saves it (PT, saved with the project) so it shows
     in the menus as part 1, part 2 … Where each one is on the stage (PTS) and the babies of an explosion (PTB)
     start fresh when the green flag is clicked. In the blocks 0,0 is the middle of the stage and y goes up;
     PTS keeps canvas pixels (0,0 top left). */
  const PT_KEYS = ["id", "color", "brightness", "saturation", "size", "poly sides", "ratio", "transparency", "angle", "strips", "curve", "warp", "fall speed", "gravity"];
  const PT_PRE = {
    blood: { color: "#8a0303", size: 7, "poly sides": 0, ratio: "2:3", curve: 60, warp: 25, strips: 1, "fall speed": 10, gravity: 2 },
    gore: { color: "#5c0a0a", size: 13, "poly sides": 6, ratio: "11:9", curve: 35, warp: 70, strips: 1, "fall speed": 12, gravity: 3 },
    confetti: { color: "#ffcc00", size: 8, "poly sides": 4, ratio: "16:7", angle: 30, strips: 1, "fall speed": 3, gravity: 0.3 },
    "water drop": { color: "#3fa9ff", brightness: 10, transparency: 30, size: 7, "poly sides": 0, ratio: "8:13", curve: 50, strips: 1, "fall speed": 10, gravity: 2 },
    sparks: { color: "#ffc93c", brightness: 20, size: 5, "poly sides": 4, ratio: "1:5", strips: 3, "fall speed": 6, gravity: 1 },
    dust: { color: "#b9a78f", transparency: 55, size: 9, "poly sides": 0, warp: 45, strips: 1, "fall speed": 1, gravity: 0.1 },
    rubble: { color: "#7a7166", size: 11, "poly sides": 5, warp: 55, curve: 15, strips: 1, "fall speed": 14, gravity: 4 },
    /* a minus fall speed goes up: smoke and bubbles float, fire sparks pop up and then fall */
    smoke: { color: "#8c8c8c", brightness: 10, transparency: 60, size: 14, "poly sides": 0, warp: 40, strips: 1, "fall speed": -3, gravity: -0.1 },
    "fire sparks": { color: "#ff7a1a", brightness: 20, size: 4, "poly sides": 4, ratio: "1:3", strips: 2, "fall speed": -9, gravity: 1.3 },
    bubbles: { color: "#7cc4f0", brightness: 10, transparency: 40, size: 9, "poly sides": 0, strips: 1, "fall speed": -4, gravity: -0.15 },
    tears: { color: "#7cc8ff", brightness: 10, transparency: 20, size: 5, "poly sides": 0, ratio: "2:3", curve: 50, strips: 1, "fall speed": 6, gravity: 1.5 },
    "sweat drop": { color: "#b8e6ff", brightness: 15, transparency: 25, size: 4, "poly sides": 0, ratio: "3:4", curve: 50, strips: 1, "fall speed": 4, gravity: 1 },
  };
  let PT = [];
  let PTS = {},
    PTB = [],
    PT_LAST = "";
  const ptList = () => PT.map((p, k) => [p.id, "part " + (k + 1) + (/^p_/.test(p.id) ? "" : " (" + p.id + ")")]);
  /* an empty particle box means the particle that “only for all particles that have id” is on right now */
  const ptCur = (util) => (util && util.thread && util.thread.flPtCur) || "";
  const ptId = (id, util) => (id === "" || id == null ? ptCur(util) : String(id));
  const ptGet = (id, util) => PT.find((p) => p.id === ptId(id, util)) || null;
  const ptN = (p, k, d) => (p[k] === "" || p[k] == null || isNaN(+p[k]) ? d : +p[k]);
  const ptClamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function ptHash(s) {
    let q = 2166136261;
    for (const ch of String(s)) q = Math.imul(q ^ ch.charCodeAt(0), 16777619) >>> 0;
    return q;
  }
  function ptRng(seed) {
    let q = seed >>> 0 || 1;
    return () => ((q = (q * 1664525 + 1013904223) >>> 0), q / 4294967296);
  }
  /* how wide and tall the shape is, from the ratio (the longer side is 1); old particles may still have width / height */
  function ptWH(p) {
    if (p.ratio == null && (p.width != null || p.height != null)) return [ptN(p, "width", 100) / 100, ptN(p, "height", 100) / 100];
    const m = /^\s*(-?[\d.]+)\s*:\s*(-?[\d.]+)\s*$/.exec(str(p.ratio)),
      a = m ? Math.max(0.01, Math.abs(+m[1])) : 1,
      b = m ? Math.max(0.01, Math.abs(+m[2])) : 1,
      M = Math.max(a, b);
    return [a / M, b / M];
  }
  function ptSettings(v) {
    const p = {};
    PT_KEYS.forEach((k, j) => (p[k] = v[j] == null ? "" : typeof v[j] === "object" ? "" : v[j]));
    if (String(p.id).trim() === "") p.id = "p_" + ptHash(JSON.stringify(PT_KEYS.slice(1).map((k) => p[k]))).toString(36);
    p.id = String(p.id).trim();
    return p;
  }
  /* colour: a hex colour (#8a0303) or a number like Scratch's colour (0 to 100 goes round the rainbow: 0 is red);
     brightness and saturation from -100 to 100 change it, 0 leaves it */
  function ptColor(p) {
    const c = str(p.color).trim();
    let H, S, L;
    if (/^#?[0-9a-f]{6}$/i.test(c)) {
      const n = parseInt(c.replace("#", ""), 16),
        r = (n >> 16) / 255,
        g = ((n >> 8) & 255) / 255,
        b = (n & 255) / 255,
        mx = Math.max(r, g, b),
        mn = Math.min(r, g, b),
        d = mx - mn;
      L = ((mx + mn) / 2) * 100;
      S = d === 0 ? 0 : (d / (1 - Math.abs(mx + mn - 1))) * 100;
      H = d === 0 ? 0 : mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
    } else {
      H = ((((+c || 0) % 100) + 100) % 100) * 3.6;
      S = 100;
      L = 50;
    }
    S = ptClamp(S + ptN(p, "saturation", 0), 0, 100);
    L = ptClamp(L + ptN(p, "brightness", 0) / 2, 0, 100);
    return "hsl(" + ((H + 360) % 360).toFixed(1) + "," + S.toFixed(1) + "%," + L.toFixed(1) + "%)";
  }
  /* the shape around (0,0): poly sides (under 3 = round), size, ratio, curve rounds the corners, warp makes it wobbly */
  function ptPath(p, seed) {
    const r = Math.max(1, ptN(p, "size", 10)),
      n = Math.round(ptN(p, "poly sides", 4)),
      [sx, sy] = ptWH(p),
      warp = ptClamp(ptN(p, "warp", 0), 0, 100) / 100,
      round = n < 3,
      N = round ? 24 : Math.min(n, 40),
      curve = round ? 0 : ptClamp(ptN(p, "curve", 0), 0, 100) / 200,
      R = ptRng(seed == null ? ptHash(p.id) : seed),
      pts = [];
    for (let k = 0; k < N; k++) {
      const a = -Math.PI / 2 + (k * 2 * Math.PI) / N,
        rr = r * (1 + (R() * 2 - 1) * warp * 0.6);
      pts.push([Math.cos(a) * rr * sx, Math.sin(a) * rr * sy]);
    }
    const f = (q) => q[0].toFixed(2) + " " + q[1].toFixed(2),
      mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (curve <= 0) return "M" + pts.map(f).join(" L") + " Z";
    let d = "";
    pts.forEach((v, k) => {
      const a = mix(v, pts[(k + N - 1) % N], curve),
        b = mix(v, pts[(k + 1) % N], curve);
      d += (k ? " L" : "M") + f(a) + " Q" + f(v) + " " + f(b);
    });
    return d + " Z";
  }
  const ptStrips = (p) => ptClamp(Math.round(ptN(p, "strips", 1)), 1, 12);
  const ptGap = (p) => Math.max(1, ptN(p, "size", 10)) * ptWH(p)[1] * 0.9;
  function ptSvg(p) {
    const r = Math.max(1, ptN(p, "size", 10)) * Math.max(1, ...ptWH(p)) * 1.7,
      ns = ptStrips(p),
      gap = ptGap(p),
      W = Math.ceil(r * 2),
      Hh = Math.ceil(r * 2 + gap * (ns - 1)),
      d = ptPath(p),
      col = ptColor(p),
      op = 1 - ptClamp(ptN(p, "transparency", 0), 0, 100) / 100,
      esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    let body = "";
    for (let s = ns - 1; s >= 0; s--)
      body += '<path d="' + d + '" fill="' + col + '" opacity="' + (op * (1 - (s / ns) * 0.7)).toFixed(3) + '" transform="translate(0 ' + (-s * gap).toFixed(2) + ") rotate(" + ptN(p, "angle", 0) + ')"/>';
    if (p.inner) {
      const q = p.inner,
        qo = 1 - ptClamp(ptN(q, "transparency", 0), 0, 100) / 100;
      body += '<path d="' + ptPath(q) + '" fill="' + ptColor(q) + '" opacity="' + qo.toFixed(3) + '" transform="scale(0.6) rotate(' + ptN(q, "angle", 0) + ')"/>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + Hh + '" viewBox="' + -W / 2 + " " + (-r - gap * (ns - 1)).toFixed(2) + " " + W + " " + Hh + '" data-pt="' + esc(JSON.stringify(p)) + '">' + body + "</svg>";
  }
  const ptShow = (p) => "data:image/svg+xml;utf8," + encodeURIComponent(ptSvg(p));
  function ptRaw(s) {
    s = str(s).trim();
    if (/^data:image\/svg\+xml/i.test(s)) {
      const c = s.indexOf(",");
      try {
        s = /;base64/i.test(s.slice(0, c)) ? atob(s.slice(c + 1)) : decodeURIComponent(s.slice(c + 1));
      } catch (e) {
        return "";
      }
    }
    return /^<svg[\s>]/i.test(s) ? s : "";
  }
  function ptParse(s) {
    const m = /data-pt="([^"]*)"/.exec(ptRaw(s));
    if (!m) return null;
    try {
      const o = JSON.parse(m[1].replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&amp;/g, "&"));
      return o && o.id ? o : null;
    } catch (e) {
      return null;
    }
  }
  function ptAdd(s) {
    const p = ptParse(s);
    if (!p) return "that is not a particle";
    const k = PT.findIndex((q) => q.id === p.id);
    if (k >= 0) PT[k] = p;
    else PT.push(p);
    PT_LAST = p.id;
    menusChanged();
    return "added part " + (PT.findIndex((q) => q.id === p.id) + 1);
  }
  let ptSpawnN = 0;
  const ptBright = (p, db) => (db ? Object.assign({}, p, { brightness: ptN(p, "brightness", 0) + db }) : p);
  /* starting over (green flag): particles placed by clicking blocks (not by a running project) go back to where
     they were put; the rest are cleared, and their scripts make them again */
  function ptReset() {
    ptSpawnN = 0;
    HBG = {};
    const keep = {};
    for (const id in PTS) {
      const s = PTS[id];
      if (s.home && ptGet(id)) keep[id] = Object.assign({}, s, { x: s.home.x, y: s.home.y, vy: 0, shown: true, falling: s.home.falling });
    }
    PTS = keep;
    PTB = [];
  }
  const ptLive = () => ST.playing; /* is the project running right now? */
  /* one frame of falling: fall speed every frame, plus gravity that keeps adding up; it stops on the ground
     (the bottom of the stage) */
  function ptStep() {
    const G = CH();
    for (const id in PTS) {
      const s = PTS[id],
        p = ptGet(id);
      if (!p || !s.shown || !s.falling) continue;
      s.y += ptN(p, "fall speed", 6) + s.vy;
      s.vy += ptN(p, "gravity", 1);
      const floor = G - Math.max(1, ptN(p, "size", 10)) * ptWH(p)[1] * (s.k || 1);
      if (s.y >= floor) {
        s.y = floor;
        s.vy = 0;
        s.falling = false;
      }
    }
    const fps = FPS(),
      W = CW();
    PTB = PTB.filter((b) => {
      b.x += b.vx;
      b.y += b.vy;
      b.vy += b.g;
      b.rot += b.vr;
      const floor = G - b.r;
      if (b.y >= floor) {
        b.y = floor;
        b.vy = 0;
        b.vx *= 0.5;
        b.vr *= 0.5;
        b.landed = true;
      }
      if (b.landed) b.life -= 1 / (fps * 1.2);
      return b.life > 0 && b.x > -W * 0.2 && b.x < W * 1.2;
    });
  }
  function ptExplode(id) {
    const s = PTS[id],
      p = ptGet(id);
    if (!s || !p || !s.shown) return;
    const r = Math.max(1, ptN(p, "size", 10)),
      R = ptRng(ptHash(id + ":" + Math.round(s.x) + ":" + Math.round(s.y))),
      n = 8 + Math.floor(R() * 7),
      g = Math.max(0.6, ptN(p, "gravity", 1)),
      /* bigger and faster particles burst wider (and it grows with the stage size) */
      base = (6 + r * (s.k || 1) * 1.5 + Math.max(0, ptN(p, "fall speed", 6)) * 0.6) * (CH() / 360);
    for (let k = 0; k < n; k++) {
      const a = R() * Math.PI * 2,
        v = base * (0.5 + R());
      PTB.push({ id, p, x: s.x, y: s.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - base * 0.5, g, k: (0.3 + R() * 0.25) * (p.vary ? 0.7 + R() * 0.6 : 1) * (s.k || 1), db: p.vary ? Math.round((R() * 2 - 1) * 25) : s.db || 0, r: r * 0.4, rot: R() * 360, vr: (R() * 2 - 1) * 25, life: 1, seed: ptHash(id) + k * 7919 });
    }
    s.shown = false;
    s.falling = false;
  }
  function ptOne(x, p, X, Y, k, alpha, rot, seed) {
    const path = new Path2D(ptPath(p, seed)),
      ns = ptStrips(p),
      gap = ptGap(p) * k,
      op = (1 - ptClamp(ptN(p, "transparency", 0), 0, 100) / 100) * alpha;
    x.fillStyle = ptColor(p);
    for (let s = ns - 1; s >= 0; s--) {
      x.save();
      x.translate(X, Y - s * gap);
      x.rotate(((ptN(p, "angle", 0) + rot) * Math.PI) / 180);
      x.scale(k, k);
      x.globalAlpha = op * (1 - (s / ns) * 0.7);
      x.fill(path);
      x.restore();
    }
    if (p.inner) ptOne(x, p.inner, X, Y, k * 0.6, alpha, rot, seed == null ? null : seed + 1);
  }
  function ptDraw(x) {
    const ids = Object.keys(PTS).filter((id) => PTS[id].shown && ptGet(id));
    if (!ids.length && !PTB.length) return false;
    x.save();
    for (const id of ids) {
      const s = PTS[id],
        p = ptGet(id);
      ptOne(x, ptBright(p, s.db), s.x, s.y, s.k || 1, 1, 0);
    }
    for (const b of PTB) ptOne(x, ptBright(b.p, b.db), b.x, b.y, b.k, Math.max(0, Math.min(1, b.life)), b.rot, b.seed);
    x.restore();
    return true;
  }
  /* touching color: looks at what the stage shows under the particle (sprites, pen and backdrop; not the other particles) */
  function ptTouchCol(id, col) {
    const s = PTS[id],
      p = PT.find((q) => q.id === id);
    const r = Scratch.renderer;
    if (!s || !s.shown || !p || !r || !r.extractColor || !r.canvas) return false;
    const cw = r.canvas.clientWidth,
      ch = r.canvas.clientHeight;
    if (!cw || !ch) return false;
    const rr = Math.max(2, Math.round(Math.max(1, ptN(p, "size", 10)) * Math.max(...ptWH(p)) * (s.k || 1)));
    let got;
    try {
      got = r.extractColor((s.x / CW()) * cw, (s.y / CH()) * ch, rr);
    } catch (e) {
      return false;
    }
    if (!got || !got.data) return false;
    const n = parseInt(str(col || "#000000").replace("#", ""), 16),
      R = n >> 16,
      G = (n >> 8) & 255,
      B = n & 255,
      d = got.data;
    for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 100 && Math.abs(d[k] - R) + Math.abs(d[k + 1] - G) + Math.abs(d[k + 2] - B) < 48) return true;
    return false;
  }
  const ptState = (id, util) => PTS[ptId(id, util)] || null;
  const ptSetOpts = PT_KEYS.map((k) => [k, k]);

  /* ── Hitbox. Hitboxes are invisible polygons made from points. A points list is text: "x,y x,y x,y"
     (a point can carry an id: "x,y#id"; pieces of one hitbox are split by " | "; " ~live" keeps it warping).
     Shape blocks give points around the middle of the stage. A polygon goes: deployed (a draft, not seen) →
     turned into a hitbox (seen: particles can touch it) → saved for later (kept, not seen) or deleted.
     HB is saved with the project; the points that “make a point” joins up (HBG) start fresh at the green flag. */
  let HB = {};
  let HBG = {},
    HB_LAST = "",
    HB_N = 0;
  const hbId = (v) => str(v).trim() || HB_LAST;
  const HB_BLK = new Map(); /* make-hitbox block id → the hitbox it made */
  const hbNone = (v) => "no hitbox called “" + str(v).trim() + "”. Hitboxes: " + (Object.keys(HB).join(", ") || "none yet");
  const hbList = () => Object.keys(HB).filter((k) => HB[k].state === "hitbox").map((k) => [k, k]);
  function hbParse(s) {
    const ids = [],
      pieces = str(s)
        .split("|")
        .map((part) =>
          part
            .trim()
            .split(/\s+/)
            .map((tk) => {
              const m = /^(-?[\d.]+),(-?[\d.]+)(?:#(.+))?$/.exec(tk);
              if (!m) return null;
              if (m[3]) ids.push(m[3]);
              return [+m[1], +m[2]];
            })
            .filter(Boolean)
            /* the same point twice only counts once (chained “with point” blocks repeat points) */
            .filter((p, k, all) => all.findIndex((o) => o[0] === p[0] && o[1] === p[1]) === k),
        )
        .filter((q) => q.length);
    return { pieces, ids, live: /~live/.test(str(s)) };
  }
  const hbText = (pieces, live) => pieces.map((q) => q.map((p) => Math.round(p[0] * 10) / 10 + "," + Math.round(p[1] * 10) / 10).join(" ")).join(" | ") + (live ? " ~live" : "");
  /* block coordinates (like Scratch): 0,0 is the middle of the stage, x goes right, y goes up */
  const hbMid = () => [0, 0];
  const hbToStage = (q) => q.map((p) => [CW() / 2 + p[0], CH() / 2 - p[1]]);
  function hbReg(n, w, h, rot) {
    const [cx, cy] = hbMid(),
      q = [];
    for (let k = 0; k < n; k++) {
      const a = (rot == null ? Math.PI / 2 : rot) + (k * 2 * Math.PI) / n;
      q.push([cx + (Math.cos(a) * w) / 2, cy + (Math.sin(a) * h) / 2]);
    }
    return q;
  }
  function hbRect(w, h, round) {
    const [cx, cy] = hbMid(),
      x0 = cx - w / 2,
      y0 = cy - h / 2;
    if (!round) return [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
    const r = Math.min(w, h) * round,
      q = [],
      C = [[x0 + w - r, y0 + r, -90], [x0 + w - r, y0 + h - r, 0], [x0 + r, y0 + h - r, 90], [x0 + r, y0 + r, 180]];
    C.forEach(([ax, ay, a0]) => {
      for (let k = 0; k <= 4; k++) {
        const a = ((a0 + k * 22.5) * Math.PI) / 180;
        q.push([ax + Math.cos(a) * r, ay + Math.sin(a) * r]);
      }
    });
    return q;
  }
  function hbShape(kind, w, h) {
    switch (kind) {
      case "triangle": return hbReg(3, w, h);
      case "pentagon": return hbReg(5, w, h);
      case "hexagon": return hbReg(6, w, h);
      case "circle": return hbReg(24, w, h);
      case "rounded rectangle": return hbRect(w, h, 0.25);
      default: return hbRect(w, h, 0);
    }
  }
  const hbRnd = () => Math.random();
  function hbFlaw(q, f, lo, hi) {
    const [cx, cy] = q.reduce((a, p) => [a[0] + p[0] / q.length, a[1] + p[1] / q.length], [0, 0]);
    const lo2 = lo == null ? -8 : lo,
      hi2 = hi == null ? 8 : hi,
      amt = () => lo2 + hbRnd() * (hi2 - lo2),
      out = (p, d) => {
        const dx = p[0] - cx,
          dy = p[1] - cy,
          L = Math.hypot(dx, dy) || 1;
        return [p[0] + (dx / L) * d, p[1] + (dy / L) * d];
      };
    if (f === "warp" || f === "warping") return q.map((p) => out(p, amt()));
    if (f === "round" || f === "edges rounding") {
      const r = [];
      q.forEach((p, k) => {
        const a = q[(k + q.length - 1) % q.length],
          b = q[(k + 1) % q.length];
        for (const t of [0.25, 0.5, 0.75]) {
          const u = [p[0] + (a[0] - p[0]) * 0.3 * (1 - t), p[1] + (a[1] - p[1]) * 0.3 * (1 - t)],
            v = [p[0] + (b[0] - p[0]) * 0.3 * t, p[1] + (b[1] - p[1]) * 0.3 * t];
          r.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]);
        }
      });
      return r;
    }
    const r = [];
    q.forEach((p, k) => {
      const b = q[(k + 1) % q.length],
        d = amt();
      for (let s = 0; s < 6; s++) {
        const t = s / 6,
          m = [p[0] + (b[0] - p[0]) * t, p[1] + (b[1] - p[1]) * t];
        r.push(out(m, Math.sin(t * Math.PI) * d));
      }
    });
    return r;
  }
  function hbBreak(q, n, gap) {
    const xs = q.map((p) => p[0]),
      x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      W = (x1 - x0 - gap * (n - 1)) / n,
      clip = (poly, x, keepRight) => {
        const r = [],
          inside = (p) => (keepRight ? p[0] >= x : p[0] <= x);
        poly.forEach((p, k) => {
          const c = poly[(k + 1) % poly.length];
          if (inside(p)) r.push(p);
          if (inside(p) !== inside(c)) {
            const t = (x - p[0]) / (c[0] - p[0]);
            r.push([x, p[1] + (c[1] - p[1]) * t]);
          }
        });
        return r;
      };
    if (!(W > 0)) return [q];
    const out = [];
    for (let k = 0; k < n; k++) {
      const a = x0 + k * (W + gap);
      const s = clip(clip(q, a, true), a + W, false);
      if (s.length >= 3) out.push(s);
    }
    return out.length ? out : [q];
  }
  function hbLiveWarp(q, t) {
    const [cx, cy] = q.reduce((a, p) => [a[0] + p[0] / q.length, a[1] + p[1] / q.length], [0, 0]);
    return q.map((p, k) => {
      const d = Math.sin(t * 1.7 + k * 2.3) * 6 + Math.sin(t * 2.9 + k) * 3,
        dx = p[0] - cx,
        dy = p[1] - cy,
        L = Math.hypot(dx, dy) || 1;
      return [p[0] + (dx / L) * d, p[1] + (dy / L) * d];
    });
  }
  /* the pieces of a hitbox as they are right now, on the stage (canvas pixels); a live one keeps changing */
  function hbNow(hb) {
    const P = hbParse(hb.pts);
    if (!P.live) return P.pieces.map(hbToStage);
    const t = ST.frame / FPS();
    return P.pieces.map((q) => hbToStage(hbLiveWarp(q, t)));
  }
  function hbInside(q, x, y) {
    let c = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      const [xi, yi] = q[i],
        [xj, yj] = q[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  function hbEdgeDist(q, x, y) {
    let d = Infinity;
    q.forEach((a, k) => {
      const b = q[(k + 1) % q.length],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      d = Math.min(d, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    });
    return d;
  }
  /* is a point (with a radius) touching this hitbox? only real hitboxes count, not drafts or saved ones */
  function hbTouch(id, x, y, r) {
    const hb = HB[id];
    if (!hb || hb.state !== "hitbox") return false;
    return hbNow(hb).some((q) => hbInside(q, x, y) || hbEdgeDist(q, x, y) <= (r || 0));
  }
  /* is a sprite touching this hitbox? Pixel-exact, like Scratch's own touching: the stage points that are inside
     both the hitbox and the sprite's box are checked against the sprite's drawn pixels. A hidden sprite touches nothing. */
  const HB_HIT = new Set(); /* hitboxes a sprite was found touching on this frame (drawn red) */
  function hbSpriteTouch(id, target) {
    const hb = HB[id],
      r = Scratch.renderer;
    if (!hb || hb.state !== "hitbox" || !r || !target || !target.visible || target.drawableID == null) return false;
    const d = r._allDrawables && r._allDrawables[target.drawableID];
    if (!d) return false;
    let b;
    try {
      b = r.getBounds(target.drawableID);
    } catch (e) {
      return false;
    }
    if (!b) return false;
    d.updateCPURenderAttributes();
    const v = [0, 0, 0];
    /* the hitbox in block coordinates (0,0 in the middle, y up), like the sprite */
    for (const q of hbNow(hb).map((s) => s.map((p) => [p[0] - CW() / 2, CH() / 2 - p[1]]))) {
      const xs = q.map((p) => p[0]),
        ys = q.map((p) => p[1]),
        x0 = Math.max(b.left, Math.min(...xs)),
        x1 = Math.min(b.right, Math.max(...xs)),
        y0 = Math.max(b.bottom, Math.min(...ys)),
        y1 = Math.min(b.top, Math.max(...ys));
      if (x0 > x1 || y0 > y1) continue;
      /* one point per stage pixel; a very big overlap is checked a bit more coarsely so it stays fast */
      const step = Math.max(1, Math.sqrt(((x1 - x0 + 1) * (y1 - y0 + 1)) / 40000));
      for (let y = y0; y <= y1; y += step)
        for (let x = x0; x <= x1; x += step) {
          if (!hbInside(q, x, y)) continue;
          v[0] = x;
          v[1] = y;
          if (d.isTouching(v)) return true;
        }
    }
    return false;
  }
  function hbMake(id, pts, state) {
    id = str(id).trim() || "hitbox " + ++HB_N;
    HB[id] = { pts, state, vis: HB[id] ? HB[id].vis : false };
    HB_LAST = id;
    menusChanged();
    return id;
  }
  /* every hitbox (not drafts or saved ones) is drawn faintly on the stage: green, red while a particle or a sprite touches it.
     They are not drawn in a packaged project (like the studio leaves them out of downloaded videos). */
  function hbDraw(x) {
    if (runtime.isPackaged) return false;
    const ids = Object.keys(HB).filter((k) => HB[k].state === "hitbox");
    if (!ids.length) return false;
    x.save();
    x.lineWidth = 1.5;
    x.font = "bold 11px sans-serif";
    x.textAlign = "left";
    x.textBaseline = "alphabetic";
    for (const id of ids) {
      const hit = HB_HIT.has(id) || Object.keys(PTS).some((pid) => {
          const s = PTS[pid],
            p = PT.find((q) => q.id === pid);
          return s.shown && p && hbTouch(id, s.x, s.y, Math.max(1, ptN(p, "size", 10)) * (s.k || 1));
        }),
        col = hit ? "#ff3b3b" : "#2fd36b";
      hbNow(HB[id]).forEach((q, pi) => {
        x.beginPath();
        q.forEach((p, k) => (k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
        x.closePath();
        x.globalAlpha = 0.2;
        x.fillStyle = col;
        x.fill();
        x.globalAlpha = 1;
        x.setLineDash([5, 4]);
        x.strokeStyle = col;
        x.stroke();
        x.setLineDash([]);
        if (q.length <= 12)
          q.forEach((p, k) => {
            x.fillStyle = col;
            x.beginPath();
            x.arc(p[0], p[1], 3, 0, Math.PI * 2);
            x.fill();
            x.lineWidth = 3;
            x.strokeStyle = "#0009";
            x.strokeText(String(k + 1), p[0] + 4, p[1] - 4);
            x.fillStyle = "#fff";
            x.fillText(String(k + 1), p[0] + 4, p[1] - 4);
            x.lineWidth = 1.5;
          });
        if (!pi) {
          const top = q.reduce((a, p) => (p[1] < a[1] ? p : a), q[0]);
          x.fillStyle = col;
          x.fillText(id, top[0] - x.measureText(id).width / 2, Math.max(12, top[1] - 8));
        }
      });
    }
    x.restore();
    return true;
  }
  function hbSvg(hb, id) {
    const P = hbNow(hb),
      all = P.flat(),
      xs = all.map((p) => p[0]),
      ys = all.map((p) => p[1]),
      x0 = Math.min(...xs) - 4,
      y0 = Math.min(...ys) - 4,
      W = Math.max(...xs) - x0 + 4,
      Hh = Math.max(...ys) - y0 + 4;
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.ceil(W) + '" height="' + Math.ceil(Hh) + '" viewBox="' + x0 + " " + y0 + " " + W + " " + Hh + '" data-hitbox="' + str(id).replace(/[&"<]/g, "") + '">' +
      P.map((q) => '<polygon points="' + q.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" ") + '" fill="#2fd36b" fill-opacity="0.25" stroke="#2fd36b" stroke-width="1.5" stroke-dasharray="5 4"/>').join("") +
      "</svg>"
    );
  }

  /* ── drawing the layer: once a frame after the scripts ran ── */
  let ovlHad = false;
  function ovlDraw() {
    if (!PT.length && !Object.keys(HB).length && !ovlHad) return;
    const x = ovlCanvas();
    if (!x) return;
    const cv = OVL.cv,
      W = CW(),
      H = CH(),
      k = 2; /* drawn at twice the stage size so it stays sharp when the stage is shown bigger */
    if (cv.width !== W * k || cv.height !== H * k) {
      cv.width = W * k;
      cv.height = H * k;
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, cv.width, cv.height);
    x.setTransform(k, 0, 0, k, 0, 0);
    const a = ptDraw(x),
      b = hbDraw(x);
    ovlHad = a || b;
  }

  /* menus that follow the saved particles, hitboxes, files and sounds are refreshed (not more than once a frame) */
  let menuT = 0;
  function menusChanged() {
    if (menuT) return;
    menuT = setTimeout(() => {
      menuT = 0;
      try {
        if (vm.extensionManager && vm.extensionManager.refreshBlocks) vm.extensionManager.refreshBlocks();
      } catch (e) {}
    }, 50);
  }

  /* ── Files: FILES = [{ id, n, kind: sound|picture|text|other, mime, size, u (data: URL) }], saved with the project.
     Sounds get a decoded .buf (not saved) for “seconds” and for the Audio blocks. ── */
  let FILES = [];
  const flKind = (m, n) =>
    /^audio\//.test(m) || /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(n)
      ? "sound"
      : /^image\//.test(m) || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(n)
        ? "picture"
        : /^text\/|json|xml|javascript/.test(m) || /\.(txt|json|csv|md|svg)$/i.test(n)
          ? "text"
          : "other";
  const u2ab = (u) => {
    const b = atob(u.split(",")[1] || "");
    const a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a.buffer;
  };
  const actx = () => (runtime.audioEngine && runtime.audioEngine.audioContext) || null;
  async function flReady(f) {
    if (f.kind === "sound" && !f.buf && actx())
      try {
        f.buf = await actx().decodeAudioData(u2ab(f.u));
      } catch (e) {
        f.bad = true;
      }
  }
  async function flAdd(name, blob) {
    if (blob.size > 25 * 1048576) throw new Error(name + " is bigger than 25 MB");
    const u = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = rej;
        fr.readAsDataURL(blob);
      }),
      mime = blob.type || "",
      f = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n: name, kind: flKind(mime, name), mime, size: blob.size, u };
    await flReady(f);
    FILES.push(f);
    menusChanged();
    return f;
  }
  const flList_ = (kind) => () => FILES.filter((f) => !kind || f.kind === kind).map((f) => [f.id, f.n]);
  const flFind = (x) => FILES.find((f) => f.id === String(x)) || FILES.find((f) => f.n === String(x)) || FILES.find((f) => f.n.toLowerCase() === String(x).trim().toLowerCase()) || null;
  function flText(f) {
    if (!f) return "";
    try {
      const b = atob(f.u.split(",")[1] || "");
      return new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)));
    } catch (e) {
      return "";
    }
  }
  function flWrite(name, text) {
    name = str(name).trim() || "notes.txt";
    if (!/\.\w+$/.test(name)) name += ".txt";
    const bytes = new TextEncoder().encode(str(text));
    let s = "";
    bytes.forEach((c) => (s += String.fromCharCode(c)));
    const u = "data:text/plain;charset=utf-8;base64," + btoa(s),
      old = FILES.find((f) => f.n === name);
    if (old) Object.assign(old, { u, size: bytes.length, kind: "text", mime: "text/plain" });
    else FILES.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n: name, kind: "text", mime: "text/plain", size: bytes.length, u });
    menusChanged();
    return name;
  }

  /* ── Audio: the sounds of the sprite (and sound files from Files, as f:<id>). A block never restarts its sound
     while that sound is still going. ── */
  const BK_SND = new Map(); /* key -> true while it plays */
  function sndSources(target) {
    const own = target && target.sprite ? target.sprite.sounds.map((s) => [s.name, s.name]) : [];
    return own.concat(FILES.filter((f) => f.kind === "sound").map((f) => ["f:" + f.id, "📁 " + f.n]));
  }
  function sndOnce(target, which) {
    which = str(which);
    if (/^f:/.test(which)) {
      const f = FILES.find((q) => q.id === which.slice(2));
      if (!f) return null;
      return (async () => {
        await flReady(f);
        const ctx = actx();
        if (!f.buf || !ctx) return;
        await new Promise((res) => {
          const src = ctx.createBufferSource();
          src.buffer = f.buf;
          src.connect(runtime.audioEngine.inputNode || ctx.destination);
          src.onended = res;
          const stop = () => {
            try {
              src.stop();
            } catch (e) {}
          };
          runtime.once("PROJECT_STOP_ALL", stop);
          src.start();
        });
      })();
    }
    if (!target || !target.sprite) return null;
    const sounds = target.sprite.sounds;
    let s = sounds.find((q) => q.name === which);
    if (!s && bkIsNum(which) && sounds[Math.round(+which) - 1]) s = sounds[Math.round(+which) - 1];
    if (!s) return null;
    return target.sprite.soundBank.playSound(target, s.soundId);
  }
  /* times: how many times back to back; loop: again and again until the project stops */
  function bkSndPlay(util, which, times, loop) {
    const target = util.target,
      key = (/^f:/.test(str(which)) ? "" : target.id + ":") + str(which);
    if (!str(which)) return "no sound picked";
    if (BK_SND.get(key)) return "";
    const gen = ST.gen;
    const one = () => sndOnce(target, which);
    const first = one();
    if (!first) return "no sound called “" + which + "”";
    BK_SND.set(key, true);
    (async () => {
      try {
        await first;
        for (let k = 1; (loop || k < times) && gen === ST.gen; k++) {
          const p = one();
          if (!p) break;
          await p;
        }
      } catch (e) {
      } finally {
        BK_SND.delete(key);
      }
    })();
    return "";
  }

  /* ── videos from links: they play on top of the stage (pointer events go through) ── */
  const BKV = {}; /* id -> { url, el } */
  function bkVidDrop(id) {
    const x = BKV[id];
    if (!x) return false;
    x.el.pause();
    x.el.removeAttribute("src");
    try {
      x.el.load();
    } catch (e) {}
    x.el.remove();
    delete BKV[id];
    return true;
  }
  function bkVidLoad(url, id) {
    url = str(url).trim();
    id = str(id);
    if (!url) return;
    if (BKV[id] && BKV[id].url === url) return; /* the same link with the same id is not restarted */
    bkVidDrop(id);
    const box = videoBox();
    if (!box) return;
    const el = document.createElement("video");
    el.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain";
    el.playsInline = true;
    el.autoplay = true;
    el.crossOrigin = "anonymous";
    el.src = url;
    el.onerror = () => {
      log("✗ load video url · couldn’t load " + url);
      bkVidDrop(id);
    };
    box.appendChild(el);
    BKV[id] = { url, el };
    const go = el.play();
    if (go && go.catch)
      go.catch(() => {
        el.muted = true; /* the browser may only start a video at once without sound */
        const again = el.play();
        if (again && again.catch) again.catch(() => {});
      });
  }

  /* ── keep and commands: a “when keep (name)” hat holds a script. keep runs it and waits; a command runs it in the
     background. The script is found in the sprite that asks first, then in any sprite. ── */
  const KEEP_OP = "flameyKeep_whenkeep";
  function keepHatName(target, blockId) {
    const b = target.blocks.getBlock(blockId);
    if (!b || !b.inputs || !b.inputs.A1) return null;
    const sh = target.blocks.getBlock(b.inputs.A1.shadow || b.inputs.A1.block);
    if (!sh || !sh.fields) return null;
    const f = sh.fields.TEXT || Object.values(sh.fields)[0];
    return f ? str(f.value) : null;
  }
  function keepFind(name, from) {
    const order = [from].concat(runtime.targets.filter((t) => t !== from && t.isOriginal), runtime.targets.filter((t) => t !== from && !t.isOriginal));
    for (const t of order) {
      if (!t || !t.blocks) continue;
      for (const id of t.blocks.getScripts()) {
        const b = t.blocks.getBlock(id);
        if (b && b.opcode === KEEP_OP && keepHatName(t, id) === name) return { target: t, id };
      }
    }
    return null;
  }
  /* waiters: promises that end when a thread is done (checked once a frame, after the scripts ran) */
  const WAIT = new Set();
  const threadDone = (th) => th.status === 4 /* STATUS_DONE */ || !runtime.threads.includes(th);
  const waitThread = (th) =>
    new Promise((res) => {
      if (threadDone(th)) return res();
      WAIT.add({ th, res });
    });
  function waitCheck() {
    for (const w of WAIT) {
      if (threadDone(w.th)) {
        WAIT.delete(w);
        w.res();
      }
    }
  }
  function keepStart(name, util, waiting) {
    name = str(name);
    const hit = keepFind(name, util.target);
    if (!hit) return null;
    const th = runtime._pushThread(hit.id, hit.target, {});
    th.flKeep = true;
    th.flKeepName = name;
    th.flKeepDepth = (util.thread.flKeepDepth || 0) + 1;
    th.flRet = "";
    if (waiting) {
      th.flKeepWait = true;
      /* a throw error inside the keep script fails the try around the keep block */
      th.flCallerTry = inTry(util.thread) || !!util.thread.flCallerTry;
    }
    return th;
  }
  async function bkRunKeep(name, util) {
    name = str(name);
    if ((util.thread.flKeepDepth || 0) >= 200) throw new FlFail("keep " + name + " calls itself too many times");
    const th = keepStart(name, util, true);
    if (!th) throw new FlFail("no “when keep " + name + "” hat found");
    await waitThread(th);
    if (th.flKeepErr) throw th.flKeepErr;
    return th.flRet == null ? "" : th.flRet;
  }
  const BKCMD = new Map(); /* command name -> { running, t0, value, th } */
  const bkCmdOf = (n) => {
    n = str(n);
    if (!BKCMD.has(n)) BKCMD.set(n, { running: false, t0: 0, value: "", th: null });
    return BKCMD.get(n);
  };

  /* ── look glitch: only on the frame it runs (run it every frame to keep it flickering); the sprite looks
     glitchy but stays where it is for touching and motion ── */
  const GLITCH = new Set();
  function glitchApply(target, style) {
    const r = Scratch.renderer;
    if (!r || !target || target.drawableID == null) return;
    const id = target.drawableID,
      rnd = (a, b) => a + Math.random() * (b - a),
      fx = (n, v) => {
        try {
          r.updateDrawableEffect(id, n, v);
        } catch (e) {}
      },
      at = (dx, dy) => {
        try {
          r.updateDrawablePosition(id, [target.x + dx, target.y + dy]);
        } catch (e) {}
      };
    const all = style === "All";
    let dx = 0,
      dy = 0;
    if (style === "RGB" || all) {
      fx("color", (target.effects.color || 0) + rnd(-35, 35));
      fx("saturation", rnd(20, 80));
      dx += rnd(-3, 3);
    }
    if (style === "Slices" || all) {
      dx += (Math.random() < 0.5 ? -1 : 1) * rnd(3, 9);
      fx("pixelate", rnd(4, 14));
    }
    if (style === "Static" || all) {
      fx("brightness", (target.effects.brightness || 0) + rnd(-35, 35));
      fx("ghost", (target.effects.ghost || 0) + rnd(0, 35));
      fx("mosaic", Math.random() < 0.3 ? rnd(1, 4) : 0);
      dy += rnd(-1.5, 1.5);
    }
    at(dx, dy);
    GLITCH.add(target);
  }
  function glitchClear() {
    if (!GLITCH.size) return;
    /* putting the sprite back must not ask for a redraw: that would make the scripts skip this frame
       (PenguinMod draws every frame anyway) */
    const was = runtime.redrawRequested;
    for (const t of GLITCH) {
      try {
        if (!t.isDisposed) t.updateAllDrawableProperties();
      } catch (e) {}
    }
    runtime.redrawRequested = was;
    GLITCH.clear();
  }

  /* ── download every () minutes: the project file, at a random moment in each stretch ── */
  let bkZipT = 0;
  async function downloadProject() {
    const blob = await vm.saveProjectSb3();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = (runtime.projectName || document.title || "Project").replace(/[\\/:*?"<>|]+/g, "_").trim() + ".sb3";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  /* ── the frame clock: the green flag starts frame 1, every step of the project is the next frame ── */
  const FRAME_HATS = ["flameyWatch_whenframe", "flameyWatch_whenfromto"];
  runtime.on("PROJECT_START", () => {
    ST.playing = true;
    ST.frame = 0;
    ptReset();
  });
  runtime.on("PROJECT_STOP_ALL", () => {
    ST.playing = false;
    ST.gen++;
    BK_SND.clear();
  });
  runtime.on("BEFORE_EXECUTE", () => {
    glitchClear();
    HB_HIT.clear();
    if (!ST.playing) return;
    ST.frame++;
    if (ST.frame > 1) ptStep();
    for (const op of FRAME_HATS) if (runtime._hats[op]) runtime.startHats(op);
  });
  runtime.on("AFTER_EXECUTE", () => {
    waitCheck();
    ovlDraw();
  });
  runtime.on("RUNTIME_DISPOSED", () => {
    /* a new project: nothing from the old one stays */
    PT = [];
    PTS = {};
    PTB = [];
    PT_LAST = "";
    HB = {};
    HBG = {};
    HB_LAST = "";
    HB_N = 0;
    FILES = [];
    ST.vars = {};
    ST.frame = 0;
    ST.playing = false;
    Object.keys(BKV).forEach(bkVidDrop);
    clearTimeout(bkZipT);
    bkZipT = 0;
    menusChanged();
  });
  runtime.on("PROJECT_LOADED", () => setTimeout(() => runtime._hats.flameyEdit_ineditor && runtime.startHats("flameyEdit_ineditor"), 0));

  /* ── the blocks, in the studio's order. Each one: category, shape, words (%1 %2 … are the inputs),
     inputs [type, default, menu, placeholder], and what it does. v holds the inputs; util is PenguinMod's. ── */
  const KEEPC = "#8a8f98"; /* the grey of the keep blocks */
  const EVC = "#ffbf00"; /* the yellow of the command blocks */
  const BL = [];
  const B = (op, cat, shape, tpl, a, run, o) => BL.push(Object.assign({ op, cat, shape, tpl, a: a || [], run }, o || {}));
  const blockId = (util) => (util.thread && util.thread.peekStack && util.thread.peekStack()) || "";
  const warpNow = (util) => {
    const f = util.thread && util.thread.peekStackFrame && util.thread.peekStackFrame();
    return !!(f && f.warpMode);
  };
  const spriteMenu = () => {
    const s = runtime.targets.filter((t) => t.isOriginal && !t.isStage).map((t) => [t.getName(), t.getName()]);
    return s;
  };
  const spriteOf = (name, util) => (name === "_myself_" ? util.target : runtime.getSpriteTargetByName(str(name)));

  /* Operators: + - * / ^ ! < > */
  B("add", "operators", "rep", "%1 + %2", [["num", ""], ["num", ""]], (v) => bkNum(v[0]) + bkNum(v[1]));
  B("sub", "operators", "rep", "%1 - %2", [["num", ""], ["num", ""]], (v) => bkNum(v[0]) - bkNum(v[1]));
  B("mul", "operators", "rep", "%1 * %2", [["num", ""], ["num", ""]], (v) => bkNum(v[0]) * bkNum(v[1]));
  B("div", "operators", "rep", "%1 / %2", [["num", ""], ["num", ""]], (v) => bkNum(v[0]) / bkNum(v[1]));
  B("pow", "operators", "rep", "%1 ^ %2", [["num", ""], ["num", ""]], (v) => Math.pow(bkNum(v[0]), bkNum(v[1])));
  /* factorial: whole numbers from 0 up; past 170 it gives Infinity; a negative or a fraction gives NaN */
  B("fact", "operators", "rep", "%1 !", [["num", ""]], (v) => {
    const n = bkNum(v[0]);
    if (!Number.isInteger(n) || n < 0) return NaN;
    if (n > 170) return Infinity;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  });
  B("lt", "operators", "bool", "%1 < %2", [["num", ""], ["num", ""]], (v) => bkLess(v[0], v[1]));
  B("gt", "operators", "bool", "%1 > %2", [["num", ""], ["num", ""]], (v) => bkLess(v[1], v[0]));
  B("if", "control", "c", "if %1 then", [["bool"]], (v, util) => {
    if (v[0]) util.startBranch(1, false);
  });

  /* Particles */
  B("ptimpl", "particles", "rep", "implement %1", [["str", ""]], (v) => ptRaw(v[0]));
  B("ptmake", "particles", "rep", "particle maker: id %1 color %2 brightness %3 saturation %4 size %5 poly sides %6 ratio %7 : %8 transparency %9 angle %10 strips %11 curve %12 warp %13 fall speed %14 gravity %15",
    [["str", ""], ["str", "2"], ["num", 0], ["num", 0], ["num", 10], ["num", 4], ["num", 1], ["num", 1], ["num", 0], ["num", 0], ["num", 1], ["num", ""], ["num", ""], ["num", ""], ["num", ""]], (v) => {
      const r = (q) => (q === "" || q == null || isNaN(+q) || +q <= 0 ? 1 : +q);
      return ptShow(ptSettings(v.slice(0, 6).concat([r(v[6]) + ":" + r(v[7])], v.slice(8))));
    });
  B("ptspawn", "particles", "cmd", "spawn at x: %1 y: %2", [["num", ""], ["num", ""]], (v, util) => {
    const cur = ptCur(util);
    const id = cur && ptGet(cur) ? cur : PT_LAST && ptGet(PT_LAST) ? PT_LAST : PT.length ? PT[PT.length - 1].id : "";
    if (!id) return "no particle added yet";
    const p = ptGet(id),
      R = ptRng(ptHash(id + ":" + v[0] + ":" + v[1] + ":" + ++ptSpawnN));
    const old = PTS[id];
    /* spawning again at the same spot while it is still out leaves it be (so a frame hat that fires again does not snap it back) */
    if (old && old.shown && old.sx === bkNum(v[0]) && old.sy === bkNum(v[1])) return "";
    const X = CW() / 2 + bkNum(v[0]),
      Y = CH() / 2 - bkNum(v[1]); /* 0,0 is the middle, y goes up */
    PTS[id] = { sx: bkNum(v[0]), sy: bkNum(v[1]), x: X, y: Y, home: ptLive() ? null : { x: X, y: Y, falling: false }, vy: 0, shown: true, falling: false, k: p && p.vary ? 0.7 + R() * 0.6 : 1, db: p && p.vary ? Math.round((R() * 2 - 1) * 25) : 0 };
    if (!ptLive()) ovlDraw();
    return "";
  });
  B("ptadd", "particles", "cmd", "add particle %1", [["str", ""]], (v) => ptAdd(v[0]));
  B("ptdel", "particles", "cmd", "delete particle %1", [["menu", "", ptList, "no selected particle"]], (v, util) => {
    const id = ptId(v[0], util),
      k = PT.findIndex((p) => p.id === id);
    if (k < 0) return "";
    PT.splice(k, 1);
    delete PTS[id];
    PTB = PTB.filter((b) => b.id !== id);
    if (PT_LAST === id) PT_LAST = PT.length ? PT[PT.length - 1].id : "";
    menusChanged();
    if (!ptLive()) ovlDraw();
    return "deleted";
  });
  B("pthitbox", "particles", "bool", "touching hitbox %1", [["menu", "", hbList, () => (hbList().length ? "no selected hitbox" : "no hitboxes yet")]], (v, util) => {
    const id = ptCur(util) || PT_LAST,
      s = PTS[id],
      p = PT.find((q) => q.id === id);
    return !!(s && s.shown && p && hbTouch(str(v[0]), s.x, s.y, Math.max(1, ptN(p, "size", 10)) * (s.k || 1)));
  });
  B("ptfall", "particles", "cmd", "fall with particle %1 each frame with its fall speed", [["menu", "", ptList, "no selected particle"]], (v, util) => {
    const s = ptState(v[0], util);
    if (s && s.shown) {
      s.falling = true;
      if (s.home && !ptLive()) s.home.falling = true;
    }
    return "";
  });
  B("ptstop", "particles", "cmd", "stop falling %1", [["menu", "", ptList, "no selected particle"]], (v, util) => {
    const s = ptState(v[0], util);
    if (s) {
      s.falling = false;
      s.vy = 0;
      if (s.home && !ptLive()) s.home.falling = false;
    }
    return "";
  });
  B("ptboom", "particles", "cmd", "explode %1 and make babies", [["menu", "", ptList, "no selected particle"]], (v, util) => {
    ptExplode(ptId(v[0], util));
    return "";
  });
  B("ptfalling", "particles", "bool", "%1 falling?", [["menu", "", ptList, "no particle"]], (v, util) => !!(ptState(v[0], util) && ptState(v[0], util).shown && ptState(v[0], util).falling));
  B("ptx", "particles", "rep", "x of %1", [["menu", "", ptList, "no particle"]], (v, util) => (ptState(v[0], util) ? Math.round(ptState(v[0], util).x - CW() / 2) : 0));
  B("pty", "particles", "rep", "y of %1", [["menu", "", ptList, "no particle"]], (v, util) => (ptState(v[0], util) ? Math.round(CH() / 2 - ptState(v[0], util).y) : 0));
  B("ptset", "particles", "rep", "%1 of %2", [["menu", "color", ptSetOpts], ["menu", "", ptList, "no particle"]], (v, util) => {
    const p = ptGet(v[1], util);
    return p && p[v[0]] != null ? p[v[0]] : "";
  });
  B("ptver", "particles", "rep", "current version of %1", [["menu", "", ptList, "no particle"]], (v, util) => {
    const p = ptGet(v[0], util);
    return p ? PT_KEYS.map((k) => k + ": " + (p[k] === "" || p[k] == null ? "(empty)" : p[k])).join(", ") : "";
  });
  B("ptpreset", "particles", "rep", "preset %1", [["menu", "blood", Object.keys(PT_PRE).map((k) => [k, k])]], (v) => {
    const o = PT_PRE[v[0]] || PT_PRE.blood;
    const p = ptSettings(PT_KEYS.map((k) => (k === "id" ? (PT_PRE[v[0]] ? v[0] : "blood") : o[k] != null ? o[k] : k === "ratio" ? "1:1" : k === "strips" ? 1 : 0)));
    p.vary = 1; /* each one that spawns gets its own size and brightness */
    return ptShow(p);
  });
  B("pttouch", "particles", "bool", "particle %1 touching color %2 ?", [["menu", "", ptList, "no particle"], ["col", "#ff0000"]], (v, util) => ptTouchCol(ptId(v[0], util), v[1]));
  B("ptcover", "particles", "rep", "cover %1 in particle %2", [["menu", "", ptList, "no particle"], ["str", ""]], (v, util) => {
    const inner = ptGet(v[0], util),
      shell = ptParse(v[1]);
    if (!inner || !shell) return "";
    const p = Object.assign({}, shell, { inner: Object.assign({}, inner) });
    p.id = shell.id + " + " + inner.id;
    return ptShow(p);
  });
  /* only for all particles that have id (): runs its mouth once for every saved particle whose id starts with the text */
  B("ptonly", "particles", "c", "only for all particles that have id %1", [["str", ""]], (v, util) => {
    const sf = util.stackFrame,
      th = util.thread;
    if (!sf.ids) {
      sf.ids = API.ptOnly(v[0]);
      sf.k = 0;
      sf.was = th.flPtCur;
    }
    while (sf.k < sf.ids.length && !PT.find((p) => p.id === sf.ids[sf.k])) sf.k++;
    if (sf.k < sf.ids.length) {
      th.flPtCur = sf.ids[sf.k++];
      util.startBranch(1, true);
    } else th.flPtCur = sf.was;
  }, { loop: true });

  /* Hitbox */
  B("hbmake", "hitbox", "cmd", "make an hitbox, with points %1", [["str", ""]], (v, util) => {
    const P = hbParse(v[0]);
    if (!P.pieces.length) return "no points";
    const cnt = {};
    P.ids.forEach((i) => (cnt[i] = (cnt[i] || 0) + 1));
    const txt = hbText(P.pieces, P.live),
      bid = blockId(util);
    /* no id on the points: the same block (or the same points) keeps its hitbox, so playing again does not pile up new ones */
    const id =
      Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x])[0] ||
      (bid && HB_BLK.get(bid) && HB[HB_BLK.get(bid)] ? HB_BLK.get(bid) : "") ||
      Object.keys(HB).find((k) => /^hitbox \d+$/.test(k) && HB[k].pts === txt) ||
      "";
    const made = hbMake(id, txt, "hitbox");
    if (bid) HB_BLK.set(bid, made);
    return "made hitbox " + made;
  });
  B("hbpoint", "hitbox", "rep", "make a point: x: %1 y: %2 and search for points to connect with, containing id %3", [["num", ""], ["num", ""], ["str", ""]], (v) => {
    const id = str(v[2]).trim(),
      pt = Math.round(bkNum(v[0]) * 10) / 10 + "," + Math.round(bkNum(v[1]) * 10) / 10 + (id ? "#" + id : "");
    if (id && !(HBG[id] || []).includes(pt)) (HBG[id] = HBG[id] || []).push(pt);
    return id ? HBG[id].join(" ") : pt;
  });
  B("hbwith", "hitbox", "rep", "%1 with point %2", [["str", ""], ["str", ""]], (v) => [...new Set([v[0], v[1]].map((s) => str(s).trim()).filter(Boolean).join(" ").split(/\s+/))].join(" "));
  B("hbdeploy", "hitbox", "cmd", "deploy polygon with id %1", [["str", ""]], (v) => {
    const id = str(v[0]).trim();
    if (!id) return "no id";
    const pts = HBG[id] && HBG[id].length ? HBG[id].join(" ").replace(/#[^\s|~]+/g, "") : HB[id] ? HB[id].pts : "";
    if (!pts) return "no points with id " + id;
    hbMake(id, pts, "draft");
    return "deployed " + id + " (a draft: turn it into a hitbox to see it)";
  });
  B("hbpublish", "hitbox", "cmd", "turn polygon to a hitbox", [], () => {
    const hb = HB[HB_LAST];
    if (!hb) return "deploy a polygon first";
    hb.state = "hitbox";
    menusChanged();
    return HB_LAST + " is a hitbox";
  });
  B("hbget", "hitbox", "rep", "hitbox with id %1", [["str", ""]], (v) => (HB[hbId(v[0])] ? HB[hbId(v[0])].pts : hbNone(v[0])));
  /* a reporter: gives an SVG picture of the hitbox */
  B("hbvis", "hitbox", "rep", "visualize hitbox with id %1", [["str", ""]], (v) => {
    const hb = HB[hbId(v[0])];
    return hb && hbParse(hb.pts).pieces.length ? "data:image/svg+xml;utf8," + encodeURIComponent(hbSvg(hb, hbId(v[0]))) : hbNone(v[0]);
  });
  B("hbdel", "hitbox", "cmd", "delete hitbox with id %1", [["str", ""]], (v) => {
    const id = hbId(v[0]);
    if (!HB[id]) return hbNone(v[0]);
    delete HB[id];
    menusChanged();
    return "deleted " + id;
  });
  B("hbkeep", "hitbox", "cmd", "save polygon with id %1 for later", [["str", ""]], (v) => {
    const hb = HB[hbId(v[0])];
    if (!hb) return hbNone(v[0]);
    hb.state = "saved";
    menusChanged();
    return "saved for later (not seen)";
  });
  B("hbwithfn", "hitbox", "rep", "%1 with function %2", [["str", ""], ["str", "curve"]], (v) => {
    const P = hbParse(v[0]);
    return hbText(P.pieces.map((q) => hbFlaw(q, str(v[1]).trim().toLowerCase())), P.live);
  });
  B("hbpreset", "hitbox", "rep", "make a point with a preset polygon %1 ratio %2 : %3", [["menu", "rectangle", [["rectangle", "rectangle"], ["triangle", "triangle"], ["pentagon", "pentagon"], ["hexagon", "hexagon"], ["rounded rectangle", "rounded rectangle"], ["circle", "circle"]]], ["num", 3], ["num", 4]], (v) => {
    const a = Math.max(0.1, bkNum(v[1]) || 1),
      b = Math.max(0.1, bkNum(v[2]) || 1),
      k = (Math.min(CW(), CH()) * 0.4) / Math.max(a, b);
    return hbText([hbShape(v[0], a * k, b * k)]);
  });
  B("hbwarpy", "hitbox", "rep", "make a %1 warping %2 sided polygon", [["menu", "spontaneously constantly", [["spontaneously constantly", "spontaneously constantly"], ["curvy", "curvy"], ["broken", "broken"]]], ["num", 4]], (v) => {
    const n = Math.max(3, Math.min(40, Math.round(bkNum(v[1]) || 4))),
      s = Math.min(CW(), CH()) * 0.4,
      q = hbReg(n, s, s);
    if (v[0] === "curvy") return hbText([hbFlaw(q, "curve", -s * 0.12, s * 0.12)]);
    if (v[0] === "broken") {
      const r = [],
        [cx, cy] = hbMid();
      q.forEach((p, k) => {
        const b = q[(k + 1) % q.length],
          m = [(p[0] + b[0]) / 2, (p[1] + b[1]) / 2],
          d = 0.55 + hbRnd() * 0.3;
        r.push(p, [p[0] + (m[0] - p[0]) * 0.8, p[1] + (m[1] - p[1]) * 0.8], [cx + (m[0] - cx) * d, cy + (m[1] - cy) * d], [m[0] + (b[0] - m[0]) * 0.2, m[1] + (b[1] - m[1]) * 0.2]);
      });
      return hbText([r]);
    }
    return hbText([q], true);
  });
  B("hbnonpoly", "hitbox", "rep", "make a non-polygon similar to a %1 with problem being %2", [["menu", "rectangle", [["rectangle", "rectangle"], ["circle", "circle"]]], ["menu", "edges rounding", [["edges rounding", "edges rounding"], ["warping", "warping"]]]], (v) => {
    const s = Math.min(CW(), CH()) * 0.4,
      q = v[0] === "circle" ? hbReg(32, s, s) : hbRect(s * 1.4, s, 0);
    return hbText([v[1] === "warping" ? hbFlaw(q, "warp", -s * 0.06, s * 0.06) : hbFlaw(q, "round")]);
  });
  B("hbbreak", "hitbox", "rep", "make a polygon using this input %1 then break it into %2 pieces and open up a %3 pixel wide gap", [["str", ""], ["num", 3], ["num", 5]], (v) => {
    const P = hbParse(v[0]);
    if (!P.pieces.length) return "";
    const n = Math.max(1, Math.min(50, Math.round(bkNum(v[1]) || 1))),
      gap = Math.max(0, bkNum(v[2]));
    return hbText(P.pieces.flatMap((q) => hbBreak(q, n, gap)), P.live);
  });
  B("hbcurvy", "hitbox", "rep", "make a polygon preset %1 while %2 slightly between %3 and %4 pixels", [["menu", "rectangle", [["rectangle", "rectangle"], ["circle", "circle"]]], ["menu", "curving", [["curving", "curving"], ["warping", "warping"]]], ["num", -50], ["num", 70]], (v) => {
    const s = Math.min(CW(), CH()) * 0.4,
      q = v[0] === "circle" ? hbReg(24, s, s) : hbRect(s * 1.4, s, 0),
      lo = Math.min(bkNum(v[2]), bkNum(v[3])),
      hi = Math.max(bkNum(v[2]), bkNum(v[3]));
    return hbText([hbFlaw(q, v[1] === "warping" ? "warp" : "curve", lo, hi)]);
  });
  B("hbaddfn", "hitbox", "rep", "add function %1", [["menu", "curve", [["curve", "curve"], ["warp", "warp"], ["round", "round"]]]], (v) => v[0] || "curve");
  B("hbrandom", "hitbox", "rep", "get a random polygon", [], () => {
    const n = 3 + Math.floor(hbRnd() * 7),
      s = Math.min(CW(), CH()) * (0.2 + hbRnd() * 0.3),
      q = hbReg(n, s * (0.7 + hbRnd() * 0.6), s * (0.7 + hbRnd() * 0.6), hbRnd() * Math.PI);
    return hbText([hbRnd() < 0.5 ? hbFlaw(q, "warp", -s * 0.1, s * 0.1) : q]);
  });
  B("hbat", "hitbox", "rep", "%1 at x %2 and y %3", [["str", ""], ["num", ""], ["num", ""]], (v) => {
    const P = hbParse(v[0]),
      all = P.pieces.flat();
    if (!all.length) return "";
    const xs = all.map((q) => q[0]),
      ys = all.map((q) => q[1]),
      dx = bkNum(v[1]) - (Math.min(...xs) + Math.max(...xs)) / 2,
      dy = bkNum(v[2]) - (Math.min(...ys) + Math.max(...ys)) / 2;
    return hbText(P.pieces.map((q) => q.map((p) => [p[0] + dx, p[1] + dy])), P.live);
  });
  B("hbwithid", "hitbox", "rep", "%1 with id %2", [["str", ""], ["str", ""]], (v) => {
    const P = hbParse(v[0]),
      id = str(v[1]).trim().replace(/[\s|#~]+/g, "_");
    if (!P.pieces.length) return "";
    if (!id) return hbText(P.pieces, P.live);
    const pieces = P.pieces.map((q) => q.map((p) => Math.round(p[0] * 10) / 10 + "," + Math.round(p[1] * 10) / 10 + "#" + id).join(" "));
    HBG[id] = [pieces.join(" | ")];
    return pieces.join(" | ") + (P.live ? " ~live" : "");
  });
  /* sprite () touching hitbox () ?: a sprite (or any of its clones) touching a hitbox, pixel-exact */
  B("hbsprite", "hitbox", "bool", "sprite %1 touching hitbox %2 ?", [["menu", "_myself_", () => [["_myself_", "myself"]].concat(spriteMenu())], ["menu", "", hbList, () => (hbList().length ? "no selected hitbox" : "no hitboxes yet")]], (v, util) => {
    const id = str(v[1]);
    if (!HB[id]) return false;
    const t = v[0] === "_myself_" || v[0] === "" ? null : runtime.getSpriteTargetByName(str(v[0])),
      who = t ? t.sprite.clones : v[0] === "_myself_" || v[0] === "" ? [util.target] : [];
    const hit = who.some((q) => hbSpriteTouch(id, q));
    if (hit) HB_HIT.add(id);
    return hit;
  });

  /* Files */
  B("flall", "files", "list", "all files of kind %1", [["menu", "all", [["all", "all"], ["sound", "sounds"], ["picture", "pictures"], ["text", "text"]]]], (v) => asList(FILES.filter((f) => v[0] === "all" || f.kind === v[0]).map((f) => f.n)));
  B("fltext", "files", "rep", "text of file %1", [["menu", "", flList_("text"), "no text files"]], (v) => {
    const f = flFind(v[0]);
    if (!f) throw new FlFail("no file called “" + v[0] + "”");
    return flText(f);
  });
  B("fllines", "files", "list", "lines of file %1", [["menu", "", flList_("text"), "no text files"]], (v) => {
    const f = flFind(v[0]);
    if (!f) throw new FlFail("no file called “" + v[0] + "”");
    const t = flText(f).replace(/\r/g, "");
    return asList(t === "" ? [] : t.replace(/\n$/, "").split("\n"));
  });
  B("flinfo", "files", "rep", "%1 of file %2", [["menu", "size", [["size", "size (bytes)"], ["kind", "kind"], ["seconds", "seconds long"], ["name", "name"]]], ["menu", "", flList_(""), "no files"]], async (v) => {
    const f = flFind(v[1]);
    if (!f) throw new FlFail("no file called “" + v[1] + "”");
    if (v[0] === "kind") return f.kind;
    if (v[0] === "name") return f.n;
    if (v[0] === "seconds") {
      await flReady(f);
      return f.buf ? Math.round(f.buf.duration * 100) / 100 : 0;
    }
    return f.size;
  });
  B("flhas", "files", "bool", "file %1 exists?", [["str", ""]], (v) => !!flFind(v[0]));
  B("flsave", "files", "cmd", "save text %1 as file %2", [["str", ""], ["str", "notes.txt"]], (v) => "saved " + flWrite(v[1], v[0]));
  B("fladdline", "files", "cmd", "add line %1 to file %2", [["str", ""], ["menu", "", flList_("text"), "no text files"]], (v) => {
    const f = flFind(v[1]),
      name = f ? f.n : str(v[1]).trim() || "notes.txt",
      old = f ? flText(f) : "";
    return "added to " + flWrite(name, old + (old && !old.endsWith("\n") ? "\n" : "") + str(v[0]) + "\n");
  });
  B("flget", "files", "cmd", "get file from link %1", [["text", ""]], async (v) => {
    const url = str(v[0]).trim();
    if (!url) throw new FlFail("no link");
    const r = await Scratch.fetch(url);
    if (!r.ok) throw new FlFail("the site said " + r.status);
    const nm = decodeURIComponent(url.split("?")[0].split("/").pop() || "file") || "file";
    if (FILES.find((f) => f.n === nm)) return "already in Files: " + nm; /* running it again does not pile up copies */
    await flAdd(nm, await r.blob());
    return "got " + nm;
  });
  B("fldel", "files", "cmd", "delete file %1", [["menu", "", flList_(""), "no files"]], (v) => {
    const f = flFind(v[0]);
    if (!f) return "no file called “" + v[0] + "”";
    FILES = FILES.filter((q) => q !== f);
    menusChanged();
    return "deleted " + f.n;
  });

  /* Rigs: where a sprite stands (0,0 is the middle of the stage, y goes up) */
  B("xofchar", "rigs", "rep", "x of %1", [["menu", "", spriteMenu, "no sprites"]], (v) => {
    const t = runtime.getSpriteTargetByName(str(v[0]));
    return t ? Math.round(t.x) : 0;
  });
  B("yofchar", "rigs", "rep", "y of %1", [["menu", "", spriteMenu, "no sprites"]], (v) => {
    const t = runtime.getSpriteTargetByName(str(v[0]));
    return t ? Math.round(t.y) : 0;
  });

  /* Audio: the sprite's sounds (and sounds from Files) */
  const sndMenu = () => sndSources(vm.editingTarget);
  B("autalk", "audio", "cmd", "talk with audio %1", [["menu", "", sndMenu, "no given audio"]], (v, util) => bkSndPlay(util, v[0], 1, false));
  B("aubg", "audio", "cmd", "add sound %1 as a background", [["menu", "", sndMenu, "no given background noise"]], (v, util) => bkSndPlay(util, v[0], 1, true));
  B("aurep", "audio", "cmd", "play sound %1 about %2 times", [["menu", "", sndMenu, "no selected sound"], ["num", "2"]], (v, util) => bkSndPlay(util, v[0], Math.max(1, Math.min(100, Math.round(bkNum(v[1])) || 1)), false));
  B("auall", "audio", "list", "all sounds", [], (v, util) => asList(util.target && util.target.sprite ? util.target.sprite.sounds.map((s) => s.name) : []));

  B("text", "operators", "rep", "text %1", [["str", ""]], (v) => str(v[0]));
  /* the hexagon: a number anywhere in the box decides (0 is false); words are true until the word is "false"; empty is false */
  B("truth", "operators", "bool", "%1", [["str", ""]], (v) => bkTruthy(v[0]));

  /* Looks: look glitch (sprite) style: () — on the frame it runs */
  B("lookglitch", "looks", "cmd", "look glitch %1 style: %2", [["menu", "_myself_", () => [["_myself_", "myself"]].concat(spriteMenu())], ["menu", "RGB", [["RGB", "RGB"], ["Slices", "Slices"], ["Static", "Static"], ["All", "All"]]]], (v, util) => {
    const t = spriteOf(v[0], util);
    if (t) glitchApply(t, str(v[1]));
    return "";
  });

  /* try: runs the first mouth; if a block in it fails, “if failed” runs, otherwise the third mouth runs */
  B("trycatch", "control", "c3", "try", [], (v, util) => {
    const sf = util.stackFrame,
      th = util.thread;
    if (!sf.fl) {
      sf.fl = 1;
      sf.entry = { failed: false };
      (th.flTryStack = th.flTryStack || []).push(sf.entry);
      util.startBranch(1, true);
      return;
    }
    if (sf.fl === 1) {
      sf.fl = 2;
      const i = th.flTryStack ? th.flTryStack.indexOf(sf.entry) : -1;
      if (i >= 0) th.flTryStack.splice(i, 1);
      util.startBranch(sf.entry.failed ? 2 : 3, true);
    }
  }, { mids: ["if failed", "if succeed in failure, go to next script else"], bot: "and go to next script", loop: true });
  /* do once: the first time the script gets here and never again (until the page is reloaded) */
  B("doonce", "control", "c", "do once", [], (v, util) => {
    if (API.once(blockId(util))) util.startBranch(1, false);
  });
  /* fast: runs its mouth without waiting for the screen (like “run without screen refresh”); loops that never end stop after 10,000 rounds */
  B("fast", "control", "c", "fast", [], (v, util) => {
    const sf = util.stackFrame,
      fr = util.thread.peekStackFrame();
    if (!sf.fl) {
      sf.fl = 1;
      sf.was = fr.warpMode;
      fr.warpMode = true;
      util.startBranch(1, true);
    } else fr.warpMode = sf.was;
  }, { loop: true });
  /* throw error (text): a failure on purpose, for a try. Outside a try nothing happens (it only writes a note in the log) */
  B("throwerror", "control", "cmd", "throw error %1", [["str", ""]], (v, util) => {
    const msg = v[0] == null || str(v[0]) === "" ? "error" : str(v[0]);
    if (inTry(util.thread) || util.thread.flCallerTry) {
      ST.error = msg;
      throw new FlFail(msg);
    }
    log("throw error · " + msg + " (not inside a try, so nothing happened)");
    return "";
  });
  B("errorval", "control", "rep", "error", [], () => ST.error);
  /* download every () minutes: downloads the project file at a random moment in every stretch of that many minutes; 0 stops it */
  B("autozip", "edit", "cmd", "download every %1 minutes", [["num", 10]], (v) => {
    const mins = bkNum(v[0]);
    clearTimeout(bkZipT);
    bkZipT = 0;
    if (!(mins > 0)) return "download every: stopped";
    const next = () => {
      const wait = Math.max(1000, Math.random() * mins * 60000);
      bkZipT = setTimeout(() => {
        downloadProject().then(
          () => log("⬇ download every · the project was downloaded"),
          (e) => log("✗ download every · couldn’t make the project file (" + ((e && e.message) || e) + ")"),
        );
        bkZipT = setTimeout(next, Math.max(0, mins * 60000 - wait));
      }, wait);
    };
    next();
    return "a random moment in every " + mins + " minute" + (mins === 1 ? "" : "s");
  }, { col: "#ff8c1a" });

  /* store data: a copy of the project's own data; data shows it */
  B("storedata", "operators", "cmd", "store data", [], (v, util) => {
    const t = util.target;
    ST.data = {
      width: CW(),
      height: CH(),
      fps: FPS(),
      "frame now": ST.frame,
      sprites: runtime.targets.filter((q) => q.isOriginal && !q.isStage).length,
      costumes: t && t.sprite ? t.sprite.costumes.length : 0,
      sounds: t && t.sprite ? t.sprite.sounds.length : 0,
      clones: runtime._cloneCounter || 0,
    };
    return "";
  });
  B("data", "operators", "rep", "data", [], () => (ST.data ? Object.keys(ST.data).map((x) => x + " " + ST.data[x]).join(" · ") : ""));
  /* stop: ends THIS script right here (even from inside loops). There is no "stop all" on purpose */
  B("stop", "control", "cap", "stop 🛑", [], (v, util) => {
    util.stopThisScript();
    return "";
  });
  /* get: does exactly what text does (a useless twin, on purpose); pink like in the picture */
  B("get", "operators", "rep", "get %1", [["str", ""]], (v) => str(v[0]), { col: "#ff6680" });
  /* because () do … else …: follows the hexagon's rule */
  B("because", "control", "c2", "because %1 do", [["str", ""]], (v, util) => {
    util.startBranch(bkTruthy(v[0]) ? 1 : 2, false);
  }, { mids: ["else"] });

  /* Watch video */
  B("loadvideo", "watch", "cmd", "load video url %1 id %2", [["text", ""], ["str", ""]], (v) => {
    bkVidLoad(v[0], v[1]);
    return "";
  }, { col: "#ec5959" });
  B("delallvideos", "watch", "cmd", "delete all video urls", [], () => {
    const n = Object.keys(BKV).length;
    Object.keys(BKV).forEach(bkVidDrop);
    return n ? "" : "there were no videos";
  }, { col: "#ec5959" });
  B("delvideo", "watch", "cmd", "delete video with id %1", [["str", ""]], (v) => (bkVidDrop(str(v[0])) ? "" : "no video with that id"), { col: "#ec5959" });
  B("frameis", "watch", "rep", "frame is %1 ?", [["num", ""]], (v) => (v[0] === "" || v[0] == null ? false : ST.frame === Math.round(bkNum(v[0]))));

  /* the pointed true/false blocks */
  B("bAnd", "operators", "bool", "%1 and %2", [["bool"], ["bool"]], (v) => v[0] && v[1]);
  B("bOr", "operators", "bool", "%1 or %2", [["bool"], ["bool"]], (v) => v[0] || v[1]);
  B("bNot", "operators", "bool", "not %1", [["bool"]], (v) => !v[0]);
  /* the round ones: () and () sticks them together; () or () gives the first unless it is false or 0 */
  B("rAnd", "operators", "rep", "%1 and %2", [["str", ""], ["str", ""]], (v) => str(v[0]) + str(v[1]));
  B("rOr", "operators", "rep", "%1 or %2", [["str", ""], ["str", ""]], (v) => (bkTruthy(v[0]) ? v[0] : v[1]));
  B("toBool", "operators", "bool", "%1 converted to boolean", [["str", ""]], (v) => bkTruthy(v[0]));
  B("toNum", "operators", "rep", "%1 converted to number", [["bool"]], (v) => (v[0] ? 1 : 0));
  B("join", "operators", "rep", "join %1 %2", [["str", "apple "], ["str", "banana"]], (v) => str(v[0]) + str(v[1]));
  B("separate", "operators", "rep", "seperate %1", [["str", ""]], (v) => bkSeparate(v[0]));
  B("reverse", "operators", "rep", "reverse %1", [["str", ""]], (v) => Array.from(str(v[0])).reverse().join(""));
  B("everyletter", "operators", "rep", "for every %1 letter for %2 , replace with string %3", [["menu", "odd", [["odd", "odd"], ["even", "even"], ["prime", "prime"], ["other", "other prime"]]], ["str", ""], ["str", ""]], (v) => {
    const isPrime = (n) => {
      if (n < 2) return false;
      for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
      return true;
    };
    const hit = { odd: (k) => k % 2 === 1, even: (k) => k % 2 === 0, prime: isPrime, other: (k) => !isPrime(k) }[v[0]] || ((k) => k % 2 === 1),
      rep = str(v[2]);
    let k = 0;
    return Array.from(str(v[1]))
      .map((ch) => (/\p{L}/u.test(ch) && hit(++k) ? rep : ch))
      .join("");
  });
  B("shuffle", "operators", "rep", "shuffle %1", [["str", ""]], (v) => {
    const a = Array.from(str(v[0]));
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.join("");
  });
  B("sepeach", "operators", "rep", "seperate %1 for each letter %2", [["str", ""], ["str", ""]], (v) => {
    const bad = new Set(Array.from(str(v[1]).toLowerCase()));
    return Array.from(str(v[0]))
      .filter((ch) => !(ch === " " && bad.has(" ")))
      .map((ch) => (bad.has(ch.toLowerCase()) ? " " : ch))
      .join("");
  });
  /* list (): a list of the things you type, separated by commas ([1, 2, Test]; the [ ] are optional) */
  B("list", "operators", "list", "list %1", [["str", ""]], (v) => {
    let t = str(v[0]).trim();
    if (t.startsWith("[") && t.endsWith("]")) t = t.slice(1, -1);
    if (!t.trim()) return asList([]);
    return asList(
      t.split(",").map((x) => {
        x = x.trim();
        return bkIsNum(x) ? +x : x;
      }),
    );
  }, { col: "#f15a29" });
  /* if <> then () else (): only the chosen input is worked out (when compiled) */
  B("ifelse", "operators", "rep", "if %1 then %2 else %3", [["bool"], ["str", ""], ["str", ""]], (v) => (v[0] ? v[1] : v[2]));
  B("invert", "operators", "rep", "invert %1", [["str", ""]], (v) => {
    const x = v[0];
    if (typeof x === "boolean") return !x;
    if (x == null || x === "") return "";
    const t = String(x).trim();
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(t)) {
      const up = /[A-F]/.test(t);
      const r = t.slice(1).replace(/./g, (d) => (15 - parseInt(d, 16)).toString(16));
      return "#" + (up ? r.toUpperCase() : r);
    }
    if (bkIsNum(t)) return -+t === 0 ? 0 : -+t;
    return Array.from(String(x))
      .reverse()
      .map((ch) => {
        const c = ch.charCodeAt(0);
        if (c >= 97 && c <= 122) return String.fromCharCode(219 - c);
        if (c >= 65 && c <= 90) return String.fromCharCode(155 - c);
        return ch;
      })
      .join("");
  });

  /* Variables: named boxes (capitals count), saved with the project */
  const hasVar = (n) => Object.prototype.hasOwnProperty.call(ST.vars, n);
  B("addvar", "variables", "cmd", "add variable %1", [["str", ""]], (v) => {
    const n = str(v[0]);
    if (n === "") throw new FlFail("add variable needs a name");
    if (hasVar(n)) return "“" + n + "” is already a variable";
    ST.vars[n] = "";
    return "made “" + n + "”";
  });
  B("setvar", "variables", "cmd", "set variable %1 to %2", [["str", ""], ["str", ""]], (v) => {
    const n = str(v[0]);
    if (!hasVar(n)) throw new FlFail("there is no variable named “" + n + "” (use add variable first)");
    ST.vars[n] = v[1] == null ? "" : v[1];
    return "“" + n + "” = " + bkFmt(ST.vars[n]).replace(/\n/g, ", ");
  });
  B("valueof", "variables", "rep", "value of %1", [["str", ""]], (v) => {
    const n = str(v[0]);
    if (!hasVar(n)) throw new FlFail("there is no variable named “" + n + "” (use add variable first)");
    return ST.vars[n];
  });
  B("killvar", "variables", "cmd", "kill variable %1", [["str", ""]], (v) => {
    const n = str(v[0]);
    if (!hasVar(n)) throw new FlFail("there is no variable named “" + n + "” to kill");
    delete ST.vars[n];
    return "killed “" + n + "”";
  });

  B("infinityof", "operators", "rep", "infinity of %1", [["num", ""]], (v) => bkInfinityPoint(bkNum(v[0])));
  B("round", "operators", "rep", "round %1", [["num", ""]], (v) => Math.round(bkNum(v[0])) + 0);
  B("floor", "operators", "rep", "floor %1", [["num", ""]], (v) => Math.floor(bkNum(v[0])) + 0);
  B("positiveof", "operators", "rep", "positive of %1", [["num", ""]], (v) => Math.abs(bkNum(v[0])));
  B("negativeof", "operators", "rep", "negative of %1", [["num", ""]], (v) => -Math.abs(bkNum(v[0])) + 0);
  /* wait till <>: waits until the slot is true (checked every frame); inside fast it checks once and goes on */
  B("waittill", "control", "cmd", "wait till %1", [["bool"]], (v, util) => {
    if (!v[0] && !warpNow(util)) util.yield();
  });

  /* Commands: the yellow blocks. A command is a script under a “when keep (name)” hat that runs by itself in the background */
  B("callcmd", "commands", "cmd", "call command %1", [["str", ""]], (v, util) => {
    const name = str(v[0]),
      c = bkCmdOf(name);
    if (c.running) return "";
    const th = keepStart(name, util, false);
    if (!th) throw new FlFail("no “when keep " + name + "” hat found for this command");
    c.running = true;
    c.t0 = performance.now();
    c.value = "";
    c.th = th;
    waitThread(th).then(() => {
      if (c.th !== th) return;
      c.running = false;
      c.value = th.flRet == null ? "" : th.flRet;
    });
    return "";
  }, { col: EVC });
  B("cmdcalled", "commands", "bool", "command %1 called?", [["str", ""]], (v) => bkCmdOf(v[0]).running, { col: EVC });
  B("cmdsince", "commands", "rep", "seconds since command %1", [["str", ""]], (v) => {
    const c = bkCmdOf(v[0]);
    return c.t0 ? Math.round(((performance.now() - c.t0) / 1000) * 10) / 10 : 0;
  }, { col: EVC });
  B("cmdstop", "commands", "cmd", "stop command %1", [["str", ""]], (v) => {
    const c = bkCmdOf(v[0]);
    if (c.running && c.th) {
      runtime.sequencer.retireThread(c.th);
      c.running = false;
    }
    return "";
  }, { col: EVC });
  B("cmdcheck", "commands", "rep", "check command %1", [["str", ""]], (v) => bkCmdOf(v[0]).value, { col: EVC });
  B("cmdreturn", "commands", "cap", "return %1", [["str", ""]], (v, util) => {
    util.thread.flRet = v[0] == null ? "" : v[0];
    util.stopThisScript();
    return "";
  }, { col: EVC });
  /* when <> { }: an if block with another name */
  B("whenif", "control", "c", "when %1", [["bool"]], (v, util) => {
    if (v[0]) util.startBranch(1, false);
  });

  /* Keep: the grey custom blocks */
  B("whenkeep", "keep", "hat", "when keep %1", [["str", ""]], (v, util) => !!(util.thread.flKeep || util.thread.flRestart), { col: KEEPC });
  B("keepcall", "keep", "cmd", "keep %1", [["str", ""]], async (v, util) => {
    await bkRunKeep(v[0], util);
    return "";
  }, { col: KEEPC });
  B("retval", "keep", "cap", "return %1", [["str", ""]], (v, util) => {
    util.thread.flRet = v[0] == null ? "" : v[0];
    util.stopThisScript();
    return "";
  }, { col: KEEPC });
  B("testkeep", "keep", "rep", "test keep %1", [["str", ""]], (v, util) => bkRunKeep(v[0], util), { col: KEEPC });
  B("keeptrue", "keep", "bool", "keep %1 is true?", [["str", ""]], async (v, util) => bkTruthy(await bkRunKeep(v[0], util)), { col: KEEPC });

  B("sqrtb", "operators", "rep", "sqrt %1", [["num", ""]], (v) => Math.sqrt(bkNum(v[0])));
  B("sinb", "operators", "rep", "sin %1", [["num", ""]], (v) => Math.round(Math.sin((bkNum(v[0]) * Math.PI) / 180) * 1e10) / 1e10);
  B("cosb", "operators", "rep", "cos %1", [["num", ""]], (v) => Math.round(Math.cos((bkNum(v[0]) * Math.PI) / 180) * 1e10) / 1e10);
  /* atan2 (): one box, so it works as atan in degrees (atan2 1 = 45) */
  B("atan2b", "operators", "rep", "atan2 %1", [["num", ""]], (v) => Math.round(((Math.atan(bkNum(v[0])) * 180) / Math.PI) * 1e10) / 1e10);
  /* wait till next frame: the script waits here until the next frame; inside fast nothing waits */
  B("waitframe", "control", "cmd", "wait till next frame", [], (v, util) => {
    if (warpNow(util)) return;
    if (!util.stackFrame.flWaited) {
      util.stackFrame.flWaited = true;
      util.yieldTick();
    }
  });
  B("textnot", "operators", "rep", "%1 not %2", [["str", ""], ["str", ""]], (v) => {
    const bad = new Set(Array.from(str(v[1]).toLowerCase()));
    return Array.from(str(v[0]))
      .filter((ch) => !bad.has(ch.toLowerCase()))
      .join("");
  });
  B("withline", "operators", "rep", "%1 with %2", [["str", ""], ["str", ""]], (v) => str(v[0]) + "│" + str(v[1]));
  B("stitch", "operators", "rep", "stitch %1", [["str", ""]], (v) => str(v[0]).replace(/ /g, ""));
  B("indelete", "operators", "rep", "in %1 delete %2", [["str", ""], ["str", ""]], (v) => {
    const bad = new Set(Array.from(str(v[1]).toLowerCase()));
    return Array.from(str(v[0]))
      .filter((ch) => !(ch === " " && bad.has(" ")))
      .map((ch) => (bad.has(ch.toLowerCase()) ? " " : ch))
      .join("");
  });
  B("eat", "operators", "rep", "eat %1 % of %2", [["num", ""], ["str", ""]], (v) => {
    const ch = Array.from(str(v[1])),
      pct = Math.max(0, Math.min(100, bkNum(v[0]))),
      gone = Math.round((ch.length * pct) / 100);
    return ch.slice(0, ch.length - gone).join("");
  });
  B("lookdef", "operators", "rep", "look for %1 definition of %2", [["menu", "slang", [["slang", "slang"], ["original", "original"], ["simple", "simple"], ["complex", "complex"]]], ["str", ""]], (v) => bkDefine(v[0], v[1]));
  B("uses", "operators", "bool", "%1 uses %2", [["str", ""], ["str", ""]], (v) => str(v[0]).toLowerCase().includes(str(v[1]).toLowerCase()));
  B("startswith", "operators", "bool", "%1 %2 with %3", [["str", ""], ["menu", "starts", [["starts", "starts"], ["ends", "ends"]]], ["str", ""]], (v) => {
    const t = str(v[0]).toLowerCase(),
      x = str(v[2]).toLowerCase();
    return v[1] === "ends" ? t.endsWith(x) : t.startsWith(x);
  });
  B("giveid", "operators", "rep", "give random ID containing %1", [["str", ""]], (v) => {
    const r = (n) => Array.from({ length: n }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join(""),
      t = str(v[0]);
    return (ST.lastId = t === "" ? r(6) + "-" + r(4) : r(6) + "-" + t + "-" + r(4));
  });
  B("curid", "operators", "rep", "current given ID", [], () => ST.lastId);
  B("randify2", "operators", "rep", "randify %1 to %2", [["num", 1], ["num", 10]], (v) => bkRand(bkNum(v[0]), bkNum(v[1])));
  B("randify", "operators", "rep", "randify %1", [["num", 6]], (v) => bkRand(1, bkNum(v[0])));
  /* () of (): the mod block (the label says "of") */
  B("ofmod", "operators", "rep", "%1 of %2", [["num", ""], ["num", ""]], (v) => {
    const a = bkNum(v[0]),
      b = bkNum(v[1]);
    let r = a % b;
    if (r / b < 0) r += b;
    return r;
  });
  B("letterat", "operators", "rep", "letter %1 at word %2", [["num", 1], ["str", ""]], (v) => {
    const ch = Array.from(str(v[1])),
      n = Math.round(bkNum(v[0]));
    return n >= 1 && n <= ch.length ? ch[n - 1] : "";
  });
  B("lengthof", "operators", "rep", "length %1", [["str", ""]], (v) => Array.from(str(v[0])).length);

  /* break loop / continue loop / start from beginning: caps, like stop. Outside any loop, break and continue end the script */
  /* (not compiled) finds the nearest loop on the script's stack: Scratch's loops and these loop blocks count,
     try and fast don't (they only come back to themselves to run their next part) */
  const NOT_LOOPS = ["flameyControl_trycatch", "flameyControl_fast"];
  const outerLoop = (type, util) => {
    const th = util.thread;
    let i = th.stack.length - 1;
    for (; i >= 0; i--) {
      if (!th.stackFrames[i] || !th.stackFrames[i].isLoop) continue;
      const blk = th.blockContainer.getBlock(th.stack[i]);
      if (blk && !NOT_LOOPS.includes(blk.opcode)) break;
    }
    if (i < 0) {
      util.stopThisScript(); /* outside any loop it just ends the script */
      return;
    }
    while (th.stack.length > i + 1) th.popStack();
    if (type === "escape") th.goToNextBlock(); /* the block under the loop (or the end of its stack) */
    else th.status = 2; /* STATUS_YIELD: the loop runs its next round (after a breath) */
  };
  B("breakloop", "control", "cap", "break loop", [], (v, util) => outerLoop("escape", util));
  B("contloop", "control", "cap", "continue loop", [], (v, util) => outerLoop("continue", util));
  B("restart", "control", "cap", "start from beginning", [], (v, util) => {
    const nt = runtime._restartThread(util.thread);
    if (nt && nt !== util.thread) {
      nt.flRestart = true;
      ["flKeep", "flKeepName", "flKeepDepth", "flKeepWait", "flCallerTry"].forEach((k) => (nt[k] = util.thread[k]));
      util.stopThisScript();
    }
    return "";
  });
  /* loop: runs its mouth again and again (a frame's pause each round) */
  B("loop", "control", "c", "loop", [], (v, util) => {
    if (warpNow(util)) {
      util.stackFrame.n = (util.stackFrame.n || 0) + 1;
      if (util.stackFrame.n > 10000) return;
    }
    util.startBranch(1, true);
  }, { loop: true });
  /* loop () times: like repeat; a decimal is rounded (2.5 makes 3); the rounds don't wait for the screen */
  B("looptimes", "control", "c", "loop %1 times", [["num", 10]], (v, util) => {
    const sf = util.stackFrame;
    if (sf.left == null) sf.left = Math.round(bkNum(v[0]));
    if (sf.left-- > 0) util.startBranch(1, true);
  }, { loop: true });
  B("looptill", "control", "c", "loop till %1", [["bool"]], (v, util) => {
    if (warpNow(util) && (util.stackFrame.n = (util.stackFrame.n || 0) + 1) > 10000) return;
    if (!v[0]) util.startBranch(1, true);
  }, { loop: true });
  B("whileloop", "control", "c", "while %1", [["bool"]], (v, util) => {
    if (warpNow(util) && (util.stackFrame.n = (util.stackFrame.n || 0) + 1) > 10000) return;
    if (v[0]) util.startBranch(1, true);
  }, { loop: true });

  /* the frame hats: frame 1 is the first frame after the green flag */
  B("whenframe", "watch", "hat", "when frame is %1", [["num", 1]], (v, util) => !!util.thread.flRestart || (ST.playing && Math.round(bkNum(v[0])) === ST.frame));
  B("whenfromto", "watch", "hat", "when from frame %1 to %2", [["num", 1], ["num", 5]], (v, util) => {
    if (util.thread.flRestart) return true;
    let lo = Math.round(bkNum(v[0])),
      hi = Math.round(bkNum(v[1]));
    if (lo > hi) [lo, hi] = [hi, lo]; /* “from 9 to 3” counts as 3 to 9 */
    return ST.playing && ST.frame >= lo && ST.frame <= hi;
  });
  /* when <>: runs its script once each time the slot turns from false to true (checked every frame while the project runs) */
  B("whencond", "function", "hat", "when %1", [["bool"]], (v) => ST.playing && !!v[0], { col: EVC, edge: true });
  /* in editor: runs when the project opens */
  B("ineditor", "edit", "event", "in editor", [], () => true);
  B("curh", "settings", "rep", "current height", [], () => CH());
  B("curw", "settings", "rep", "current width", [], () => CW());

  /* ── what compiled scripts call (runtime.flameyStudio) ── */
  const API = {
    truthy: bkTruthy,
    once(id) {
      if (ST.done.has(id)) return false;
      ST.done.add(id);
      return true;
    },
    ptOnly(prefix) {
      const pre = str(prefix).trim().toLowerCase();
      return PT.filter((p) => p.id.toLowerCase().startsWith(pre)).map((p) => p.id);
    },
    ptHas: (id) => !!PT.find((p) => p.id === id),
  };
  runtime.flameyStudio = API;

  /* ── compiled blocks: the control blocks become real JavaScript, so try can catch, break / continue loop leave
     the nearest loop, and fast really doesn't wait. (When PenguinMod runs a script without compiling it, the
     functions in the block table above are used instead.) ── */
  const IR = {};
  const JS = {};
  const sub = (g, b, n) => g.descendSubstack(b, n);
  const inp = (g, b, n) => g.descendInputOfBlock(b, n);
  const fastDepth = (c) => c.flFast || 0;
  /* a loop waits a frame before every round but the first, so continue loop still waits */
  const loopTop = (c, y) => {
    c.source += `if (${y}) {\n`;
    c.yieldLoop();
    c.source += `}\n${y} = true;\n`;
  };
  const fastGuard = (c, n) => {
    if (fastDepth(c)) c.source += `if (++${n} > 10000) break;\n`;
  };
  const ifBlock = (name) => {
    IR[name] = (g, b) => ({ kind: "stack", cond: inp(g, b, "A1"), s1: sub(g, b, "SUBSTACK") });
    JS[name] = (node, c, im) => {
      c.source += `if (${c.descendInput(node.cond).asBoolean()}) {\n`;
      c.descendStack(node.s1, new im.Frame(false));
      c.source += `}\n`;
    };
  };
  ifBlock("if");
  ifBlock("whenif");
  IR.because = (g, b) => ({ kind: "stack", cond: inp(g, b, "A1"), s1: sub(g, b, "SUBSTACK"), s2: sub(g, b, "SUBSTACK2") });
  JS.because = (node, c, im) => {
    c.source += `if (runtime.flameyStudio.truthy(${c.descendInput(node.cond).asUnknown()})) {\n`;
    c.descendStack(node.s1, new im.Frame(false));
    c.source += `} else {\n`;
    c.descendStack(node.s2, new im.Frame(false));
    c.source += `}\n`;
  };
  IR.doonce = (g, b) => ({ kind: "stack", id: b.id, s1: sub(g, b, "SUBSTACK") });
  JS.doonce = (node, c, im) => {
    c.source += `if (runtime.flameyStudio.once(${JSON.stringify(node.id)})) {\n`;
    c.descendStack(node.s1, new im.Frame(false));
    c.source += `}\n`;
  };
  IR.fast = (g, b) => ({ kind: "stack", s1: sub(g, b, "SUBSTACK") });
  JS.fast = (node, c, im) => {
    const was = c.isWarp;
    c.isWarp = true;
    c.flFast = fastDepth(c) + 1;
    c.source += `{\n`;
    c.descendStack(node.s1, new im.Frame(false));
    c.source += `}\n`;
    c.flFast--;
    c.isWarp = was;
  };
  IR.trycatch = (g, b) => ({ kind: "stack", s1: sub(g, b, "SUBSTACK"), s2: sub(g, b, "SUBSTACK2"), s3: sub(g, b, "SUBSTACK3") });
  JS.trycatch = (node, c, im) => {
    const f = c.localVariables.next();
    c.source += `var ${f} = false;\nthread.flTry = (thread.flTry || 0) + 1;\ntry {\n`;
    c.descendStack(node.s1, new im.Frame(false));
    c.source += `} catch (${f}_e) {\n${f} = true;\n} finally {\nthread.flTry--;\n}\n`;
    c.source += `if (${f}) {\n`;
    c.descendStack(node.s2, new im.Frame(false));
    c.source += `} else {\n`;
    c.descendStack(node.s3, new im.Frame(false));
    c.source += `}\n`;
  };
  const loopIR = (cond) => (g, b) => {
    g.script.yields = true;
    return { kind: "stack", cond: cond ? inp(g, b, "A1") : null, s1: sub(g, b, "SUBSTACK") };
  };
  IR.loop = loopIR(false);
  JS.loop = (node, c, im) => {
    const y = c.localVariables.next(),
      n = c.localVariables.next();
    c.source += `var ${y} = false;\nvar ${n} = 0;\nwhile (true) {\n`;
    loopTop(c, y);
    fastGuard(c, n);
    c.descendStack(node.s1, new im.Frame(true, "flamey.loop"));
    c.source += `}\n`;
  };
  IR.looptill = loopIR(true);
  IR.whileloop = loopIR(true);
  const condLoop = (stopWhen) => (node, c, im) => {
    const y = c.localVariables.next(),
      n = c.localVariables.next();
    c.source += `var ${y} = false;\nvar ${n} = 0;\nwhile (true) {\n`;
    loopTop(c, y);
    fastGuard(c, n);
    c.source += `if (${stopWhen ? "" : "!"}(${c.descendInput(node.cond).asBoolean()})) break;\n`;
    c.descendStack(node.s1, new im.Frame(true, "flamey.loop"));
    c.source += `}\n`;
  };
  JS.looptill = condLoop(true);
  JS.whileloop = condLoop(false);
  IR.looptimes = (g, b) => {
    g.script.yields = true;
    return { kind: "stack", times: inp(g, b, "A1"), s1: sub(g, b, "SUBSTACK") };
  };
  JS.looptimes = (node, c, im) => {
    const i = c.localVariables.next(),
      t = c.localVariables.next();
    c.source += `var ${t} = Math.round(${c.descendInput(node.times).asNumber()});\nfor (var ${i} = 0; ${i} < ${t}; ${i}++) {\n`;
    if (!fastDepth(c)) {
      /* all the rounds run one after the other; it takes a breath every 500 rounds so a huge number can't freeze the page */
      c.source += `if (${i} > 0 && ${i} % 500 === 0) {\n`;
      c.yieldNotWarp();
      c.source += `}\n`;
    }
    c.descendStack(node.s1, new im.Frame(true, "flamey.loop"));
    c.source += `}\n`;
  };
  IR.waittill = (g, b) => {
    g.script.yields = true;
    return { kind: "stack", cond: inp(g, b, "A1") };
  };
  JS.waittill = (node, c) => {
    if (fastDepth(c)) return; /* inside fast it checks once and goes on */
    c.resetVariableInputs();
    c.source += `while (!(${c.descendInput(node.cond).asBoolean()})) {\n`;
    c.yieldStuckOrNotWarp();
    c.source += `}\n`;
  };
  const exitLoop = (word) => (node, c) => {
    if (c.currentFrame && c.currentFrame.importantData.containedByLoop) c.source += word + ";\n";
    else if (c.compatBranchInfo) c.source += `${word} ${c.compatBranchInfo.label};\n`;
    /* outside any loop it just ends the script */ else if (c.isProcedure) c.source += "return;\n";
    else c.retire();
  };
  IR.breakloop = () => ({ kind: "stack" });
  IR.contloop = () => ({ kind: "stack" });
  JS.breakloop = exitLoop("break");
  JS.contloop = exitLoop("continue");
  IR.ptonly = (g, b) => ({ kind: "stack", pre: inp(g, b, "A1"), s1: sub(g, b, "SUBSTACK") });
  JS.ptonly = (node, c, im) => {
    const ids = c.localVariables.next(),
      k = c.localVariables.next(),
      was = c.localVariables.next();
    c.source += `var ${ids} = runtime.flameyStudio.ptOnly(${c.descendInput(node.pre).asString()});\nvar ${was} = thread.flPtCur;\ntry {\n`;
    c.source += `for (var ${k} = 0; ${k} < ${ids}.length; ${k}++) {\nif (!runtime.flameyStudio.ptHas(${ids}[${k}])) continue;\nthread.flPtCur = ${ids}[${k}];\n`;
    c.descendStack(node.s1, new im.Frame(true, "flamey.loop"));
    c.source += `}\n} finally {\nthread.flPtCur = ${was};\n}\n`;
  };
  IR.ifelse = (g, b) => ({ kind: "input", cond: inp(g, b, "A1"), a: inp(g, b, "A2"), b: inp(g, b, "A3") });
  JS.ifelse = (node, c, im) => new im.TypedInput(`(${c.descendInput(node.cond).asBoolean()} ? ${c.descendInput(node.a).asUnknown()} : ${c.descendInput(node.b).asUnknown()})`, im.TYPE_UNKNOWN);
  const COMPILED = { control: ["if", "whenif", "because", "doonce", "fast", "trycatch", "loop", "looptill", "whileloop", "looptimes", "waittill", "breakloop", "contloop"], particles: ["ptonly"], operators: ["ifelse"] };

  /* ── categories, in the studio's order ── */
  const CATS = [
    ["watch", "flameyWatch", "Watch video", "#59c059"],
    ["settings", "flameySettings", "Settings", "#ff0000"],
    ["operators", "flameyOperators", "Flamey Operators", "#59c059"],
    ["control", "flameyControl", "Flamey Control", "#ffab19"],
    ["keep", "flameyKeep", "Keep", KEEPC],
    ["commands", "flameyCommands", "Commands", EVC],
    ["function", "flameyFunction", "Function", "#2bb0a6"],
    ["rigs", "flameyRigs", "Rigs", "#ff5a2a"],
    ["audio", "flameyAudio", "Audio", "#855cd6"],
    ["looks", "flameyLooks", "Flamey Looks", "#9966ff"],
    ["particles", "flameyParticles", "Particles", "#8a0303"],
    ["hitbox", "flameyHitbox", "Hitbox", "#9966ff"],
    ["files", "flameyFiles", "Files", "#2b8a3e"],
    ["edit", "flameyEdit", "Edit video", "#4c97ff"],
    ["variables", "flameyVariables", "Flamey Variables", "#ff8c1a"],
  ];
  const darker = (hex, k) => {
    const n = parseInt(hex.slice(1), 16),
      f = (c) => Math.max(0, Math.min(255, Math.round(c * k)));
    return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("");
  };
  const icon = (col, ch) =>
    "data:image/svg+xml;utf8," +
    encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="' + col + '" stroke="' + darker(col, 0.75) + '" stroke-width="2"/><text x="20" y="27" text-anchor="middle" font-size="20" font-family="sans-serif" fill="#fff">' + ch + "</text></svg>");
  const ICONS = { watch: "▶", settings: "⚙", operators: "+", control: "⟳", keep: "📌", commands: "📣", function: "ƒ", rigs: "🦴", audio: "🎙", looks: "👁", particles: "🩸", hitbox: "⬠", files: "📁", edit: "✎", variables: "📦" };

  /* what each category keeps in the project file */
  const SAVE = {
    particles: {
      serialize: () => ({ particles: PT, last: PT_LAST }),
      deserialize: (d) => {
        PT = Array.isArray(d && d.particles) ? d.particles : [];
        PT_LAST = (d && d.last) || (PT.length ? PT[PT.length - 1].id : "");
        PTS = {};
        PTB = [];
      },
    },
    hitbox: {
      serialize: () => ({ hitboxes: HB, last: HB_LAST }),
      deserialize: (d) => {
        HB = (d && d.hitboxes && typeof d.hitboxes === "object" && d.hitboxes) || {};
        HB_LAST = (d && d.last) || "";
        HB_N = Object.keys(HB).reduce((m, k) => Math.max(m, +(/^hitbox (\d+)$/.exec(k) || [0, 0])[1]), 0);
      },
    },
    files: {
      serialize: () => ({ files: FILES.map(({ buf, bad, ...f }) => f) }),
      deserialize: (d) => {
        FILES = Array.isArray(d && d.files) ? d.files : [];
      },
    },
    variables: {
      serialize: () => ({ vars: ST.vars }),
      deserialize: (d) => {
        ST.vars = (d && d.vars && typeof d.vars === "object" && d.vars) || {};
      },
    },
  };

  /* the value of a menu's “no selected …” item (scratch-blocks can't show an item whose value is empty); blocks get "" */
  const NONE = "_none_";
  const TYPES = { rep: BT.REPORTER, bool: BT.BOOLEAN, list: BT.REPORTER, cmd: BT.COMMAND, cap: BT.COMMAND, hat: BT.HAT, event: BT.EVENT, c: BT.CONDITIONAL, c2: BT.CONDITIONAL, c3: BT.CONDITIONAL };
  function makeExtension(cat, id, name, col) {
    const blocks = BL.filter((b) => b.cat === cat);
    const menus = {};
    const ext = {};
    const info = blocks.map((b) => {
      const args = {};
      const names = b.a.map((a, i) => "A" + (i + 1));
      b.a.forEach((a, i) => {
        const [type, def, opts, ph] = a,
          an = names[i];
        /* a number box that starts empty stays empty (PenguinMod would show and send 0, and empty means
           something else in some blocks, like fall speed in particle maker) */
        if (type === "num") args[an] = def === "" ? { type: AT.STRING, defaultValue: "" } : { type: AT.NUMBER, defaultValue: def };
        else if (type === "str" || type === "text") args[an] = { type: AT.STRING, defaultValue: def };
        else if (type === "bool") args[an] = { type: AT.BOOLEAN };
        else if (type === "col") args[an] = { type: AT.COLOR, defaultValue: def };
        else if (type === "menu") {
          const mn = "m_" + b.op + "_" + i;
          if (typeof opts === "function") {
            /* a menu that follows what is saved; empty means “the current one” like in the studio */
            const fn = "_menu_" + mn;
            ext[fn] = () => {
              const items = opts().map(([v, t]) => ({ text: String(t), value: String(v) }));
              const p = typeof ph === "function" ? ph() : ph;
              return items.length ? (p ? [{ text: p, value: NONE }].concat(items) : items) : [{ text: p || "none", value: NONE }];
            };
            menus[mn] = { acceptReporters: true, items: fn };
          } else menus[mn] = { acceptReporters: false, items: opts.map(([v, t]) => ({ text: String(t), value: String(v) })) };
          args[an] = { type: AT.STRING, menu: mn, defaultValue: typeof opts === "function" && def === "" ? NONE : def };
        }
      });
      const text = b.tpl.replace(/%(\d+)/g, (m, n) => "[A" + n + "]");
      const o = { opcode: b.op, blockType: TYPES[b.shape], text, arguments: args, disableMonitor: true };
      if (b.shape === "c2" || b.shape === "c3") {
        o.branchCount = b.shape === "c2" ? 2 : 3;
        o.text = [text].concat(b.mids || [], b.bot ? [b.bot] : []);
      }
      if (b.shape === "c") o.branchCount = 1;
      if (b.shape === "cap") o.isTerminal = true;
      if (b.shape === "list" && SHAPE.SQUARE) o.blockShape = SHAPE.SQUARE;
      if (b.shape === "hat" || b.shape === "event") o.isEdgeActivated = !!b.edge;
      if (b.col && b.col !== col) {
        o.color1 = b.col;
        o.color2 = darker(b.col, 0.88);
        o.color3 = darker(b.col, 0.75);
      }
      /* the block's function: inputs in order, true/false slots turned into true/false; a failure goes to onFail */
      ext[b.op] = function (args2, util) {
        const v = names.map((n, i) => (b.a[i][0] === "bool" ? Cast.toBoolean(args2[n]) : args2[n] === NONE ? "" : args2[n]));
        const th = util.thread;
        let r;
        try {
          r = b.run(v, util, args2);
        } catch (e) {
          return onFail(e, util, false, th);
        }
        if (r && typeof r.then === "function") return r.then((x) => x, (e) => onFail(e, util, true, th));
        /* commands give nothing back (the studio shows their message in its log) */
        if (b.shape === "cmd" || b.shape === "cap") return;
        return r;
      };
      return o;
    });
    class Ext {
      getInfo() {
        return { id, name, color1: col, color2: darker(col, 0.88), color3: darker(col, 0.75), menuIconURI: icon(col, ICONS[cat] || "•"), blocks: info, menus };
      }
    }
    Object.assign(Ext.prototype, ext);
    if (SAVE[cat]) Object.assign(Ext.prototype, SAVE[cat]);
    const inst = new Ext();
    if (COMPILED[cat] && runtime.registerCompiledExtensionBlocks) {
      const ir = {},
        js = {};
      COMPILED[cat].forEach((op) => {
        ir[op] = IR[op];
        js[op] = JS[op];
      });
      runtime.registerCompiledExtensionBlocks(id, { ir, js });
    }
    Scratch.extensions.register(inst);
  }
  CATS.forEach((c) => makeExtension(...c));
  /* in editor: once now that the blocks are here */
  setTimeout(() => runtime._hats.flameyEdit_ineditor && runtime.startHats("flameyEdit_ineditor"), 0);
})(Scratch);
